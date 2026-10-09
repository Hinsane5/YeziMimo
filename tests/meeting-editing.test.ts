import assert from "node:assert/strict";
import { test } from "node:test";
import { buildMeetingMarkdown, buildMeetingText } from "../src/lib/meetings/export";
import { parseEditableMeetingNotes, validateEditedTranscript } from "../src/lib/meetings/editing";
import type { MeetingNotesDraft } from "../src/lib/meetings/notes";

const notes: MeetingNotesDraft = {
  summary: "Tim menyepakati rancangan akhir.",
  decisions: [{ decision: "Rancangan dikirim Jumat.", evidence_text: "Kita sepakat mengirim rancangan pada Jumat." }],
  action_items: [{ task: "Mengirim rancangan.", owner: "Rina", due_date: "Jumat", evidence_text: "Rina akan mengirim rancangan pada Jumat." }],
};

test("editable meeting notes accept the complete draft shape and normalize edited fields", () => {
  const result = parseEditableMeetingNotes(JSON.stringify({
    ...notes,
    summary: "  Ringkasan diperbarui.  ",
    action_items: [{ ...notes.action_items[0], owner: "  " }],
  }));

  assert.deepEqual(result, {
    ok: true,
    value: {
      ...notes,
      summary: "Ringkasan diperbarui.",
      action_items: [{ ...notes.action_items[0], owner: "" }],
    },
  });
});

test("editable meeting notes reject incomplete, malformed, and oversized content", () => {
  assert.deepEqual(parseEditableMeetingNotes("not json"), { ok: false, reason: "invalid" });
  assert.deepEqual(parseEditableMeetingNotes(JSON.stringify({ ...notes, summary: " " })), { ok: false, reason: "invalid" });
  assert.deepEqual(parseEditableMeetingNotes(JSON.stringify({
    ...notes,
    decisions: [{ ...notes.decisions[0], evidence_text: "" }],
  })), { ok: false, reason: "invalid" });
  assert.deepEqual(parseEditableMeetingNotes(JSON.stringify({ ...notes, summary: "x".repeat(20_001) })), { ok: false, reason: "too_large" });
  assert.equal(validateEditedTranscript("x".repeat(500_000)), true);
  assert.equal(validateEditedTranscript("x".repeat(500_001)), false);
});

test("meeting exports include the saved title, date, summary, decisions, and follow-up details", () => {
  const markdown = buildMeetingMarkdown({ title: "Rapat desain", meetingDate: "2026-10-09", notes });
  const text = buildMeetingText({ title: "Rapat desain", meetingDate: "2026-10-09", notes });

  for (const content of [markdown, text]) {
    assert.match(content, /Rapat desain/);
    assert.match(content, /9 Oktober 2026/);
    assert.match(content, /Ringkasan diperbarui|Tim menyepakati rancangan akhir/);
    assert.match(content, /Rancangan dikirim Jumat/);
    assert.match(content, /Mengirim rancangan/);
    assert.match(content, /Penanggung jawab: Rina/);
    assert.match(content, /Tenggat: Jumat/);
    assert.match(content, /Bukti transkrip:/);
  }
  assert.match(markdown, /^# Rapat desain/m);
  assert.match(text, /^Rapat desain/m);
});

test("meeting exports make missing owners and deadlines explicit", () => {
  const emptyValues: MeetingNotesDraft = {
    summary: "Ringkasan.",
    decisions: [],
    action_items: [{ task: "Tugas.", owner: "", due_date: "", evidence_text: "Tugas ini disepakati." }],
  };
  const markdown = buildMeetingMarkdown({ title: "Rapat", meetingDate: "2026-10-09", notes: emptyValues });

  assert.match(markdown, /Penanggung jawab: Belum disebut/);
  assert.match(markdown, /Tenggat: Belum disebut/);
  assert.match(markdown, /Belum ada keputusan yang dicatat/);
});
