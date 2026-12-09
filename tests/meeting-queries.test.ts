import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createMeetingForOwner,
  getMeetingForOwner,
  listMeetingsForOwner,
} from "../src/lib/meetings/queries";

function makeClient(result: { data: unknown; error: unknown | null }) {
  const calls: Array<[string, ...unknown[]]> = [];
  const query = {
    select(...args: unknown[]) { calls.push(["select", ...args]); return query; },
    eq(...args: unknown[]) { calls.push(["eq", ...args]); return query; },
    or(...args: unknown[]) { calls.push(["or", ...args]); return query; },
    order(...args: unknown[]) { calls.push(["order", ...args]); return Promise.resolve(result); },
    insert(...args: unknown[]) { calls.push(["insert", ...args]); return query; },
    delete() { calls.push(["delete"]); return query; },
    maybeSingle() { calls.push(["maybeSingle"]); return Promise.resolve(result); },
    single() { calls.push(["single"]); return Promise.resolve(result); },
  };
  const client = { from(table: string) { calls.push(["from", table]); return query; } } as unknown as SupabaseClient;

  return { client, calls };
}

test("meeting list query always scopes results to the verified owner", async () => {
  const result = { data: [{ id: "meeting-1" }], error: null };
  const { client, calls } = makeClient(result);

  assert.deepEqual(await listMeetingsForOwner(client, "owner-1"), result);
  assert.ok(calls.some(([method, column, value]) => method === "eq" && column === "owner_id" && value === "owner-1"));
  assert.ok(calls.some(([method, ...args]) => method === "order" && args[0] === "created_at"));
  assert.ok(!calls.some(([method]) => method === "or"));
});

test("meeting list search scopes to verified owner and sanitizes filter syntax", async () => {
  const result = { data: [{ id: "meeting-2" }], error: null };
  const { client, calls } = makeClient(result);

  assert.deepEqual(await listMeetingsForOwner(client, "owner-1", "  koordinasi, (100%)_tim  "), result);
  assert.ok(calls.some(([method, column, value]) => method === "eq" && column === "owner_id" && value === "owner-1"));
  const orCall = calls.find(([method]) => method === "or");
  assert.ok(orCall, "expected an .or() search filter");
  const filter = String(orCall[1]);
  assert.match(filter, /title\.ilike\.%koordinasi 100 tim%/);
  assert.match(filter, /edited_transcript\.ilike\.%koordinasi 100 tim%/);
  assert.match(filter, /raw_transcript\.ilike\.%koordinasi 100 tim%/);
});

test("meeting detail query requires both the meeting id and owner id", async () => {
  const { client, calls } = makeClient({ data: { id: "meeting-1" }, error: null });

  await getMeetingForOwner(client, "meeting-1", "owner-1");

  assert.ok(calls.some(([method, column, value]) => method === "eq" && column === "id" && value === "meeting-1"));
  assert.ok(calls.some(([method, column, value]) => method === "eq" && column === "owner_id" && value === "owner-1"));
  assert.ok(calls.some(([method, columns]) => method === "select" && String(columns).includes("notes_needs_regeneration")));
});

test("meeting creation persists the verified owner rather than a form-supplied owner", async () => {
  const { client, calls } = makeClient({ data: { id: "meeting-1" }, error: null });

  await createMeetingForOwner(client, "owner-1", "Rapat", "2026-10-09");

  assert.deepEqual(calls.find(([method]) => method === "insert"), [
    "insert",
    { owner_id: "owner-1", title: "Rapat", meeting_date: "2026-10-09" },
  ]);
});
