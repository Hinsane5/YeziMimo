import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const migration = readFileSync("supabase/migrations/20261009000000_meetings_and_jobs.sql", "utf8");
const audioFinalizeMigration = readFileSync("supabase/migrations/20261009120000_finalize_audio_upload.sql", "utf8");
const transcriptionWorkerMigration = readFileSync("supabase/migrations/20261009130000_transcription_worker.sql", "utf8");
const meetingNotesMigration = readFileSync("supabase/migrations/20261009140000_structured_meeting_notes.sql", "utf8");
const shutdownReleaseMigration = readFileSync("supabase/migrations/20261009150000_release_jobs_on_worker_shutdown.sql", "utf8");
const jobEnqueueRestrictionMigration = readFileSync("supabase/migrations/20261009160000_restrict_client_job_enqueue.sql", "utf8");
const meetingEditsMigration = readFileSync("supabase/migrations/20261009170000_meeting_edits_and_export.sql", "utf8");
const retryTranscriptionMigration = readFileSync("supabase/migrations/20261009180000_retry_transcription.sql", "utf8");
const deferredAudioCleanupMigration = readFileSync("supabase/migrations/20261009190000_deferred_audio_cleanup.sql", "utf8");
const qwenTranscriptionOnlyMigration = readFileSync("supabase/migrations/20261014120000_qwen_transcription_only.sql", "utf8");
const largeAudioMigration = readFileSync("supabase/migrations/20261209120000_large_audio_100mb.sql", "utf8");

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
  assert.doesNotMatch(migration, /create policy "Owners can enqueue jobs for their meetings"/i);
  assert.match(migration, /grant select on public\.jobs to authenticated/i);
  assert.doesNotMatch(migration, /grant select, insert on public\.jobs to authenticated/i);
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
  assert.match(readJobsPolicy, /meetings\.id = jobs\.meeting_id[\s\S]*meetings\.owner_id = \(select auth\.uid\(\)\)/i);
  assert.match(jobEnqueueRestrictionMigration, /drop policy if exists "Owners can enqueue jobs for their meetings" on public\.jobs/i);
  assert.match(jobEnqueueRestrictionMigration, /revoke insert on public\.jobs from public, anon, authenticated/i);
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

test("audio finalization validates ownership and attaches audio plus a single job atomically", () => {
  assert.match(audioFinalizeMigration, /create or replace function public\.finalize_meeting_audio/i);
  assert.match(audioFinalizeMigration, /security definer[\s\S]*set search_path = ''/i);
  assert.match(audioFinalizeMigration, /where meetings\.id = p_meeting_id and meetings\.owner_id = v_owner_id[\s\S]*for update/i);
  assert.match(audioFinalizeMigration, /p_audio_size is null or p_audio_size <= 0 or p_audio_size > 26214400/i);
  assert.match(audioFinalizeMigration, /p_audio_mime is null or p_audio_mime not in \('audio\/mpeg', 'audio\/mp4', 'audio\/wav', 'audio\/webm'\)/i);
  assert.match(audioFinalizeMigration, /p_audio_path <> \(v_owner_id::text \|\| '\/' \|\| p_meeting_id::text \|\| '\/audio'\)/i);
  assert.match(audioFinalizeMigration, /if v_audio_path = p_audio_path then\s+return 'existing'/i);
  assert.match(audioFinalizeMigration, /set audio_path = p_audio_path,[\s\S]*insert into public\.jobs \(meeting_id, kind, status\)/i);
  assert.match(audioFinalizeMigration, /where meeting_id = p_meeting_id and kind = 'transcribe'/i);
  assert.match(audioFinalizeMigration, /revoke all on function public\.finalize_meeting_audio[\s\S]*from public, anon, authenticated/i);
  assert.match(audioFinalizeMigration, /grant execute on function public\.finalize_meeting_audio[\s\S]*to service_role/i);
});

test("worker migration claims jobs atomically with expiring leases and bounded retries", () => {
  assert.match(transcriptionWorkerMigration, /add column if not exists lease_token uuid/i);
  assert.match(transcriptionWorkerMigration, /create or replace function public\.claim_transcription_job/i);
  assert.match(transcriptionWorkerMigration, /for update of j, m skip locked/i);
  assert.match(transcriptionWorkerMigration, /attempts = j\.attempts \+ 1/i);
  assert.match(transcriptionWorkerMigration, /lease_until = pg_catalog\.now\(\) \+ \(p_lease_seconds \* interval '1 second'\)/i);
  assert.match(transcriptionWorkerMigration, /create or replace function public\.renew_transcription_job_lease/i);
  assert.match(transcriptionWorkerMigration, /create or replace function public\.complete_transcription_job/i);
  assert.match(transcriptionWorkerMigration, /status = 'summarizing'/i);
  assert.match(transcriptionWorkerMigration, /set raw_transcript = p_raw_transcript/i);
  assert.match(transcriptionWorkerMigration, /create or replace function public\.fail_transcription_job/i);
  assert.match(transcriptionWorkerMigration, /last_error = 'transcription_failed'/i);
  assert.match(transcriptionWorkerMigration, /status = 'failed', error_code = 'transcription_failed'/i);
  assert.match(transcriptionWorkerMigration, /revoke all on function public\.claim_transcription_job[\s\S]*from public, anon, authenticated/i);
  assert.match(transcriptionWorkerMigration, /grant execute on function public\.complete_transcription_job[\s\S]*to service_role/i);
});

test("Qwen completion is lease scoped, preserves raw and edited transcripts, and skips summary enqueueing", () => {
  assert.match(qwenTranscriptionOnlyMigration, /create or replace function public\.complete_qwen_transcription_job/i);
  assert.match(qwenTranscriptionOnlyMigration, /j\.status = 'processing'[\s\S]*j\.lease_token = p_lease_token[\s\S]*j\.lease_until > pg_catalog\.now\(\)/i);
  assert.match(qwenTranscriptionOnlyMigration, /if v_existing_transcript is null then[\s\S]*set_config\('yezimimo\.transcription_only', 'on', true\)/i);
  assert.match(qwenTranscriptionOnlyMigration, /set raw_transcript = p_raw_transcript,[\s\S]*status = 'ready'/i);
  assert.match(qwenTranscriptionOnlyMigration, /set status = 'ready', error_code = null/i);
  assert.match(qwenTranscriptionOnlyMigration, /current_setting\('yezimimo\.transcription_only', true\) is distinct from 'on'/i);
  assert.match(qwenTranscriptionOnlyMigration, /revoke all on function public\.complete_qwen_transcription_job[\s\S]*from public, anon, authenticated/i);
  assert.match(qwenTranscriptionOnlyMigration, /grant execute on function public\.complete_qwen_transcription_job[\s\S]*to service_role/i);
});

test("structured notes jobs are created atomically, protect evidence, and allow owner-scoped retry", () => {
  assert.match(meetingNotesMigration, /create or replace function public\.enqueue_summary_after_transcription/i);
  assert.match(meetingNotesMigration, /after update of raw_transcript on public\.meetings/i);
  assert.match(meetingNotesMigration, /pick up transcripts created by B0\.5/i);
  assert.match(meetingNotesMigration, /create or replace function public\.claim_summarization_job/i);
  assert.match(meetingNotesMigration, /for update of j, m skip locked/i);
  assert.match(meetingNotesMigration, /create or replace function public\.complete_summarization_job/i);
  assert.match(meetingNotesMigration, /strpos\(v_transcript, v_item->>'evidence_text'\) = 0/i);
  assert.match(meetingNotesMigration, /create or replace function public\.fail_summarization_job/i);
  assert.match(meetingNotesMigration, /status = 'failed', error_code = 'summary_failed'/i);
  assert.match(meetingNotesMigration, /create or replace function public\.retry_meeting_summary/i);
  assert.match(meetingNotesMigration, /m\.owner_id = \(select auth\.uid\(\)\)[\s\S]*m\.error_code = 'summary_failed'/i);
  assert.match(meetingNotesMigration, /grant execute on function public\.retry_meeting_summary\(uuid\) to authenticated/i);
  assert.match(meetingNotesMigration, /grant execute on function public\.complete_summarization_job\(uuid, uuid, jsonb\) to service_role/i);
});

test("worker shutdown releases only its active lease without consuming a retry", () => {
  assert.match(shutdownReleaseMigration, /create or replace function public\.release_processing_job/i);
  assert.match(shutdownReleaseMigration, /security definer[\s\S]*set search_path = ''/i);
  assert.match(shutdownReleaseMigration, /attempts = greatest\(j\.attempts - 1, 0\)/i);
  assert.match(shutdownReleaseMigration, /j\.lease_token = p_lease_token/i);
  assert.match(shutdownReleaseMigration, /set status = case when v_kind = 'transcribe' then 'queued' else 'summarizing' end/i);
  assert.match(shutdownReleaseMigration, /revoke all on function public\.release_processing_job[\s\S]*from public, anon, authenticated/i);
  assert.match(shutdownReleaseMigration, /grant execute on function public\.release_processing_job[\s\S]*to service_role/i);
});

test("meeting edit RPC checks ownership and tracks stale drafts without rewriting the raw transcript", () => {
  assert.match(meetingEditsMigration, /add column if not exists notes_needs_regeneration boolean not null default false/i);
  assert.match(meetingEditsMigration, /create or replace function public\.save_meeting_edits/i);
  assert.match(meetingEditsMigration, /security definer[\s\S]*set search_path = ''/i);
  assert.match(meetingEditsMigration, /where m\.id = p_meeting_id\s+and m\.owner_id = \(select auth\.uid\(\)\)/i);
  assert.match(meetingEditsMigration, /notes_needs_regeneration = m\.notes_needs_regeneration or/i);
  assert.match(meetingEditsMigration, /create trigger meetings_mark_notes_stale\s+before update of notes_json/i);
  assert.doesNotMatch(meetingEditsMigration, /set raw_transcript\s*=/i);
  assert.match(meetingEditsMigration, /revoke all on function public\.save_meeting_edits[\s\S]*from public, anon/i);
  assert.match(meetingEditsMigration, /grant execute on function public\.save_meeting_edits[\s\S]*to authenticated/i);
});

test("transcription retry RPC is owner scoped, resets one failed job, and reuses active retries", () => {
  assert.match(retryTranscriptionMigration, /create or replace function public\.retry_meeting_transcription\(p_meeting_id uuid\)/i);
  assert.match(retryTranscriptionMigration, /security definer[\s\S]*set search_path = ''/i);
  assert.match(retryTranscriptionMigration, /m\.owner_id = \(select auth\.uid\(\)\)[\s\S]*for update/i);
  assert.match(retryTranscriptionMigration, /v_error_code is distinct from 'transcription_failed'[\s\S]*v_audio_path is null/i);
  assert.match(retryTranscriptionMigration, /j\.status in \('queued', 'processing'\)[\s\S]*return true/i);
  assert.match(retryTranscriptionMigration, /set status = 'queued', attempts = 0[\s\S]*lease_token = null/i);
  assert.match(retryTranscriptionMigration, /revoke all on function public\.retry_meeting_transcription[\s\S]*from public, anon/i);
  assert.match(retryTranscriptionMigration, /grant execute on function public\.retry_meeting_transcription[\s\S]*to authenticated/i);
});

test("meeting deletion schedules a private delayed cleanup and deletes the owner row atomically", () => {
  assert.match(deferredAudioCleanupMigration, /create table if not exists public\.pending_audio_deletions/i);
  assert.match(deferredAudioCleanupMigration, /alter table public\.pending_audio_deletions enable row level security/i);
  assert.match(deferredAudioCleanupMigration, /revoke all on public\.pending_audio_deletions from public, anon, authenticated/i);
  assert.match(deferredAudioCleanupMigration, /grant select, delete on public\.pending_audio_deletions to service_role/i);
  assert.match(deferredAudioCleanupMigration, /drop policy if exists "Owners can delete their meetings" on public\.meetings/i);
  assert.match(deferredAudioCleanupMigration, /revoke delete on public\.meetings from authenticated/i);
  assert.match(deferredAudioCleanupMigration, /create or replace function public\.delete_meeting_and_schedule_audio_cleanup/i);
  assert.match(deferredAudioCleanupMigration, /security definer[\s\S]*set search_path = ''/i);
  assert.match(deferredAudioCleanupMigration, /m\.owner_id = \(select auth\.uid\(\)\)[\s\S]*for update/i);
  assert.match(deferredAudioCleanupMigration, /clock_timestamp\(\) \+ interval '27 hours'/i);
  assert.match(deferredAudioCleanupMigration, /delete from public\.meetings[\s\S]*insert into public\.pending_audio_deletions/i);
  assert.match(deferredAudioCleanupMigration, /revoke all on function public\.delete_meeting_and_schedule_audio_cleanup\(uuid\) from public, anon/i);
  assert.match(deferredAudioCleanupMigration, /grant execute on function public\.delete_meeting_and_schedule_audio_cleanup\(uuid\) to authenticated/i);
});

test("B1.1 migration raises audio size limit to 100 MB across table, bucket, and finalize RPC", () => {
  assert.match(largeAudioMigration, /drop constraint if exists meetings_audio_size_check/i);
  assert.match(largeAudioMigration, /check \(audio_size is null or audio_size between 0 and 104857600\)/i);
  assert.match(largeAudioMigration, /update storage\.buckets\s+set file_size_limit = 104857600\s+where id = 'meeting-audio'/i);
  assert.match(largeAudioMigration, /p_audio_size is null or p_audio_size <= 0 or p_audio_size > 104857600/i);
  assert.match(largeAudioMigration, /revoke all on function public\.finalize_meeting_audio[\s\S]*from public, anon, authenticated/i);
  assert.match(largeAudioMigration, /grant execute on function public\.finalize_meeting_audio[\s\S]*to service_role/i);
});
