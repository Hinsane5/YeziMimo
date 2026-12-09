import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  DEFAULT_OLLAMA_ASR_MODEL,
  OllamaTranscriptionError,
  requestOllamaTranscription,
} from "../src/lib/worker/ollama-transcription";

describe("requestOllamaTranscription", () => {
  it("sends base64 audio to loopback Ollama /api/chat using medgemma2", async () => {
    let capturedUrl = "";
    let capturedModel: unknown = null;

    const fakeFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
      capturedModel = body.model;
      return new Response(
        JSON.stringify({ message: { content: "  selamat pagi rapat dimulai  " } }),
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

    assert.equal(capturedUrl, "http://127.0.0.1:11434/api/chat");
    assert.equal(capturedModel, "medgemma2");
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
