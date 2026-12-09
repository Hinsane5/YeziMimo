import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import {
  formatSegmentTimestamp,
  formatSpeakerSegmentsAsText,
  getUniqueSpeakers,
  parseEditableSpeakerSegments,
  parseSpeakerSegments,
  renameSpeakerLabel,
  type SpeakerSegment,
} from "../src/lib/meetings/speaker-segments";
import { buildMeetingMarkdown, buildMeetingText } from "../src/lib/meetings/export";
import { requestQwenTranscription } from "../src/lib/worker/qwen-transcription";
import { processNextTranscriptionJob } from "../src/lib/worker/transcription";
import { createWorkerDependencies } from "../src/lib/worker/worker-runtime";

const sampleSegments: SpeakerSegment[] = [
  { speaker: "Pembicara 1", start_sec: 0, end_sec: 4.5, text: "Selamat pagi, kita mulai rapat mingguan." },
  { speaker: "Pembicara 2", start_sec: 4.5, end_sec: 10.2, text: "Baik, progres modul audio sudah selesai." },
  { speaker: "Pembicara 1", start_sec: 10.2, end_sec: 15, text: "Bagus, lanjut ke pengujian." },
];

test("speaker segment parser validates and normalizes multi-speaker segments", () => {
  const parsed = parseSpeakerSegments([
    { speaker: "  Pembicara 1  ", start_sec: 0, end_sec: 3, text: "  Halo semua  " },
    { speaker: "Pembicara 2", start_sec: 3, end_sec: 6, text: "Halo." },
  ]);

  assert.deepEqual(parsed, [
    { speaker: "Pembicara 1", start_sec: 0, end_sec: 3, text: "Halo semua" },
    { speaker: "Pembicara 2", start_sec: 3, end_sec: 6, text: "Halo." },
  ]);

  assert.equal(parseSpeakerSegments([]), null);
  assert.equal(parseSpeakerSegments([{ speaker: "", start_sec: 0, end_sec: 2, text: "Halo" }]), null);
  assert.equal(parseSpeakerSegments([{ speaker: "Pembicara 1", start_sec: 5, end_sec: 2, text: "Halo" }]), null);
});

test("editable speaker segments parser accepts valid JSON and rejects malformed payloads", () => {
  const ok = parseEditableSpeakerSegments(JSON.stringify(sampleSegments));
  assert.equal(ok.ok, true);
  if (ok.ok) {
    assert.equal(ok.value.length, 3);
  }

  assert.deepEqual(parseEditableSpeakerSegments("not-json"), { ok: false, reason: "invalid" });
  assert.deepEqual(parseEditableSpeakerSegments("[]"), { ok: false, reason: "invalid" });
});

test("speaker label rename updates matching segments without mutating original array", () => {
  const renamed = renameSpeakerLabel(sampleSegments, "Pembicara 1", "Budi");
  assert.deepEqual(getUniqueSpeakers(sampleSegments), ["Pembicara 1", "Pembicara 2"]);
  assert.deepEqual(getUniqueSpeakers(renamed), ["Budi", "Pembicara 2"]);
  assert.equal(renamed[0]?.speaker, "Budi");
  assert.equal(renamed[1]?.speaker, "Pembicara 2");
  assert.equal(renamed[2]?.speaker, "Budi");
});

test("timestamp and text formatting render readable speaker lines", () => {
  assert.equal(formatSegmentTimestamp(5), "00:05");
  assert.equal(formatSegmentTimestamp(3665), "1:01:05");
  const formatted = formatSpeakerSegmentsAsText(sampleSegments);
  assert.match(formatted, /\[00:00–00:04\] Pembicara 1: Selamat pagi/);
  assert.match(formatted, /\[00:04–00:10\] Pembicara 2: Baik, progres modul audio/);
});

test("Qwen ASR client parses optional speaker segments and falls back gracefully when absent", async () => {
  const withSegments = await requestQwenTranscription(
    {
      url: "http://127.0.0.1:8765/transcribe",
      serviceToken: "secret-token",
      mimeType: "audio/wav",
      audio: new Uint8Array([1, 2, 3]).buffer,
    },
    async () =>
      new Response(
        JSON.stringify({
          text: "Selamat pagi. Baik.",
          model: "Qwen/Qwen3-ASR-0.6B",
          segments: sampleSegments,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );

  assert.equal(withSegments.text, "Selamat pagi. Baik.");
  assert.deepEqual(withSegments.segments, sampleSegments);

  const withoutSegments = await requestQwenTranscription(
    {
      url: "http://127.0.0.1:8765/transcribe",
      serviceToken: "secret-token",
      mimeType: "audio/wav",
      audio: new Uint8Array([1, 2, 3]).buffer,
    },
    async () =>
      new Response(
        JSON.stringify({
          text: "Transkrip tanpa segmen.",
          model: "Qwen/Qwen3-ASR-0.6B",
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
  );

  assert.equal(withoutSegments.text, "Transkrip tanpa segmen.");
  assert.equal(withoutSegments.segments, null);
});

test("worker persists optional raw_speaker_segments alongside raw_transcript", async () => {
  const rpcCalls: Array<{ name: string; args: Record<string, unknown> }> = [];
  const audioBytes = new Uint8Array([82, 73, 70, 70]);

  const supabase = {
    async rpc(name: string, args: Record<string, unknown>) {
      rpcCalls.push({ name, args });
      if (name === "claim_transcription_job") {
        return {
          data: [{
            job_id: "job-1",
            meeting_id: "meeting-1",
            owner_id: "owner-1",
            audio_path: "owner-1/meeting-1/audio",
            audio_mime: "audio/wav",
            audio_size: audioBytes.byteLength,
            attempts: 1,
            lease_token: "lease-1",
          }],
          error: null,
        };
      }
      return { data: true, error: null };
    },
    storage: {
      from() {
        return {
          async download() {
            return { data: new Blob([audioBytes], { type: "audio/wav" }), error: null };
          },
          async remove() {
            return { error: null };
          },
        };
      },
    },
  };

  const deps = createWorkerDependencies(
    supabase,
    "http://127.0.0.1:8765/transcribe",
    "secret-token",
    async () =>
      new Response(
        JSON.stringify({
          text: "Selamat pagi. Baik.",
          model: "Qwen/Qwen3-ASR-0.6B",
          segments: sampleSegments,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    () => {},
  );

  const processed = await processNextTranscriptionJob(deps, { heartbeatIntervalMs: 0 });
  assert.equal(processed, true);

  const completeCall = rpcCalls.find((call) => call.name === "complete_transcription_job");
  assert.ok(completeCall);
  assert.equal(completeCall.args.p_raw_transcript, "Selamat pagi. Baik.");
  assert.deepEqual(completeCall.args.p_raw_speaker_segments, sampleSegments);
});

test("meeting export includes speaker segments when present", () => {
  const exportData = {
    title: "Rapat Mingguan",
    meetingDate: "2026-12-09",
    notes: {
      summary: "Ringkasan singkat.",
      decisions: [],
      action_items: [],
    },
    speakerSegments: sampleSegments,
  };

  const markdown = buildMeetingMarkdown(exportData);
  assert.match(markdown, /## Transkrip per pembicara/);
  assert.match(markdown, /\*\*Pembicara 1\*\*/);
  assert.match(markdown, /\*\*Pembicara 2\*\*/);

  const text = buildMeetingText(exportData);
  assert.match(text, /TRANSKRIP PER PEMBICARA/);
  assert.match(text, /Pembicara 1: Selamat pagi/);
});

test("speaker segments migration preserves raw columns and updates owner-scoped RPC", () => {
  const sql = readFileSync("supabase/migrations/20261209000000_speaker_segments.sql", "utf8");
  assert.match(sql, /add column if not exists raw_speaker_segments jsonb/i);
  assert.match(sql, /add column if not exists edited_speaker_segments jsonb/i);
  assert.match(sql, /p_raw_speaker_segments jsonb default null/i);
  assert.match(sql, /p_update_speaker_segments boolean default false/i);
  assert.match(sql, /and m\.owner_id = \(select auth\.uid\(\)\)/i);
});
