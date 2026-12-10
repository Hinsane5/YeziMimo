-- B1.11: Separate patient-clinician consultations context with dedicated RLS,
-- recording notice/consent tracking, retention expiry, and immutable raw_transcript.

create table if not exists public.consultations (
  id uuid primary key default gen_random_uuid(),
  clinician_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(trim(title)) > 0),
  consultation_date date not null default current_date,
  notice_presented boolean not null default false,
  patient_consent_recorded boolean not null default false,
  consent_recorded_at timestamptz,
  retention_expires_at timestamptz not null,
  raw_transcript text,
  revised_transcript text,
  draft_json jsonb,
  clinician_reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint consultations_consent_required check (
    notice_presented = true and patient_consent_recorded = true and consent_recorded_at is not null
  )
);

create index if not exists idx_consultations_clinician_retention
  on public.consultations (clinician_id, retention_expires_at);

alter table public.consultations enable row level security;

create policy "consultations_clinician_select"
  on public.consultations for select
  using (auth.uid() = clinician_id);

create policy "consultations_clinician_insert"
  on public.consultations for insert
  with check (auth.uid() = clinician_id);

create policy "consultations_clinician_update"
  on public.consultations for update
  using (auth.uid() = clinician_id)
  with check (auth.uid() = clinician_id);

create policy "consultations_clinician_delete"
  on public.consultations for delete
  using (auth.uid() = clinician_id);
