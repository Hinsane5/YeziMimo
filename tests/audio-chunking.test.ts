import assert from "node:assert/strict";
import { test } from "node:test";
import {
  computeChunkWindows,
  mergeChunkTranscriptions,
  splitAudioWithFfmpeg,
} from "../src/lib/worker/audio-chunking";

function createSilentWav(durationSeconds: number, sampleRate = 8000): ArrayBuffer {
  const numSamples = Math.floor(durationSeconds * sampleRate);
  const dataSize = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataSize, true);

  return buffer;
}

test("computeChunkWindows splits long durations with overlap and preserves full coverage", () => {
  assert.deepEqual(computeChunkWindows(120, 300, 5), [
    { index: 0, startSeconds: 0, durationSeconds: 120 },
  ]);

  assert.deepEqual(computeChunkWindows(600, 300, 5), [
    { index: 0, startSeconds: 0, durationSeconds: 300 },
    { index: 1, startSeconds: 295, durationSeconds: 300 },
    { index: 2, startSeconds: 590, durationSeconds: 10 },
  ]);

  assert.throws(() => computeChunkWindows(0, 300, 5), /invalid_audio_duration/);
  assert.throws(() => computeChunkWindows(100, 10, 10), /invalid_chunk_config/);
});

test("mergeChunkTranscriptions orders chunks, joins text, and offsets speaker segments", () => {
  const merged = mergeChunkTranscriptions([
    {
      index: 1,
      startSeconds: 295,
      text: "Bagian kedua rapat.",
      speakerSegments: [
        { speaker: "Pembicara 2", text: "Bagian kedua rapat.", start_sec: 1.5, end_sec: 4.25 },
      ],
    },
    {
      index: 0,
      startSeconds: 0,
      text: "Bagian pertama rapat.",
      speakerSegments: [
        { speaker: "Pembicara 1", text: "Bagian pertama rapat.", start_sec: 0, end_sec: 3.5 },
      ],
    },
  ]);

  assert.equal(merged.text, "Bagian pertama rapat.\nBagian kedua rapat.");
  assert.deepEqual(merged.speakerSegments, [
    { speaker: "Pembicara 1", text: "Bagian pertama rapat.", start_sec: 0, end_sec: 3.5 },
    { speaker: "Pembicara 2", text: "Bagian kedua rapat.", start_sec: 296.5, end_sec: 299.25 },
  ]);

  const overlapped = mergeChunkTranscriptions([
    {
      index: 0,
      startSeconds: 0,
      text: "Awal.",
      speakerSegments: [
        { speaker: "Pembicara 1", text: "Awal.", start_sec: 0, end_sec: 298 },
      ],
    },
    {
      index: 1,
      startSeconds: 295,
      text: "Lanjut.",
      speakerSegments: [
        { speaker: "Pembicara 1", text: "Duplikat overlap.", start_sec: 0.5, end_sec: 2.5 },
        { speaker: "Pembicara 2", text: "Lanjut.", start_sec: 2, end_sec: 10 },
      ],
    },
  ]);
  assert.deepEqual(overlapped.speakerSegments, [
    { speaker: "Pembicara 1", text: "Awal.", start_sec: 0, end_sec: 298 },
    { speaker: "Pembicara 2", text: "Lanjut.", start_sec: 298, end_sec: 305 },
  ]);

  const noSegments = mergeChunkTranscriptions([
    { index: 0, startSeconds: 0, text: "Satu.", speakerSegments: null },
    { index: 1, startSeconds: 10, text: "Dua.", speakerSegments: null },
  ]);
  assert.equal(noSegments.text, "Satu.\nDua.");
  assert.equal(noSegments.speakerSegments, null);
});

test("splitAudioWithFfmpeg splits a synthetic WAV into sequential 16kHz WAV chunks", async () => {
  const wav = createSilentWav(6);
  const chunks = await splitAudioWithFfmpeg({
    audio: wav,
    mimeType: "audio/wav",
    chunkDurationSeconds: 3,
    overlapSeconds: 1,
  });

  assert.equal(chunks.length, 3);
  assert.equal(chunks[0].index, 0);
  assert.equal(chunks[0].startSeconds, 0);
  assert.equal(chunks[1].index, 1);
  assert.equal(chunks[1].startSeconds, 2);
  assert.equal(chunks[2].index, 2);
  assert.equal(chunks[2].startSeconds, 4);

  for (const chunk of chunks) {
    assert.equal(chunk.mimeType, "audio/wav");
    assert.ok(chunk.audio.byteLength > 44);
    const header = new TextDecoder().decode(new Uint8Array(chunk.audio, 0, 4));
    assert.equal(header, "RIFF");
  }
});
