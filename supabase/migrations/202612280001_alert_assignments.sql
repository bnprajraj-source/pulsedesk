-- Migration: 202612280001_alert_assignments.sql
-- Add alert assignment tracking

-- Create alert_assignments table
create table if not exists alert_assignments (
  id uuid primary key default gen_random_uuid(),
  alert_id uuid not null references alerts(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  role user_role not null,
  assigned_at timestamptz not null default now(),
  acknowledged_at timestamptz,
  acknowledged boolean default false,
  created_at timestamptz not null default now(),

  -- Constraints
  constraint uq_alert_assignment unique (alert_id, user_id)
);

-- Add comment
comment on table alert_assignments is 'Tracks alert assignments to engineers/admins for ownership and acknowledgment';

-- Create index for frequent lookups
create index if not exists idx_alert_assignments_alert_id on alert_assignments(alert_id);
create index if not exists idx_alert_assignments_user_id on alert_assignments(user_id);

-- Grant permissions
grant all on alert_assignments to service_role;
grant select on alert_assignments to authenticated;

-- Enable RLS
alter table alert_assignments enable row level security;

-- RLS policies
create policy "Admins can manage all alert assignments"
  on alert_assignments
  for all using (
    exists (
      select 1 from profiles
      where profiles.id = auth.uid() and profiles.role = 'ADMIN'
    )
  );

create policy "Engineers can manage their own alert assignments"
  on alert_assignments
  for all using (
    exists (
      select 1 from profiles
      where profiles.id = auth.uid() and profiles.role = 'ENGINEER'
    )
  );

create policy "VIEWERS can read alert assignments"
  on alert_assignments
  for select using (true);
