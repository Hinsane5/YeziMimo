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

  const oversized = validateAudioFile({ name: "rapat.webm", type: "audio/webm", size: MAX_AUDIO_FILE_SIZE + 1 });
  assert.equal(oversized.ok, false);
  if (!oversized.ok) assert.match(oversized.message, /25 MB/);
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

test("server-side content sniffing recognizes supported audio signatures and rejects mismatches", () => {
  assert.equal(detectAudioContentType(new Uint8Array([0x49, 0x44, 0x33, 0x04, 0x00])), "audio/mpeg");
  assert.equal(detectAudioContentType(new Uint8Array([0xff, 0xfb, 0x90, 0x64])), "audio/mpeg");
  assert.equal(detectAudioContentType(new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70])), "audio/mp4");
  assert.equal(detectAudioContentType(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x41, 0x56, 0x45])), "audio/wav");
  assert.equal(detectAudioContentType(new Uint8Array([0x1a, 0x45, 0xdf, 0xa3])), "audio/webm");
  assert.equal(detectAudioContentType(new Uint8Array([0x00, 0x01, 0x02, 0x03])), null);
});
