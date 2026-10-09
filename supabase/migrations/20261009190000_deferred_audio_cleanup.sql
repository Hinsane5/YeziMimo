-- Keep a delayed cleanup marker for upload URLs that were issued before meeting deletion.
-- Supabase signed upload tokens last 2 hours and resumable upload URLs can last 24 hours;
-- 27 hours includes a one-hour margin if a resumable URL starts near token expiry.
create table if not exists public.pending_audio_deletions (
  owner_id uuid not null,
  meeting_id uuid not null,
  delete_after timestamptz not null,
  created_at timestamptz not null default now(),
  primary key (owner_id, meeting_id)
);

create index if not exists pending_audio_deletions_due_idx
  on public.pending_audio_deletions (delete_after);

alter table public.pending_audio_deletions enable row level security;
revoke all on public.pending_audio_deletions from public, anon, authenticated;
grant select, delete on public.pending_audio_deletions to service_role;

-- Prevent clients from bypassing the owner-scoped deletion RPC and its cleanup schedule.
drop policy if exists "Owners can delete their meetings" on public.meetings;
revoke delete on public.meetings from authenticated;

create or replace function public.delete_meeting_and_schedule_audio_cleanup(p_meeting_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
begin
  select m.owner_id
  into v_owner_id
  from public.meetings as m
  where m.id = p_meeting_id
    and m.owner_id = (select auth.uid())
  for update;

  if not found then
    return exists (
      select 1
      from public.pending_audio_deletions as d
      where d.meeting_id = p_meeting_id
        and d.owner_id = (select auth.uid())
    );
  end if;

  delete from public.meetings as m
  where m.id = p_meeting_id
    and m.owner_id = v_owner_id;

  insert into public.pending_audio_deletions (owner_id, meeting_id, delete_after)
  values (v_owner_id, p_meeting_id, clock_timestamp() + interval '27 hours')
  on conflict (owner_id, meeting_id) do update
    set delete_after = greatest(public.pending_audio_deletions.delete_after, excluded.delete_after);

  return true;
end;
$$;

revoke all on function public.delete_meeting_and_schedule_audio_cleanup(uuid) from public, anon;
grant execute on function public.delete_meeting_and_schedule_audio_cleanup(uuid) to authenticated;
