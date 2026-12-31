-- Migration: 202612280001_alert_assignments.sql
-- Add alert assignment tracking

-- Create alert_assignments table
create table if not exists public.alert_assignments (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references public.alerts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  role pulsedesk_role not null,
  assigned_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged boolean not null default false,
  created_at timestamptz not null default now(),

  -- Constraints
  constraint uq_alert_assignment unique (alert_id, user_id)
);

-- Add comment
comment on table public.alert_assignments is 'Tracks alert assignments to engineers/admins for ownership and acknowledgment';

-- Create index for frequent lookups
create index if not exists idx_alert_assignments_alert_id on public.alert_assignments(alert_id);
create index if not exists idx_alert_assignments_user_id on public.alert_assignments(user_id);

-- Grant permissions
grant all on public.alert_assignments to service_role;
grant select on public.alert_assignments to authenticated;

-- Enable RLS
alter table public.alert_assignments enable row level security;

-- RLS policies
-- Drop legacy policy names too, so re-running cleans up any previous version.
drop policy if exists "Admins can manage all alert assignments" on public.alert_assignments;
drop policy if exists "Engineers can manage their own alert assignments" on public.alert_assignments;
drop policy if exists "VIEWERS can read alert assignments" on public.alert_assignments;

drop policy if exists alert_assignments_admin on public.alert_assignments;
create policy alert_assignments_admin
  on public.alert_assignments
  for all
  using (pulsedesk_current_role() = 'ADMIN')
  with check (pulsedesk_current_role() = 'ADMIN');

drop policy if exists alert_assignments_staff_read on public.alert_assignments;
create policy alert_assignments_staff_read
  on public.alert_assignments
  for select
  using (pulsedesk_current_role() in ('ADMIN', 'ENGINEER', 'VIEWER'));

-- Engineers may acknowledge/update only assignments that belong to them.
drop policy if exists alert_assignments_engineer_update_own on public.alert_assignments;
create policy alert_assignments_engineer_update_own
  on public.alert_assignments
  for update
  using (user_id = auth.uid() and pulsedesk_current_role() = 'ENGINEER')
  with check (user_id = auth.uid() and pulsedesk_current_role() = 'ENGINEER');
