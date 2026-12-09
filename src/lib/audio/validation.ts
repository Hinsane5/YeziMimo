export const MAX_AUDIO_FILE_SIZE = 100 * 1024 * 1024;
export const CHUNK_THRESHOLD_BYTES = 25 * 1024 * 1024;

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
    return { ok: false, message: "Ukuran audio melebihi batas 100 MB." };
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

type IsoBox = { type: string; payloadStart: number; end: number };
type IsoBoxParseBudget = { count: number };

const MAX_ISO_BOXES_PER_FILE = 10_000;

function readAscii(bytes: Uint8Array, start: number, length: number) {
  return String.fromCharCode(...bytes.subarray(start, start + length));
}

function readIsoBox(bytes: Uint8Array, start: number, limit: number): IsoBox | null {
  if (start + 8 > limit) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let size = view.getUint32(start, false);
  let headerSize = 8;
  if (size === 1) {
    if (start + 16 > limit) return null;
    const extendedSize = view.getBigUint64(start + 8, false);
    if (extendedSize > BigInt(Number.MAX_SAFE_INTEGER)) return null;
    size = Number(extendedSize);
    headerSize = 16;
  } else if (size === 0) {
    size = limit - start;
  }
  if (size < headerSize || start + size > limit) return null;
  return {
    type: readAscii(bytes, start + 4, 4),
    payloadStart: start + headerSize,
    end: start + size,
  };
}

function forEachIsoBox(
  bytes: Uint8Array,
  start: number,
  end: number,
  budget: IsoBoxParseBudget,
  visit: (box: IsoBox) => boolean | undefined,
): boolean {
  let offset = start;
  while (offset < end) {
    budget.count += 1;
    if (budget.count > MAX_ISO_BOXES_PER_FILE) return false;
    const box = readIsoBox(bytes, offset, end);
    if (!box || visit(box) === false) return false;
    offset = box.end;
  }
  return offset === end;
}

function detectAudioOnlyMp4(bytes: Uint8Array) {
  const budget: IsoBoxParseBudget = { count: 0 };
  const topLevel = { hasFileType: false, movie: null as IsoBox | null };
  const topLevelValid = forEachIsoBox(bytes, 0, bytes.length, budget, (box) => {
    if (box.type === "ftyp") topLevel.hasFileType = true;
    if (!topLevel.movie && box.type === "moov") topLevel.movie = box;
  });
  if (!topLevelValid || !topLevel.hasFileType || !topLevel.movie) return null;
  const movie = topLevel.movie;

  let hasAudio = false;
  let hasVideo = false;
  const movieValid = forEachIsoBox(bytes, movie.payloadStart, movie.end, budget, (track) => {
    if (track.type !== "trak") return;
    return forEachIsoBox(bytes, track.payloadStart, track.end, budget, (media) => {
      if (media.type !== "mdia") return;
      const selectedHandler: { box: IsoBox | null } = { box: null };
      const mediaValid = forEachIsoBox(bytes, media.payloadStart, media.end, budget, (box) => {
        if (!selectedHandler.box && box.type === "hdlr") selectedHandler.box = box;
      });
      if (!mediaValid) return false;
      const handler = selectedHandler.box;
      if (!handler || handler.payloadStart + 12 > handler.end) return;
      const handlerType = readAscii(bytes, handler.payloadStart + 8, 4);
      if (handlerType === "soun") hasAudio = true;
      if (handlerType === "vide") hasVideo = true;
    });
  });
  if (!movieValid) return null;
  return hasAudio && !hasVideo ? "audio/mp4" : null;
}

type EbmlElement = { id: number; payloadStart: number; end: number; unknownSize: boolean };

function readEbmlVint(bytes: Uint8Array, offset: number, identifier: boolean) {
  if (offset >= bytes.length || bytes[offset] === 0) return null;
  let marker = 0x80;
  let length = 1;
  while ((bytes[offset] & marker) === 0 && length <= 8) {
    marker >>= 1;
    length += 1;
  }
  if (length > 8 || offset + length > bytes.length || (identifier && length > 4)) return null;

  let value = identifier ? bytes[offset] : bytes[offset] & (marker - 1);
  for (let index = 1; index < length; index += 1) value = value * 256 + bytes[offset + index];
  const unknownSize = !identifier && value === 2 ** (7 * length) - 1;
  if (!unknownSize && !Number.isSafeInteger(value)) return null;
  return { length, value, unknownSize };
}

function readEbmlElement(bytes: Uint8Array, offset: number, limit: number): EbmlElement | null {
  const id = readEbmlVint(bytes, offset, true);
  if (!id) return null;
  const size = readEbmlVint(bytes, offset + id.length, false);
  if (!size) return null;
  const payloadStart = offset + id.length + size.length;
  if (size.unknownSize) {
    if (id.value !== 0x18538067) return null;
    return { id: id.value, payloadStart, end: limit, unknownSize: true };
  }
  const end = payloadStart + size.value;
  if (end > limit) return null;
  return { id: id.value, payloadStart, end, unknownSize: false };
}

function hasAudioOnlyWebmTracks(bytes: Uint8Array, tracks: EbmlElement) {
  let hasAudio = false;
  let hasVideo = false;
  let offset = tracks.payloadStart;
  while (offset < tracks.end) {
    const entry = readEbmlElement(bytes, offset, tracks.end);
    if (!entry || entry.unknownSize) return false;
    if (entry.id === 0xae) {
      let childOffset = entry.payloadStart;
      while (childOffset < entry.end) {
        const child = readEbmlElement(bytes, childOffset, entry.end);
        if (!child || child.unknownSize) return false;
        if (child.id === 0x83 && child.end > child.payloadStart && child.end - child.payloadStart <= 8) {
          let trackType = 0;
          for (let index = child.payloadStart; index < child.end; index += 1) {
            trackType = trackType * 256 + bytes[index];
          }
          if (trackType === 1) hasVideo = true;
          if (trackType === 2) hasAudio = true;
        }
        childOffset = child.end;
      }
    }
    offset = entry.end;
  }
  return hasAudio && !hasVideo;
}

function detectAudioOnlyWebm(bytes: Uint8Array) {
  let offset = 0;
  let segment: EbmlElement | null = null;
  while (offset < bytes.length) {
    const element = readEbmlElement(bytes, offset, bytes.length);
    if (!element) return null;
    if (element.id === 0x18538067) {
      segment = element;
      break;
    }
    if (element.unknownSize) return null;
    offset = element.end;
  }
  if (!segment) return null;

  offset = segment.payloadStart;
  while (offset < segment.end) {
    const element = readEbmlElement(bytes, offset, segment.end);
    if (!element) return null;
    if (element.id === 0x1654ae6b) {
      return hasAudioOnlyWebmTracks(bytes, element) ? "audio/webm" : null;
    }
    if (element.unknownSize || element.id === 0x1f43b675) return null;
    offset = element.end;
  }
  return null;
}

function detectAudioWav(bytes: Uint8Array) {
  if (bytes.length < 12 || readAscii(bytes, 0, 4) !== "RIFF" || readAscii(bytes, 8, 4) !== "WAVE") return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const riffEnd = Math.min(bytes.length, view.getUint32(4, true) + 8);
  let offset = 12;
  while (offset + 8 <= riffEnd) {
    const chunkSize = view.getUint32(offset + 4, true);
    const dataStart = offset + 8;
    const chunkEnd = dataStart + chunkSize;
    if (chunkEnd > riffEnd) return false;
    if (readAscii(bytes, offset, 4) === "fmt " && chunkSize >= 16) {
      const format = view.getUint16(dataStart, true);
      const channels = view.getUint16(dataStart + 2, true);
      const sampleRate = view.getUint32(dataStart + 4, true);
      return format !== 0 && channels > 0 && sampleRate > 0;
    }
    offset = chunkEnd + (chunkSize % 2);
  }
  return false;
}

export function detectAudioContentType(bytes: Uint8Array): string | null {
  if (detectAudioWav(bytes)) return "audio/wav";

  if (bytes.length >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return detectAudioOnlyWebm(bytes);
  }

  if (bytes.length >= 8 && readAscii(bytes, 4, 4) === "ftyp") {
    return detectAudioOnlyMp4(bytes);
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
