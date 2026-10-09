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
  transcribe: (job: TranscriptionJob, signal: AbortSignal) => Promise<string>;
  completeJob: (job: TranscriptionJob, transcript: string) => Promise<boolean>;
  failJob: (job: TranscriptionJob) => Promise<"retry" | "failed" | "stale">;
  log?: (event: string, jobId?: string, result?: string) => void;
};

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
    const transcript = await dependencies.transcribe(job, controller.signal);
    if (controller.signal.aborted) throw new Error("lease_lost");
    if (!transcript.trim()) throw new Error("empty_transcript");

    const completed = await dependencies.completeJob(job, transcript);
    dependencies.log?.(completed ? "transcription_completed" : "transcription_result_discarded", job.jobId);
  } catch {
    try {
      const result = await dependencies.failJob(job);
      dependencies.log?.("transcription_attempt_finished", job.jobId, result);
    } catch {
      dependencies.log?.("transcription_state_unavailable", job.jobId);
    }
  } finally {
    if (heartbeat) clearInterval(heartbeat);
    options.signal?.removeEventListener("abort", abortForShutdown);
  }

  return true;
}

export async function runTranscriptionWorker(
  dependencies: WorkerDependencies,
  signal: AbortSignal,
  pollIntervalMs = 5_000,
) {
  while (!signal.aborted) {
    try {
      const processed = await processNextTranscriptionJob(dependencies, { signal });
      if (!processed) await wait(pollIntervalMs, signal);
    } catch {
      dependencies.log?.("worker_queue_unavailable");
      await wait(pollIntervalMs, signal);
    }
  }
}
