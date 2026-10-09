import assert from "node:assert/strict";
import { test } from "node:test";
import { isMeetingNotesDraft, MEETING_NOTES_JSON_SCHEMA, parseMeetingNotesDraft } from "../src/lib/meetings/notes";
import { requestMeetingNotes, SummaryProviderError } from "../src/lib/worker/openai-summary";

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

test("Responses request uses strict Structured Outputs and returns a validated draft", async () => {
  let requestUrl = "";
  let requestInit: RequestInit | undefined;
  const result = await requestMeetingNotes({
    apiKey: "secret-key",
    model: "gpt-5.4-mini",
    transcript,
  }, async (input, init) => {
    requestUrl = String(input);
    requestInit = init;
    return new Response(JSON.stringify({ output_text: JSON.stringify(draft) }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  });

  assert.deepEqual(result, draft);
  assert.equal(requestUrl, "https://api.openai.com/v1/responses");
  assert.equal(requestInit?.method, "POST");
  assert.deepEqual(requestInit?.headers, {
    authorization: "Bearer secret-key",
    "content-type": "application/json",
  });
  const body = JSON.parse(String(requestInit?.body)) as {
    model: string;
    input: Array<{ role: string; content: string }>;
    text: { format: { type: string; name: string; strict: boolean; schema: unknown } };
  };
  assert.equal(body.model, "gpt-5.4-mini");
  assert.equal(body.input[1]?.content, `Transkrip rapat:\n\n${transcript}`);
  assert.equal(body.text.format.type, "json_schema");
  assert.equal(body.text.format.name, "yezimimo_meeting_notes");
  assert.equal(body.text.format.strict, true);
  assert.deepEqual(body.text.format.schema, MEETING_NOTES_JSON_SCHEMA);
});

test("Responses refusal or provider failure is exposed as a safe error", async () => {
  await assert.rejects(
    requestMeetingNotes({ apiKey: "secret", model: "model", transcript }, async () =>
      new Response("private provider diagnostic", { status: 500 })),
    (error: unknown) => {
      assert.ok(error instanceof SummaryProviderError);
      assert.doesNotMatch(error.message, /private provider diagnostic/);
      return true;
    },
  );

  await assert.rejects(
    requestMeetingNotes({ apiKey: "secret", model: "model", transcript }, async () =>
      new Response(JSON.stringify({ output: [{ type: "message", content: [{ type: "refusal", refusal: "private" }] }] }))),
    SummaryProviderError,
  );
});
