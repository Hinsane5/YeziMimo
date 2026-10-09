import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const migration = readFileSync("supabase/migrations/20261009000000_meetings_and_jobs.sql", "utf8");

function getPolicySql(name: string) {
  const start = migration.indexOf(`create policy "${name}"`);
  assert.notEqual(start, -1, `missing policy: ${name}`);
  const end = migration.indexOf(";", start);
  assert.notEqual(end, -1, `unterminated policy: ${name}`);
  return migration.slice(start, end + 1);
}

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

test("authenticated meeting writes cannot modify worker-managed result fields", () => {
  assert.match(migration, /revoke all on public\.meetings from public, anon, authenticated/i);
  assert.match(migration, /grant insert \(owner_id, title, meeting_date\) on public\.meetings to authenticated/i);
  assert.match(migration, /grant update \(title, meeting_date\) on public\.meetings to authenticated/i);
  assert.doesNotMatch(migration, /grant select, insert, update, delete on public\.meetings to authenticated/i);
});

test("meeting and job policies scope each authenticated operation to the owner", () => {
  assert.match(getPolicySql("Owners can read their meetings"), /for select to authenticated[\s\S]*using \(owner_id = \(select auth\.uid\(\)\)\)/i);
  assert.match(getPolicySql("Owners can create their meetings"), /for insert to authenticated[\s\S]*with check \(owner_id = \(select auth\.uid\(\)\)\)/i);
  assert.match(getPolicySql("Owners can update their meetings"), /for update to authenticated[\s\S]*using \(owner_id = \(select auth\.uid\(\)\)\)[\s\S]*with check \(owner_id = \(select auth\.uid\(\)\)\)/i);
  assert.match(getPolicySql("Owners can delete their meetings"), /for delete to authenticated[\s\S]*using \(owner_id = \(select auth\.uid\(\)\)\)/i);

  const readJobsPolicy = getPolicySql("Owners can read jobs for their meetings");
  const enqueueJobsPolicy = getPolicySql("Owners can enqueue jobs for their meetings");
  assert.match(readJobsPolicy, /meetings\.id = jobs\.meeting_id[\s\S]*meetings\.owner_id = \(select auth\.uid\(\)\)/i);
  assert.match(enqueueJobsPolicy, /status = 'queued'[\s\S]*meetings\.owner_id = \(select auth\.uid\(\)\)/i);
});

test("every authenticated Storage operation checks the owner and meeting path", () => {
  const policies = [
    ["Owners can read audio for their meetings", "select"],
    ["Owners can upload audio for their meetings", "insert"],
    ["Owners can update audio for their meetings", "update"],
    ["Owners can delete audio for their meetings", "delete"],
  ] as const;

  for (const [name, operation] of policies) {
    const sql = getPolicySql(name);
    assert.match(sql, new RegExp(`on storage\\.objects for ${operation} to authenticated`, "i"));
    assert.match(sql, /bucket_id = 'meeting-audio'/i);
    assert.match(sql, /storage\.foldername\(name\)\)\[1\] = \(select auth\.uid\(\)\)::text/i);
    assert.match(sql, /meetings\.id::text = \(storage\.foldername\(name\)\)\[2\][\s\S]*meetings\.owner_id = \(select auth\.uid\(\)\)/i);
  }
});
