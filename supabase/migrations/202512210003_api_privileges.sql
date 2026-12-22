-- Grant the backend service role the table access required by the REST API.
-- RLS still protects authenticated clients; service_role is only used server-side.
grant usage on schema public to service_role;
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;

alter default privileges for role postgres in schema public
  grant all privileges on tables to service_role;
alter default privileges for role postgres in schema public
  grant all privileges on sequences to service_role;

-- Mobile notification inserts are read through Supabase Realtime under RLS.
grant usage on schema public to authenticated;
grant select on public.notifications to authenticated;
grant execute on function public.pulsedesk_current_role() to authenticated;
