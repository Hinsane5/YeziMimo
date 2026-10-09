-- Return a gracefully stopped worker's in-flight lease to the queue without
-- charging it against the job's retry limit.
create or replace function public.release_processing_job(
  p_job_id uuid,
  p_lease_token uuid
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_meeting_id uuid;
  v_kind text;
begin
  update public.jobs as j
  set status = 'queued',
      attempts = greatest(j.attempts - 1, 0),
      lease_until = null,
      lease_token = null,
      last_error = null
  where j.id = p_job_id
    and j.status = 'processing'
    and j.lease_token = p_lease_token
    and j.kind in ('transcribe', 'summarize')
  returning j.meeting_id, j.kind into v_meeting_id, v_kind;

  if not found then
    return false;
  end if;

  update public.meetings as m
  set status = case when v_kind = 'transcribe' then 'queued' else 'summarizing' end,
      error_code = null
  where m.id = v_meeting_id;

  return true;
end;
$$;

revoke all on function public.release_processing_job(uuid, uuid) from public, anon, authenticated;
grant execute on function public.release_processing_job(uuid, uuid) to service_role;
