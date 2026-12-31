-- PulseDesk migration: AI-native platform state (Command Center, Devices,
-- Security Ops, Compliance, Risk & Governance, Patch Management, AIRE,
-- Copilot, MSP, Integrations, Cost Optimization, Cloud Sync, Runbooks …)
-- ---------------------------------------------------------------------------
-- The platform modules are implemented once in `shared/platform/*` and served
-- by the Express API. Each organization's mutable platform state is stored as
-- a single JSONB snapshot in `platform_state` and written back (debounced) by
-- the server after every mutation. Rows are managed exclusively by the
-- service-role API which performs its own role checks, so RLS is enabled with
-- no direct client policies.
-- ---------------------------------------------------------------------------

create table if not exists public.platform_state (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  data jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.platform_state is
  'Per-organization snapshot of the AI-native PulseDesk platform modules (devices, security ops, compliance, AIRE, MSP, cost, integrations, cloud sync, runbooks, simulations).';

-- Keep updated_at accurate on every snapshot write.
drop trigger if exists platform_state_updated_at on public.platform_state;
create trigger platform_state_updated_at
  before update on public.platform_state
  for each row execute function public.set_updated_at();

-- Only the service-role server can read or write platform snapshots.
alter table public.platform_state enable row level security;

revoke all on public.platform_state from anon, authenticated;
grant all privileges on public.platform_state to service_role;

-- Helpful for operational analytics / admin inspection by organization.
create index if not exists idx_platform_state_updated_at on public.platform_state (updated_at desc);
