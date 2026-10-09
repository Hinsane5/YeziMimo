import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatAudioDuration,
  getAudioExtensionForMimeType,
  getMicrophoneErrorMessage,
  getSupportedRecorderMimeType,
  MAX_AUDIO_FILE_SIZE,
  RECORDER_MIME_CANDIDATES,
  validateAudioFile,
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
