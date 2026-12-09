import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { SpeakerSegment } from "../meetings/speaker-segments";

export const DEFAULT_CHUNK_DURATION_SECONDS = 300;
export const DEFAULT_CHUNK_OVERLAP_SECONDS = 5;

export type ChunkWindow = {
  index: number;
  startSeconds: number;
  durationSeconds: number;
};

export type AudioChunk = ChunkWindow & {
  mimeType: "audio/wav";
  audio: ArrayBuffer;
};

export type ChunkTranscriptionPiece = {
  index: number;
  startSeconds: number;
  text: string;
  speakerSegments: SpeakerSegment[] | null;
};

export type MergedTranscriptionResult = {
  text: string;
  speakerSegments: SpeakerSegment[] | null;
};

export type SplitAudioInput = {
  audio: ArrayBuffer;
  mimeType: string;
  chunkDurationSeconds?: number;
  overlapSeconds?: number;
  signal?: AbortSignal;
};

const MIME_TO_EXT: Record<string, string> = {
  "audio/mpeg": "mp3",
  "audio/mp4": "m4a",
  "audio/wav": "wav",
  "audio/x-wav": "wav",
  "audio/webm": "webm",
};

function roundSeconds(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function computeChunkWindows(
  totalDurationSeconds: number,
  chunkDurationSeconds = DEFAULT_CHUNK_DURATION_SECONDS,
  overlapSeconds = DEFAULT_CHUNK_OVERLAP_SECONDS,
): ChunkWindow[] {
  if (!Number.isFinite(totalDurationSeconds) || totalDurationSeconds <= 0) {
    throw new Error("invalid_audio_duration");
  }
  if (
    !Number.isFinite(chunkDurationSeconds) ||
    chunkDurationSeconds <= 0 ||
    !Number.isFinite(overlapSeconds) ||
    overlapSeconds < 0 ||
    overlapSeconds >= chunkDurationSeconds
  ) {
    throw new Error("invalid_chunk_config");
  }

  if (totalDurationSeconds <= chunkDurationSeconds) {
    return [{ index: 0, startSeconds: 0, durationSeconds: roundSeconds(totalDurationSeconds) }];
  }

  const step = chunkDurationSeconds - overlapSeconds;
  const windows: ChunkWindow[] = [];
  let index = 0;
  let start = 0;

  while (start < totalDurationSeconds) {
    const remaining = totalDurationSeconds - start;
    const duration = Math.min(chunkDurationSeconds, remaining);
    windows.push({
      index,
      startSeconds: roundSeconds(start),
      durationSeconds: roundSeconds(duration),
    });
    if (start + duration >= totalDurationSeconds) break;
    start += step;
    index += 1;
  }

  return windows;
}

export function mergeChunkTranscriptions(
  pieces: readonly ChunkTranscriptionPiece[],
): MergedTranscriptionResult {
  const ordered = [...pieces].sort((a, b) => a.index - b.index);
  const texts: string[] = [];
  const mergedSegments: SpeakerSegment[] = [];
  let hasAnySegments = false;
  let lastEndSec = 0;

  for (const piece of ordered) {
    const trimmed = piece.text.trim();
    if (trimmed) texts.push(trimmed);

    if (piece.speakerSegments && piece.speakerSegments.length > 0) {
      hasAnySegments = true;
      for (const segment of piece.speakerSegments) {
        const startSec = roundSeconds(segment.start_sec + piece.startSeconds);
        const endSec = roundSeconds(segment.end_sec + piece.startSeconds);
        if (piece.index > 0 && endSec <= lastEndSec) {
          continue;
        }
        mergedSegments.push({
          speaker: segment.speaker,
          text: segment.text,
          start_sec: piece.index > 0 && startSec < lastEndSec ? lastEndSec : startSec,
          end_sec: endSec,
        });
        if (endSec > lastEndSec) lastEndSec = endSec;
      }
    }
  }

  return {
    text: texts.join("\n"),
    speakerSegments: hasAnySegments ? mergedSegments : null,
  };
}

function runCommand(
  binary: string,
  args: string[],
  signal?: AbortSignal,
): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new Error("aborted"));
      return;
    }
    execFile(
      binary,
      args,
      { signal, maxBuffer: 4 * 1024 * 1024 },
      (error, stdout) => {
        if (error) {
          reject(new Error(`${binary}_failed`));
          return;
        }
        resolve(stdout);
      },
    );
  });
}

export async function splitAudioWithFfmpeg(input: SplitAudioInput): Promise<AudioChunk[]> {
  if (input.signal?.aborted) throw new Error("aborted");

  const tempDir = await mkdtemp(join(tmpdir(), "yezimimo-chunk-"));
  try {
    const ext = MIME_TO_EXT[input.mimeType] ?? "bin";
    const inputPath = join(tempDir, `input.${ext}`);
    await writeFile(inputPath, Buffer.from(input.audio));

    let sourcePath = inputPath;
    let totalDuration = Number.parseFloat(
      (
        await runCommand(
          "ffprobe",
          [
            "-v",
            "error",
            "-show_entries",
            "format=duration",
            "-of",
            "default=noprint_wrappers=1:nokey=1",
            sourcePath,
          ],
          input.signal,
        )
      ).trim(),
    );

    if (!Number.isFinite(totalDuration) || totalDuration <= 0) {
      const normalizedPath = join(tempDir, "normalized.wav");
      await runCommand(
        "ffmpeg",
        ["-v", "error", "-y", "-i", inputPath, "-ac", "1", "-ar", "16000", "-f", "wav", normalizedPath],
        input.signal,
      );
      sourcePath = normalizedPath;
      totalDuration = Number.parseFloat(
        (
          await runCommand(
            "ffprobe",
            [
              "-v",
              "error",
              "-show_entries",
              "format=duration",
              "-of",
              "default=noprint_wrappers=1:nokey=1",
              sourcePath,
            ],
            input.signal,
          )
        ).trim(),
      );
    }

    const windows = computeChunkWindows(
      totalDuration,
      input.chunkDurationSeconds ?? DEFAULT_CHUNK_DURATION_SECONDS,
      input.overlapSeconds ?? DEFAULT_CHUNK_OVERLAP_SECONDS,
    );

    const chunks: AudioChunk[] = [];
    for (const window of windows) {
      if (input.signal?.aborted) throw new Error("aborted");
      const chunkPath = join(tempDir, `chunk-${window.index}.wav`);
      await runCommand(
        "ffmpeg",
        [
          "-v",
          "error",
          "-y",
          "-ss",
          String(window.startSeconds),
          "-t",
          String(window.durationSeconds),
          "-i",
          sourcePath,
          "-ac",
          "1",
          "-ar",
          "16000",
          "-f",
          "wav",
          chunkPath,
        ],
        input.signal,
      );
      const fileBytes = await readFile(chunkPath);
      const arrayBuffer = fileBytes.buffer.slice(
        fileBytes.byteOffset,
        fileBytes.byteOffset + fileBytes.byteLength,
      );
      chunks.push({
        ...window,
        mimeType: "audio/wav",
        audio: arrayBuffer,
      });
    }

    return chunks;
  } finally {
    await rm(tempDir, { recursive: true, force: true });
  }
}
