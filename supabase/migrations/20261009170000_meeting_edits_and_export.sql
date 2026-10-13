-- YeziMimo B0.7: owner-scoped edits and explicit stale-draft tracking.

alter table public.meetings
  add column if not exists notes_needs_regeneration boolean not null default false;

create or replace function public.mark_notes_stale_for_edited_transcript()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.notes_json is null
    and new.notes_json is not null
    and coalesce(new.edited_transcript, new.raw_transcript, '')
      is distinct from coalesce(new.raw_transcript, '') then
    new.notes_needs_regeneration := true;
  end if;
  return new;
end;
$$;

drop trigger if exists meetings_mark_notes_stale on public.meetings;
create trigger meetings_mark_notes_stale
  before update of notes_json on public.meetings
  for each row execute function public.mark_notes_stale_for_edited_transcript();

create or replace function public.save_meeting_edits(
  p_meeting_id uuid,
  p_update_transcript boolean,
  p_edited_transcript text,
  p_update_notes boolean,
  p_notes_json jsonb
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item jsonb;
begin
  if p_update_transcript is null or p_update_notes is null
    or p_update_transcript = p_update_notes then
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

  update public.meetings as m
  set edited_transcript = case when p_update_transcript then p_edited_transcript else m.edited_transcript end,
      notes_json = case when p_update_notes then p_notes_json else m.notes_json end,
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

revoke all on function public.mark_notes_stale_for_edited_transcript() from public, anon, authenticated;
revoke all on function public.save_meeting_edits(uuid, boolean, text, boolean, jsonb) from public, anon;
grant execute on function public.save_meeting_edits(uuid, boolean, text, boolean, jsonb) to authenticated;
