import type { SpeakerSegment } from "../meetings/speaker-segments";

export type TranscriptionOutput = {
  text: string;
  speakerSegments?: SpeakerSegment[] | null;
};

export type TranscriptionJob = {
  jobId: string;
  meetingId: string;
  ownerId: string;
  audioPath: string;
  audioMime: string;
  audioSize: number;
  attempts: number;
  leaseToken: string;
};

export type WorkerDependencies = {
  claimJob: () => Promise<TranscriptionJob | null>;
  renewLease: (job: TranscriptionJob) => Promise<boolean>;
  transcribe: (job: TranscriptionJob, signal: AbortSignal) => Promise<string | TranscriptionOutput>;
  completeJob: (
    job: TranscriptionJob,
    transcript: string,
    speakerSegments?: SpeakerSegment[] | null,
  ) => Promise<boolean>;
  releaseJob: (job: TranscriptionJob) => Promise<boolean>;
  failJob: (job: TranscriptionJob) => Promise<"retry" | "failed" | "stale">;
  log?: (event: string, jobId?: string, result?: string) => void;
};

export type SummaryJob = {
  jobId: string;
  meetingId: string;
  ownerId: string;
  transcript: string;
  attempts: number;
  leaseToken: string;
};

export type SummaryWorkerDependencies = {
  claimJob: () => Promise<SummaryJob | null>;
  renewLease: (job: SummaryJob) => Promise<boolean>;
  summarize: (job: SummaryJob, signal: AbortSignal) => Promise<unknown>;
  completeJob: (job: SummaryJob, notes: unknown) => Promise<boolean>;
  releaseJob: (job: SummaryJob) => Promise<boolean>;
  failJob: (job: SummaryJob) => Promise<"retry" | "failed" | "stale">;
  log?: (event: string, jobId?: string, result?: string) => void;
};

export type AudioCleanupProcessor = () => Promise<void>;

export type WorkerOnceOptions = {
  signal?: AbortSignal;
  heartbeatIntervalMs?: number;
};

function wait(milliseconds: number, signal?: AbortSignal) {
  return new Promise<void>((resolve) => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(done, milliseconds);
    function done() {
      clearTimeout(timer);
      signal?.removeEventListener("abort", done);
      resolve();
    }
    signal?.addEventListener("abort", done, { once: true });
  });
}

export async function processNextTranscriptionJob(
  dependencies: WorkerDependencies,
  options: WorkerOnceOptions = {},
): Promise<boolean> {
  if (options.signal?.aborted) return false;
  const job = await dependencies.claimJob();
  if (!job) return false;

  const controller = new AbortController();
  const abortForShutdown = () => controller.abort();
  options.signal?.addEventListener("abort", abortForShutdown, { once: true });
  if (options.signal?.aborted) controller.abort();

  let heartbeatInFlight = false;
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? 30_000;
  const heartbeat = heartbeatIntervalMs > 0
    ? setInterval(() => {
        if (heartbeatInFlight || controller.signal.aborted) return;
        heartbeatInFlight = true;
        void dependencies.renewLease(job)
          .then((renewed) => { if (!renewed) controller.abort(); })
          .catch(() => controller.abort())
          .finally(() => { heartbeatInFlight = false; });
      }, heartbeatIntervalMs)
    : undefined;

  try {
    if (controller.signal.aborted) throw new Error("worker_stopped");
    const output = await dependencies.transcribe(job, controller.signal);
    const transcript = typeof output === "string" ? output : output.text;
    const speakerSegments = typeof output === "string" ? null : (output.speakerSegments ?? null);
    if (controller.signal.aborted) throw new Error("lease_lost");
    if (!transcript.trim()) throw new Error("empty_transcript");

    const completed = await dependencies.completeJob(job, transcript, speakerSegments);
    dependencies.log?.(completed ? "transcription_completed" : "transcription_result_discarded", job.jobId);
  } catch {
    if (options.signal?.aborted) {
      try {
        const released = await dependencies.releaseJob(job);
        dependencies.log?.(released ? "transcription_shutdown_released" : "transcription_shutdown_release_stale", job.jobId);
      } catch {
        dependencies.log?.("transcription_shutdown_release_unavailable", job.jobId);
      }
    } else {
      try {
        const result = await dependencies.failJob(job);
        dependencies.log?.("transcription_attempt_finished", job.jobId, result);
      } catch {
        dependencies.log?.("transcription_state_unavailable", job.jobId);
      }
    }
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    options.signal?.removeEventListener("abort", abortForShutdown);
  }

  return true;
}

export async function processNextSummaryJob(
  dependencies: SummaryWorkerDependencies,
  options: WorkerOnceOptions = {},
): Promise<boolean> {
  if (options.signal?.aborted) return false;
  const job = await dependencies.claimJob();
  if (!job) return false;

  const controller = new AbortController();
  const abortForShutdown = () => controller.abort();
  options.signal?.addEventListener("abort", abortForShutdown, { once: true });
  if (options.signal?.aborted) controller.abort();

  let heartbeatInFlight = false;
  const heartbeatIntervalMs = options.heartbeatIntervalMs ?? 30_000;
  const heartbeat = heartbeatIntervalMs > 0
    ? setInterval(() => {
        if (heartbeatInFlight || controller.signal.aborted) return;
        heartbeatInFlight = true;
        void dependencies.renewLease(job)
          .then((renewed) => { if (!renewed) controller.abort(); })
          .catch(() => controller.abort())
          .finally(() => { heartbeatInFlight = false; });
      }, heartbeatIntervalMs)
    : undefined;

  try {
    if (controller.signal.aborted) throw new Error("worker_stopped");
    const notes = await dependencies.summarize(job, controller.signal);
    if (controller.signal.aborted) throw new Error("lease_lost");
    const completed = await dependencies.completeJob(job, notes);
    dependencies.log?.(completed ? "summary_completed" : "summary_result_discarded", job.jobId);
  } catch {
    if (options.signal?.aborted) {
      try {
        const released = await dependencies.releaseJob(job);
        dependencies.log?.(released ? "summary_shutdown_released" : "summary_shutdown_release_stale", job.jobId);
      } catch {
        dependencies.log?.("summary_shutdown_release_unavailable", job.jobId);
      }
    } else {
      try {
        const result = await dependencies.failJob(job);
        dependencies.log?.("summary_attempt_finished", job.jobId, result);
      } catch {
        dependencies.log?.("summary_state_unavailable", job.jobId);
      }
    }
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    options.signal?.removeEventListener("abort", abortForShutdown);
  }

  return true;
}

export async function runMeetingWorker(
  transcription: WorkerDependencies,
  summarization: SummaryWorkerDependencies,
  signal: AbortSignal,
  pollIntervalMs = 5_000,
  cleanupPendingAudio?: AudioCleanupProcessor,
) {
  let preferSummary = false;
  while (!signal.aborted) {
    if (cleanupPendingAudio) {
      try {
        await cleanupPendingAudio();
      } catch {
        transcription.log?.("audio_cleanup_unavailable");
      }
    }

    try {
      const first = preferSummary
        ? await processNextSummaryJob(summarization, { signal })
        : await processNextTranscriptionJob(transcription, { signal });
      if (first) {
        preferSummary = !preferSummary;
        continue;
      }

      const second = preferSummary
        ? await processNextTranscriptionJob(transcription, { signal })
        : await processNextSummaryJob(summarization, { signal });
      if (!second) await wait(pollIntervalMs, signal);
      else preferSummary = !preferSummary;
    } catch {
      transcription.log?.("worker_queue_unavailable");
      await wait(pollIntervalMs, signal);
    }
  }
}
