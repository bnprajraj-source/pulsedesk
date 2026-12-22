-- PulseDesk migration 2: operational hardening
-- - updated_at triggers for every mutable table
-- - health_check_url for website/API availability probes
-- - Supabase Realtime publication for the notifications inbox
-- - Storage access notes for ticket attachments (uploads/downloads are proxied
--   through the Express API which authorizes every request; no direct client
--   access to the storage bucket is granted)

-- ---------------------------------------------------------------------------
-- updated_at maintenance
-- ---------------------------------------------------------------------------
create or replace function public.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger tickets_updated_at before update on public.tickets
for each row execute function public.set_updated_at();
create trigger servers_updated_at before update on public.servers
for each row execute function public.set_updated_at();
create trigger incidents_updated_at before update on public.incidents
for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- Availability / response-time probing
-- ---------------------------------------------------------------------------
alter table public.servers
  add column if not exists health_check_url text;

comment on column public.servers.health_check_url is
  'Optional HTTP(S) endpoint probed by the backend every minute for availability and response time.';

-- ---------------------------------------------------------------------------
-- Ticket number readability (public ticket key)
-- ---------------------------------------------------------------------------
create index if not exists tickets_number_idx on public.tickets(number desc);
create index if not exists tickets_created_idx on public.tickets(created_at desc);
create index if not exists incidents_status_idx on public.incidents(status);
create index if not exists incidents_created_idx on public.incidents(created_at desc);

-- ---------------------------------------------------------------------------
-- Supabase Realtime: notifications inbox (insert events)
-- The application's single client-facing event transport for operational
-- events is Socket.IO; Realtime is used only for notification row inserts so
-- no event is ever delivered through two systems.
-- ---------------------------------------------------------------------------
do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'notifications'
  ) then
    alter publication supabase_realtime add table public.notifications;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Ticket attachments storage bucket
-- The bucket already exists from migration 1. Uploads and downloads go
-- through the Express API (service role) which validates MIME type, size and
-- ticket authorization first. No SELECT/INSERT policies are granted to
-- authenticated users, so direct storage access stays denied.
-- ---------------------------------------------------------------------------
-- Deliberately no INSERT/SELECT policies for authenticated users on this
-- bucket: direct browser/mobile uploads and downloads are not permitted.
-- Storage object access is exclusively via the Express API using the
-- service-role key after authorization checks (bucket 'ticket-attachments',
-- private, created in migration 1).
