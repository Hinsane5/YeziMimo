import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  DEFAULT_OLLAMA_NOTES_MODEL,
  DEFAULT_OLLAMA_URL,
  normalizeOllamaUrl,
  requestOllamaMeetingNotes,
  SummaryProviderError,
} from "../src/lib/worker/ollama-summary";
import {
  DEFAULT_QWEN_ASR_URL,
  normalizeQwenAsrUrl,
  QwenTranscriptionError,
  requestQwenTranscription,
} from "../src/lib/worker/qwen-transcription";
import {
  createSummaryWorkerDependencies,
  createWorkerDependencies,
  MAX_AUDIO_BYTES,
  type SupabaseWorkerClient,
} from "../src/lib/worker/worker-runtime";
import {
  processNextSummaryJob,
  processNextTranscriptionJob,
  type TranscriptionJob,
  type WorkerDependencies,
} from "../src/lib/worker/transcription";

const job: TranscriptionJob = {
  jobId: "job-1",
  meetingId: "meeting-1",
  ownerId: "owner-1",
  audioPath: "owner-1/meeting-1/audio",
  audioMime: "audio/mpeg",
  audioSize: 3,
  attempts: 1,
  leaseToken: "lease-1",
};

function dependencies(overrides: Partial<WorkerDependencies> = {}) {
  const calls: string[] = [];
  const value: WorkerDependencies = {
    async claimJob() { calls.push("claim"); return job; },
    async renewLease() { calls.push("renew"); return true; },
    async transcribe() { calls.push("transcribe"); return "Kita rapat hari ini."; },
    async completeJob(_job, transcript) { calls.push(`complete:${transcript}`); return true; },
    async releaseJob() { calls.push("release"); return true; },
    async failJob() { calls.push("fail"); return "retry"; },
    ...overrides,
  };
  return { value, calls };
}

test("worker commits one transcript and does not create work when the queue is empty", async () => {
  const { value, calls } = dependencies();
  assert.equal(await processNextTranscriptionJob(value, { heartbeatIntervalMs: 0 }), true);
  assert.deepEqual(calls, ["claim", "transcribe", "complete:Kita rapat hari ini."]);

  const empty = dependencies();
  empty.value.claimJob = async () => { empty.calls.push("claim"); return null; };
  assert.equal(await processNextTranscriptionJob(empty.value, { heartbeatIntervalMs: 0 }), false);
  assert.deepEqual(empty.calls, ["claim"]);
});

test("transcription failures use the safe retry transition and do not log provider details", async () => {
  const { value, calls } = dependencies({
    async transcribe() { calls.push("transcribe"); throw new Error("private provider response"); },
  });
  const events: string[] = [];
  value.log = (event) => events.push(event);

  assert.equal(await processNextTranscriptionJob(value, { heartbeatIntervalMs: 0 }), true);
  assert.deepEqual(calls, ["claim", "transcribe", "fail"]);
  assert.deepEqual(events, ["transcription_attempt_finished"]);
  assert.doesNotMatch(JSON.stringify(events), /private provider response/);
});

test("graceful shutdown releases a transcription without consuming a retry", async () => {
  const controller = new AbortController();
  const { value, calls } = dependencies({
    async transcribe(_claimed, signal) {
      calls.push("transcribe");
      controller.abort();
      return new Promise<string>((_resolve, reject) => {
        const abort = () => reject(new Error("aborted"));
        if (signal.aborted) abort();
        else signal.addEventListener("abort", abort, { once: true });
      });
    },
  });
  const events: string[] = [];
  value.log = (event) => events.push(event);

  await processNextTranscriptionJob(value, { signal: controller.signal, heartbeatIntervalMs: 0 });
  assert.deepEqual(calls, ["claim", "transcribe", "release"]);
  assert.deepEqual(events, ["transcription_shutdown_released"]);
});

test("an already requested shutdown does not claim a transcription job", async () => {
  const controller = new AbortController();
  controller.abort();
  const { value, calls } = dependencies();

  assert.equal(await processNextTranscriptionJob(value, { signal: controller.signal }), false);
  assert.deepEqual(calls, []);
});

test("stale worker output is discarded when its lease has been replaced", async () => {
  const { value, calls } = dependencies({ async completeJob() { calls.push("complete"); return false; } });
  const events: string[] = [];
  value.log = (event) => events.push(event);

  await processNextTranscriptionJob(value, { heartbeatIntervalMs: 0 });
  assert.deepEqual(calls, ["claim", "transcribe", "complete"]);
  assert.deepEqual(events, ["transcription_result_discarded"]);
});

test("a lost lease aborts the request and marks that attempt stale", async () => {
  const { value, calls } = dependencies({
    async renewLease() { return false; },
    async transcribe(_claimedJob, signal) {
      calls.push("transcribe");
      return new Promise<string>((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      });
    },
    async failJob() { calls.push("fail"); return "stale"; },
  });

  await processNextTranscriptionJob(value, { heartbeatIntervalMs: 5 });
  assert.deepEqual(calls, ["claim", "transcribe", "fail"]);
});

test("Qwen request posts original audio bytes with the original MIME and bearer token", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const bytes = new Uint8Array([1, 2, 3]);
  const result = await requestQwenTranscription({
    url: DEFAULT_QWEN_ASR_URL,
    serviceToken: "qwen-service-secret",
    mimeType: "audio/webm",
    audio: bytes.buffer,
  }, async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(JSON.stringify({ text: "Transkrip asli", model: "Qwen3-ASR-0.6B" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  assert.deepEqual(result, { text: "Transkrip asli", model: "Qwen3-ASR-0.6B", segments: null });
  assert.equal(requestUrl, DEFAULT_QWEN_ASR_URL);
  assert.equal(requestInit?.method, "POST");
  assert.deepEqual(requestInit?.headers, {
    authorization: "Bearer qwen-service-secret",
    "content-type": "audio/webm",
  });
  assert.equal(requestInit?.cache, "no-store");
  assert.ok(requestInit?.body instanceof ArrayBuffer);
  assert.deepEqual([...new Uint8Array(requestInit.body as ArrayBuffer)], [...bytes]);
});

test("Qwen errors and invalid service URLs remain safe and do not fall back", async () => {
  let called = false;
  assert.throws(() => normalizeQwenAsrUrl("https://asr.example.com/transcribe"), QwenTranscriptionError);
  await assert.rejects(
    requestQwenTranscription({
      url: DEFAULT_QWEN_ASR_URL,
      serviceToken: "qwen-service-secret",
      mimeType: "audio/mpeg",
      audio: new Uint8Array([1]).buffer,
    }, async () => {
      called = true;
      return new Response("private model diagnostic", { status: 503 });
    }),
    (error: unknown) => {
      assert.ok(error instanceof QwenTranscriptionError);
      assert.doesNotMatch(error.message, /private model diagnostic|secret/);
      return true;
    },
  );
  assert.equal(called, true);

  await assert.rejects(requestQwenTranscription({
    url: DEFAULT_QWEN_ASR_URL,
    serviceToken: "qwen-service-secret",
    mimeType: "audio/mpeg",
    audio: new Uint8Array([1]).buffer,
  }, async () => new Response(JSON.stringify({ text: "Transkrip tanpa model" }), { status: 200 })), QwenTranscriptionError);
});

test("worker entrypoint uses Qwen ASR and Ollama summary with no OpenAI dependency", () => {
  const source = readFileSync("scripts/worker.ts", "utf8");
  assert.match(source, /QWEN_ASR_SERVICE_TOKEN/);
  assert.match(source, /OLLAMA_NOTES_MODEL/);
  assert.match(source, /createWorkerDependencies\(supabase, qwenAsrUrl, qwenAsrServiceToken\)/);
  assert.match(source, /createSummaryWorkerDependencies\(supabase, ollamaUrl, ollamaNotesModel\)/);
  assert.doesNotMatch(source, /OPENAI_API_KEY|api\.openai\.com/);
  assert.equal(existsSync("src/lib/worker/openai-transcription.ts"), false);
  assert.equal(existsSync("src/lib/worker/openai-summary.ts"), false);
});

function fakeSupabase(row: Record<string, unknown>, downloadedBlob?: Blob) {
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const storageCalls: Array<{ bucket: string; path: string }> = [];
  const client = {
    async rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      if (name === "claim_transcription_job") return { data: [row], error: null };
      if (name === "complete_transcription_job") return { data: true, error: null };
      if (name === "fail_transcription_job") return { data: "retry", error: null };
      if (name === "claim_summarization_job") return { data: [row], error: null };
      if (name === "complete_summarization_job") return { data: true, error: null };
      if (name === "fail_summarization_job") return { data: "retry", error: null };
      if (name === "release_processing_job") return { data: true, error: null };
      throw new Error(`unexpected_rpc:${name}`);
    },
    storage: {
      from(bucket: string) {
        return {
          async download(path: string) {
            storageCalls.push({ bucket, path });
            return { data: downloadedBlob ?? new Blob([new Uint8Array([1, 2, 3])], { type: "audio/mpeg" }), error: null };
          },
          async remove() { return { error: null }; },
        };
      },
    },
  } as unknown as SupabaseWorkerClient;
  return { client, rpcCalls, storageCalls };
}

const claimedRow = {
  job_id: "job-1",
  meeting_id: "meeting-1",
  owner_id: "owner-1",
  audio_path: "owner-1/meeting-1/audio",
  audio_mime: "audio/mpeg",
  audio_size: 3,
  attempts: 1,
  lease_token: "lease-1",
};

test("worker uses owner-scoped Storage audio and completes transcription to enqueue summary", async () => {
  const { client, rpcCalls, storageCalls } = fakeSupabase(claimedRow);
  const events: string[] = [];
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const worker = createWorkerDependencies(
    client,
    DEFAULT_QWEN_ASR_URL,
    "qwen-service-secret",
    async (input, init) => {
      requestUrl = String(input);
      requestInit = init;
      return new Response(JSON.stringify({ text: "Transkrip Qwen", model: "Qwen3-ASR-0.6B" }), { status: 200 });
    },
    (event) => events.push(event),
  );

  assert.equal(await processNextTranscriptionJob(worker, { heartbeatIntervalMs: 0 }), true);
  assert.deepEqual(storageCalls, [{ bucket: "meeting-audio", path: "owner-1/meeting-1/audio" }]);
  assert.equal(requestUrl, DEFAULT_QWEN_ASR_URL);
  assert.equal(requestInit?.headers && (requestInit.headers as Record<string, string>).authorization, "Bearer qwen-service-secret");
  assert.equal(requestInit?.headers && (requestInit.headers as Record<string, string>)["content-type"], "audio/mpeg");
  assert.deepEqual([...new Uint8Array(requestInit?.body as ArrayBuffer)], [1, 2, 3]);
  assert.deepEqual(rpcCalls.map(({ name }) => name), ["claim_transcription_job", "complete_transcription_job"]);
  assert.deepEqual(rpcCalls[1].args, {
    p_job_id: "job-1",
    p_lease_token: "lease-1",
    p_raw_transcript: "Transkrip Qwen",
    p_raw_speaker_segments: null,
  });
  assert.deepEqual(events, ["transcription_completed"]);
});

test("worker rejects a noncanonical owner path before network access and safely retries", async () => {
  const { client, rpcCalls, storageCalls } = fakeSupabase({ ...claimedRow, audio_path: "other-owner/meeting-1/audio" });
  const events: string[] = [];
  let fetchCount = 0;
  const worker = createWorkerDependencies(
    client,
    DEFAULT_QWEN_ASR_URL,
    "qwen-service-secret",
    async () => {
      fetchCount += 1;
      return new Response(JSON.stringify({ text: "should not run", model: "Qwen" }), { status: 200 });
    },
    (event, _jobId, result) => events.push(`${event}:${result ?? ""}`),
  );

  await processNextTranscriptionJob(worker, { heartbeatIntervalMs: 0 });
  assert.deepEqual(storageCalls, []);
  assert.equal(fetchCount, 0);
  assert.deepEqual(rpcCalls.map(({ name }) => name), ["claim_transcription_job", "fail_transcription_job"]);
  assert.deepEqual(events, ["transcription_attempt_finished:retry"]);
});

test("Qwen transport failure uses the retry RPC without exposing response details", async () => {
  const { client, rpcCalls } = fakeSupabase(claimedRow);
  const events: string[] = [];
  const worker = createWorkerDependencies(
    client,
    DEFAULT_QWEN_ASR_URL,
    "qwen-service-secret",
    async () => new Response("private Qwen diagnostic", { status: 503 }),
    (event, _jobId, result) => events.push(`${event}:${result ?? ""}`),
  );

  await processNextTranscriptionJob(worker, { heartbeatIntervalMs: 0 });
  assert.deepEqual(rpcCalls.map(({ name }) => name), ["claim_transcription_job", "fail_transcription_job"]);
  assert.deepEqual(events, ["transcription_attempt_finished:retry"]);
  assert.doesNotMatch(JSON.stringify(events), /private Qwen diagnostic|service-secret/);
});

test("worker rejects audio above 100 MB and records a safe retry state", async () => {
  const { client, rpcCalls, storageCalls } = fakeSupabase({ ...claimedRow, audio_size: MAX_AUDIO_BYTES + 1 });
  const worker = createWorkerDependencies(client, DEFAULT_QWEN_ASR_URL, "qwen-service-secret", async () => {
    throw new Error("network request must not run");
  }, () => {});

  await processNextTranscriptionJob(worker, { heartbeatIntervalMs: 0 });
  assert.deepEqual(storageCalls, []);
  assert.deepEqual(rpcCalls.map(({ name }) => name), ["claim_transcription_job", "fail_transcription_job"]);
});

test("worker chunks audio above 25 MB sequentially and merges transcripts with speaker offsets", async () => {
  const largeSize = 26 * 1024 * 1024;
  const fakeLargeBlob = {
    size: largeSize,
    async arrayBuffer() {
      return new ArrayBuffer(16);
    },
  } as unknown as Blob;
  const { client, rpcCalls } = fakeSupabase({ ...claimedRow, audio_size: largeSize }, fakeLargeBlob);

  let chunkCallCount = 0;
  const worker = createWorkerDependencies(
    client,
    DEFAULT_QWEN_ASR_URL,
    "qwen-service-secret",
    async (_input, init) => {
      chunkCallCount += 1;
      assert.equal(new Headers(init?.headers).get("content-type"), "audio/wav");
      if (chunkCallCount === 1) {
        return new Response(JSON.stringify({
          text: "Segmen pertama rapat.",
          model: "Qwen/Qwen3-ASR-0.6B",
          segments: [{ speaker: "Pembicara 1", text: "Segmen pertama rapat.", start_sec: 0, end_sec: 4 }],
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({
        text: "Segmen kedua rapat.",
        model: "Qwen/Qwen3-ASR-0.6B",
        segments: [{ speaker: "Pembicara 2", text: "Segmen kedua rapat.", start_sec: 2, end_sec: 5 }],
      }), { status: 200, headers: { "content-type": "application/json" } });
    },
    () => {},
    async () => [
      { index: 0, startSeconds: 0, durationSeconds: 300, mimeType: "audio/wav", audio: new ArrayBuffer(8) },
      { index: 1, startSeconds: 295, durationSeconds: 120, mimeType: "audio/wav", audio: new ArrayBuffer(8) },
    ],
  );

  await processNextTranscriptionJob(worker, { heartbeatIntervalMs: 0 });
  assert.equal(chunkCallCount, 2);
  const completeCall = rpcCalls.find(({ name }) => name === "complete_transcription_job");
  assert.ok(completeCall);
  assert.equal(completeCall.args.p_raw_transcript, "Segmen pertama rapat.\nSegmen kedua rapat.");
  assert.deepEqual(completeCall.args.p_raw_speaker_segments, [
    { speaker: "Pembicara 1", text: "Segmen pertama rapat.", start_sec: 0, end_sec: 4 },
    { speaker: "Pembicara 2", text: "Segmen kedua rapat.", start_sec: 297, end_sec: 300 },
  ]);
});

test("Ollama summary enforces loopback URL, structured JSON, and verbatim evidence", async () => {
  assert.throws(() => normalizeOllamaUrl("https://api.openai.com/v1/responses"), SummaryProviderError);
  assert.throws(() => normalizeOllamaUrl("http://127.0.0.1:11434/api/generate"), SummaryProviderError);

  const transcript = "Rapat menyepakati rilis versi pertama. Andi akan menyiapkan dokumen besok.";
  let requestUrl = "";
  const draft = await requestOllamaMeetingNotes({
    url: DEFAULT_OLLAMA_URL,
    model: DEFAULT_OLLAMA_NOTES_MODEL,
    transcript,
  }, async (input) => {
    requestUrl = String(input);
    return new Response(JSON.stringify({
      message: {
        content: JSON.stringify({
          summary: "Tim menyepakati rilis versi pertama dan penyiapan dokumen.",
          decisions: [{ decision: "Rilis versi pertama disepakati", evidence_text: "Rapat menyepakati rilis versi pertama." }],
          action_items: [{
            task: "Menyiapkan dokumen",
            owner: "Andi",
            due_date: "besok",
            evidence_text: "Andi akan menyiapkan dokumen besok.",
          }],
        }),
      },
    }), { status: 200, headers: { "content-type": "application/json" } });
  });

  assert.equal(requestUrl, DEFAULT_OLLAMA_URL);
  assert.equal(draft.decisions.length, 1);
  assert.equal(draft.action_items[0]?.owner, "Andi");

  const filtered = await requestOllamaMeetingNotes({
    url: DEFAULT_OLLAMA_URL,
    model: DEFAULT_OLLAMA_NOTES_MODEL,
    transcript,
  }, async () => new Response(JSON.stringify({
    message: {
      content: JSON.stringify({
        summary: "Ringkasan",
        decisions: [{ decision: "Keputusan palsu", evidence_text: "Tidak ada di transkrip" }],
        action_items: [{
          task: "Menyiapkan dokumen",
          owner: "Nama Palsu",
          due_date: "besok",
          evidence_text: "Andi akan menyiapkan dokumen besok.",
        }],
      }),
    },
  }), { status: 200 }));
  assert.deepEqual(filtered.decisions, []);
  assert.equal(filtered.action_items.length, 1);
  assert.equal(filtered.action_items[0]?.owner, "");
  assert.equal(filtered.action_items[0]?.due_date, "besok");

  await assert.rejects(
    requestOllamaMeetingNotes({
      url: DEFAULT_OLLAMA_URL,
      model: DEFAULT_OLLAMA_NOTES_MODEL,
      transcript,
    }, async () => new Response("ollama error", { status: 503 })),
    SummaryProviderError,
  );
});

test("summary worker claims, summarizes via local Ollama, and persists validated notes", async () => {
  const transcript = "Kita sepakat memakai layanan lokal untuk notulen.";
  const { client, rpcCalls } = fakeSupabase({
    job_id: "summary-job-1",
    meeting_id: "meeting-1",
    owner_id: "owner-1",
    raw_transcript: transcript,
    attempts: 1,
    lease_token: "lease-2",
  });
  const events: string[] = [];
  const worker = createSummaryWorkerDependencies(
    client,
    DEFAULT_OLLAMA_URL,
    DEFAULT_OLLAMA_NOTES_MODEL,
    async () => new Response(JSON.stringify({
      message: {
        content: JSON.stringify({
          summary: "Tim sepakat memakai layanan lokal untuk notulen.",
          decisions: [{ decision: "Pakai layanan lokal", evidence_text: "Kita sepakat memakai layanan lokal untuk notulen." }],
          action_items: [],
        }),
      },
    }), { status: 200 }),
    (event) => events.push(event),
  );

  assert.equal(await processNextSummaryJob(worker, { heartbeatIntervalMs: 0 }), true);
  assert.deepEqual(rpcCalls.map(({ name }) => name), ["claim_summarization_job", "complete_summarization_job"]);
  assert.deepEqual(events, ["summary_completed"]);
});
