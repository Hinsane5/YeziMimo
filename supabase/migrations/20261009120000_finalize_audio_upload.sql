-- Attach a validated private object and enqueue exactly one transcription job.
-- The lock makes repeated finalization requests safe when a client reconnects.
create or replace function public.finalize_meeting_audio(
  p_owner_id uuid,
  p_meeting_id uuid,
  p_audio_path text,
  p_audio_mime text,
  p_audio_size bigint
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid := p_owner_id;
  v_audio_path text;
begin
  if v_owner_id is null then
    raise exception 'owner_required';
  end if;

  if p_audio_size is null or p_audio_size <= 0 or p_audio_size > 26214400 then
    raise exception 'invalid_audio_size';
  end if;

  if p_audio_mime is null or p_audio_mime not in ('audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/webm') then
    raise exception 'invalid_audio_mime';
  end if;

  if p_audio_path <> (v_owner_id::text || '/' || p_meeting_id::text || '/audio') then
    raise exception 'invalid_audio_path';
  end if;

  select meetings.audio_path into v_audio_path
  from public.meetings
  where meetings.id = p_meeting_id and meetings.owner_id = v_owner_id
  for update;

  if not found then
    raise exception 'meeting_not_found';
  end if;

  if v_audio_path is not null then
    if v_audio_path = p_audio_path then
      return 'existing';
    end if;
    raise exception 'audio_already_attached';
  end if;

  update public.meetings
  set audio_path = p_audio_path,
      audio_mime = p_audio_mime,
      audio_size = p_audio_size,
      status = 'queued',
      error_code = null
  where id = p_meeting_id and owner_id = v_owner_id;

  if not exists (
    select 1 from public.jobs
    where meeting_id = p_meeting_id and kind = 'transcribe'
  ) then
    insert into public.jobs (meeting_id, kind, status)
    values (p_meeting_id, 'transcribe', 'queued');
  end if;

  return 'created';
end;
$$;

-- Only the server may commit verified uploads; authenticated clients cannot call this RPC directly.
revoke all on function public.finalize_meeting_audio(uuid, uuid, text, text, bigint) from public, anon, authenticated;
grant execute on function public.finalize_meeting_audio(uuid, uuid, text, text, bigint) to service_role;
