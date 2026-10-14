import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { test } from "node:test";

const execFileAsync = promisify(execFile);
const databaseUrl = process.env.MEETING_TEST_DATABASE_URL;
const migrationFiles = [
  "20261009000000_meetings_and_jobs.sql",
  "20261009120000_finalize_audio_upload.sql",
  "20261009130000_transcription_worker.sql",
  "20261009140000_structured_meeting_notes.sql",
  "20261009150000_release_jobs_on_worker_shutdown.sql",
  "20261009160000_restrict_client_job_enqueue.sql",
  "20261009170000_meeting_edits_and_export.sql",
  "20261009180000_retry_transcription.sql",
  "20261009190000_deferred_audio_cleanup.sql",
  "20261009200000_fix_meeting_edit_jsonb.sql",
  "20261014120000_qwen_transcription_only.sql",
];

const bootstrapSql = `
do $$ begin
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
create schema if not exists auth;
create schema if not exists storage;
create table if not exists auth.users (id uuid primary key);
create or replace function auth.uid() returns uuid
language sql stable
as $$ select nullif(pg_catalog.current_setting('request.jwt.claim.sub', true), '')::uuid $$;
create table if not exists storage.buckets (
  id text primary key,
  name text not null,
  public boolean not null default false,
  file_size_limit bigint,
  allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text not null,
  name text not null
);
create or replace function storage.foldername(object_name text) returns text[]
language sql immutable
as $$ select (pg_catalog.string_to_array(object_name, '/'))[1:pg_catalog.array_length(pg_catalog.string_to_array(object_name, '/'), 1) - 1] $$;
`;

async function psql(args: string[]) {
  if (!databaseUrl) throw new Error("meeting_test_database_url_required");
  try {
    const { stdout } = await execFileAsync("psql", [databaseUrl, "-X", "-A", "-t", "-q", "-v", "ON_ERROR_STOP=1", ...args], {
      encoding: "utf8",
    });
    return stdout.trim();
  } catch (error) {
    const details = error && typeof error === "object" && "stderr" in error ? String(error.stderr) : "";
    throw new Error(`meeting_rpc_integration_failed; check psql and the disposable PostgreSQL database. ${details.replaceAll(databaseUrl, "<database-url>").trim()}`);
  }
}

async function query(sql: string) {
  return psql(["-c", sql]);
}

async function runMigrations() {
  await psql(["-c", bootstrapSql]);
  for (const file of migrationFiles) {
    await psql(["-f", join(process.cwd(), "supabase/migrations", file)]);
  }
}

function insertMeeting(ownerId: string, title: string) {
  return query(`insert into public.meetings (owner_id, title, meeting_date) values ('${ownerId}', '${title}', date '2026-10-09') returning id::text`);
}

function finalizeAudio(ownerId: string, meetingId: string) {
  return query(`select public.finalize_meeting_audio(
    '${ownerId}', '${meetingId}', '${ownerId}/${meetingId}/audio', 'audio/mpeg', 100
  )`);
}

function claimSql(functionName: "claim_transcription_job" | "claim_summarization_job") {
  return `select job_id::text || ':' || lease_token::text from public.${functionName}()`;
}

test("PostgreSQL job RPCs enforce idempotency, exclusive claims, leases, retries, and owner-scoped summary retry", {
  skip: !databaseUrl ? "Set MEETING_TEST_DATABASE_URL to a disposable PostgreSQL database." : false,
}, async () => {
  await runMigrations();
  assert.equal(await query("select has_table_privilege('authenticated', 'public.jobs', 'INSERT')"), "f");
  assert.equal(await query("select count(*) from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'jobs' and policyname = 'Owners can enqueue jobs for their meetings'"), "0");
  const ownerId = randomUUID();
  const otherOwnerId = randomUUID();
  const prefix = `rpc-test-${randomUUID()}`;
  await query(`insert into auth.users (id) values ('${ownerId}'), ('${otherOwnerId}')`);

  const meetingIds: string[] = [];
  try {
    const idempotentMeetingId = await insertMeeting(ownerId, `${prefix}-idempotent`);
    meetingIds.push(idempotentMeetingId);
    assert.equal(await finalizeAudio(ownerId, idempotentMeetingId), "created");
    assert.equal(await finalizeAudio(ownerId, idempotentMeetingId), "existing");
    assert.equal(await query(`select count(*) from public.jobs where meeting_id = '${idempotentMeetingId}' and kind = 'transcribe'`), "1");

    const concurrentMeetingId = await insertMeeting(ownerId, `${prefix}-concurrent`);
    meetingIds.push(concurrentMeetingId);
    await finalizeAudio(ownerId, concurrentMeetingId);
    await query(`update public.jobs set status = 'completed' where meeting_id = '${idempotentMeetingId}' and kind = 'transcribe'`);
    const [claimA, claimB] = await Promise.all([query(claimSql("claim_transcription_job")), query(claimSql("claim_transcription_job"))]);
    const claims = [claimA, claimB].filter(Boolean);
    assert.equal(claims.length, 1, "concurrent workers must receive at most one copy of a single queued job");
    const [claimedJobId, originalToken] = claims[0].split(":");
    assert.ok(claimedJobId && originalToken);

    await query(`update public.jobs set lease_until = pg_catalog.now() - interval '1 second' where id = '${claimedJobId}'`);
    const replacement = (await query(claimSql("claim_transcription_job"))).split(":");
    assert.equal(replacement[0], claimedJobId);
    const replacementToken = replacement[1];
    assert.ok(replacementToken && replacementToken !== originalToken);
    assert.equal(await query(`select public.complete_transcription_job('${claimedJobId}', '${originalToken}', 'stale transcript')`), "f");
    assert.equal(await query(`select public.complete_transcription_job('${claimedJobId}', '${replacementToken}', 'Kita sepakat mengirim rancangan.')`), "t");

    const retryMeetingId = await insertMeeting(ownerId, `${prefix}-retry`);
    meetingIds.push(retryMeetingId);
    await finalizeAudio(ownerId, retryMeetingId);
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const [jobId, leaseToken] = (await query(claimSql("claim_transcription_job"))).split(":");
      assert.ok(jobId && leaseToken);
      assert.equal(await query(`select public.fail_transcription_job('${jobId}', '${leaseToken}')`), attempt === 3 ? "failed" : "retry");
    }
    assert.equal(await query(`select status || ':' || error_code from public.meetings where id = '${retryMeetingId}'`), "failed:transcription_failed");
    assert.equal(await query(`select attempts from public.jobs where meeting_id = '${retryMeetingId}' and kind = 'transcribe'`), "3");

    const retryTranscriptionAsOtherOwner = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${otherOwnerId}', false); select public.retry_meeting_transcription('${retryMeetingId}')`);
    assert.equal(retryTranscriptionAsOtherOwner.split("\n").at(-1), "f");
    const retryTranscriptionAsOwner = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${ownerId}', false); select public.retry_meeting_transcription('${retryMeetingId}')`);
    assert.equal(retryTranscriptionAsOwner.split("\n").at(-1), "t");
    const repeatedRetryAsOwner = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${ownerId}', false); select public.retry_meeting_transcription('${retryMeetingId}')`);
    assert.equal(repeatedRetryAsOwner.split("\n").at(-1), "t", "repeated retry requests must reuse the active job");
    assert.equal(await query(`select status || ':' || attempts from public.jobs where meeting_id = '${retryMeetingId}' and kind = 'transcribe'`), "queued:0");
    assert.equal(await query(`select count(*) from public.jobs where meeting_id = '${retryMeetingId}' and kind = 'transcribe' and status in ('queued', 'processing')`), "1");
    // Keep the verified retry from consuming the later shutdown-release fixture's worker claim.
    await query(`update public.jobs set status = 'completed' where meeting_id = '${retryMeetingId}' and kind = 'transcribe'`);
    assert.equal(await query("select has_function_privilege('anon', 'public.retry_meeting_transcription(uuid)', 'EXECUTE')"), "f");

    const [summaryJobId, summaryToken] = (await query(claimSql("claim_summarization_job"))).split(":");
    assert.ok(summaryJobId && summaryToken);
    for (let attempt = 1; attempt <= 3; attempt += 1) {
      const token = attempt === 1 ? summaryToken : (await query(claimSql("claim_summarization_job"))).split(":")[1];
      assert.ok(token);
      assert.equal(await query(`select public.fail_summarization_job('${summaryJobId}', '${token}')`), attempt === 3 ? "failed" : "retry");
    }

    const retryAsOtherOwner = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${otherOwnerId}', false); select public.retry_meeting_summary('${concurrentMeetingId}')`);
    assert.equal(retryAsOtherOwner.split("\n").at(-1), "f");
    const retryAsOwner = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${ownerId}', false); select public.retry_meeting_summary('${concurrentMeetingId}')`);
    assert.equal(retryAsOwner.split("\n").at(-1), "t");
    assert.equal(await query(`select status || ':' || coalesce(error_code, '') from public.meetings where id = '${concurrentMeetingId}'`), "summarizing:");
    assert.equal(await query(`select status || ':' || attempts from public.jobs where meeting_id = '${concurrentMeetingId}' and kind = 'summarize'`), "queued:0");
    await query(`update public.jobs set status = 'completed' where meeting_id = '${concurrentMeetingId}' and kind = 'summarize'`);

    const releaseMeetingId = await insertMeeting(ownerId, `${prefix}-shutdown-release`);
    meetingIds.push(releaseMeetingId);
    await finalizeAudio(ownerId, releaseMeetingId);
    const [releaseJobId, releaseToken] = (await query(claimSql("claim_transcription_job"))).split(":");
    assert.ok(releaseJobId && releaseToken);
    assert.equal(await query(`select public.release_processing_job('${releaseJobId}', '00000000-0000-0000-0000-000000000000')`), "f");
    assert.equal(await query(`select public.release_processing_job('${releaseJobId}', '${releaseToken}')`), "t");
    assert.equal(await query(`select status || ':' || attempts from public.jobs where id = '${releaseJobId}'`), "queued:0");
    assert.equal(await query(`select status from public.meetings where id = '${releaseMeetingId}'`), "queued");

    const [transcribeAgainId, transcribeAgainToken] = (await query(claimSql("claim_transcription_job"))).split(":");
    assert.equal(transcribeAgainId, releaseJobId);
    assert.ok(transcribeAgainToken);
    assert.equal(await query(`select public.complete_transcription_job('${transcribeAgainId}', '${transcribeAgainToken}', 'Transkrip untuk uji pelepasan.')`), "t");
    const [summaryReleaseJobId, summaryReleaseToken] = (await query(claimSql("claim_summarization_job"))).split(":");
    assert.ok(summaryReleaseJobId && summaryReleaseToken);
    assert.equal(await query(`select public.release_processing_job('${summaryReleaseJobId}', '${summaryReleaseToken}')`), "t");
    assert.equal(await query(`select meeting_id from public.jobs where id = '${summaryReleaseJobId}'`), releaseMeetingId);
    assert.equal(await query(`select status || ':' || attempts from public.jobs where id = '${summaryReleaseJobId}'`), "queued:0");
    assert.equal(await query(`select status from public.meetings where id = '${releaseMeetingId}'`), "summarizing");
  } finally {
    if (meetingIds.length) await query(`delete from public.meetings where id in (${meetingIds.map((id) => `'${id}'`).join(",")})`);
    await query(`delete from auth.users where id in ('${ownerId}', '${otherOwnerId}')`);
  }
});

test("Qwen completion rejects stale leases, preserves transcript edits, and creates no summary job", {
  skip: !databaseUrl ? "Set MEETING_TEST_DATABASE_URL to a disposable PostgreSQL database." : false,
}, async () => {
  await runMigrations();
  const ownerId = randomUUID();
  await query(`insert into auth.users (id) values ('${ownerId}')`);
  const meetingId = await insertMeeting(ownerId, `rpc-qwen-${randomUUID()}`);

  try {
    await finalizeAudio(ownerId, meetingId);
    const [jobId, oldToken] = (await query(claimSql("claim_transcription_job"))).split(":");
    assert.ok(jobId && oldToken);

    await query(`update public.jobs set lease_until = pg_catalog.now() - interval '1 second' where id = '${jobId}'`);
    assert.equal(await query(`select public.complete_qwen_transcription_job('${jobId}', '${oldToken}', 'stale transcript')`), "f");
    const [replacementJobId, replacementToken] = (await query(claimSql("claim_transcription_job"))).split(":");
    assert.equal(replacementJobId, jobId);
    assert.ok(replacementToken && replacementToken !== oldToken);
    assert.equal(await query(`select public.complete_qwen_transcription_job('${jobId}', '${oldToken}', 'stale transcript')`), "f");

    await query(`update public.meetings set edited_transcript = 'Koreksi pengguna' where id = '${meetingId}'`);
    assert.equal(await query(`select public.complete_qwen_transcription_job('${jobId}', '${replacementToken}', 'Transkrip mentah Qwen')`), "t");
    assert.equal(await query(`select status || ':' || raw_transcript || ':' || edited_transcript from public.meetings where id = '${meetingId}'`), "ready:Transkrip mentah Qwen:Koreksi pengguna");
    assert.equal(await query(`select status from public.jobs where id = '${jobId}'`), "completed");
    assert.equal(await query(`select count(*) from public.jobs where meeting_id = '${meetingId}' and kind = 'summarize'`), "0");

    const duplicateToken = randomUUID();
    await query(`update public.jobs set status = 'processing', lease_token = '${duplicateToken}', lease_until = pg_catalog.now() + interval '1 minute' where id = '${jobId}'`);
    assert.equal(await query(`select public.complete_qwen_transcription_job('${jobId}', '${duplicateToken}', 'transkrip berbeda')`), "t");
    assert.equal(await query(`select raw_transcript || ':' || edited_transcript from public.meetings where id = '${meetingId}'`), "Transkrip mentah Qwen:Koreksi pengguna");
    assert.equal(await query(`select count(*) from public.jobs where meeting_id = '${meetingId}' and kind = 'summarize'`), "0");
    assert.equal(await query("select has_function_privilege('authenticated', 'public.complete_qwen_transcription_job(uuid,uuid,text)', 'EXECUTE')"), "f");
    assert.equal(await query("select has_function_privilege('service_role', 'public.complete_qwen_transcription_job(uuid,uuid,text)', 'EXECUTE')"), "t");
  } finally {
    await query(`delete from public.meetings where id = '${meetingId}'`);
    await query(`delete from auth.users where id = '${ownerId}'`);
  }
});

test("meeting edits preserve raw transcripts, keep user notes, and require the meeting owner", {
  skip: !databaseUrl ? "Set MEETING_TEST_DATABASE_URL to a disposable PostgreSQL database." : false,
}, async () => {
  await runMigrations();
  const ownerId = randomUUID();
  const otherOwnerId = randomUUID();
  await query(`insert into auth.users (id) values ('${ownerId}'), ('${otherOwnerId}')`);

  const editedMeetingId = await insertMeeting(ownerId, `rpc-edit-${randomUUID()}`);
  const earlyTranscriptEditId = await insertMeeting(ownerId, `rpc-edit-before-summary-${randomUUID()}`);
  try {
    const draft = `'{"summary":"Ringkasan awal","decisions":[],"action_items":[]}'::jsonb`;
    await query(`update public.meetings set raw_transcript = 'Transkrip asli', notes_json = ${draft} where id = '${editedMeetingId}'`);
    const saveNotes = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${ownerId}', false); select public.save_meeting_edits(
      '${editedMeetingId}', false, null, true,
      '{"summary":"Ringkasan yang diedit","decisions":[],"action_items":[]}'::jsonb
    )`);
    assert.equal(saveNotes.split("\n").at(-1), "t");

    const foreignSave = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${otherOwnerId}', false); select public.save_meeting_edits('${editedMeetingId}', true, 'Percobaan akses', false, null)`);
    assert.equal(foreignSave.split("\n").at(-1), "f");
    const saveTranscript = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${ownerId}', false); select public.save_meeting_edits('${editedMeetingId}', true, 'Transkrip revisi', false, null)`);
    assert.equal(saveTranscript.split("\n").at(-1), "t");
    assert.equal(await query(`select raw_transcript || ':' || edited_transcript || ':' || (notes_json->>'summary') || ':' || notes_needs_regeneration::text from public.meetings where id = '${editedMeetingId}'`), "Transkrip asli:Transkrip revisi:Ringkasan yang diedit:true");

    await query(`update public.meetings set raw_transcript = 'Transkrip asli', edited_transcript = 'Transkrip revisi' where id = '${earlyTranscriptEditId}'`);
    await query(`update public.meetings set notes_json = ${draft} where id = '${earlyTranscriptEditId}'`);
    assert.equal(await query(`select notes_needs_regeneration from public.meetings where id = '${earlyTranscriptEditId}'`), "t");
    assert.equal(await query("select has_function_privilege('anon', 'public.save_meeting_edits(uuid,boolean,text,boolean,jsonb)', 'EXECUTE')"), "f");
    assert.equal(await query("select has_function_privilege('authenticated', 'public.save_meeting_edits(uuid,boolean,text,boolean,jsonb)', 'EXECUTE')"), "t");
  } finally {
    await query(`delete from public.meetings where id in ('${editedMeetingId}', '${earlyTranscriptEditId}')`);
    await query(`delete from auth.users where id in ('${ownerId}', '${otherOwnerId}')`);
  }
});

test("meeting deletion is owner scoped and leaves a delayed private audio cleanup task", {
  skip: !databaseUrl ? "Set MEETING_TEST_DATABASE_URL to a disposable PostgreSQL database." : false,
}, async () => {
  await runMigrations();
  const ownerId = randomUUID();
  const otherOwnerId = randomUUID();
  await query(`insert into auth.users (id) values ('${ownerId}'), ('${otherOwnerId}')`);
  const deletedMeetingId = await insertMeeting(ownerId, `rpc-delete-${randomUUID()}`);

  try {
    const foreignDelete = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${otherOwnerId}', false); select public.delete_meeting_and_schedule_audio_cleanup('${deletedMeetingId}')`);
    assert.equal(foreignDelete.split("\n").at(-1), "f");
    assert.equal(await query(`select count(*) from public.meetings where id = '${deletedMeetingId}'`), "1");
    assert.equal(await query(`select count(*) from public.pending_audio_deletions where meeting_id = '${deletedMeetingId}'`), "0");

    const ownerDelete = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${ownerId}', false); select public.delete_meeting_and_schedule_audio_cleanup('${deletedMeetingId}')`);
    assert.equal(ownerDelete.split("\n").at(-1), "t");
    assert.equal(await query(`select count(*) from public.meetings where id = '${deletedMeetingId}'`), "0");
    assert.equal(await query(`select owner_id || ':' || meeting_id from public.pending_audio_deletions where meeting_id = '${deletedMeetingId}'`), `${ownerId}:${deletedMeetingId}`);
    assert.equal(await query(`select delete_after > clock_timestamp() + interval '26 hours' from public.pending_audio_deletions where meeting_id = '${deletedMeetingId}'`), "t");

    const repeatedDelete = await query(`select pg_catalog.set_config('request.jwt.claim.sub', '${ownerId}', false); select public.delete_meeting_and_schedule_audio_cleanup('${deletedMeetingId}')`);
    assert.equal(repeatedDelete.split("\n").at(-1), "t");
    assert.equal(await query("select has_function_privilege('anon', 'public.delete_meeting_and_schedule_audio_cleanup(uuid)', 'EXECUTE')"), "f");
    assert.equal(await query("select has_table_privilege('authenticated', 'public.pending_audio_deletions', 'SELECT')"), "f");
    assert.equal(await query("select has_table_privilege('authenticated', 'public.meetings', 'DELETE')"), "f");
    assert.equal(await query("select has_table_privilege('service_role', 'public.pending_audio_deletions', 'SELECT')"), "t");
    assert.equal(await query("select has_table_privilege('service_role', 'public.pending_audio_deletions', 'DELETE')"), "t");
  } finally {
    await query(`delete from public.pending_audio_deletions where meeting_id = '${deletedMeetingId}'`);
    await query(`delete from auth.users where id in ('${ownerId}', '${otherOwnerId}')`);
  }
});
