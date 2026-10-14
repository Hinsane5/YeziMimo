-- B0.10: preserve the historical completion RPC while adding a Qwen-only
-- completion path that marks a meeting ready without enqueueing summary work.
create or replace function public.enqueue_summary_after_transcription()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if pg_catalog.current_setting('yezimimo.transcription_only', true) is distinct from 'on'
    and old.raw_transcript is null
    and new.raw_transcript is not null
    and new.notes_json is null then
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

create or replace function public.complete_qwen_transcription_job(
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
    and j.lease_until > pg_catalog.now()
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

  if v_existing_transcript is null then
    perform pg_catalog.set_config('yezimimo.transcription_only', 'on', true);
    update public.meetings as m
    set raw_transcript = p_raw_transcript,
        status = 'ready',
        error_code = null
    where m.id = v_meeting_id;
  else
    -- Keep the first raw transcript and any independent user edit intact.
    update public.meetings as m
    set status = 'ready', error_code = null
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

revoke all on function public.complete_qwen_transcription_job(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.complete_qwen_transcription_job(uuid, uuid, text) to service_role;
