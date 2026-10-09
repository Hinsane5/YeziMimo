export const MAX_AUDIO_FILE_SIZE = 25 * 1024 * 1024;

export const RECORDER_MIME_CANDIDATES = [
  "audio/webm;codecs=opus",
  "audio/webm",
  "audio/mp4;codecs=mp4a.40.2",
  "audio/mp4",
] as const;

const EXTENSION_MIME_TYPES: Record<string, readonly string[]> = {
  mp3: ["audio/mpeg", "audio/mp3", "audio/x-mpeg"],
  m4a: ["audio/mp4", "audio/x-m4a"],
  wav: ["audio/wav", "audio/x-wav", "audio/wave", "audio/vnd.wave"],
  webm: ["audio/webm"],
};

const MIME_EXTENSIONS: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp3": "mp3",
  "audio/x-mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/x-m4a": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/wave": "wav",
  "audio/vnd.wave": "wav",
  "audio/webm": "webm",
};

export type AudioFileMetadata = {
  name: string;
  size: number;
  type: string;
};

export type AudioFileValidation =
  | { ok: true; extension: string }
  | { ok: false; message: string };

export type AudioUploadMetadata = {
  extension: string;
  contentType: string;
};

const AUDIO_CONTENT_TYPES: Record<string, string> = {
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  wav: "audio/wav",
  webm: "audio/webm",
};

export function getSupportedRecorderMimeType(
  isTypeSupported: (mimeType: string) => boolean,
) {
  return RECORDER_MIME_CANDIDATES.find(isTypeSupported) ?? null;
}

export function getMicrophoneErrorMessage(error: unknown) {
  const name =
    error && typeof error === "object" && "name" in error
      ? String(error.name)
      : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError" || name === "SecurityError") {
    return "Izin mikrofon ditolak. Izinkan akses mikrofon di browser, lalu coba lagi.";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "Mikrofon tidak ditemukan. Sambungkan mikrofon atau pilih file audio.";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "Mikrofon sedang digunakan aplikasi lain atau tidak dapat dibuka.";
  }
  return "Mikrofon tidak dapat dibuka. Periksa izin browser dan coba lagi.";
}

export function validateAudioFile(file: AudioFileMetadata): AudioFileValidation {
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return { ok: false, message: "File audio kosong atau ukurannya tidak valid." };
  }

  if (file.size > MAX_AUDIO_FILE_SIZE) {
    return { ok: false, message: "Ukuran audio melebihi batas 25 MB." };
  }

  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const mimeType = file.type.split(";")[0]?.trim().toLowerCase() ?? "";
  const extensionTypes = EXTENSION_MIME_TYPES[extension];
  const mimeExtension = MIME_EXTENSIONS[mimeType];
  const isGenericMimeType = mimeType === "" || mimeType === "application/octet-stream";

  if (extensionTypes) {
    if (!isGenericMimeType && !extensionTypes.includes(mimeType)) {
      return { ok: false, message: "Format file dan jenis audio tidak cocok. Pilih MP3, M4A, WAV, atau WebM." };
    }
    return { ok: true, extension };
  }

  if (mimeExtension) {
    return { ok: true, extension: mimeExtension };
  }

  return { ok: false, message: "Format tidak didukung. Pilih file MP3, M4A, WAV, atau WebM." };
}

export function validateAudioUploadMetadata(file: AudioFileMetadata): AudioUploadMetadata | null {
  const validation = validateAudioFile(file);
  if (!validation.ok) return null;
  return {
    extension: validation.extension,
    contentType: AUDIO_CONTENT_TYPES[validation.extension],
  };
}

export function detectAudioContentType(bytes: Uint8Array): string | null {
  if (bytes.length >= 12 && bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
    bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45) {
    return "audio/wav";
  }

  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return "audio/webm";
  }

  if (bytes.length >= 8 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return "audio/mp4";
  }

  if (bytes.length >= 3 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    return "audio/mpeg";
  }

  const scanLength = Math.min(bytes.length - 1, 4096);
  for (let index = 0; index < scanLength; index += 1) {
    if (bytes[index] === 0xff && (bytes[index + 1] & 0xe0) === 0xe0 && (bytes[index + 1] & 0x06) !== 0) {
      return "audio/mpeg";
    }
  }

  return null;
}

export function getAudioExtensionForMimeType(mimeType: string) {
  return MIME_EXTENSIONS[mimeType.split(";")[0]?.trim().toLowerCase() ?? ""] ?? "webm";
}

export function formatAudioDuration(totalSeconds: number) {
  const seconds = Math.max(0, Math.floor(totalSeconds));
  const minutesPart = Math.floor(seconds / 60);
  const secondsPart = seconds % 60;
  const paddedSeconds = String(secondsPart).padStart(2, "0");

  if (minutesPart >= 60) {
    return `${String(Math.floor(minutesPart / 60)).padStart(2, "0")}:${String(minutesPart % 60).padStart(2, "0")}:${paddedSeconds}`;
  }

  return `${String(minutesPart).padStart(2, "0")}:${paddedSeconds}`;
}
