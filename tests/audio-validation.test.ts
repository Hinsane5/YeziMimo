import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatAudioDuration,
  detectAudioContentType,
  getAudioExtensionForMimeType,
  getMicrophoneErrorMessage,
  getSupportedRecorderMimeType,
  MAX_AUDIO_FILE_SIZE,
  RECORDER_MIME_CANDIDATES,
  validateAudioFile,
  validateAudioUploadMetadata,
} from "../src/lib/audio/validation";

function concatBytes(...parts: Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((length, part) => length + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

function isoBox(type: string, payload: Uint8Array) {
  const result = new Uint8Array(8 + payload.length);
  const view = new DataView(result.buffer);
  view.setUint32(0, result.length, false);
  result.set(new TextEncoder().encode(type), 4);
  result.set(payload, 8);
  return result;
}

function makeMp4(handlerType: "soun" | "vide") {
  const ftyp = isoBox("ftyp", concatBytes(new TextEncoder().encode("M4A "), new Uint8Array(4)));
  const handler = new Uint8Array(12);
  handler.set(new TextEncoder().encode(handlerType), 8);
  const hdlr = isoBox("hdlr", handler);
  const mdia = isoBox("mdia", hdlr);
  const trak = isoBox("trak", mdia);
  const moov = isoBox("moov", trak);
  return concatBytes(ftyp, moov);
}

function ebmlElement(id: number[], payload: Uint8Array) {
  assert.ok(payload.length < 127);
  return concatBytes(new Uint8Array([...id, 0x80 | payload.length]), payload);
}

function makeWebm(trackTypes: number[], unknownSegmentSize = false) {
  const tracks = ebmlElement([0x16, 0x54, 0xae, 0x6b], concatBytes(...trackTypes.map((trackType) =>
    ebmlElement([0xae], ebmlElement([0x83], new Uint8Array([trackType]))),
  )));
  const segment = unknownSegmentSize
    ? concatBytes(new Uint8Array([0x18, 0x53, 0x80, 0x67, 0xff]), tracks)
    : ebmlElement([0x18, 0x53, 0x80, 0x67], tracks);
  const docType = ebmlElement([0x42, 0x82], new TextEncoder().encode("webm"));
  const header = ebmlElement([0x1a, 0x45, 0xdf, 0xa3], docType);
  return concatBytes(header, segment);
}

function makeWav() {
  const bytes = new Uint8Array(36);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("RIFF"), 0);
  view.setUint32(4, 28, true);
  bytes.set(new TextEncoder().encode("WAVEfmt "), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 44_100, true);
  view.setUint32(28, 88_200, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  return bytes;
}

test("recorder format selection uses the first MIME type supported by the browser", () => {
  assert.equal(getSupportedRecorderMimeType((type) => type === "audio/mp4"), "audio/mp4");
  assert.equal(getSupportedRecorderMimeType(() => false), null);
  assert.equal(RECORDER_MIME_CANDIDATES[0], "audio/webm;codecs=opus");
});

test("supported audio files accept matching or unspecified MIME types", () => {
  for (const [name, type] of [
    ["rapat.mp3", "audio/mpeg"],
    ["rapat.m4a", "audio/mp4"],
    ["rapat.wav", "audio/x-wav"],
    ["rapat.webm", "audio/webm;codecs=opus"],
    ["rapat.WAV", ""],
    ["rapat.m4a", "application/octet-stream"],
  ]) {
    assert.deepEqual(validateAudioFile({ name, type, size: 1024 }), { ok: true, extension: name.split(".").pop()?.toLowerCase() });
  }
});

test("audio validation rejects unsupported, mismatched, empty, and oversized files with clear messages", () => {
  const unsupported = validateAudioFile({ name: "rapat.pdf", type: "application/pdf", size: 1000 });
  assert.equal(unsupported.ok, false);
  if (!unsupported.ok) assert.match(unsupported.message, /Format tidak didukung/);
  const mismatch = validateAudioFile({ name: "rapat.mp3", type: "audio/wav", size: 1000 });
  assert.equal(mismatch.ok, false);
  if (!mismatch.ok) assert.match(mismatch.message, /tidak cocok/);

  const empty = validateAudioFile({ name: "rapat.mp3", type: "audio/mpeg", size: 0 });
  assert.equal(empty.ok, false);
  if (!empty.ok) assert.match(empty.message, /kosong/);

  const largeValid = validateAudioFile({ name: "rapat-panjang.mp3", type: "audio/mpeg", size: 30 * 1024 * 1024 });
  assert.deepEqual(largeValid, { ok: true, extension: "mp3" });

  assert.equal(MAX_AUDIO_FILE_SIZE, 100 * 1024 * 1024);
  const oversized = validateAudioFile({ name: "rapat.webm", type: "audio/webm", size: MAX_AUDIO_FILE_SIZE + 1 });
  assert.equal(oversized.ok, false);
  if (!oversized.ok) assert.match(oversized.message, /100 MB/);
});

test("audio helpers provide safe recorder extensions, duration, and permission messages", () => {
  assert.equal(getAudioExtensionForMimeType("audio/mp4;codecs=mp4a.40.2"), "m4a");
  assert.equal(getAudioExtensionForMimeType("unknown/type"), "webm");
  assert.equal(formatAudioDuration(65), "01:05");
  assert.equal(formatAudioDuration(3600), "01:00:00");
  assert.match(getMicrophoneErrorMessage({ name: "NotAllowedError" }), /ditolak/);
  assert.match(getMicrophoneErrorMessage({ name: "NotFoundError" }), /tidak ditemukan/);
});

test("server upload metadata validation returns a canonical storage MIME type", () => {
  assert.deepEqual(validateAudioUploadMetadata({ name: "rapat.m4a", type: "audio/mp4; codecs=mp4a.40.2", size: 1024 }), {
    extension: "m4a",
    contentType: "audio/mp4",
  });
  assert.deepEqual(validateAudioUploadMetadata({ name: "rapat.wav", type: "", size: 1024 }), {
    extension: "wav",
    contentType: "audio/wav",
  });
  assert.equal(validateAudioUploadMetadata({ name: "rapat.mp3", type: "audio/wav", size: 1024 }), null);
  assert.equal(validateAudioUploadMetadata({ name: "rapat.mp3", type: "audio/mpeg", size: MAX_AUDIO_FILE_SIZE + 1 }), null);
});

test("server-side content sniffing validates audio tracks and rejects video containers", () => {
  assert.equal(detectAudioContentType(new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00])), "audio/mpeg");
  assert.equal(detectAudioContentType(new Uint8Array([0xff, 0xfb, 0x90, 0x64])), "audio/mpeg");
  assert.equal(detectAudioContentType(makeMp4("soun")), "audio/mp4");
  assert.equal(detectAudioContentType(makeMp4("vide")), null);
  assert.equal(detectAudioContentType(makeWebm([2])), "audio/webm");
  assert.equal(detectAudioContentType(makeWebm([2], true)), "audio/webm");
  assert.equal(detectAudioContentType(makeWebm([1])), null);
  assert.equal(detectAudioContentType(makeWebm([2, 1])), null);
  assert.equal(detectAudioContentType(makeWav()), "audio/wav");
  assert.equal(detectAudioContentType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45])), null);
  assert.equal(detectAudioContentType(new Uint8Array([0x00, 0x01, 0x02, 0x03])), null);
});

test("server-side MP4 sniffing rejects files with excessive box counts", () => {
  const boxes = new Uint8Array(10_000 * 8);
  const view = new DataView(boxes.buffer);
  for (let offset = 0; offset < boxes.length; offset += 8) {
    view.setUint32(offset, 8, false);
    boxes.set(new TextEncoder().encode("free"), offset + 4);
  }

  assert.equal(detectAudioContentType(concatBytes(makeMp4("soun"), boxes)), null);
});
