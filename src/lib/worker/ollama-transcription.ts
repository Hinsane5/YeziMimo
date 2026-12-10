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

const ASR_PROMPT = [
  "Transkripsikan rekaman audio ini secara verbatim dalam Bahasa Indonesia.",
  "Jangan meringkas, menerjemahkan, atau menyisipkan kata atau istilah medis yang tidak diucapkan.",
  "Kembalikan hanya teks transkrip mentah tanpa komentar tambahan.",
].join(" ");

function toOpenAiCompletionsUrl(ollamaChatUrl: string): string {
  const normalized = normalizeOllamaUrl(ollamaChatUrl);
  return normalized.replace(/\/api\/chat$/, "/v1/chat/completions");
}

function inferAudioFormat(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes("mpeg") || lower.includes("mp3")) return "mp3";
  if (lower.includes("mp4") || lower.includes("m4a")) return "mp4";
  if (lower.includes("webm")) return "webm";
  return "wav";
}

export async function requestOllamaTranscription(
  input: OllamaTranscriptionInput,
  fetcher: typeof fetch = fetch,
): Promise<QwenTranscriptionResult> {
  if (!input.model.trim() || input.audio.byteLength === 0) {
    throw new OllamaTranscriptionError();
  }

  let endpointUrl: string;
  try {
    endpointUrl = toOpenAiCompletionsUrl(input.url);
  } catch {
    throw new OllamaTranscriptionError();
  }

  const audioBase64 = Buffer.from(input.audio).toString("base64");
  const model = input.model.trim();
  const format = inferAudioFormat(input.mimeType);

  let response: Response;
  try {
    response = await fetcher(endpointUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        max_tokens: 1024,
        reasoning_effort: "none",
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: ASR_PROMPT },
              {
                type: "input_audio",
                input_audio: {
                  data: audioBase64,
                  format,
                },
              },
            ],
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
      "choices" in payload &&
      Array.isArray(payload.choices) &&
      payload.choices.length > 0
    ) {
      const first = payload.choices[0] as { message?: { content?: unknown } };
      if (typeof first?.message?.content === "string" && first.message.content.trim()) {
        return {
          text: first.message.content.trim(),
          model,
          segments: null,
        };
      }
    }
  } catch {
    throw new OllamaTranscriptionError();
  }

  throw new OllamaTranscriptionError();
}
