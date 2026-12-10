-- B1.9: Owner-scoped medical glossary terms and transcript term review audit trail.
-- Raw transcripts remain immutable; confirmed corrections are stored in edited/revised fields.

create table if not exists public.medical_glossary_terms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  canonical_term text not null check (char_length(trim(canonical_term)) > 0),
  aliases text[] not null default '{}',
  category text not null default 'umum',
  specialty text not null check (char_length(trim(specialty)) > 0),
  language text not null default 'id',
  version text not null default '1.0',
  source text not null check (char_length(trim(source)) > 0),
  reviewed_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_medical_glossary_terms_owner_scope
  on public.medical_glossary_terms (owner_id, language, specialty, version);

alter table public.medical_glossary_terms enable row level security;

create policy "medical_glossary_terms_owner_select"
  on public.medical_glossary_terms for select
  using (auth.uid() = owner_id);

create policy "medical_glossary_terms_owner_insert"
  on public.medical_glossary_terms for insert
  with check (auth.uid() = owner_id);

create policy "medical_glossary_terms_owner_update"
  on public.medical_glossary_terms for update
  using (auth.uid() = owner_id)
  with check (auth.uid() = owner_id);

create policy "medical_glossary_terms_owner_delete"
  on public.medical_glossary_terms for delete
  using (auth.uid() = owner_id);

create table if not exists public.transcript_term_reviews (
  id uuid primary key default gen_random_uuid(),
  meeting_id uuid not null references public.meetings(id) on delete cascade,
  owner_id uuid not null references auth.users(id) on delete cascade,
  glossary_term_id uuid references public.medical_glossary_terms(id) on delete set null,
  matched_text text not null,
  suggested_term text not null,
  decision text not null check (decision in ('approved', 'rejected')),
  reviewed_at timestamptz not null default now()
);

alter table public.transcript_term_reviews enable row level security;

create policy "transcript_term_reviews_owner_select"
  on public.transcript_term_reviews for select
  using (auth.uid() = owner_id);

create policy "transcript_term_reviews_owner_insert"
  on public.transcript_term_reviews for insert
  with check (auth.uid() = owner_id);
