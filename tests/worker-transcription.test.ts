import assert from "node:assert/strict";
import { test } from "node:test";
import { requestTranscription, TranscriptionProviderError } from "../src/lib/worker/openai-transcription";
import { processNextSummaryJob, processNextTranscriptionJob, type SummaryJob, type SummaryWorkerDependencies, type TranscriptionJob, type WorkerDependencies } from "../src/lib/worker/transcription";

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
const summaryJob: SummaryJob = {
  jobId: "summary-job-1",
  meetingId: "meeting-1",
  ownerId: "owner-1",
  transcript: "Kita rapat hari ini.",
  attempts: 1,
  leaseToken: "summary-lease-1",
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

test("worker commits a transcript once and does not create work when the queue is empty", async () => {
  const { value, calls } = dependencies();
  assert.equal(await processNextTranscriptionJob(value, { heartbeatIntervalMs: 0 }), true);
  assert.deepEqual(calls, ["claim", "transcribe", "complete:Kita rapat hari ini."]);

  const empty = dependencies();
  empty.value.claimJob = async () => { empty.calls.push("claim"); return null; };
  assert.equal(await processNextTranscriptionJob(empty.value, { heartbeatIntervalMs: 0 }), false);
  assert.deepEqual(empty.calls, ["claim"]);
});

test("transcription failures use the safe failure transition and keep audio untouched", async () => {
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
    async transcribe(_job, signal) {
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

test("a lost lease aborts transcription and marks that attempt stale", async () => {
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

test("summary worker stores a draft under its lease and does not log private data", async () => {
  const calls: string[] = [];
  const events: string[] = [];
  const dependencies: SummaryWorkerDependencies = {
    async claimJob() { calls.push("claim"); return summaryJob; },
    async renewLease() { calls.push("renew"); return true; },
    async summarize(claimed, signal) {
      calls.push(`summarize:${claimed.transcript}:${signal.aborted}`);
      return { summary: "Draf privat", decisions: [], action_items: [] };
    },
    async completeJob(_claimed, notes) { calls.push(`complete:${JSON.stringify(notes)}`); return true; },
    async releaseJob() { calls.push("release"); return true; },
    async failJob() { calls.push("fail"); return "retry"; },
    log(event) { events.push(event); },
  };

  assert.equal(await processNextSummaryJob(dependencies, { heartbeatIntervalMs: 0 }), true);
  assert.deepEqual(calls, [
    "claim",
    "summarize:Kita rapat hari ini.:false",
    'complete:{"summary":"Draf privat","decisions":[],"action_items":[]}',
  ]);
  assert.deepEqual(events, ["summary_completed"]);
  assert.doesNotMatch(JSON.stringify(events), /Draf privat|Kita rapat/);
});

test("summary worker aborts generation and marks the attempt stale after losing its lease", async () => {
  const calls: string[] = [];
  const events: string[] = [];
  const dependencies: SummaryWorkerDependencies = {
    async claimJob() { calls.push("claim"); return summaryJob; },
    async renewLease() { calls.push("renew"); return false; },
    async summarize(_claimed, signal) {
      calls.push("summarize");
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")), { once: true });
      });
    },
    async completeJob() { calls.push("complete"); return true; },
    async releaseJob() { calls.push("release"); return true; },
    async failJob() { calls.push("fail"); return "stale"; },
    log(event, _jobId, result) { events.push(`${event}:${result ?? ""}`); },
  };

  await processNextSummaryJob(dependencies, { heartbeatIntervalMs: 5 });
  assert.deepEqual(calls, ["claim", "summarize", "renew", "fail"]);
  assert.deepEqual(events, ["summary_attempt_finished:stale"]);
});

test("graceful shutdown releases a summary without consuming a retry", async () => {
  const controller = new AbortController();
  const calls: string[] = [];
  const events: string[] = [];
  const dependencies: SummaryWorkerDependencies = {
    async claimJob() { calls.push("claim"); return summaryJob; },
    async renewLease() { calls.push("renew"); return true; },
    async summarize(_claimed, signal) {
      calls.push("summarize");
      controller.abort();
      return new Promise((_resolve, reject) => {
        const abort = () => reject(new Error("aborted"));
        if (signal.aborted) abort();
        else signal.addEventListener("abort", abort, { once: true });
      });
    },
    async completeJob() { calls.push("complete"); return true; },
    async releaseJob() { calls.push("release"); return true; },
    async failJob() { calls.push("fail"); return "retry"; },
    log(event) { events.push(event); },
  };

  await processNextSummaryJob(dependencies, { signal: controller.signal, heartbeatIntervalMs: 0 });
  assert.deepEqual(calls, ["claim", "summarize", "release"]);
  assert.deepEqual(events, ["summary_shutdown_released"]);
});

test("summary worker discards a draft when its lease was replaced before commit", async () => {
  const calls: string[] = [];
  const events: string[] = [];
  const dependencies: SummaryWorkerDependencies = {
    async claimJob() { return summaryJob; },
    async renewLease() { return true; },
    async summarize() { calls.push("summarize"); return { summary: "draf" }; },
    async completeJob() { calls.push("complete"); return false; },
    async releaseJob() { calls.push("release"); return true; },
    async failJob() { calls.push("fail"); return "retry"; },
    log(event) { events.push(event); },
  };

  await processNextSummaryJob(dependencies, { heartbeatIntervalMs: 0 });
  assert.deepEqual(calls, ["summarize", "complete"]);
  assert.deepEqual(events, ["summary_result_discarded"]);
});

test("summary failure marks a safe retry state without altering the transcript", async () => {
  const calls: string[] = [];
  const events: string[] = [];
  const dependencies: SummaryWorkerDependencies = {
    async claimJob() { return summaryJob; },
    async renewLease() { return true; },
    async summarize() { calls.push("summarize"); throw new Error("private provider response"); },
    async completeJob() { calls.push("complete"); return true; },
    async releaseJob() { calls.push("release"); return true; },
    async failJob(claimed) { calls.push(`fail:${claimed.transcript}`); return "failed"; },
    log(event, _jobId, result) { events.push(`${event}:${result ?? ""}`); },
  };

  await processNextSummaryJob(dependencies, { heartbeatIntervalMs: 0 });
  assert.deepEqual(calls, ["summarize", "fail:Kita rapat hari ini."]);
  assert.deepEqual(events, ["summary_attempt_finished:failed"]);
  assert.doesNotMatch(JSON.stringify(events), /private provider response|Kita rapat/);
});

test("OpenAI request sends audio as multipart and accepts only a transcript string", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const transcript = await requestTranscription({
    apiKey: "secret-key",
    model: "gpt-transcribe",
    mimeType: "audio/mpeg",
    audio: new Uint8Array([1, 2, 3]).buffer,
  }, async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(JSON.stringify({ text: "Transkrip asli" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  assert.equal(transcript, "Transkrip asli");
  assert.equal(requestUrl, "https://api.openai.com/v1/audio/transcriptions");
  assert.equal(requestInit?.method, "POST");
  assert.deepEqual(requestInit?.headers, { authorization: "Bearer secret-key" });
  assert.ok(requestInit?.body instanceof FormData);
  const form = requestInit?.body as FormData;
  assert.equal(form.get("model"), "gpt-transcribe");
  assert.equal(form.get("response_format"), "json");
  const file = form.get("file");
  assert.ok(file instanceof Blob);
  assert.equal(file.type, "audio/mpeg");
  assert.equal(file.size, 3);
});

test("OpenAI errors do not expose provider response details", async () => {
  await assert.rejects(
    requestTranscription({
      apiKey: "secret-key",
      model: "gpt-transcribe",
      mimeType: "audio/mpeg",
      audio: new ArrayBuffer(3),
    }, async () => new Response("secret provider diagnostic", { status: 500 })),
    (error: unknown) => {
      assert.ok(error instanceof TranscriptionProviderError);
      assert.doesNotMatch(error.message, /secret provider diagnostic/);
      return true;
    },
  );
});
