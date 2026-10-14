import assert from "node:assert/strict";
import { test } from "node:test";
import {
  getMeetingStatusLabel,
  getMeetingStatusMessage,
  isMeetingId,
  MAX_MEETING_TITLE_LENGTH,
  shouldShowMeetingNotes,
  validateCreateMeetingInput,
} from "../src/lib/meetings/validation";

test("meeting input trims a title and accepts a real calendar date", () => {
  assert.deepEqual(validateCreateMeetingInput("  Rapat mingguan  ", "2026-10-09"), {
    ok: true,
    value: { title: "Rapat mingguan", meetingDate: "2026-10-09" },
  });
});

test("meeting input rejects an empty or oversized title", () => {
  assert.deepEqual(validateCreateMeetingInput("   ", "2026-10-09"), { ok: false, field: "title" });
  assert.deepEqual(validateCreateMeetingInput("x".repeat(MAX_MEETING_TITLE_LENGTH + 1), "2026-10-09"), {
    ok: false,
    field: "title",
  });
});

test("meeting input rejects malformed and impossible dates", () => {
  assert.deepEqual(validateCreateMeetingInput("Rapat", "2026-02-30"), { ok: false, field: "meetingDate" });
  assert.deepEqual(validateCreateMeetingInput("Rapat", "0000-01-01"), { ok: false, field: "meetingDate" });
  assert.deepEqual(validateCreateMeetingInput("Rapat", "09-10-2026"), { ok: false, field: "meetingDate" });
});

test("meeting identifiers and statuses have safe display fallbacks", () => {
  assert.equal(isMeetingId("3515f5be-977a-41ce-9df7-5d1f253d03a4"), true);
  assert.equal(isMeetingId("not-a-uuid"), false);
  assert.equal(getMeetingStatusLabel("ready"), "Siap ditinjau");
  assert.equal(getMeetingStatusLabel("unexpected"), "Status tidak dikenal");
});

test("meeting status messages explain durable processing and safe failure states", () => {
  assert.match(getMeetingStatusMessage("queued"), /menunggu worker/);
  assert.match(getMeetingStatusMessage("transcribing"), /Audio sedang ditranskripsikan/);
  assert.match(getMeetingStatusMessage("summarizing"), /Worker sedang menyusun draf/);
  assert.match(getMeetingStatusMessage("ready"), /siap ditinjau/);
  assert.equal(getMeetingStatusLabel("ready", null, true), "Transkrip siap ditinjau");
  assert.equal(getMeetingStatusMessage("ready", null, true), "Transkrip siap ditinjau dan dapat disunting.");
  assert.equal(getMeetingStatusLabel("failed", "transcription_failed"), "Transkripsi gagal");
  assert.match(getMeetingStatusMessage("failed", "transcription_failed"), /coba transkripsi lagi/);
  assert.match(getMeetingStatusMessage("failed", "summary_failed"), /Transkrip tetap tersimpan/);
  assert.doesNotMatch(getMeetingStatusMessage("failed", "provider_token_xyz"), /provider_token_xyz/);
});

test("meeting detail hides empty notes for transcript-only results and preserves summary failure retry", () => {
  assert.equal(shouldShowMeetingNotes(null, null), false);
  assert.equal(shouldShowMeetingNotes(null, "transcription_failed"), false);
  assert.equal(shouldShowMeetingNotes(null, "summary_failed"), true);
  assert.equal(shouldShowMeetingNotes(null, "summary_failed", true), false);
  assert.equal(shouldShowMeetingNotes({ summary: "Stored" }, null), true);
});
