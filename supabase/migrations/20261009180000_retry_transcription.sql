-- YeziMimo B0.8: let a meeting owner retry a failed transcription safely.

create or replace function public.retry_meeting_transcription(p_meeting_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meeting_status text;
  v_error_code text;
  v_audio_path text;
  v_job_id uuid;
begin
  select m.status, m.error_code, m.audio_path
  into v_meeting_status, v_error_code, v_audio_path
  from public.meetings as m
  where m.id = p_meeting_id
    and m.owner_id = (select auth.uid())
  for update;

  if not found then
    return false;
  end if;

  -- A repeated request while the existing retry is active is a successful no-op.
  if v_meeting_status in ('queued', 'transcribing')
    and v_error_code is null
    and exists (
      select 1 from public.jobs as j
      where j.meeting_id = p_meeting_id
        and j.kind = 'transcribe'
        and j.status in ('queued', 'processing')
    ) then
    return true;
  end if;

  if v_meeting_status is distinct from 'failed'
    or v_error_code is distinct from 'transcription_failed'
    or v_audio_path is null then
    return false;
  end if;

  select j.id into v_job_id
  from public.jobs as j
  where j.meeting_id = p_meeting_id
    and j.kind = 'transcribe'
    and j.status = 'failed'
  order by j.created_at desc, j.id desc
  for update
  limit 1;

  if v_job_id is null then
    insert into public.jobs (meeting_id, kind, status, attempts)
    values (p_meeting_id, 'transcribe', 'queued', 0);
  else
    update public.jobs as j
    set status = 'queued', attempts = 0, lease_until = null,
        lease_token = null, last_error = null
    where j.id = v_job_id;
  end if;

  update public.meetings as m
  set status = 'queued', error_code = null
  where m.id = p_meeting_id;

  return true;
end;
$$;

revoke all on function public.retry_meeting_transcription(uuid) from public, anon;
grant execute on function public.retry_meeting_transcription(uuid) to authenticated;
