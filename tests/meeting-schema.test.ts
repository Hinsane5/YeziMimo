import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const migration = readFileSync("supabase/migrations/20261009000000_meetings_and_jobs.sql", "utf8");

test("meeting and job schema constrains statuses and protects rows with RLS", () => {
  assert.match(migration, /status in \('queued', 'transcribing', 'summarizing', 'ready', 'failed'\)/);
  assert.match(migration, /status in \('queued', 'processing', 'completed', 'failed'\)/);
  assert.match(migration, /alter table public\.meetings enable row level security/i);
  assert.match(migration, /alter table public\.jobs enable row level security/i);
  assert.match(migration, /owner_id = \(select auth\.uid\(\)\)/);
  assert.match(migration, /meetings\.owner_id = \(select auth\.uid\(\)\)/);
  assert.match(migration, /owners can enqueue jobs for their meetings/i);
  assert.match(migration, /jobs\.kind = 'transcribe' and meetings\.audio_path is not null/i);
  assert.match(migration, /jobs\.kind = 'summarize' and meetings\.raw_transcript is not null/i);
});

test("audio bucket is private and Storage policies validate owner and meeting path", () => {
  assert.match(migration, /'meeting-audio',[\s\S]*?'meeting-audio',[\s\S]*?false/);
  assert.match(migration, /storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/);
  assert.match(migration, /meetings\.id::text = \(storage\.foldername\(name\)\)\[2\]/);
  assert.match(migration, /on storage\.objects for delete to authenticated/i);
});
