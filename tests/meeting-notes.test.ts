import assert from "node:assert/strict";
import { test } from "node:test";
import { isMeetingNotesDraft, parseMeetingNotesDraft } from "../src/lib/meetings/notes";

const transcript = "Kita sepakat mengirim rancangan pada Jumat. Rina akan mengirim rancangan pada Jumat.";
const draft = {
  summary: "Tim menyepakati pengiriman rancangan.",
  decisions: [{ decision: "Rancangan dikirim pada Jumat.", evidence_text: "Kita sepakat mengirim rancangan pada Jumat." }],
  action_items: [{
    task: "Mengirim rancangan.",
    owner: "Rina",
    due_date: "Jumat",
    evidence_text: "Rina akan mengirim rancangan pada Jumat.",
  }],
};

test("meeting note parser accepts the defined shape with cited transcript evidence", () => {
  assert.deepEqual(parseMeetingNotesDraft(JSON.stringify(draft), transcript), draft);
  assert.equal(isMeetingNotesDraft(draft), true);
  assert.equal(isMeetingNotesDraft({ summary: "only a summary" }), false);
  assert.deepEqual(parseMeetingNotesDraft(JSON.stringify({ summary: "Tidak ada keputusan.", decisions: [], action_items: [] }), transcript), {
    summary: "Tidak ada keputusan.", decisions: [], action_items: [],
  });
});

test("meeting note parser rejects invented evidence, owners, and deadlines", () => {
  const inventedEvidence = structuredClone(draft);
  inventedEvidence.decisions[0].evidence_text = "Rapat dibatalkan.";
  assert.throws(() => parseMeetingNotesDraft(JSON.stringify(inventedEvidence), transcript), /invalid_notes_evidence/);

  const inventedOwner = structuredClone(draft);
  inventedOwner.action_items[0].owner = "Budi";
  assert.throws(() => parseMeetingNotesDraft(JSON.stringify(inventedOwner), transcript), /invalid_notes_evidence/);

  const inventedDeadline = structuredClone(draft);
  inventedDeadline.action_items[0].due_date = "Senin";
  assert.throws(() => parseMeetingNotesDraft(JSON.stringify(inventedDeadline), transcript), /invalid_notes_evidence/);

  const partialName = structuredClone(draft);
  partialName.action_items[0].owner = "Rin";
  assert.throws(() => parseMeetingNotesDraft(JSON.stringify(partialName), transcript), /invalid_notes_evidence/);

  const unexpectedField = { ...draft, unsupported: true };
  assert.throws(() => parseMeetingNotesDraft(JSON.stringify(unexpectedField), transcript), /invalid_notes_output/);
  assert.equal(isMeetingNotesDraft({ summary: " ", decisions: [], action_items: [] }), false);
});
