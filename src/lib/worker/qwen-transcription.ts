import { parseSpeakerSegments, type SpeakerSegment } from "../meetings/speaker-segments";

export const DEFAULT_QWEN_ASR_URL = "http://127.0.0.1:8765/transcribe";

export type QwenTranscriptionInput = {
  url: string;
  serviceToken: string;
  mimeType: string;
  audio: ArrayBuffer;
  signal?: AbortSignal;
};

export type QwenTranscriptionResult = {
  text: string;
  model: string;
  segments: SpeakerSegment[] | null;
};

export class QwenTranscriptionError extends Error {
  constructor() {
    super("qwen_asr_failed");
    this.name = "QwenTranscriptionError";
  }
}

export function normalizeQwenAsrUrl(value: string): string {
  try {
    const url = new URL(value);
    const localHosts = new Set(["127.0.0.1", "localhost", "[::1]", "::1"]);
    if (
      url.protocol !== "http:" || !localHosts.has(url.hostname) ||
      url.pathname !== "/transcribe" || url.username || url.password || url.search || url.hash
    ) {
      throw new QwenTranscriptionError();
    }
    return url.toString();
  } catch {
    throw new QwenTranscriptionError();
  }
}

export async function requestQwenTranscription(
  input: QwenTranscriptionInput,
  fetcher: typeof fetch = fetch,
): Promise<QwenTranscriptionResult> {
  let response: Response;
  try {
    response = await fetcher(normalizeQwenAsrUrl(input.url), {
      method: "POST",
      headers: {
        authorization: `Bearer ${input.serviceToken}`,
        "content-type": input.mimeType,
      },
      body: input.audio,
      signal: input.signal,
      cache: "no-store",
    });
  } catch {
    throw new QwenTranscriptionError();
  }

  if (!response.ok) throw new QwenTranscriptionError();

  try {
    const payload: unknown = await response.json();
    if (
      typeof payload === "object" && payload !== null &&
      "text" in payload && typeof payload.text === "string" && payload.text.trim() &&
      "model" in payload && typeof payload.model === "string" && payload.model.trim()
    ) {
      const segments = "segments" in payload ? parseSpeakerSegments(payload.segments) : null;
      return { text: payload.text, model: payload.model, segments };
    }
  } catch {
    throw new QwenTranscriptionError();
  }

  throw new QwenTranscriptionError();
}
