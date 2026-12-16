import { isMissingStorageObjectError } from "../audio/storage-errors";
import { CHUNK_THRESHOLD_BYTES, MAX_AUDIO_FILE_SIZE } from "../audio/validation";
import {
  mergeChunkTranscriptions,
  splitAudioWithFfmpeg,
  type AudioChunk,
  type ChunkTranscriptionPiece,
  type SplitAudioInput,
} from "./audio-chunking";
import { processNextPendingAudioDeletion, type PendingAudioDeletion } from "./audio-cleanup";
import { requestOllamaMeetingNotes } from "./ollama-summary";
import { requestOllamaTranscription } from "./ollama-transcription";
import { requestQwenTranscription, type QwenTranscriptionResult } from "./qwen-transcription";
import type {
  SummaryJob,
  SummaryWorkerDependencies,
  TranscriptionJob,
  WorkerDependencies,
} from "./transcription";

export const AUDIO_BUCKET = "meeting-audio";
export const MAX_AUDIO_BYTES = MAX_AUDIO_FILE_SIZE;
export const LEASE_SECONDS = 180;
export const MAX_ATTEMPTS = 3;

export type AudioSplitter = (input: SplitAudioInput) => Promise<AudioChunk[]>;

const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
]);

export type SupabaseWorkerClient = {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown | null }>;
  storage: {
    from(bucket: string): {
      download(path: string): PromiseLike<{ data: Blob | null; error: unknown | null }>;
      remove(paths: string[]): PromiseLike<{ error: unknown | null }>;
    };
  };
};

type ClaimedJobRow = {
  job_id: string;
  meeting_id: string;
  owner_id: string;
  audio_path: string;
  audio_mime: string;
  audio_size: number;
  attempts: number;
  lease_token: string;
};

type ClaimedSummaryJobRow = {
  job_id: string;
  meeting_id: string;
  owner_id: string;
  raw_transcript: string;
  attempts: number;
  lease_token: string;
};

export type AudioCleanupSupabaseClient = {
  from(table: "pending_audio_deletions"): {
    select(columns: "owner_id,meeting_id"): {
      lte(column: "delete_after", value: string): {
        order(column: "delete_after", options: { ascending: true }): {
          limit(count: number): PromiseLike<{ data: PendingAudioDeletion[] | null; error: unknown | null }>;
        };
      };
    };
    delete(): {
      eq(column: "owner_id", value: string): {
        eq(column: "meeting_id", value: string): PromiseLike<{ error: unknown | null }>;
      };
    };
  };
};

function log(event: string, jobId?: string, result?: string) {
  console.log(JSON.stringify({ event, ...(jobId ? { jobId } : {}), ...(result ? { result } : {}) }));
}

function parseClaimedJob(value: unknown): TranscriptionJob | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const row = value[0] as Partial<ClaimedJobRow>;
  if (
    typeof row.job_id !== "string" || typeof row.meeting_id !== "string" ||
    typeof row.owner_id !== "string" || typeof row.audio_path !== "string" ||
    typeof row.audio_mime !== "string" || typeof row.audio_size !== "number" ||
    !Number.isSafeInteger(row.audio_size) || typeof row.attempts !== "number" ||
    !Number.isSafeInteger(row.attempts) || typeof row.lease_token !== "string"
  ) {
    throw new Error("invalid_claimed_job");
  }

  return {
    jobId: row.job_id,
    meetingId: row.meeting_id,
    ownerId: row.owner_id,
    audioPath: row.audio_path,
    audioMime: row.audio_mime,
    audioSize: row.audio_size,
    attempts: row.attempts,
    leaseToken: row.lease_token,
  };
}

export function createWorkerDependencies(
  supabase: SupabaseWorkerClient,
  qwenAsrUrl: string,
  qwenAsrServiceToken: string,
  fetcher: typeof fetch = fetch,
  workerLog: NonNullable<WorkerDependencies["log"]> = log,
  audioSplitter: AudioSplitter = splitAudioWithFfmpeg,
): WorkerDependencies {
  return {
    async claimJob() {
      const { data, error } = await supabase.rpc("claim_transcription_job", {
        p_lease_seconds: LEASE_SECONDS,
        p_max_attempts: MAX_ATTEMPTS,
      });
      if (error) throw new Error("queue_unavailable");
      return parseClaimedJob(data);
    },
    async renewLease(job) {
      const { data, error } = await supabase.rpc("renew_transcription_job_lease", {
        p_job_id: job.jobId,
        p_lease_token: job.leaseToken,
        p_lease_seconds: LEASE_SECONDS,
      });
      if (error) throw new Error("lease_unavailable");
      return data === true;
    },
    async transcribe(job, signal) {
      const expectedPath = `${job.ownerId}/${job.meetingId}/audio`;
      if (
        job.audioPath !== expectedPath || !ALLOWED_AUDIO_MIME_TYPES.has(job.audioMime) ||
        job.audioSize <= 0 || job.audioSize > MAX_AUDIO_BYTES
      ) {
        throw new Error("invalid_audio_metadata");
      }

      const { data: audio, error } = await supabase.storage.from(AUDIO_BUCKET).download(job.audioPath);
      if (error || !audio || audio.size !== job.audioSize || audio.size <= 0 || audio.size > MAX_AUDIO_BYTES) {
        throw new Error("audio_unavailable");
      }
      if (signal.aborted) throw new Error("lease_lost");

      const transcribeBuffer = (mimeType: string, buffer: ArrayBuffer): Promise<QwenTranscriptionResult> =>
        requestQwenTranscription({
          url: qwenAsrUrl,
          serviceToken: qwenAsrServiceToken,
          mimeType,
          audio: buffer,
          signal,
        }, fetcher);

      const audioBuffer = await audio.arrayBuffer();
      if (audio.size <= CHUNK_THRESHOLD_BYTES) {
        const result = await transcribeBuffer(job.audioMime, audioBuffer);
        return { text: result.text, speakerSegments: result.segments };
      }

      const chunks = await audioSplitter({
        audio: audioBuffer,
        mimeType: job.audioMime,
        signal,
      });
      if (chunks.length === 0) throw new Error("empty_audio_chunks");

      const pieces: ChunkTranscriptionPiece[] = [];
      for (const chunk of chunks) {
        if (signal.aborted) throw new Error("lease_lost");
        const result = await transcribeBuffer(chunk.mimeType, chunk.audio);
        pieces.push({
          index: chunk.index,
          startSeconds: chunk.startSeconds,
          text: result.text,
          speakerSegments: result.segments,
        });
      }

      return mergeChunkTranscriptions(pieces);
    },
    async completeJob(job, transcript, speakerSegments) {
      const { data, error } = await supabase.rpc("complete_transcription_job", {
        p_job_id: job.jobId,
        p_lease_token: job.leaseToken,
        p_raw_transcript: transcript,
        p_raw_speaker_segments: speakerSegments ?? null,
      });
      if (error) throw new Error("result_unavailable");
      return data === true;
    },
    async releaseJob(job) {
      const { data, error } = await supabase.rpc("release_processing_job", {
        p_job_id: job.jobId,
        p_lease_token: job.leaseToken,
      });
      if (error) throw new Error("shutdown_release_unavailable");
      return data === true;
    },
    async failJob(job) {
      const { data, error } = await supabase.rpc("fail_transcription_job", {
        p_job_id: job.jobId,
        p_lease_token: job.leaseToken,
        p_max_attempts: MAX_ATTEMPTS,
      });
      if (error || (data !== "retry" && data !== "failed" && data !== "stale")) {
        throw new Error("failure_state_unavailable");
      }
      return data;
    },
    log: workerLog,
  };
}

export function createOllamaWorkerDependencies(
  supabase: SupabaseWorkerClient,
  ollamaUrl: string,
  ollamaAsrModel: string,
  fetcher: typeof fetch = fetch,
  workerLog: NonNullable<WorkerDependencies["log"]> = log,
  audioSplitter: AudioSplitter = splitAudioWithFfmpeg,
): WorkerDependencies {
  const base = createWorkerDependencies(supabase, "", "", fetcher, workerLog, audioSplitter);
  return {
    ...base,
    async transcribe(job, signal) {
      const expectedPath = `${job.ownerId}/${job.meetingId}/audio`;
      if (
        job.audioPath !== expectedPath || !ALLOWED_AUDIO_MIME_TYPES.has(job.audioMime) ||
        job.audioSize <= 0 || job.audioSize > MAX_AUDIO_BYTES
      ) {
        throw new Error("invalid_audio_metadata");
      }

      const { data: audio, error } = await supabase.storage.from(AUDIO_BUCKET).download(job.audioPath);
      if (error || !audio || audio.size !== job.audioSize || audio.size <= 0 || audio.size > MAX_AUDIO_BYTES) {
        throw new Error("audio_unavailable");
      }
      if (signal.aborted) throw new Error("lease_lost");

      const transcribeBuffer = (mimeType: string, buffer: ArrayBuffer): Promise<QwenTranscriptionResult> =>
        requestOllamaTranscription({
          url: ollamaUrl,
          model: ollamaAsrModel,
          mimeType,
          audio: buffer,
          signal,
        }, fetcher);

      const audioBuffer = await audio.arrayBuffer();
      const isAlreadyWav = job.audioMime === "audio/wav" || job.audioMime === "audio/x-wav";
      if (isAlreadyWav && audio.size <= 960_000) {
        const result = await transcribeBuffer("audio/wav", audioBuffer);
        return { text: result.text, speakerSegments: result.segments };
      }

      const chunks = await audioSplitter({
        audio: audioBuffer,
        mimeType: job.audioMime,
        chunkDurationSeconds: 28,
        overlapSeconds: 2,
        signal,
      });
      if (chunks.length === 0) throw new Error("empty_audio_chunks");

      const pieces: ChunkTranscriptionPiece[] = [];
      for (const chunk of chunks) {
        if (signal.aborted) throw new Error("lease_lost");
        const result = await transcribeBuffer(chunk.mimeType, chunk.audio);
        pieces.push({
          index: chunk.index,
          startSeconds: chunk.startSeconds,
          text: result.text,
          speakerSegments: result.segments,
        });
      }

      return mergeChunkTranscriptions(pieces);
    },
  };
}

function parseClaimedSummaryJob(value: unknown): SummaryJob | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const row = value[0] as Partial<ClaimedSummaryJobRow>;
  if (
    typeof row.job_id !== "string" || typeof row.meeting_id !== "string" ||
    typeof row.owner_id !== "string" || typeof row.raw_transcript !== "string" ||
    !row.raw_transcript.trim() || typeof row.attempts !== "number" ||
    !Number.isSafeInteger(row.attempts) || typeof row.lease_token !== "string"
  ) {
    throw new Error("invalid_claimed_summary_job");
  }

  return {
    jobId: row.job_id,
    meetingId: row.meeting_id,
    ownerId: row.owner_id,
    transcript: row.raw_transcript,
    attempts: row.attempts,
    leaseToken: row.lease_token,
  };
}

export function createSummaryWorkerDependencies(
  supabase: SupabaseWorkerClient,
  ollamaUrl: string,
  ollamaNotesModel: string,
  fetcher: typeof fetch = fetch,
  workerLog: NonNullable<SummaryWorkerDependencies["log"]> = log,
): SummaryWorkerDependencies {
  return {
    async claimJob() {
      const { data, error } = await supabase.rpc("claim_summarization_job", {
        p_lease_seconds: LEASE_SECONDS,
        p_max_attempts: MAX_ATTEMPTS,
      });
      if (error) throw new Error("summary_queue_unavailable");
      return parseClaimedSummaryJob(data);
    },
    async renewLease(job) {
      const { data, error } = await supabase.rpc("renew_transcription_job_lease", {
        p_job_id: job.jobId,
        p_lease_token: job.leaseToken,
        p_lease_seconds: LEASE_SECONDS,
      });
      if (error) throw new Error("summary_lease_unavailable");
      return data === true;
    },
    async summarize(job, signal) {
      return requestOllamaMeetingNotes({
        url: ollamaUrl,
        model: ollamaNotesModel,
        transcript: job.transcript,
        signal,
      }, fetcher);
    },
    async completeJob(job, notes) {
      const { data, error } = await supabase.rpc("complete_summarization_job", {
        p_job_id: job.jobId,
        p_lease_token: job.leaseToken,
        p_notes_json: notes,
      });
      if (error) throw new Error("summary_result_unavailable");
      return data === true;
    },
    async releaseJob(job) {
      const { data, error } = await supabase.rpc("release_processing_job", {
        p_job_id: job.jobId,
        p_lease_token: job.leaseToken,
      });
      if (error) throw new Error("summary_shutdown_release_unavailable");
      return data === true;
    },
    async failJob(job) {
      const { data, error } = await supabase.rpc("fail_summarization_job", {
        p_job_id: job.jobId,
        p_lease_token: job.leaseToken,
        p_max_attempts: MAX_ATTEMPTS,
      });
      if (error || (data !== "retry" && data !== "failed" && data !== "stale")) {
        throw new Error("summary_failure_state_unavailable");
      }
      return data;
    },
    log: workerLog,
  };
}

export function createAudioCleanupProcessor(supabase: SupabaseWorkerClient) {
  const cleanupClient = supabase as unknown as AudioCleanupSupabaseClient;
  return async () => {
    await processNextPendingAudioDeletion({
      async getNextPending() {
        const { data, error } = await cleanupClient
          .from("pending_audio_deletions")
          .select("owner_id,meeting_id")
          .lte("delete_after", new Date().toISOString())
          .order("delete_after", { ascending: true })
          .limit(1);
        return { task: data?.[0] ?? null, error: Boolean(error) };
      },
      async removeAudio(path) {
        const { error } = await supabase.storage.from(AUDIO_BUCKET).remove([path]);
        return { error: Boolean(error) && !isMissingStorageObjectError(error) };
      },
      async deletePending(ownerId, meetingId) {
        const { error } = await cleanupClient
          .from("pending_audio_deletions")
          .delete()
          .eq("owner_id", ownerId)
          .eq("meeting_id", meetingId);
        return { error: Boolean(error) };
      },
    });
  };
}
