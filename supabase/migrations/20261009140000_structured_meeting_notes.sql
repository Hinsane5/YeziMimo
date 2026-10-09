-- YeziMimo B0.6: enqueue, lease, and persist structured meeting-note drafts.

create or replace function public.enqueue_summary_after_transcription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.raw_transcript is null and new.raw_transcript is not null and new.notes_json is null then
    if not exists (
      select 1 from public.jobs
      where meeting_id = new.id and kind = 'summarize'
    ) then
      insert into public.jobs (meeting_id, kind, status)
      values (new.id, 'summarize', 'queued');
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists meetings_enqueue_summary on public.meetings;
create trigger meetings_enqueue_summary
  after update of raw_transcript on public.meetings
  for each row execute function public.enqueue_summary_after_transcription();

-- Pick up transcripts created by B0.5 before this migration was applied.
insert into public.jobs (meeting_id, kind, status)
select m.id, 'summarize', 'queued'
from public.meetings as m
where m.raw_transcript is not null
  and m.notes_json is null
  and not exists (
    select 1 from public.jobs as j
    where j.meeting_id = m.id and j.kind = 'summarize'
  );

update public.meetings as m
set status = 'summarizing', error_code = null
where m.raw_transcript is not null
  and m.notes_json is null
  and exists (
    select 1 from public.jobs as j
    where j.meeting_id = m.id and j.kind = 'summarize' and j.status in ('queued', 'processing')
  );

create or replace function public.claim_summarization_job(
  p_lease_seconds integer default 180,
  p_max_attempts integer default 3
)
returns table (
  job_id uuid,
  meeting_id uuid,
  owner_id uuid,
  raw_transcript text,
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

  with exhausted as (
    update public.jobs as j
    set status = 'failed',
        lease_until = null,
        lease_token = null,
        last_error = 'summary_failed'
    where j.kind = 'summarize'
      and j.status in ('queued', 'processing')
      and j.attempts >= p_max_attempts
      and (j.status = 'queued' or j.lease_until <= pg_catalog.now())
    returning j.meeting_id
  )
  update public.meetings as m
  set status = 'failed', error_code = 'summary_failed'
  from exhausted as e
  where m.id = e.meeting_id and m.notes_json is null;

  select j.id, j.meeting_id
  into v_job_id, v_meeting_id
  from public.jobs as j
  join public.meetings as m on m.id = j.meeting_id
  where j.kind = 'summarize'
    and (j.status = 'queued' or (j.status = 'processing' and j.lease_until <= pg_catalog.now()))
    and j.attempts < p_max_attempts
    and m.raw_transcript is not null
    and m.notes_json is null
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
  set status = 'summarizing', error_code = null
  where m.id = v_meeting_id;

  return query
  select v_job_id, v_meeting_id, m.owner_id, m.raw_transcript,
         v_attempts, v_lease_until, v_lease_token
  from public.meetings as m
  where m.id = v_meeting_id;
end;
$$;

create or replace function public.complete_summarization_job(
  p_job_id uuid,
  p_lease_token uuid,
  p_notes_json jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meeting_id uuid;
  v_transcript text;
  v_item jsonb;
  v_evidence text;
  v_owner text;
  v_due_date text;
begin
  if p_notes_json is null
    or pg_catalog.jsonb_typeof(p_notes_json) is distinct from 'object'
    or not (p_notes_json ?& array['summary', 'decisions', 'action_items'])
    or pg_catalog.jsonb_typeof(p_notes_json->'summary') is distinct from 'string'
    or pg_catalog.jsonb_typeof(p_notes_json->'decisions') is distinct from 'array'
    or pg_catalog.jsonb_typeof(p_notes_json->'action_items') is distinct from 'array'
    or pg_catalog.length(pg_catalog.btrim(p_notes_json->>'summary')) = 0 then
    raise exception 'invalid_notes_shape';
  end if;

  select j.meeting_id into v_meeting_id
  from public.jobs as j
  where j.id = p_job_id
    and j.kind = 'summarize'
    and j.status = 'processing'
    and j.lease_token = p_lease_token
    and j.lease_until > pg_catalog.now()
  for update;

  if not found then
    return false;
  end if;

  select m.raw_transcript into v_transcript
  from public.meetings as m
  where m.id = v_meeting_id and m.notes_json is null
  for update;

  if not found then
    return false;
  end if;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_notes_json->'decisions') as entries(value)
  loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
      or not (v_item ?& array['decision', 'evidence_text'])
      or pg_catalog.jsonb_typeof(v_item->'decision') <> 'string'
      or pg_catalog.jsonb_typeof(v_item->'evidence_text') <> 'string'
      or pg_catalog.length(pg_catalog.btrim(v_item->>'decision')) = 0
      or pg_catalog.length(pg_catalog.btrim(v_item->>'evidence_text')) = 0
      or pg_catalog.strpos(v_transcript, v_item->>'evidence_text') = 0 then
      raise exception 'invalid_notes_evidence';
    end if;
  end loop;

  for v_item in select value from pg_catalog.jsonb_array_elements(p_notes_json->'action_items') as entries(value)
  loop
    if pg_catalog.jsonb_typeof(v_item) <> 'object'
      or not (v_item ?& array['task', 'owner', 'due_date', 'evidence_text'])
      or pg_catalog.jsonb_typeof(v_item->'task') <> 'string'
      or pg_catalog.jsonb_typeof(v_item->'owner') <> 'string'
      or pg_catalog.jsonb_typeof(v_item->'due_date') <> 'string'
      or pg_catalog.jsonb_typeof(v_item->'evidence_text') <> 'string'
      or pg_catalog.length(pg_catalog.btrim(v_item->>'task')) = 0
      or pg_catalog.length(pg_catalog.btrim(v_item->>'evidence_text')) = 0
      or pg_catalog.strpos(v_transcript, v_item->>'evidence_text') = 0 then
      raise exception 'invalid_notes_evidence';
    end if;

    v_evidence := v_item->>'evidence_text';
    v_owner := pg_catalog.btrim(v_item->>'owner');
    v_due_date := pg_catalog.btrim(v_item->>'due_date');
    if (v_owner <> '' and pg_catalog.strpos(v_evidence, v_owner) = 0)
      or (v_due_date <> '' and pg_catalog.strpos(v_evidence, v_due_date) = 0) then
      raise exception 'invalid_notes_evidence';
    end if;
  end loop;

  update public.meetings as m
  set notes_json = p_notes_json,
      status = 'ready',
      error_code = null
  where m.id = v_meeting_id;

  update public.jobs as j
  set status = 'completed', lease_until = null, lease_token = null, last_error = null
  where j.id = p_job_id;

  return true;
end;
$$;

create or replace function public.fail_summarization_job(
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
    and j.kind = 'summarize'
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
        last_error = 'summary_failed'
    where j.id = p_job_id;
    update public.meetings as m
    set status = 'failed', error_code = 'summary_failed'
    where m.id = v_meeting_id and m.raw_transcript is not null;
  else
    v_result := 'retry';
    update public.jobs as j
    set status = 'queued', lease_until = null, lease_token = null,
        last_error = 'summary_failed'
    where j.id = p_job_id;
    update public.meetings as m
    set status = 'summarizing', error_code = null
    where m.id = v_meeting_id and m.raw_transcript is not null;
  end if;

  return v_result;
end;
$$;

create or replace function public.retry_meeting_summary(p_meeting_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job_id uuid;
begin
  update public.meetings as m
  set status = 'summarizing', error_code = null
  where m.id = p_meeting_id
    and m.owner_id = (select auth.uid())
    and m.status = 'failed'
    and m.error_code = 'summary_failed'
    and m.raw_transcript is not null
    and m.notes_json is null;

  if not found then
    return false;
  end if;

  select j.id into v_job_id
  from public.jobs as j
  where j.meeting_id = p_meeting_id and j.kind = 'summarize' and j.status = 'failed'
  order by j.created_at desc, j.id desc
  for update
  limit 1;

  if v_job_id is null then
    insert into public.jobs (meeting_id, kind, status, attempts)
    values (p_meeting_id, 'summarize', 'queued', 0);
  else
    update public.jobs as j
    set status = 'queued', attempts = 0, lease_until = null, lease_token = null, last_error = null
    where j.id = v_job_id;
  end if;

  return true;
end;
$$;

revoke all on function public.enqueue_summary_after_transcription() from public, anon, authenticated;
revoke all on function public.claim_summarization_job(integer, integer) from public, anon, authenticated;
revoke all on function public.complete_summarization_job(uuid, uuid, jsonb) from public, anon, authenticated;
revoke all on function public.fail_summarization_job(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.retry_meeting_summary(uuid) from public, anon;
grant execute on function public.claim_summarization_job(integer, integer) to service_role;
grant execute on function public.complete_summarization_job(uuid, uuid, jsonb) to service_role;
grant execute on function public.fail_summarization_job(uuid, uuid, integer) to service_role;
grant execute on function public.retry_meeting_summary(uuid) to authenticated;
