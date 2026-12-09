import assert from "node:assert/strict";
import { test } from "node:test";
import { createMeetingExportHandler } from "../src/lib/meetings/export-route";

const meetingId = "123e4567-e89b-42d3-a456-426614174000";
const notes = {
  summary: "Ringkasan rapat.",
  decisions: [{ decision: "Rancangan disetujui.", evidence_text: "Kita menyetujui rancangan." }],
  action_items: [],
};
const meeting = { title: "Rapat desain", meeting_date: "2026-10-09", notes_json: notes };
const request = (format: string) => new Request(`https://example.test/api/meetings/${meetingId}/export?format=${format}`);

test("meeting export requires a verified user and does not read private meeting data", async () => {
  let reads = 0;
  const handler = createMeetingExportHandler({
    async getVerifiedUser() { return null; },
    async getMeetingForOwner() { reads += 1; return { data: meeting, error: false }; },
  });

  const response = await handler(request("text"), meetingId);
  assert.equal(response.status, 401);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(reads, 0);
});

test("meeting export uses the verified owner's lookup and returns private Markdown headers", async () => {
  let lookup: [string, string] | null = null;
  const handler = createMeetingExportHandler({
    async getVerifiedUser() { return { id: "owner-1" }; },
    async getMeetingForOwner(id, ownerId) { lookup = [id, ownerId]; return { data: meeting, error: false }; },
  });

  const response = await handler(request("markdown"), meetingId);
  assert.equal(response.status, 200);
  assert.equal(lookup?.[0], meetingId);
  assert.equal(lookup?.[1], "owner-1");
  assert.match(response.headers.get("content-type") ?? "", /^text\/markdown; charset=utf-8$/);
  assert.match(response.headers.get("content-disposition") ?? "", /filename="notulen\.md"/);
  assert.match(response.headers.get("content-disposition") ?? "", /filename\*=UTF-8''Rapat%20desain\.md/);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(await response.text(), /# Rapat desain/);
});

test("meeting export returns UTF-8 plain text for the text format", async () => {
  const handler = createMeetingExportHandler({
    async getVerifiedUser() { return { id: "owner-1" }; },
    async getMeetingForOwner() { return { data: meeting, error: false }; },
  });

  const response = await handler(request("text"), meetingId);
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/plain; charset=utf-8$/);
  assert.match(response.headers.get("content-disposition") ?? "", /filename="notulen\.txt"/);
  assert.match(await response.text(), /^Rapat desain/m);
});

test("meeting export returns PDF with latest edited transcript and draft warning", async () => {
  const handler = createMeetingExportHandler({
    async getVerifiedUser() { return { id: "owner-1" }; },
    async getMeetingForOwner() {
      return {
        data: {
          ...meeting,
          raw_transcript: "Transkrip mentah lama.",
          edited_transcript: "Revisi transkrip terbaru yang disetujui.",
        },
        error: false,
      };
    },
  });

  const response = await handler(request("pdf"), meetingId);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("content-type"), "application/pdf");
  assert.match(response.headers.get("content-disposition") ?? "", /filename="notulen\.pdf"/);
  assert.match(response.headers.get("content-disposition") ?? "", /filename\*=UTF-8''Rapat%20desain\.pdf/);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  const body = Buffer.from(await response.arrayBuffer()).toString("latin1");
  assert.ok(body.startsWith("%PDF-1.4\n"));
  assert.match(body, /Draf .* periksa sebelum digunakan/);
  assert.match(body, /Revisi transkrip terbaru yang disetujui/);
  assert.doesNotMatch(body, /Transkrip mentah lama/);
});

test("meeting export returns DOCX archive with private download headers", async () => {
  const handler = createMeetingExportHandler({
    async getVerifiedUser() { return { id: "owner-1" }; },
    async getMeetingForOwner() {
      return {
        data: {
          ...meeting,
          raw_transcript: "Transkrip mentah.",
          edited_transcript: null,
        },
        error: false,
      };
    },
  });

  const response = await handler(request("docx"), meetingId);
  assert.equal(response.status, 200);
  assert.equal(
    response.headers.get("content-type"),
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  );
  assert.match(response.headers.get("content-disposition") ?? "", /filename="notulen\.docx"/);
  assert.match(response.headers.get("content-disposition") ?? "", /filename\*=UTF-8''Rapat%20desain\.docx/);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  const bytes = new Uint8Array(await response.arrayBuffer());
  assert.equal(bytes[0], 0x50);
  assert.equal(bytes[1], 0x4b);
});

test("meeting export hides missing, foreign, invalid, and unavailable drafts", async () => {
  let reads = 0;
  const handler = createMeetingExportHandler({
    async getVerifiedUser() { return { id: "owner-1" }; },
    async getMeetingForOwner() { reads += 1; return { data: null, error: false }; },
  });

  assert.equal((await handler(request("text"), "invalid-id")).status, 404);
  assert.equal((await handler(request("csv"), meetingId)).status, 404);
  assert.equal(reads, 0);
  assert.equal((await handler(request("text"), meetingId)).status, 404);

  const invalidDraftHandler = createMeetingExportHandler({
    async getVerifiedUser() { return { id: "owner-1" }; },
    async getMeetingForOwner() { return { data: { ...meeting, notes_json: { summary: "incomplete" } }, error: false }; },
  });
  assert.equal((await invalidDraftHandler(request("text"), meetingId)).status, 404);
});

test("meeting export reports provider failures safely without caching or exposing errors", async () => {
  const handler = createMeetingExportHandler({
    async getVerifiedUser() { return { id: "owner-1" }; },
    async getMeetingForOwner() { throw new Error("private database endpoint detail"); },
  });

  const response = await handler(request("text"), meetingId);
  assert.equal(response.status, 503);
  assert.equal(response.headers.get("cache-control"), "private, no-store");
  const body = await response.text();
  assert.equal(body, "Export unavailable");
  assert.doesNotMatch(body, /private database endpoint detail/);
});
