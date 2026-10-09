-- YeziMimo B0.5: atomically lease transcription jobs and commit their result.
alter table public.jobs add column if not exists lease_token uuid;

create or replace function public.claim_transcription_job(
  p_lease_seconds integer default 180,
  p_max_attempts integer default 3
)
returns table (
  job_id uuid,
  meeting_id uuid,
  owner_id uuid,
  audio_path text,
  audio_mime text,
  audio_size bigint,
  attempts integer,
  lease_until timestamptz,
  lease_token uuid
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job_id uuid;
  v_meeting_id uuid;
  v_attempts integer;
  v_lease_until timestamptz;
  v_lease_token uuid;
begin
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 3600 then
    raise exception 'invalid_lease_duration';
  end if;
  if p_max_attempts is null or p_max_attempts < 1 or p_max_attempts > 10 then
    raise exception 'invalid_attempt_limit';
  end if;

  -- A process may disappear during its final attempt. Expire it as a safe,
  -- user-visible failure before searching for more work.
  with exhausted as (
    update public.jobs as j
    set status = 'failed',
        lease_until = null,
        lease_token = null,
        last_error = 'transcription_failed'
    where j.kind = 'transcribe'
      and j.status in ('queued', 'processing')
      and j.attempts >= p_max_attempts
      and (j.status = 'queued' or j.lease_until <= pg_catalog.now())
    returning j.meeting_id
  )
  update public.meetings as m
  set status = 'failed', error_code = 'transcription_failed'
  from exhausted as e
  where m.id = e.meeting_id;

  select j.id, j.meeting_id
  into v_job_id, v_meeting_id
  from public.jobs as j
  join public.meetings as m on m.id = j.meeting_id
  where j.kind = 'transcribe'
    and (j.status = 'queued' or (j.status = 'processing' and j.lease_until <= pg_catalog.now()))
    and j.attempts < p_max_attempts
    and m.audio_path is not null
    and m.raw_transcript is null
  order by j.created_at asc, j.id asc
  for update of j, m skip locked
  limit 1;

  if not found then
    return;
  end if;

  update public.jobs as j
  set status = 'processing',
      attempts = j.attempts + 1,
      lease_until = pg_catalog.now() + (p_lease_seconds * interval '1 second'),
      lease_token = pg_catalog.gen_random_uuid(),
      last_error = null
  where j.id = v_job_id
  returning j.attempts, j.lease_until, j.lease_token
  into v_attempts, v_lease_until, v_lease_token;

  update public.meetings as m
  set status = 'transcribing', error_code = null
  where m.id = v_meeting_id;

  return query
  select v_job_id, v_meeting_id, m.owner_id, m.audio_path, m.audio_mime,
         m.audio_size, v_attempts, v_lease_until, v_lease_token
  from public.meetings as m
  where m.id = v_meeting_id;
end;
$$;

create or replace function public.renew_transcription_job_lease(
  p_job_id uuid,
  p_lease_token uuid,
  p_lease_seconds integer default 180
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_lease_seconds is null or p_lease_seconds < 30 or p_lease_seconds > 3600 then
    raise exception 'invalid_lease_duration';
  end if;

  update public.jobs as j
  set lease_until = pg_catalog.now() + (p_lease_seconds * interval '1 second')
  where j.id = p_job_id
    and j.status = 'processing'
    and j.lease_token = p_lease_token
    and j.lease_until > pg_catalog.now();

  return found;
end;
$$;

create or replace function public.complete_transcription_job(
  p_job_id uuid,
  p_lease_token uuid,
  p_raw_transcript text
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meeting_id uuid;
  v_existing_transcript text;
begin
  if p_raw_transcript is null or pg_catalog.length(pg_catalog.btrim(p_raw_transcript)) = 0 then
    raise exception 'empty_transcript';
  end if;

  select j.meeting_id into v_meeting_id
  from public.jobs as j
  where j.id = p_job_id
    and j.kind = 'transcribe'
    and j.status = 'processing'
    and j.lease_token = p_lease_token
  for update;

  if not found then
    return false;
  end if;

  select m.raw_transcript into v_existing_transcript
  from public.meetings as m
  where m.id = v_meeting_id
  for update;

  if not found then
    return false;
  end if;

  -- Never replace an already persisted raw result if a prior worker response
  -- is replayed; job and meeting updates below commit in the same transaction.
  if v_existing_transcript is null then
    update public.meetings as m
    set raw_transcript = p_raw_transcript,
        status = 'summarizing',
        error_code = null
    where m.id = v_meeting_id;
  else
    update public.meetings as m
    set status = case when m.status = 'transcribing' then 'summarizing' else m.status end,
        error_code = null
    where m.id = v_meeting_id;
  end if;

  update public.jobs as j
  set status = 'completed',
      lease_until = null,
      lease_token = null,
      last_error = null
  where j.id = p_job_id;

  return true;
end;
$$;

create or replace function public.fail_transcription_job(
  p_job_id uuid,
  p_lease_token uuid,
  p_max_attempts integer default 3
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meeting_id uuid;
  v_attempts integer;
  v_result text;
begin
  if p_max_attempts is null or p_max_attempts < 1 or p_max_attempts > 10 then
    raise exception 'invalid_attempt_limit';
  end if;

  select j.meeting_id, j.attempts into v_meeting_id, v_attempts
  from public.jobs as j
  where j.id = p_job_id
    and j.kind = 'transcribe'
    and j.status = 'processing'
    and j.lease_token = p_lease_token
  for update;

  if not found then
    return 'stale';
  end if;

  if v_attempts >= p_max_attempts then
    v_result := 'failed';
    update public.jobs as j
    set status = 'failed', lease_until = null, lease_token = null,
        last_error = 'transcription_failed'
    where j.id = p_job_id;
    update public.meetings as m
    set status = 'failed', error_code = 'transcription_failed'
    where m.id = v_meeting_id;
  else
    v_result := 'retry';
    update public.jobs as j
    set status = 'queued', lease_until = null, lease_token = null,
        last_error = 'transcription_failed'
    where j.id = p_job_id;
    update public.meetings as m
    set status = 'queued', error_code = null
    where m.id = v_meeting_id;
  end if;

  return v_result;
end;
$$;

revoke all on function public.claim_transcription_job(integer, integer) from public, anon, authenticated;
revoke all on function public.renew_transcription_job_lease(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.complete_transcription_job(uuid, uuid, text) from public, anon, authenticated;
revoke all on function public.fail_transcription_job(uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.claim_transcription_job(integer, integer) to service_role;
grant execute on function public.renew_transcription_job_lease(uuid, uuid, integer) to service_role;
grant execute on function public.complete_transcription_job(uuid, uuid, text) to service_role;
grant execute on function public.fail_transcription_job(uuid, uuid, integer) to service_role;
