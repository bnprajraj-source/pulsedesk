-- PulseDesk: pending migrations bundle (202612240001 .. 202612300001)
-- Generated from supabase/migrations/*.sql.
-- Paste the whole file into Supabase Dashboard -> SQL Editor -> New query -> Run.
-- Safe to re-run: statements use IF NOT EXISTS / OR REPLACE / DROP ... IF EXISTS.
-- Wrapped in one transaction: if any statement fails, everything rolls back.

begin;

-- ===========================================================================
-- 202612240001_dependency_topology.sql
-- ===========================================================================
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


-- ===========================================================================
-- 202612240002_alert_correlation.sql
-- ===========================================================================
create index if not exists alerts_active_correlation_idx
  on public.alerts (opened_at desc, server_id, incident_id)
  where status in ('Open', 'Acknowledged', 'Escalated');

create or replace function public.raise_correlated_alert(
  p_server_id uuid,
  p_server_name text,
  p_alert_type text,
  p_severity priority_level,
  p_message text,
  p_correlation_window_seconds integer default 600
)
returns table (
  alert_data jsonb,
  alert_created boolean,
  incident_created boolean,
  correlation_reason text,
  related_server_id uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_alert public.alerts%rowtype;
  v_incident_id uuid;
  v_incident_created boolean := false;
  v_correlation_reason text := 'no_active_incident';
  v_related_server_id uuid;
  v_related_server_ids uuid[];
begin
  if p_server_id is null
    or nullif(trim(p_server_name), '') is null
    or nullif(trim(p_alert_type), '') is null
    or nullif(trim(p_message), '') is null
    or p_correlation_window_seconds is null
    or p_correlation_window_seconds < 1
    or p_correlation_window_seconds > 3600 then
    raise exception 'Invalid alert correlation input';
  end if;

  perform pg_advisory_xact_lock(hashtext('pulsedesk.alert-correlation'));

  select *
    into v_alert
    from public.alerts
   where server_id = p_server_id
     and alert_type = p_alert_type
     and status in ('Open', 'Acknowledged', 'Escalated')
   order by opened_at desc
   limit 1;

  if found then
    return query
      select to_jsonb(v_alert), false, false, 'duplicate_alert'::text, p_server_id;
    return;
  end if;

  with recursive linked_resources(resource_type, resource_id) as (
    select 'server'::text, p_server_id
    union
    select next_resource.resource_type, next_resource.resource_id
      from linked_resources as current_resource
      join public.service_dependencies as edge
        on (
          current_resource.resource_type = 'server'
          and (
            edge.dependent_server_id = current_resource.resource_id
            or edge.dependency_server_id = current_resource.resource_id
          )
        ) or (
          current_resource.resource_type = 'service'
          and (
            edge.dependent_service_id = current_resource.resource_id
            or edge.dependency_service_id = current_resource.resource_id
          )
        )
      cross join lateral (
        select
          case
            when current_resource.resource_type = 'server'
              and edge.dependent_server_id = current_resource.resource_id
              then case when edge.dependency_server_id is null then 'service' else 'server' end
            when current_resource.resource_type = 'service'
              and edge.dependent_service_id = current_resource.resource_id
              then case when edge.dependency_server_id is null then 'service' else 'server' end
            when current_resource.resource_type = 'server'
              and edge.dependency_server_id = current_resource.resource_id
              then case when edge.dependent_server_id is null then 'service' else 'server' end
            else case when edge.dependent_server_id is null then 'service' else 'server' end
          end::text as resource_type,
          case
            when current_resource.resource_type = 'server'
              and edge.dependent_server_id = current_resource.resource_id
              then coalesce(edge.dependency_server_id, edge.dependency_service_id)
            when current_resource.resource_type = 'service'
              and edge.dependent_service_id = current_resource.resource_id
              then coalesce(edge.dependency_server_id, edge.dependency_service_id)
            when current_resource.resource_type = 'server'
              and edge.dependency_server_id = current_resource.resource_id
              then coalesce(edge.dependent_server_id, edge.dependent_service_id)
            else coalesce(edge.dependent_server_id, edge.dependent_service_id)
          end as resource_id
      ) as next_resource
     where next_resource.resource_id is not null
  )
  select coalesce(
    array_agg(distinct resource_id) filter (where resource_type = 'server'),
    array[p_server_id]
  )
    into v_related_server_ids
    from linked_resources;

  select id
    into v_incident_id
    from public.incidents
   where server_id = p_server_id
     and status in ('Investigating', 'Identified', 'Monitoring')
   order by started_at desc
   limit 1;

  if found then
    v_related_server_id := p_server_id;
    v_correlation_reason := 'same_resource';
  else
    select alert.server_id, incident.id
      into v_related_server_id, v_incident_id
      from public.alerts as alert
      join public.incidents as incident on incident.id = alert.incident_id
     where alert.server_id = any(v_related_server_ids)
       and alert.server_id <> p_server_id
       and alert.status in ('Open', 'Acknowledged', 'Escalated')
       and alert.opened_at >= now() - make_interval(secs => p_correlation_window_seconds)
       and incident.status in ('Investigating', 'Identified', 'Monitoring')
     order by alert.opened_at desc, incident.started_at desc
     limit 1;

    if found then
      v_correlation_reason := 'registered_dependency';
    end if;
  end if;

  if v_incident_id is null and p_severity = 'Critical' then
    insert into public.incidents (title, description, priority, server_id, status)
    values (
      format('Critical infrastructure alert: %s on %s', lower(replace(p_alert_type, '_', ' ')), p_server_name),
      p_message,
      'Critical',
      p_server_id,
      'Investigating'
    )
    returning id into v_incident_id;
    v_incident_created := true;
    v_correlation_reason := 'new_incident';
  end if;

  if v_incident_id is not null then
    update public.alerts
       set incident_id = v_incident_id
     where incident_id is null
       and server_id = any(v_related_server_ids)
       and status in ('Open', 'Acknowledged', 'Escalated')
       and opened_at >= now() - make_interval(secs => p_correlation_window_seconds);
  end if;

  insert into public.alerts (server_id, incident_id, alert_type, severity, message, status)
  values (p_server_id, v_incident_id, p_alert_type, p_severity, p_message, 'Open')
  returning * into v_alert;

  return query
    select to_jsonb(v_alert), true, v_incident_created, v_correlation_reason, v_related_server_id;
end;
$$;

revoke all on function public.raise_correlated_alert(uuid, text, text, priority_level, text, integer)
  from public, anon, authenticated;
grant execute on function public.raise_correlated_alert(uuid, text, text, priority_level, text, integer)
  to service_role;


-- ===========================================================================
-- 202612240003_incident_collaboration.sql
-- ===========================================================================
create table if not exists public.incident_comments (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index if not exists incident_comments_incident_created_idx
  on public.incident_comments (incident_id, created_at desc);

alter table public.incident_comments enable row level security;

drop policy if exists incident_comments_read on public.incident_comments;
create policy incident_comments_read on public.incident_comments for select
  using (pulsedesk_current_role() in ('ADMIN', 'ENGINEER', 'VIEWER'));
drop policy if exists incident_comments_write on public.incident_comments;
create policy incident_comments_write on public.incident_comments for insert
  with check (
    pulsedesk_current_role() in ('ADMIN', 'ENGINEER')
    and author_id = auth.uid()
  );

grant select, insert on public.incident_comments to authenticated;
grant all privileges on public.incident_comments to service_role;


-- ===========================================================================
-- 202612250001_portal_kb_assets_changes.sql
-- ===========================================================================
-- PulseDesk: knowledge base, asset inventory, change management, public status
-- page and self-service customer portal.

-- ---------------------------------------------------------------------------
-- Knowledge base
-- ---------------------------------------------------------------------------
create table if not exists public.kb_articles (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  category text not null default 'General',
  body text not null check (char_length(btrim(body)) between 10 and 50000),
  tags text[] not null default '{}',
  author_id uuid references public.profiles(id),
  is_published boolean not null default false,
  view_count integer not null default 0,
  helpful_count integer not null default 0,
  not_helpful_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists kb_articles_published_idx on public.kb_articles (is_published, category);

alter table public.kb_articles enable row level security;

drop policy if exists kb_articles_read on public.kb_articles;
create policy kb_articles_read on public.kb_articles for select using (
  is_published
  or pulsedesk_current_role() in ('ADMIN', 'ENGINEER', 'VIEWER')
);
drop policy if exists kb_articles_insert on public.kb_articles;
create policy kb_articles_insert on public.kb_articles for insert with check (
  pulsedesk_current_role() in ('ADMIN', 'ENGINEER') and author_id = auth.uid()
);
drop policy if exists kb_articles_update on public.kb_articles;
create policy kb_articles_update on public.kb_articles for update using (
  pulsedesk_current_role() in ('ADMIN', 'ENGINEER')
) with check (pulsedesk_current_role() in ('ADMIN', 'ENGINEER'));
drop policy if exists kb_articles_delete on public.kb_articles;
create policy kb_articles_delete on public.kb_articles for delete using (
  pulsedesk_current_role() = 'ADMIN'
);

grant select, insert, update, delete on public.kb_articles to authenticated;
grant all privileges on public.kb_articles to service_role;

-- ---------------------------------------------------------------------------
-- Asset inventory
-- ---------------------------------------------------------------------------
create table if not exists public.assets (
  id uuid primary key default gen_random_uuid(),
  asset_tag text not null unique check (char_length(btrim(asset_tag)) between 2 and 60),
  name text not null check (char_length(btrim(name)) between 2 and 150),
  type text not null default 'Other',
  status text not null default 'In Stock',
  manufacturer text,
  model text,
  serial_number text,
  location text,
  assigned_to uuid references public.profiles(id) on delete set null,
  purchase_date date,
  warranty_expiry date,
  cost numeric(12, 2) check (cost is null or cost >= 0),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists assets_status_idx on public.assets (status, type);
create index if not exists assets_assigned_idx on public.assets (assigned_to);

alter table public.assets enable row level security;

drop policy if exists assets_read on public.assets;
create policy assets_read on public.assets for select using (
  pulsedesk_current_role() is not null
);
drop policy if exists assets_insert on public.assets;
create policy assets_insert on public.assets for insert with check (
  pulsedesk_current_role() in ('ADMIN', 'ENGINEER')
);
drop policy if exists assets_update on public.assets;
create policy assets_update on public.assets for update using (
  pulsedesk_current_role() in ('ADMIN', 'ENGINEER')
) with check (pulsedesk_current_role() in ('ADMIN', 'ENGINEER'));
drop policy if exists assets_delete on public.assets;
create policy assets_delete on public.assets for delete using (
  pulsedesk_current_role() = 'ADMIN'
);

grant select, insert, update, delete on public.assets to authenticated;
grant all privileges on public.assets to service_role;

-- ---------------------------------------------------------------------------
-- Change management
-- ---------------------------------------------------------------------------
create table if not exists public.change_requests (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  description text,
  affected_service text,
  change_type text not null default 'Normal',
  risk_level text not null default 'Low',
  status text not null default 'Draft',
  implementation_plan text,
  rollback_plan text,
  requested_by uuid references public.profiles(id),
  assignee_id uuid references public.profiles(id) on delete set null,
  approver_id uuid references public.profiles(id) on delete set null,
  decision_notes text,
  approved_at timestamptz,
  scheduled_start timestamptz,
  scheduled_end timestamptz,
  implemented_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists change_requests_status_idx on public.change_requests (status, created_at desc);

alter table public.change_requests enable row level security;

drop policy if exists change_requests_read on public.change_requests;
create policy change_requests_read on public.change_requests for select using (
  pulsedesk_current_role() is not null
);
drop policy if exists change_requests_insert on public.change_requests;
create policy change_requests_insert on public.change_requests for insert with check (
  pulsedesk_current_role() in ('ADMIN', 'ENGINEER', 'EMPLOYEE') and requested_by = auth.uid()
);
drop policy if exists change_requests_update on public.change_requests;
create policy change_requests_update on public.change_requests for update using (
  pulsedesk_current_role() in ('ADMIN', 'ENGINEER')
) with check (pulsedesk_current_role() in ('ADMIN', 'ENGINEER'));
drop policy if exists change_requests_delete on public.change_requests;
create policy change_requests_delete on public.change_requests for delete using (
  pulsedesk_current_role() = 'ADMIN'
);

grant select, insert, update, delete on public.change_requests to authenticated;
grant all privileges on public.change_requests to service_role;

-- ---------------------------------------------------------------------------
-- Maintenance windows (shown on the public status page when is_public)
-- ---------------------------------------------------------------------------
create table if not exists public.maintenance_windows (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 200),
  description text,
  server_id uuid references public.servers(id) on delete set null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_public boolean not null default false,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists maintenance_windows_time_idx on public.maintenance_windows (starts_at, ends_at);

alter table public.maintenance_windows enable row level security;

drop policy if exists maintenance_windows_read on public.maintenance_windows;
create policy maintenance_windows_read on public.maintenance_windows for select using (
  pulsedesk_current_role() is not null
);
drop policy if exists maintenance_windows_insert on public.maintenance_windows;
create policy maintenance_windows_insert on public.maintenance_windows for insert with check (
  pulsedesk_current_role() = 'ADMIN' and created_by = auth.uid()
);
drop policy if exists maintenance_windows_update on public.maintenance_windows;
create policy maintenance_windows_update on public.maintenance_windows for update using (
  pulsedesk_current_role() = 'ADMIN'
) with check (pulsedesk_current_role() = 'ADMIN');
drop policy if exists maintenance_windows_delete on public.maintenance_windows;
create policy maintenance_windows_delete on public.maintenance_windows for delete using (
  pulsedesk_current_role() = 'ADMIN'
);

grant select, insert, update, delete on public.maintenance_windows to authenticated;
grant all privileges on public.maintenance_windows to service_role;

-- ---------------------------------------------------------------------------
-- Self-service customer portal requests (public submission + tracking)
-- ---------------------------------------------------------------------------
create table if not exists public.portal_requests (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique,
  name text not null check (char_length(btrim(name)) between 2 and 120),
  email text not null check (char_length(btrim(email)) between 3 and 320),
  subject text not null check (char_length(btrim(subject)) between 3 and 200),
  description text not null check (char_length(btrim(description)) between 10 and 5000),
  category text not null default 'General',
  priority text not null default 'Medium',
  status text not null default 'Submitted',
  linked_ticket_id uuid references public.tickets(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists portal_requests_email_idx on public.portal_requests (email, created_at desc);
create index if not exists portal_requests_status_idx on public.portal_requests (status, created_at desc);

alter table public.portal_requests enable row level security;

-- Customers interact only through the public API (service role); authenticated
-- staff can read the queue inside the app.
drop policy if exists portal_requests_read on public.portal_requests;
create policy portal_requests_read on public.portal_requests for select using (
  pulsedesk_current_role() in ('ADMIN', 'ENGINEER', 'VIEWER')
);
drop policy if exists portal_requests_update on public.portal_requests;
create policy portal_requests_update on public.portal_requests for update using (
  pulsedesk_current_role() in ('ADMIN', 'ENGINEER')
) with check (pulsedesk_current_role() in ('ADMIN', 'ENGINEER'));

grant select, update on public.portal_requests to authenticated;
grant all privileges on public.portal_requests to service_role;

-- ---------------------------------------------------------------------------
-- Public status page visibility controls on existing tables
-- ---------------------------------------------------------------------------
alter table public.servers add column if not exists status_page_enabled boolean not null default false;
alter table public.incidents add column if not exists is_public boolean not null default false;

-- Make PostgREST pick up the new tables/columns immediately.
notify pgrst, 'reload schema';


-- ===========================================================================
-- 202612260001_organization_isolation.sql
-- ===========================================================================
-- PulseDesk migration: Organization isolation (multi-tenancy)
-- ---------------------------------------------------------------------------
-- Organizations and multi-tenant data isolation
-- ---------------------------------------------------------------------------

-- Create organizations table
create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 3 and 100),
  slug text not null unique check (char_length(btrim(slug)) between 3 and 80),
  description text,
  logo_url text,
  settings jsonb not null default '{}'::jsonb,
  is_active boolean not null default true,
  created_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.organizations enable row level security;

-- Create organization_members table
create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role pulsedesk_role not null default 'EMPLOYEE',
  joined_at timestamptz not null default now(),
  is_active boolean not null default true,
  unique (organization_id, profile_id)
);

alter table public.organization_members enable row level security;

-- Membership helper. SECURITY DEFINER so row-level policies can check
-- organization_members without recursing into organization_members' own RLS.
create or replace function public.pulsedesk_is_org_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.organization_members m
     where m.organization_id = p_organization_id
       and m.profile_id = auth.uid()
       and m.is_active = true
  );
$$;

revoke all on function public.pulsedesk_is_org_member(uuid) from public, anon;
grant execute on function public.pulsedesk_is_org_member(uuid) to authenticated, service_role;

-- Policy: admins can read every active organization; other users only the
-- active organizations they belong to.
drop policy if exists organizations_read on public.organizations;
create policy organizations_read on public.organizations for select using (
  is_active = true
  and (
    pulsedesk_current_role() = 'ADMIN'
    or public.pulsedesk_is_org_member(id)
  )
);
-- Policy: admins can full CRUD on organizations
drop policy if exists organizations_admin on public.organizations;
create policy organizations_admin on public.organizations for all
  using (pulsedesk_current_role() = 'ADMIN')
  with check (pulsedesk_current_role() = 'ADMIN');

-- Policy: users can read their own membership
drop policy if exists organization_members_read_own on public.organization_members;
create policy organization_members_read_own on public.organization_members for select
  using (profile_id = auth.uid());
-- Policy: admins and active members of an organization can read its memberships
drop policy if exists organization_members_read_org on public.organization_members;
create policy organization_members_read_org on public.organization_members for select
  using (
    pulsedesk_current_role() = 'ADMIN'
    or public.pulsedesk_is_org_member(organization_id)
  );
-- Policy: admins can full CRUD on organization members
drop policy if exists organization_members_admin on public.organization_members;
create policy organization_members_admin on public.organization_members for all
  using (pulsedesk_current_role() = 'ADMIN')
  with check (pulsedesk_current_role() = 'ADMIN');

-- Grant privileges
grant all privileges on public.organizations to service_role;
grant all privileges on public.organization_members to service_role;
grant select on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_members to authenticated;

-- Add organization_id to tenant-scoped tables. Columns stay nullable so
-- existing single-tenant / legacy rows keep working (NULL organization).
alter table public.servers add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.server_metrics add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.profiles add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.alerts add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.incidents add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.tickets add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.notifications add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.assets add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.change_requests add column if not exists organization_id uuid references public.organizations(id) on delete set null;
alter table public.maintenance_windows add column if not exists organization_id uuid references public.organizations(id) on delete set null;

-- Update updated_at triggers to include organizations
drop trigger if exists organizations_updated_at on public.organizations;
create trigger organizations_updated_at before update on public.organizations
for each row execute function public.set_updated_at();

-- Indexes for organization-filtered queries
create index if not exists organizations_slug_idx on public.organizations(slug);
create index if not exists organizations_created_idx on public.organizations(created_at desc);
create index if not exists org_members_org_idx on public.organization_members(organization_id);
create index if not exists org_members_profile_idx on public.organization_members(profile_id);
create index if not exists servers_org_idx on public.servers(organization_id);
create index if not exists server_metrics_org_idx on public.server_metrics(organization_id);
create index if not exists profiles_org_idx on public.profiles(organization_id);
create index if not exists alerts_org_idx on public.alerts(organization_id);
create index if not exists incidents_org_idx on public.incidents(organization_id);
create index if not exists tickets_org_idx on public.tickets(organization_id);
create index if not exists notifications_org_idx on public.notifications(organization_id);
create index if not exists assets_org_idx on public.assets(organization_id);
create index if not exists change_requests_org_idx on public.change_requests(organization_id);
create index if not exists maintenance_windows_org_idx on public.maintenance_windows(organization_id);

-- Comments describing the multi-tenant design
comment on table public.organizations is 'PulseDesk organization / tenant. Each organization has isolated data across all business domains.';
comment on column public.organizations.slug is 'URL-friendly identifier, used for organization-facing routes';
comment on column public.organizations.settings is 'JSONB key-value store for organization-specific configuration';
comment on table public.organization_members is 'Links profiles to organizations with a role';
comment on column public.profiles.organization_id is 'Primary organization this profile belongs to (NULL for legacy single-tenant profiles)';
comment on column public.servers.organization_id is 'Organization this server belongs to - used for data isolation';
comment on column public.server_metrics.organization_id is 'Organization this metric belongs to - used for data isolation';
comment on column public.alerts.organization_id is 'Organization this alert belongs to';
comment on column public.incidents.organization_id is 'Organization this incident belongs to';
comment on column public.tickets.organization_id is 'Organization this ticket belongs to';
comment on column public.notifications.organization_id is 'Organization this notification belongs to';
comment on column public.assets.organization_id is 'Organization this asset belongs to';
comment on column public.change_requests.organization_id is 'Organization this change request belongs to';
comment on column public.maintenance_windows.organization_id is 'Organization this maintenance window belongs to';

-- ---------------------------------------------------------------------------
-- Update the raise_correlated_alert function to include organization filtering
-- ---------------------------------------------------------------------------
drop function if exists public.raise_correlated_alert(uuid, text, text, public.priority_level, text, integer);

create or replace function public.raise_correlated_alert(
  p_server_id uuid,
  p_server_name text,
  p_alert_type text,
  p_severity public.priority_level,
  p_message text,
  p_correlation_window_seconds integer default 600
) returns table (
  alert_data jsonb,
  alert_created boolean,
  incident_created boolean,
  correlation_reason text,
  related_server_id uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_alert public.alerts%rowtype;
  v_incident_id uuid;
  v_incident_created boolean := false;
  v_correlation_reason text := 'no_active_incident';
  v_related_server_id uuid;
  v_related_server_ids uuid[];
  v_organization_id uuid;
begin
  -- Validate inputs
  if p_server_id is null
    or nullif(trim(p_server_name), '') is null
    or nullif(trim(p_alert_type), '') is null
    or nullif(trim(p_message), '') is null
    or p_correlation_window_seconds is null
    or p_correlation_window_seconds < 1
    or p_correlation_window_seconds > 3600 then
    raise exception 'Invalid alert correlation input';
  end if;

  -- Get the organization from the server. Servers without an organization
  -- (legacy single-tenant data) are correlated within the NULL organization
  -- instead of failing, preserving the original behaviour.
  select s.organization_id into v_organization_id from public.servers s where s.id = p_server_id;
  if not found then
    raise exception 'Server % not found', p_server_id;
  end if;

  perform pg_advisory_xact_lock(hashtext('pulsedesk.alert-correlation'));

  -- Check for duplicate alert, scoped to the same organization (NULL-safe)
  select *
    into v_alert
    from public.alerts
   where server_id = p_server_id
     and organization_id is not distinct from v_organization_id
     and alert_type = p_alert_type
     and status in ('Open', 'Acknowledged', 'Escalated')
   order by opened_at desc
   limit 1;

  if found then
    return query
      select to_jsonb(v_alert), false, false, 'duplicate_alert'::text, p_server_id;
    return;
  end if;

  with recursive linked_resources(resource_type, resource_id) as (
    select 'server'::text, p_server_id
    union
    select next_resource.resource_type, next_resource.resource_id
      from linked_resources as current_resource
      join public.service_dependencies as edge
        on (
          current_resource.resource_type = 'server'
          and (
            edge.dependent_server_id = current_resource.resource_id
            or edge.dependency_server_id = current_resource.resource_id
          )
        ) or (
          current_resource.resource_type = 'service'
          and (
            edge.dependent_service_id = current_resource.resource_id
            or edge.dependency_service_id = current_resource.resource_id
          )
        )
      cross join lateral (
        select
          case
            when current_resource.resource_type = 'server'
              and edge.dependent_server_id = current_resource.resource_id
              then case when edge.dependency_server_id is null then 'service' else 'server' end
            when current_resource.resource_type = 'service'
              and edge.dependent_service_id = current_resource.resource_id
              then case when edge.dependency_server_id is null then 'service' else 'server' end
            when current_resource.resource_type = 'server'
              and edge.dependency_server_id = current_resource.resource_id
              then case when edge.dependent_server_id is null then 'service' else 'server' end
            else case when edge.dependent_server_id is null then 'service' else 'server' end
          end::text as resource_type,
          case
            when current_resource.resource_type = 'server'
              and edge.dependent_server_id = current_resource.resource_id
              then coalesce(edge.dependency_server_id, edge.dependency_service_id)
            when current_resource.resource_type = 'service'
              and edge.dependent_service_id = current_resource.resource_id
              then coalesce(edge.dependency_server_id, edge.dependency_service_id)
            when current_resource.resource_type = 'server'
              and edge.dependency_server_id = current_resource.resource_id
              then coalesce(edge.dependent_server_id, edge.dependent_service_id)
            else coalesce(edge.dependent_server_id, edge.dependent_service_id)
          end as resource_id
      ) as next_resource
     where next_resource.resource_id is not null
  )
  select coalesce(
    array_agg(distinct resource_id) filter (where resource_type = 'server'),
    array[p_server_id]
  )
    into v_related_server_ids
    from linked_resources;

  -- Keep only servers from the same organization (NULL-org servers stay together).
  select coalesce(array_agg(s.id), array[]::uuid[])
    into v_related_server_ids
    from public.servers s
   where s.id = any(v_related_server_ids)
     and s.organization_id is not distinct from v_organization_id;

  -- Check for an existing incident for this server in the same organization
  select i.id
    into v_incident_id
    from public.incidents i
   where i.server_id = p_server_id
     and i.organization_id is not distinct from v_organization_id
     and i.status in ('Investigating', 'Identified', 'Monitoring')
   order by i.started_at desc
   limit 1;

  if found then
    v_related_server_id := p_server_id;
    v_correlation_reason := 'same_resource';
  else
    -- Check for related incidents from other servers in the same organization
    select alert.server_id, incident.id
      into v_related_server_id, v_incident_id
      from public.alerts as alert
      join public.incidents as incident on incident.id = alert.incident_id
     where alert.server_id = any(v_related_server_ids)
       and alert.organization_id is not distinct from v_organization_id
       and alert.server_id <> p_server_id
       and alert.status in ('Open', 'Acknowledged', 'Escalated')
       and alert.opened_at >= now() - make_interval(secs => p_correlation_window_seconds)
       and incident.status in ('Investigating', 'Identified', 'Monitoring')
       and incident.organization_id is not distinct from v_organization_id
     order by alert.opened_at desc, incident.started_at desc
     limit 1;

    if found then
      v_correlation_reason := 'registered_dependency';
    end if;
  end if;

  -- Auto-create incident if critical and no existing incident
  if v_incident_id is null and p_severity = 'Critical' then
    insert into public.incidents (title, description, priority, server_id, status, organization_id)
    values (
      format('Critical infrastructure alert: %s on %s', lower(replace(p_alert_type, '_', ' ')), p_server_name),
      p_message,
      'Critical',
      p_server_id,
      'Investigating',
      v_organization_id
    )
    returning id into v_incident_id;
    v_incident_created := true;
    v_correlation_reason := 'new_incident';
  end if;

  -- Link existing alerts to the incident if within correlation window and same org
  if v_incident_id is not null then
    update public.alerts
       set incident_id = v_incident_id
     where incident_id is null
       and server_id = any(v_related_server_ids)
       and organization_id is not distinct from v_organization_id
       and status in ('Open', 'Acknowledged', 'Escalated')
       and opened_at >= now() - make_interval(secs => p_correlation_window_seconds);
  end if;

  -- Insert the new alert scoped to the same organization
  insert into public.alerts (server_id, incident_id, alert_type, severity, message, status, organization_id)
  values (p_server_id, v_incident_id, p_alert_type, p_severity, p_message, 'Open', v_organization_id)
  returning * into v_alert;

  return query
    select to_jsonb(v_alert), true, v_incident_created, v_correlation_reason, v_related_server_id;
end;
$$;

revoke all on function public.raise_correlated_alert(uuid, text, text, public.priority_level, text, integer)
  from public, anon, authenticated;
grant execute on function public.raise_correlated_alert(uuid, text, text, public.priority_level, text, integer)
  to service_role;


-- ===========================================================================
-- 202612270001_runbook_management.sql
-- ===========================================================================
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


-- ===========================================================================
-- 202612270002_alert_source.sql
-- ===========================================================================
-- Add source column to alerts table for metric origin tracking
alter table public.alerts add column if not exists source text check (source in ('agent', 'probe', 'demo'));

-- Replace the 6-argument version of raise_correlated_alert with a single
-- 7-argument version (p_source defaults to 'demo' so existing callers that
-- omit p_source keep working without creating an ambiguous overload).
drop function if exists public.raise_correlated_alert(uuid, text, text, public.priority_level, text, integer);

-- Update the raise_correlated_alert function to accept and store source
create or replace function public.raise_correlated_alert(
  p_server_id uuid,
  p_server_name text,
  p_alert_type text,
  p_severity public.priority_level,
  p_message text,
  p_correlation_window_seconds integer default 600,
  p_source text default 'demo'
) returns table (
  alert_data jsonb,
  alert_created boolean,
  incident_created boolean,
  correlation_reason text,
  related_server_id uuid
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_alert public.alerts%rowtype;
  v_incident_id uuid;
  v_incident_created boolean := false;
  v_correlation_reason text := 'no_active_incident';
  v_related_server_id uuid;
  v_related_server_ids uuid[];
  v_organization_id uuid;
begin
  -- Validate inputs
  if p_server_id is null
    or nullif(trim(p_server_name), '') is null
    or nullif(trim(p_alert_type), '') is null
    or nullif(trim(p_message), '') is null
    or p_correlation_window_seconds is null
    or p_correlation_window_seconds < 1
    or p_correlation_window_seconds > 3600 then
    raise exception 'Invalid alert correlation input';
  end if;

  -- Get the organization from the server. Servers without an organization
  -- (legacy single-tenant data) are correlated within the NULL organization
  -- instead of failing, preserving the original behaviour.
  select s.organization_id into v_organization_id from public.servers s where s.id = p_server_id;
  if not found then
    raise exception 'Server % not found', p_server_id;
  end if;

  perform pg_advisory_xact_lock(hashtext('pulsedesk.alert-correlation'));

  -- Check for duplicate alert, scoped to the same organization (NULL-safe)
  select *
    into v_alert
    from public.alerts
   where server_id = p_server_id
     and organization_id is not distinct from v_organization_id
     and alert_type = p_alert_type
     and status in ('Open', 'Acknowledged', 'Escalated')
   order by opened_at desc
   limit 1;

  if found then
    return query
      select to_jsonb(v_alert), false, false, 'duplicate_alert'::text, p_server_id;
    return;
  end if;

  with recursive linked_resources(resource_type, resource_id) as (
    select 'server'::text, p_server_id
    union
    select next_resource.resource_type, next_resource.resource_id
      from linked_resources as current_resource
      join public.service_dependencies as edge
        on (
          current_resource.resource_type = 'server'
          and (
            edge.dependent_server_id = current_resource.resource_id
            or edge.dependency_server_id = current_resource.resource_id
          )
        ) or (
          current_resource.resource_type = 'service'
          and (
            edge.dependent_service_id = current_resource.resource_id
            or edge.dependency_service_id = current_resource.resource_id
          )
        )
      cross join lateral (
        select
          case
            when current_resource.resource_type = 'server'
              and edge.dependent_server_id = current_resource.resource_id
              then case when edge.dependency_server_id is null then 'service' else 'server' end
            when current_resource.resource_type = 'service'
              and edge.dependent_service_id = current_resource.resource_id
              then case when edge.dependency_server_id is null then 'service' else 'server' end
            when current_resource.resource_type = 'server'
              and edge.dependency_server_id = current_resource.resource_id
              then case when edge.dependent_server_id is null then 'service' else 'server' end
            else case when edge.dependent_server_id is null then 'service' else 'server' end
          end::text as resource_type,
          case
            when current_resource.resource_type = 'server'
              and edge.dependent_server_id = current_resource.resource_id
              then coalesce(edge.dependency_server_id, edge.dependency_service_id)
            when current_resource.resource_type = 'service'
              and edge.dependent_service_id = current_resource.resource_id
              then coalesce(edge.dependency_server_id, edge.dependency_service_id)
            when current_resource.resource_type = 'server'
              and edge.dependency_server_id = current_resource.resource_id
              then coalesce(edge.dependent_server_id, edge.dependent_service_id)
            else coalesce(edge.dependent_server_id, edge.dependent_service_id)
          end as resource_id
      ) as next_resource
     where next_resource.resource_id is not null
  )
  select coalesce(
    array_agg(distinct resource_id) filter (where resource_type = 'server'),
    array[p_server_id]
  )
    into v_related_server_ids
    from linked_resources;

  -- Keep only servers from the same organization (NULL-org servers stay together).
  select coalesce(array_agg(s.id), array[]::uuid[])
    into v_related_server_ids
    from public.servers s
   where s.id = any(v_related_server_ids)
     and s.organization_id is not distinct from v_organization_id;

  -- Check for an existing incident for this server in the same organization
  select i.id
    into v_incident_id
    from public.incidents i
   where i.server_id = p_server_id
     and i.organization_id is not distinct from v_organization_id
     and i.status in ('Investigating', 'Identified', 'Monitoring')
   order by i.started_at desc
   limit 1;

  if found then
    v_related_server_id := p_server_id;
    v_correlation_reason := 'same_resource';
  else
    -- Check for related incidents from other servers in the same organization
    select alert.server_id, incident.id
      into v_related_server_id, v_incident_id
      from public.alerts as alert
      join public.incidents as incident on incident.id = alert.incident_id
     where alert.server_id = any(v_related_server_ids)
       and alert.organization_id is not distinct from v_organization_id
       and alert.server_id <> p_server_id
       and alert.status in ('Open', 'Acknowledged', 'Escalated')
       and alert.opened_at >= now() - make_interval(secs => p_correlation_window_seconds)
       and incident.status in ('Investigating', 'Identified', 'Monitoring')
       and incident.organization_id is not distinct from v_organization_id
     order by alert.opened_at desc, incident.started_at desc
     limit 1;

    if found then
      v_correlation_reason := 'registered_dependency';
    end if;
  end if;

  -- Auto-create incident if critical and no existing incident
  if v_incident_id is null and p_severity = 'Critical' then
    insert into public.incidents (title, description, priority, server_id, status, organization_id)
    values (
      format('Critical infrastructure alert: %s on %s', lower(replace(p_alert_type, '_', ' ')), p_server_name),
      p_message,
      'Critical',
      p_server_id,
      'Investigating',
      v_organization_id
    )
    returning id into v_incident_id;
    v_incident_created := true;
    v_correlation_reason := 'new_incident';
  end if;

  -- Link existing alerts to the incident if within correlation window and same org
  if v_incident_id is not null then
    update public.alerts
       set incident_id = v_incident_id
     where incident_id is null
       and server_id = any(v_related_server_ids)
       and organization_id is not distinct from v_organization_id
       and status in ('Open', 'Acknowledged', 'Escalated')
       and opened_at >= now() - make_interval(secs => p_correlation_window_seconds);
  end if;

  -- Insert the new alert scoped to the same organization with source
  insert into public.alerts (server_id, incident_id, alert_type, severity, message, status, organization_id, source)
  values (p_server_id, v_incident_id, p_alert_type, p_severity, p_message, 'Open', v_organization_id, p_source)
  returning * into v_alert;

  return query
    select to_jsonb(v_alert), true, v_incident_created, v_correlation_reason, v_related_server_id;
end;
$$;

revoke all on function public.raise_correlated_alert(uuid, text, text, public.priority_level, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.raise_correlated_alert(uuid, text, text, public.priority_level, text, integer, text)
  to service_role;

comment on column public.alerts.source is 'Metric source: agent, probe, or demo';


-- ===========================================================================
-- 202612280001_alert_assignments.sql
-- ===========================================================================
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


-- ===========================================================================
-- 202612290001_ticket_feedback.sql
-- ===========================================================================
-- Migration: 202612290001_ticket_feedback.sql
-- Add ticket feedback/rating system

-- Create ticket_feedback table
create table if not exists public.ticket_feedback (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.tickets(id) on delete cascade,
  requester_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null check (rating >= 1 and rating <= 5),
  title text not null,
  comment text,
  is_anonymous boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Constraints
  constraint uq_ticket_feedback unique (ticket_id, requester_id)
);

-- Add comment
comment on table public.ticket_feedback is 'User feedback/rating for ticket resolution (1-5 scale)';

-- Create indexes for frequent lookups
create index if not exists idx_ticket_feedback_ticket_id on public.ticket_feedback(ticket_id);
create index if not exists idx_ticket_feedback_requester_id on public.ticket_feedback(requester_id);

-- Keep updated_at accurate on feedback edits
drop trigger if exists ticket_feedback_updated_at on public.ticket_feedback;
create trigger ticket_feedback_updated_at
  before update on public.ticket_feedback
  for each row execute function public.set_updated_at();

-- Grant permissions
grant all on public.ticket_feedback to service_role;
grant select on public.ticket_feedback to authenticated;

-- Enable RLS
alter table public.ticket_feedback enable row level security;

-- RLS policies
-- Drop legacy policy names too, so re-running cleans up any previous version.
drop policy if exists "Admins can read all ticket feedback" on public.ticket_feedback;
drop policy if exists "Engineers can read ticket feedback" on public.ticket_feedback;
drop policy if exists "VIEWERS can read ticket feedback" on public.ticket_feedback;
drop policy if exists "Requesters can create their own feedback" on public.ticket_feedback;

drop policy if exists ticket_feedback_admin on public.ticket_feedback;
create policy ticket_feedback_admin
  on public.ticket_feedback
  for all
  using (pulsedesk_current_role() = 'ADMIN')
  with check (pulsedesk_current_role() = 'ADMIN');

drop policy if exists ticket_feedback_staff_read on public.ticket_feedback;
create policy ticket_feedback_staff_read
  on public.ticket_feedback
  for select
  using (pulsedesk_current_role() in ('ADMIN', 'ENGINEER', 'VIEWER'));

-- Requesters can always read feedback they submitted themselves.
drop policy if exists ticket_feedback_requester_read_own on public.ticket_feedback;
create policy ticket_feedback_requester_read_own
  on public.ticket_feedback
  for select
  using (requester_id = auth.uid());

-- Requesters may only create feedback for tickets they own.
drop policy if exists ticket_feedback_requester_insert_own on public.ticket_feedback;
create policy ticket_feedback_requester_insert_own
  on public.ticket_feedback
  for insert
  with check (
    requester_id = auth.uid()
    and exists (
      select 1 from public.tickets t
       where t.id = ticket_id
         and t.requester_id = auth.uid()
    )
  );


-- ===========================================================================
-- 202612300001_ai_native_platform.sql
-- ===========================================================================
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


-- Ask PostgREST to refresh its schema cache after the batch commits.
notify pgrst, 'reload schema';

commit;
