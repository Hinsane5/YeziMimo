-- YeziMimo B0.2: private meeting records, processing jobs, and audio Storage.

create table if not exists public.meetings (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 160),
  meeting_date date not null,
  status text not null default 'queued'
    check (status in ('queued', 'transcribing', 'summarizing', 'ready', 'failed')),
  audio_path text,
  audio_mime text,
  audio_size bigint check (audio_size is null or audio_size between 0 and 26214400),
  raw_transcript text,
  edited_transcript text,
  notes_json jsonb check (notes_json is null or jsonb_typeof(notes_json) = 'object'),
  error_code text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.jobs (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings (id) on delete cascade,
  kind text not null check (kind in ('transcribe', 'summarize')),
  status text not null default 'queued'
    check (status in ('queued', 'processing', 'completed', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  lease_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists meetings_owner_created_idx
  on public.meetings (owner_id, created_at desc);
create index if not exists meetings_owner_date_idx
  on public.meetings (owner_id, meeting_date desc);
create index if not exists jobs_meeting_created_idx
  on public.jobs (meeting_id, created_at desc);
create index if not exists jobs_worker_queue_idx
  on public.jobs (status, lease_until, created_at)
  where status in ('queued', 'processing');
create unique index if not exists jobs_one_active_kind_per_meeting_idx
  on public.jobs (meeting_id, kind)
  where status in ('queued', 'processing');

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists meetings_set_updated_at on public.meetings;
create trigger meetings_set_updated_at
  before update on public.meetings
  for each row execute function public.set_updated_at();

drop trigger if exists jobs_set_updated_at on public.jobs;
create trigger jobs_set_updated_at
  before update on public.jobs
  for each row execute function public.set_updated_at();

alter table public.meetings enable row level security;
alter table public.jobs enable row level security;

drop policy if exists "Owners can read their meetings" on public.meetings;
create policy "Owners can read their meetings"
  on public.meetings for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "Owners can create their meetings" on public.meetings;
create policy "Owners can create their meetings"
  on public.meetings for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists "Owners can update their meetings" on public.meetings;
create policy "Owners can update their meetings"
  on public.meetings for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "Owners can delete their meetings" on public.meetings;
create policy "Owners can delete their meetings"
  on public.meetings for delete to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists "Owners can read jobs for their meetings" on public.jobs;
create policy "Owners can read jobs for their meetings"
  on public.jobs for select to authenticated
  using (
    exists (
      select 1
      from public.meetings
      where meetings.id = jobs.meeting_id
        and meetings.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can enqueue jobs for their meetings" on public.jobs;
create policy "Owners can enqueue jobs for their meetings"
  on public.jobs for insert to authenticated
  with check (
    status = 'queued'
    and attempts = 0
    and lease_until is null
    and last_error is null
    and exists (
      select 1
      from public.meetings
      where meetings.id = jobs.meeting_id
        and meetings.owner_id = (select auth.uid())
        and (
          (jobs.kind = 'transcribe' and meetings.audio_path is not null)
          or (jobs.kind = 'summarize' and meetings.raw_transcript is not null)
        )
    )
  );

revoke all on public.meetings from public, anon, authenticated;
revoke all on public.jobs from public, anon, authenticated;

grant select, delete on public.meetings to authenticated;
grant insert (owner_id, title, meeting_date) on public.meetings to authenticated;
grant update (title, meeting_date) on public.meetings to authenticated;
grant select, insert on public.jobs to authenticated;
grant all on public.meetings, public.jobs to service_role;

-- A private bucket is created with a 25 MB limit. Paths must be
-- {auth.uid()}/{meeting_id}/{filename}; policies verify both path segments.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'meeting-audio',
  'meeting-audio',
  false,
  26214400,
  array['audio/mpeg', 'audio/mp4', 'audio/wav', 'audio/x-wav', 'audio/webm']
)
on conflict (id) do update set
  public = false,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Owners can read audio for their meetings" on storage.objects;
create policy "Owners can read audio for their meetings"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'meeting-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
      from public.meetings
      where meetings.id::text = (storage.foldername(name))[2]
        and meetings.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can upload audio for their meetings" on storage.objects;
create policy "Owners can upload audio for their meetings"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'meeting-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
      from public.meetings
      where meetings.id::text = (storage.foldername(name))[2]
        and meetings.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can update audio for their meetings" on storage.objects;
create policy "Owners can update audio for their meetings"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'meeting-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
      from public.meetings
      where meetings.id::text = (storage.foldername(name))[2]
        and meetings.owner_id = (select auth.uid())
    )
  )
  with check (
    bucket_id = 'meeting-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
      from public.meetings
      where meetings.id::text = (storage.foldername(name))[2]
        and meetings.owner_id = (select auth.uid())
    )
  );

drop policy if exists "Owners can delete audio for their meetings" on storage.objects;
create policy "Owners can delete audio for their meetings"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'meeting-audio'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and exists (
      select 1
      from public.meetings
      where meetings.id::text = (storage.foldername(name))[2]
        and meetings.owner_id = (select auth.uid())
    )
  );
