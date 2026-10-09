import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  createMeetingForOwner,
  deleteMeetingForOwner,
  getMeetingForOwner,
  listMeetingsForOwner,
} from "../src/lib/meetings/queries";

function makeClient(result: { data: unknown; error: unknown | null }) {
  const calls: Array<[string, ...unknown[]]> = [];
  const query = {
    select(...args: unknown[]) { calls.push(["select", ...args]); return query; },
    eq(...args: unknown[]) { calls.push(["eq", ...args]); return query; },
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
});

test("meeting detail and delete queries require both the meeting id and owner id", async () => {
  for (const operation of [getMeetingForOwner, deleteMeetingForOwner]) {
    const { client, calls } = makeClient({ data: { id: "meeting-1" }, error: null });

    await operation(client, "meeting-1", "owner-1");

    assert.ok(calls.some(([method, column, value]) => method === "eq" && column === "id" && value === "meeting-1"));
    assert.ok(calls.some(([method, column, value]) => method === "eq" && column === "owner_id" && value === "owner-1"));
    if (operation === getMeetingForOwner) {
      assert.ok(calls.some(([method, columns]) => method === "select" && String(columns).includes("notes_needs_regeneration")));
    }
  }
});

test("meeting creation persists the verified owner rather than a form-supplied owner", async () => {
  const { client, calls } = makeClient({ data: { id: "meeting-1" }, error: null });

  await createMeetingForOwner(client, "owner-1", "Rapat", "2026-10-09");

  assert.deepEqual(calls.find(([method]) => method === "insert"), [
    "insert",
    { owner_id: "owner-1", title: "Rapat", meeting_date: "2026-10-09" },
  ]);
});
