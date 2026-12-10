import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_OLLAMA_ASR_MODEL,
  OllamaTranscriptionError,
  requestOllamaTranscription,
} from "../src/lib/worker/ollama-transcription";
import {
  createOllamaWorkerDependencies,
  type SupabaseWorkerClient,
} from "../src/lib/worker/worker-runtime";

describe("requestOllamaTranscription", () => {
  it("sends input_audio to loopback Ollama /v1/chat/completions with reasoning_effort none", async () => {
    let capturedUrl = "";
    let capturedModel: unknown = null;
    let capturedReasoning: unknown = null;

    const fakeFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      capturedModel = body.model;
      capturedReasoning = body.reasoning_effort;
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: "  selamat pagi rapat dimulai  " } }],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const audio = new Uint8Array([82, 73, 70, 70]).buffer;
    const result = await requestOllamaTranscription(
      {
        url: "http://127.0.0.1:11434/api/chat",
        model: DEFAULT_OLLAMA_ASR_MODEL,
        mimeType: "audio/wav",
        audio,
      },
      fakeFetch,
    );

    assert.equal(capturedUrl, "http://127.0.0.1:11434/v1/chat/completions");
    assert.equal(capturedModel, "medgemma2");
    assert.equal(capturedReasoning, "none");
    assert.equal(result.text, "selamat pagi rapat dimulai");
    assert.equal(result.model, "medgemma2");
    assert.equal(result.segments, null);
  });

  it("rejects non-loopback Ollama URLs without calling fetch", async () => {
    let called = false;
    const fakeFetch: typeof fetch = async () => {
      called = true;
      return new Response("{}", { status: 200 });
    };

    await assert.rejects(
      () =>
        requestOllamaTranscription(
          {
            url: "https://example.com/api/chat",
            model: "medgemma2",
            mimeType: "audio/wav",
            audio: new Uint8Array([1, 2, 3]).buffer,
          },
          fakeFetch,
        ),
      OllamaTranscriptionError,
    );
    assert.equal(called, false);
  });
});

describe("createOllamaWorkerDependencies", () => {
  it("downloads owner-scoped audio and transcribes via loopback Ollama medgemma2", async () => {
    const audioBytes = new Uint8Array([82, 73, 70, 70, 1, 2, 3, 4]);
    const fakeSupabase: SupabaseWorkerClient = {
      async rpc() {
        return { data: true, error: null };
      },
      storage: {
        from() {
          return {
            async download(path: string) {
              assert.equal(path, "owner-1/meeting-1/audio");
              return { data: new Blob([audioBytes]), error: null };
            },
            async remove() {
              return { error: null };
            },
          };
        },
      },
    };

    const fakeFetch: typeof fetch = async (input) => {
      assert.equal(String(input), "http://127.0.0.1:11434/v1/chat/completions");
      return new Response(
        JSON.stringify({ choices: [{ message: { content: "hasil transkrip medgemma2" } }] }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const deps = createOllamaWorkerDependencies(
      fakeSupabase,
      "http://127.0.0.1:11434/api/chat",
      "medgemma2",
      fakeFetch,
    );

    const result = await deps.transcribe(
      {
        jobId: "job-1",
        meetingId: "meeting-1",
        ownerId: "owner-1",
        audioPath: "owner-1/meeting-1/audio",
        audioMime: "audio/wav",
        audioSize: audioBytes.byteLength,
        attempts: 1,
        leaseToken: "lease-1",
      },
      new AbortController().signal,
    );

    assert.deepEqual(result, {
      text: "hasil transkrip medgemma2",
      speakerSegments: null,
    });
  });
});
