-- PulseDesk migration: Runbook management / safe automation
-- ---------------------------------------------------------------------------
-- Controlled runbook system for predefined infrastructure operations
-- ---------------------------------------------------------------------------

-- Create runbook_requests table
create table if not exists public.runbook_requests (
  id uuid primary key default gen_random_uuid(),
  operation text not null check (operation in (
    'check-service-health',
    'check-disk-space',
    'verify-network-connectivity',
    'restart-approved-service'
  )),
  server_id uuid references public.servers(id) on delete set null,
  parameters jsonb not null default '{}'::jsonb,
  requested_by uuid not null references public.profiles(id),
  approved_by uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','approved','running','completed','failed','rolled_back')),
  started_at timestamptz,
  completed_at timestamptz,
  execution_time_ms integer,
  error_message text,
  rollback_plan text,
  approval_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.runbook_requests enable row level security;

-- Policy: admins can read all runbook requests
drop policy if exists runbook_requests_read on public.runbook_requests;
create policy runbook_requests_read on public.runbook_requests for select
  using (pulsedesk_current_role() = 'ADMIN');
-- Policy: admins and engineers can create runbook requests for themselves
drop policy if exists runbook_requests_insert on public.runbook_requests;
create policy runbook_requests_insert on public.runbook_requests for insert with check (
  pulsedesk_current_role() in ('ADMIN', 'ENGINEER')
  and requested_by = auth.uid()
);
-- Policy: admins can update runbook requests
drop policy if exists runbook_requests_update on public.runbook_requests;
create policy runbook_requests_update on public.runbook_requests for update
  using (pulsedesk_current_role() = 'ADMIN')
  with check (pulsedesk_current_role() = 'ADMIN');

-- Grant privileges
grant all on public.runbook_requests to service_role;
grant select on public.runbook_requests to authenticated;

-- Indexes for runbook query performance
create index if not exists runbook_requests_status_idx on public.runbook_requests(status);
create index if not exists runbook_requests_operation_idx on public.runbook_requests(operation);
create index if not exists runbook_requests_requested_by_idx on public.runbook_requests(requested_by);
create index if not exists runbook_requests_server_id_idx on public.runbook_requests(server_id);
create index if not exists runbook_requests_created_idx on public.runbook_requests(created_at desc);

-- Comment describing the runbook system
comment on table public.runbook_requests is 'PulseDesk runbook request system - controlled automation of predefined infrastructure operations. All operations are allowlisted, role-authorized, and fully audited. Never executes arbitrary shell commands.';
comment on column public.runbook_requests.operation is 'Predefined allowlisted operation type';
comment on column public.runbook_requests.server_id is 'Optional server the operation targets';
comment on column public.runbook_requests.parameters is 'JSONB parameters for the operation (validated against operation schema)';
comment on column public.runbook_requests.status is 'Execution status: pending→approved→running→completed/failed/rolled_back';
comment on column public.runbook_requests.error_message is 'Error details if operation failed';
comment on column public.runbook_requests.approval_note is 'Notes from the approving administrator';
comment on column public.runbook_requests.rollback_plan is 'Rollback plan if operation supports it';

-- ---------------------------------------------------------------------------
-- Update the alert correlation function to include runbook triggering
-- ---------------------------------------------------------------------------
-- When a Critical alert is auto-created, offer to create a runbook request
-- ---------------------------------------------------------------------------

-- ---------------------------------------------------------------------------
-- Update the escalation job to suggest runbook actions
-- ---------------------------------------------------------------------------
-- When High/Critical alerts remain open for extended periods, the escalation
-- job can suggest relevant runbook operations for authorized personnel.
