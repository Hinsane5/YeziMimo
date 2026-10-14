import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_QWEN_ASR_URL,
  normalizeQwenAsrUrl,
} from "../src/lib/worker/qwen-transcription";
import {
  createAudioCleanupProcessor,
  createWorkerDependencies,
  type SupabaseWorkerClient,
} from "../src/lib/worker/worker-runtime";
import { runMeetingWorker } from "../src/lib/worker/transcription";

function log(event: string) {
  console.log(JSON.stringify({ event }));
}

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const qwenAsrServiceToken = process.env.QWEN_ASR_SERVICE_TOKEN?.trim();
  let qwenAsrUrl: string;
  try {
    qwenAsrUrl = normalizeQwenAsrUrl(process.env.QWEN_ASR_URL?.trim() || DEFAULT_QWEN_ASR_URL);
  } catch {
    throw new Error("QWEN_ASR_URL harus menunjuk ke service Qwen lokal pada path /transcribe.");
  }

  if (!supabaseUrl || !serviceRoleKey || !qwenAsrServiceToken) {
    throw new Error("Worker memerlukan NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, dan QWEN_ASR_SERVICE_TOKEN.");
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  }) as unknown as SupabaseWorkerClient;
  const shutdown = new AbortController();
  const stop = () => {
    log("worker_stopping");
    shutdown.abort();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  log("worker_started");
  await runMeetingWorker(
    createWorkerDependencies(supabase, qwenAsrUrl, qwenAsrServiceToken),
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
