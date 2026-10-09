-- Clients may inspect their jobs but must not bypass server retry controls.
drop policy if exists "Owners can enqueue jobs for their meetings" on public.jobs;
revoke insert on public.jobs from public, anon, authenticated;
