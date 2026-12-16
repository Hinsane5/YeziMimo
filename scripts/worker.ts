import { createClient } from "@supabase/supabase-js";
import {
  DEFAULT_OLLAMA_NOTES_MODEL,
  DEFAULT_OLLAMA_URL,
  normalizeOllamaUrl,
} from "../src/lib/worker/ollama-summary";
import { DEFAULT_OLLAMA_ASR_MODEL } from "../src/lib/worker/ollama-transcription";
import {
  DEFAULT_QWEN_ASR_URL,
  normalizeQwenAsrUrl,
} from "../src/lib/worker/qwen-transcription";
import {
  createAudioCleanupProcessor,
  createOllamaWorkerDependencies,
  createSummaryWorkerDependencies,
  createWorkerDependencies,
  type SupabaseWorkerClient,
} from "../src/lib/worker/worker-runtime";
import { runMeetingWorker, type WorkerDependencies } from "../src/lib/worker/transcription";

function log(event: string) {
  console.log(JSON.stringify({ event }));
}

async function main() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const asrProvider = (process.env.ASR_PROVIDER?.trim() || "ollama").toLowerCase();
  const ollamaNotesModel = process.env.OLLAMA_NOTES_MODEL?.trim() || DEFAULT_OLLAMA_NOTES_MODEL;
  const ollamaAsrModel = process.env.OLLAMA_ASR_MODEL?.trim() || DEFAULT_OLLAMA_ASR_MODEL;

  let ollamaUrl: string;
  try {
    ollamaUrl = normalizeOllamaUrl(process.env.OLLAMA_URL?.trim() || DEFAULT_OLLAMA_URL);
  } catch {
    throw new Error("OLLAMA_URL harus menunjuk ke service Ollama lokal pada path /api/chat.");
  }

  if (!supabaseUrl || !serviceRoleKey) {
    throw new Error("Worker memerlukan NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY.");
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  }) as unknown as SupabaseWorkerClient;

  let transcriptionDeps: WorkerDependencies;
  if (asrProvider === "qwen") {
    const qwenAsrServiceToken = process.env.QWEN_ASR_SERVICE_TOKEN?.trim();
    if (!qwenAsrServiceToken) {
      throw new Error("ASR_PROVIDER=qwen memerlukan QWEN_ASR_SERVICE_TOKEN.");
    }
    let qwenAsrUrl: string;
    try {
      qwenAsrUrl = normalizeQwenAsrUrl(process.env.QWEN_ASR_URL?.trim() || DEFAULT_QWEN_ASR_URL);
    } catch {
      throw new Error("QWEN_ASR_URL harus menunjuk ke service Qwen lokal pada path /transcribe.");
    }
    transcriptionDeps = createWorkerDependencies(supabase, qwenAsrUrl, qwenAsrServiceToken);
  } else {
    transcriptionDeps = createOllamaWorkerDependencies(supabase, ollamaUrl, ollamaAsrModel);
  }

  const shutdown = new AbortController();
  const stop = () => {
    log("worker_stopping");
    shutdown.abort();
  };
  process.once("SIGINT", stop);
  process.once("SIGTERM", stop);

  log("worker_started");
  await runMeetingWorker(
    transcriptionDeps,
    createSummaryWorkerDependencies(supabase, ollamaUrl, ollamaNotesModel),
    shutdown.signal,
    2_000,
    createAudioCleanupProcessor(supabase),
  );
  log("worker_stopped");
}

void main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : "worker_start_failed";
  console.error(JSON.stringify({ event: "worker_start_failed", message }));
  process.exitCode = 1;
});
