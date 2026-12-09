-- YeziMimo B1.0: automatic speaker segmentation and editable speaker labels.
-- Preserves raw_transcript and raw_speaker_segments as immutable worker outputs,
-- while storing user revisions separately in edited_speaker_segments via owner-scoped RPC.

alter table public.meetings
  add column if not exists raw_speaker_segments jsonb,
  add column if not exists edited_speaker_segments jsonb;

create or replace function public.complete_transcription_job(
  p_job_id uuid,
  p_lease_token uuid,
  p_raw_transcript text,
  p_raw_speaker_segments jsonb default null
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

  if p_raw_speaker_segments is not null
    and pg_catalog.jsonb_typeof(p_raw_speaker_segments) is distinct from 'array' then
    raise exception 'invalid_speaker_segments';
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
    update public.meetings as m
    set raw_transcript = p_raw_transcript,
        raw_speaker_segments = p_raw_speaker_segments,
        status = 'summarizing',
        error_code = null
    where m.id = v_meeting_id;
  else
    update public.meetings as m
    set status = case when m.notes_json is null then 'summarizing' else 'ready' end,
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

revoke all on function public.complete_transcription_job(uuid, uuid, text, jsonb) from public, anon, authenticated;
grant execute on function public.complete_transcription_job(uuid, uuid, text, jsonb) to service_role;

create or replace function public.save_meeting_edits(
  p_meeting_id uuid,
  p_update_transcript boolean,
  p_edited_transcript text,
  p_update_notes boolean,
  p_notes_json jsonb,
  p_update_speaker_segments boolean default false,
  p_edited_speaker_segments jsonb default null
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
  v_update_count integer;
begin
  if p_update_transcript is null or p_update_notes is null or p_update_speaker_segments is null then
    raise exception 'invalid_edit_request';
  end if;

  v_update_count := (case when p_update_transcript then 1 else 0 end)
    + (case when p_update_notes then 1 else 0 end)
    + (case when p_update_speaker_segments then 1 else 0 end);

  if v_update_count <> 1 then
    raise exception 'invalid_edit_request';
  end if;

  if p_update_transcript and (p_edited_transcript is null or pg_catalog.char_length(p_edited_transcript) > 500000) then
    raise exception 'invalid_transcript';
  end if;

  if p_update_notes then
    if p_notes_json is null
      or pg_catalog.jsonb_typeof(p_notes_json) is distinct from 'object'
      or (case
        when pg_catalog.jsonb_typeof(p_notes_json) = 'object' then
          (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(p_notes_json)) <> 3
        else false
      end)
      or pg_catalog.octet_length(p_notes_json::text) > 1000000
      or not (p_notes_json ?& array['summary', 'decisions', 'action_items'])
      or pg_catalog.jsonb_typeof(p_notes_json->'summary') is distinct from 'string'
      or pg_catalog.length(pg_catalog.btrim(p_notes_json->>'summary')) = 0
      or pg_catalog.length(p_notes_json->>'summary') > 20000
      or pg_catalog.jsonb_typeof(p_notes_json->'decisions') is distinct from 'array'
      or pg_catalog.jsonb_typeof(p_notes_json->'action_items') is distinct from 'array'
      or pg_catalog.jsonb_array_length(p_notes_json->'decisions') > 100
      or pg_catalog.jsonb_array_length(p_notes_json->'action_items') > 100 then
      raise exception 'invalid_notes_shape';
    end if;

    for v_item in select value from pg_catalog.jsonb_array_elements(p_notes_json->'decisions') as entries(value)
    loop
      if pg_catalog.jsonb_typeof(v_item) <> 'object'
        or (case
          when pg_catalog.jsonb_typeof(v_item) = 'object' then
            (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(v_item)) <> 2
          else false
        end)
        or not (v_item ?& array['decision', 'evidence_text'])
        or pg_catalog.jsonb_typeof(v_item->'decision') <> 'string'
        or pg_catalog.jsonb_typeof(v_item->'evidence_text') <> 'string'
        or pg_catalog.length(pg_catalog.btrim(v_item->>'decision')) = 0
        or pg_catalog.length(pg_catalog.btrim(v_item->>'evidence_text')) = 0
        or pg_catalog.length(v_item->>'decision') > 20000
        or pg_catalog.length(v_item->>'evidence_text') > 20000 then
        raise exception 'invalid_notes_shape';
      end if;
    end loop;

    for v_item in select value from pg_catalog.jsonb_array_elements(p_notes_json->'action_items') as entries(value)
    loop
      if pg_catalog.jsonb_typeof(v_item) <> 'object'
        or (case
          when pg_catalog.jsonb_typeof(v_item) = 'object' then
            (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(v_item)) <> 4
          else false
        end)
        or not (v_item ?& array['task', 'owner', 'due_date', 'evidence_text'])
        or pg_catalog.jsonb_typeof(v_item->'task') <> 'string'
        or pg_catalog.jsonb_typeof(v_item->'owner') <> 'string'
        or pg_catalog.jsonb_typeof(v_item->'due_date') <> 'string'
        or pg_catalog.jsonb_typeof(v_item->'evidence_text') <> 'string'
        or pg_catalog.length(pg_catalog.btrim(v_item->>'task')) = 0
        or pg_catalog.length(pg_catalog.btrim(v_item->>'evidence_text')) = 0
        or pg_catalog.length(v_item->>'task') > 20000
        or pg_catalog.length(v_item->>'owner') > 20000
        or pg_catalog.length(v_item->>'due_date') > 20000
        or pg_catalog.length(v_item->>'evidence_text') > 20000 then
        raise exception 'invalid_notes_shape';
      end if;
    end loop;
  elsif p_notes_json is not null then
    raise exception 'invalid_edit_request';
  end if;

  if p_update_speaker_segments then
    if p_edited_speaker_segments is null
      or pg_catalog.jsonb_typeof(p_edited_speaker_segments) is distinct from 'array'
      or pg_catalog.jsonb_array_length(p_edited_speaker_segments) = 0
      or pg_catalog.jsonb_array_length(p_edited_speaker_segments) > 2000
      or pg_catalog.octet_length(p_edited_speaker_segments::text) > 1000000 then
      raise exception 'invalid_speaker_segments';
    end if;

    for v_item in select value from pg_catalog.jsonb_array_elements(p_edited_speaker_segments) as entries(value)
    loop
      if pg_catalog.jsonb_typeof(v_item) <> 'object'
        or (select pg_catalog.count(*) from pg_catalog.jsonb_object_keys(v_item)) <> 4
        or not (v_item ?& array['speaker', 'start_sec', 'end_sec', 'text'])
        or pg_catalog.jsonb_typeof(v_item->'speaker') <> 'string'
        or pg_catalog.jsonb_typeof(v_item->'start_sec') <> 'number'
        or pg_catalog.jsonb_typeof(v_item->'end_sec') <> 'number'
        or pg_catalog.jsonb_typeof(v_item->'text') <> 'string'
        or pg_catalog.length(pg_catalog.btrim(v_item->>'speaker')) = 0
        or pg_catalog.length(v_item->>'speaker') > 100
        or (v_item->>'start_sec')::double precision < 0
        or (v_item->>'end_sec')::double precision < (v_item->>'start_sec')::double precision
        or pg_catalog.length(pg_catalog.btrim(v_item->>'text')) = 0
        or pg_catalog.length(v_item->>'text') > 20000 then
        raise exception 'invalid_speaker_segments';
      end if;
    end loop;
  elsif p_edited_speaker_segments is not null then
    raise exception 'invalid_edit_request';
  end if;

  update public.meetings as m
  set edited_transcript = case when p_update_transcript then p_edited_transcript else m.edited_transcript end,
      notes_json = case when p_update_notes then p_notes_json else m.notes_json end,
      edited_speaker_segments = case when p_update_speaker_segments then p_edited_speaker_segments else m.edited_speaker_segments end,
      notes_needs_regeneration = m.notes_needs_regeneration or (
        p_update_transcript
        and m.notes_json is not null
        and coalesce(m.edited_transcript, m.raw_transcript, '')
          is distinct from coalesce(p_edited_transcript, m.raw_transcript, '')
      )
  where m.id = p_meeting_id
    and m.owner_id = (select auth.uid());

  return found;
end;
$$;

revoke all on function public.save_meeting_edits(uuid, boolean, text, boolean, jsonb, boolean, jsonb) from public, anon;
grant execute on function public.save_meeting_edits(uuid, boolean, text, boolean, jsonb, boolean, jsonb) to authenticated;
