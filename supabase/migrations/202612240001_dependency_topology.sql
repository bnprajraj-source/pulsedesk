-- Explicit, operator-managed infrastructure and service dependency topology.
alter table public.servers
  add column if not exists criticality text not null default 'MEDIUM'
  check (criticality in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'));

create table if not exists public.service_catalog (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  kind text not null check (kind in ('APPLICATION', 'BUSINESS_SERVICE', 'DATABASE', 'NETWORK')),
  description text,
  criticality text not null default 'MEDIUM'
    check (criticality in ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.service_dependencies (
  id uuid primary key default gen_random_uuid(),
  dependent_server_id uuid references public.servers(id) on delete cascade,
  dependent_service_id uuid references public.service_catalog(id) on delete cascade,
  dependency_server_id uuid references public.servers(id) on delete cascade,
  dependency_service_id uuid references public.service_catalog(id) on delete cascade,
  relation_type text not null check (
    relation_type in ('DEPENDS_ON', 'HOSTED_ON', 'CONNECTS_TO', 'DATA_STORED_IN')
  ),
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (num_nonnulls(dependent_server_id, dependent_service_id) = 1),
  check (num_nonnulls(dependency_server_id, dependency_service_id) = 1),
  check (
    dependent_server_id is null or dependency_server_id is null
    or dependent_server_id <> dependency_server_id
  ),
  check (
    dependent_service_id is null or dependency_service_id is null
    or dependent_service_id <> dependency_service_id
  )
);

create unique index if not exists service_dependencies_unique_edge_idx
  on public.service_dependencies (
    dependent_server_id,
    dependent_service_id,
    dependency_server_id,
    dependency_service_id,
    relation_type
  ) nulls not distinct;
create index if not exists service_dependencies_dependent_idx
  on public.service_dependencies (dependent_server_id, dependent_service_id);
create index if not exists service_dependencies_dependency_idx
  on public.service_dependencies (dependency_server_id, dependency_service_id);

drop trigger if exists service_catalog_updated_at on public.service_catalog;
create trigger service_catalog_updated_at before update on public.service_catalog
for each row execute function public.set_updated_at();

alter table public.service_catalog enable row level security;
alter table public.service_dependencies enable row level security;

drop policy if exists topology_services_read on public.service_catalog;
create policy topology_services_read on public.service_catalog for select
  using (pulsedesk_current_role() in ('ADMIN', 'ENGINEER', 'VIEWER'));
drop policy if exists topology_services_write on public.service_catalog;
create policy topology_services_write on public.service_catalog for all
  using (pulsedesk_current_role() in ('ADMIN', 'ENGINEER'))
  with check (pulsedesk_current_role() in ('ADMIN', 'ENGINEER'));
drop policy if exists topology_dependencies_read on public.service_dependencies;
create policy topology_dependencies_read on public.service_dependencies for select
  using (pulsedesk_current_role() in ('ADMIN', 'ENGINEER', 'VIEWER'));
drop policy if exists topology_dependencies_write on public.service_dependencies;
create policy topology_dependencies_write on public.service_dependencies for all
  using (pulsedesk_current_role() in ('ADMIN', 'ENGINEER'))
  with check (pulsedesk_current_role() in ('ADMIN', 'ENGINEER'));

grant select on public.service_catalog, public.service_dependencies to authenticated;
grant all privileges on public.service_catalog, public.service_dependencies to service_role;
