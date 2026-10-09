import { createClient } from "@supabase/supabase-js";
import { requestMeetingNotes } from "../src/lib/worker/openai-summary";
import { requestTranscription } from "../src/lib/worker/openai-transcription";
import { isMissingStorageObjectError } from "../src/lib/audio/storage-errors";
import type { MeetingNotesDraft } from "../src/lib/meetings/notes";
import { processNextPendingAudioDeletion, type PendingAudioDeletion } from "../src/lib/worker/audio-cleanup";
import {
  runMeetingWorker,
  type SummaryJob,
  type SummaryWorkerDependencies,
  type TranscriptionJob,
  type WorkerDependencies,
} from "../src/lib/worker/transcription";

const AUDIO_BUCKET = "meeting-audio";
const MAX_AUDIO_BYTES = 25 * 1024 * 1024;
const LEASE_SECONDS = 180;
const MAX_ATTEMPTS = 3;
const ALLOWED_AUDIO_MIME_TYPES = new Set([
  "audio/mpeg",
  "audio/mp4",
  "audio/wav",
  "audio/x-wav",
  "audio/webm",
]);

type SupabaseWorkerClient = {
  rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown | null }>;
  storage: {
    from(bucket: string): {
      download(path: string): PromiseLike<{ data: Blob | null; error: unknown | null }>;
      remove(paths: string[]): PromiseLike<{ error: unknown | null }>;
    };
  };
};
type AudioCleanupSupabaseClient = {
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

function createWorkerDependencies(
  supabase: SupabaseWorkerClient,
  apiKey: string,
  transcriptionModel: string,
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
        job.audioPath !== expectedPath ||
        !ALLOWED_AUDIO_MIME_TYPES.has(job.audioMime) ||
        job.audioSize <= 0 || job.audioSize > MAX_AUDIO_BYTES
      ) {
        throw new Error("invalid_audio_metadata");
      }

      const { data: audio, error } = await supabase.storage.from(AUDIO_BUCKET).download(job.audioPath);
      if (error || !audio || audio.size !== job.audioSize || audio.size > MAX_AUDIO_BYTES) {
        throw new Error("audio_unavailable");
      }
      if (signal.aborted) throw new Error("lease_lost");

      return requestTranscription({
        apiKey,
        model: transcriptionModel,
        mimeType: job.audioMime,
        audio: await audio.arrayBuffer(),
        signal,
      });
    },
    async completeJob(job, transcript) {
      const { data, error } = await supabase.rpc("complete_transcription_job", {
        p_job_id: job.jobId,
        p_lease_token: job.leaseToken,
        p_raw_transcript: transcript,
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
    log,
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

function createSummaryWorkerDependencies(
  supabase: SupabaseWorkerClient,
  apiKey: string,
  notesModel: string,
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
      return requestMeetingNotes({
        apiKey,
        model: notesModel,
        transcript: job.transcript,
        signal,
      });
    },
    async completeJob(job, notes) {
      const { data, error } = await supabase.rpc("complete_summarization_job", {
        p_job_id: job.jobId,
        p_lease_token: job.leaseToken,
        p_notes_json: notes as MeetingNotesDraft,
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
    log,
  };
}

function createAudioCleanupProcessor(supabase: SupabaseWorkerClient) {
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

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const apiKey = process.env.OPENAI_API_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey || !apiKey) {
    throw new Error("Worker memerlukan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, dan OPENAI_API_KEY.");
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  }) as unknown as SupabaseWorkerClient;
  const transcriptionModel = process.env.OPENAI_TRANSCRIPTION_MODEL?.trim() || "gpt-transcribe";
  const notesModel = process.env.OPENAI_NOTES_MODEL?.trim() || "gpt-5.4-mini";
  const shutdown = new AbortController();
  const stop = () => {
    log("worker_stopping");
    shutdown.abort();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  log("worker_started");
  await runMeetingWorker(
    createWorkerDependencies(supabase, apiKey, transcriptionModel),
    createSummaryWorkerDependencies(supabase, apiKey, notesModel),
    shutdown.signal,
    5_000,
    createAudioCleanupProcessor(supabase),
  );
  log("worker_stopped");
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "worker_start_failed";
  console.error(JSON.stringify({ event: "worker_start_failed", message }));
  process.exitCode = 1;
});
