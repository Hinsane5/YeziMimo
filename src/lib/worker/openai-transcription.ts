export type AudioTranscriptionInput = {
  apiKey: string;
  model: string;
  mimeType: string;
  audio: ArrayBuffer;
  signal?: AbortSignal;
};

const AUDIO_EXTENSIONS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/webm": "webm",
};

export class TranscriptionProviderError extends Error {
  constructor() {
    super("transcription_provider_failed");
    this.name = "TranscriptionProviderError";
  }
}

export async function requestTranscription(
  input: AudioTranscriptionInput,
  fetcher: typeof fetch = fetch,
): Promise<string> {
  const extension = AUDIO_EXTENSIONS[input.mimeType];
  if (!extension) throw new TranscriptionProviderError();

  const form = new FormData();
  const audioBytes = new Uint8Array(input.audio.slice(0));
  form.append("file", new Blob([audioBytes.buffer], { type: input.mimeType }), `meeting-audio.${extension}`);
  form.append("model", input.model);
  form.append("response_format", "json");

  let response: Response;
  try {
    response = await fetcher("https://api.openai.com/v1/audio/transcriptions", {
      method: "POST",
      headers: { authorization: `Bearer ${input.apiKey}` },
      body: form,
      signal: input.signal,
    });
  } catch {
    throw new TranscriptionProviderError();
  }

  if (!response.ok) throw new TranscriptionProviderError();

  try {
    const payload: unknown = await response.json();
    if (
      typeof payload === "object" && payload !== null &&
      "text" in payload && typeof payload.text === "string" && payload.text.trim()
    ) {
      return payload.text;
    }
  } catch {
    throw new TranscriptionProviderError();
  }

  throw new TranscriptionProviderError();
}
