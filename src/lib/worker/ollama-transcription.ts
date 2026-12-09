import { normalizeOllamaUrl } from "./ollama-summary";
import type { QwenTranscriptionResult } from "./qwen-transcription";

export const DEFAULT_OLLAMA_ASR_MODEL = "medgemma2";
export const MEDGEMMA2_MAX_CLIP_SECONDS = 30;

export type OllamaTranscriptionInput = {
  url: string;
  model: string;
  mimeType: string;
  audio: ArrayBuffer;
  signal?: AbortSignal;
};

export class OllamaTranscriptionError extends Error {
  constructor() {
    super("ollama_asr_failed");
    this.name = "OllamaTranscriptionError";
  }
}

const ASR_SYSTEM_INSTRUCTIONS = [
  "Transkripsikan rekaman audio berikut secara verbatim dalam Bahasa Indonesia.",
  "Jangan meringkas, menerjemahkan, atau menyisipkan kata atau istilah medis yang tidak diucapkan.",
  "Kembalikan hanya teks transkrip mentah tanpa komentar tambahan.",
].join(" ");

export async function requestOllamaTranscription(
  input: OllamaTranscriptionInput,
  fetcher: typeof fetch = fetch,
): Promise<QwenTranscriptionResult> {
  if (!input.model.trim() || input.audio.byteLength === 0) {
    throw new OllamaTranscriptionError();
  }

  let normalizedUrl: string;
  try {
    normalizedUrl = normalizeOllamaUrl(input.url);
  } catch {
    throw new OllamaTranscriptionError();
  }

  const audioBase64 = Buffer.from(input.audio).toString("base64");
  const model = input.model.trim();

  let response: Response;
  try {
    response = await fetcher(normalizedUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        stream: false,
        options: { temperature: 0 },
        messages: [
          { role: "system", content: ASR_SYSTEM_INSTRUCTIONS },
          {
            role: "user",
            content: "Transkripsikan audio ini.",
            audio: [audioBase64],
          },
        ],
      }),
      signal: input.signal,
      cache: "no-store",
    });
  } catch {
    throw new OllamaTranscriptionError();
  }

  if (!response.ok) {
    throw new OllamaTranscriptionError();
  }

  try {
    const payload: unknown = await response.json();
    if (
      typeof payload === "object" &&
      payload !== null &&
      "message" in payload &&
      typeof payload.message === "object" &&
      payload.message !== null &&
      "content" in payload.message &&
      typeof payload.message.content === "string" &&
      payload.message.content.trim()
    ) {
      return {
        text: payload.message.content.trim(),
        model,
        segments: null,
      };
    }
  } catch {
    throw new OllamaTranscriptionError();
  }

  throw new OllamaTranscriptionError();
}
