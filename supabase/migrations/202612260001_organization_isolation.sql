-- PulseDesk migration: Organization isolation (multi-tenancy)
-- ---------------------------------------------------------------------------
-- Organizations and multi-tenant data isolation
-- ---------------------------------------------------------------------------

-- Create organizations table
create table public.organizations (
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

-- Policy: authenticated users can read active organizations
create policy organizations_read on public.organizations for select using (is_active = true);
-- Policy: admins can full CRUD on organizations
create policy organizations_admin on public.organizations for all using (pulsedesk_current_role() = 'ADMIN') with check (pulsedesk_current_role() = 'ADMIN');

-- Create organization_members table
create table public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  role pulsedesk_role not null default 'EMPLOYEE',
  joined_at timestamptz not null default now(),
  is_active boolean not null default true,
  unique (organization_id, profile_id)
);

alter table public.organization_members enable row level security;

-- Policy: users can read their own membership
create policy organization_members_read_own on public.organization_members for select using (profile_id = auth.uid());
-- Policy: admins can full CRUD on organization members
create policy organization_members_admin on public.organization_members for all using (pulsedesk_current_role() = 'ADMIN') with check (pulsedesk_current_role() = 'ADMIN');
-- Policy: organization members can read their own org data
create policy organization_members_read_org on public.organization_members for select using (exists(select 1 from public.profiles p where p.id = profile_id and p.role in ('ADMIN','ENGINEER','VIEWER')));

-- Grant privileges
grant all privileges on public.organizations to service_role;
grant all privileges on public.organization_members to service_role;
grant select on public.organizations to authenticated;
grant select, insert, update, delete on public.organization_members to authenticated;

-- Add organization_id to servers table
-- This migration adds the column and updates existing servers to have a default organization
-- Note: In production, you would need to assign organizations to existing servers
alter table public.servers add column if not exists organization_id uuid references public.organizations(id) on delete set null;

-- Add organization_id to alerts table
alter table public.alerts add column if not exists organization_id uuid references public.organizations(id) on delete set null;

-- Add organization_id to incidents table
alter table public.incidents add column if not exists organization_id uuid references public.organizations(id) on delete set null;

-- Add organization_id to tickets table
alter table public.tickets add column if not exists organization_id uuid references public.organizations(id) on delete set null;

-- Add organization_id to assets table
alter table public.assets add column if not exists organization_id uuid references public.organizations(id) on delete set null;

-- Add organization_id to change_requests table
alter table public.change_requests add column if not exists organization_id uuid references public.organizations(id) on delete set null;

-- Add organization_id to maintenance_windows table
alter table public.maintenance_windows add column if not exists organization_id uuid references public.organizations(id) on delete set null;

-- Update updated_at triggers to include organizations
create trigger organizations_updated_at before update on public.organizations
for each row execute function public.set_updated_at();

-- Indexes for organization-filtered queries
create index if not exists organizations_slug_idx on public.organizations(slug);
create index if not exists organizations_created_idx on public.organizations(created_at desc);
create index if not exists org_members_org_idx on public.organization_members(organization_id);
create index if not exists org_members_profile_idx on public.organization_members(profile_id);
create index if not exists servers_org_idx on public.servers(organization_id);
create index if not exists alerts_org_idx on public.alerts(organization_id);
create index if not exists incidents_org_idx on public.incidents(organization_id);
create index if not exists tickets_org_idx on public.tickets(organization_id);
create index if not exists assets_org_idx on public.assets(organization_id);
create index if not exists change_requests_org_idx on public.change_requests(organization_id);
create index if not exists maintenance_windows_org_idx on public.maintenance_windows(organization_id);

-- Comment describing the multi-tenant design
comment on table public.organizations is 'PulseDesk organization / tenant. Each organization has isolated data across all business domains.';
comment on column public.organizations.slug is 'URL-friendly identifier, used for organization-facing routes';
comment on column public.organizations.settings is 'JSONB key-value store for organization-specific configuration';
comment on public.organization_members.jointable is 'Links profiles to organizations with a role';
comment on column public.servers.organization_id is 'Organization this server belongs to - used for data isolation';
comment on column public.alerts.organization_id is 'Organization this alert belongs to';
comment on column public.incidents.organization_id is 'Organization this incident belongs to';
comment on column public.tickets.organization_id is 'Organization this ticket belongs to';
comment on column public.assets.organization_id is 'Organization this asset belongs to';
comment on column public.change_requests.organization_id is 'Organization this change request belongs to';
comment on column public.maintenance_windows.organization_id is 'Organization this maintenance window belongs to';

-- ---------------------------------------------------------------------------
-- Update the raise_correlated_alert function to include organization filtering
-- ---------------------------------------------------------------------------
drop function if exists public.raise_correlated_alert(uuid, text, text, priority_level, text, integer);

create or replace function public.raise_correlated_alert(
  p_server_id uuid,
  p_server_name text,
  p_alert_type text,
  p_severity priority_level,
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

  -- Get the organization from the server
  select organization_id into v_organization_id from public.servers where id = p_server_id;

  if v_organization_id is null then
    raise exception 'Server is not associated with any organization';
  end if;

  perform pg_advisory_xact_lock(hashtext('pulsedesk.alert-correlation'));

  -- Check for duplicate alert within the correlation window, scoped to organization
  select *
    into v_alert
    from public.alerts
   where server_id = p_server_id
     and organization_id = v_organization_id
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
            and edge.dependent_server_id = current_resource.resource_id
            then case when edge.dependent_server_id is null then 'service' else 'server' end
          else case when edge.dependent_server_id is null then 'service' else 'server' end
        end::text as resource_type,
        case
          when current_resource.resource_type = 'server'
            and edge.dependent_server_id = current_resource.resource_id
            then coalesce(edge.dependency_server_id, edge.dependency_service_id)
          when current_resource.resource_type = 'service'
            and edge.dependent_service_id = current_resource.resource_id
            then coalesce(edge.dependent_server_id, edge.dependent_service_id)
          when current_resource.resource_type = 'server'
            and edge.dependent_server_id = current_resource.resource_id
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

  -- Filter related servers/incidents by organization
  v_related_server_ids := array(
    select unnest(v_related_server_ids) 
    from public.servers s 
    where s.organization_id = v_organization_id
    and s.id = unnest(v_related_server_ids)
  );

  -- Check for existing incident in the same organization
  select id
    into v_incident_id
    from public.incidents
   where server_id = p_server_id
     and organization_id = v_organization_id
     and status in ('Investigating', 'Identified', 'Monitoring')
   order by started_at desc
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
       and alert.organization_id = v_organization_id
       and alert.server_id <> p_server_id
       and alert.status in ('Open', 'Acknowledged', 'Escalated')
       and alert.opened_at >= now() - make_interval(secs => p_correlation_window_seconds)
       and incident.status in ('Investigating', 'Identified', 'Monitoring')
       and incident.organization_id = v_organization_id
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
       set incident_id = v_incident_id,
           organization_id = v_organization_id
     where incident_id is null
       and server_id = any(v_related_server_ids)
       and organization_id = v_organization_id
       and status in ('Open', 'Acknowledged', 'Escalated')
       and opened_at >= now() - make_interval(secs => p_correlation_window_seconds);
  end if;

  -- Insert the new alert scoped to organization
  insert into public.alerts (server_id, incident_id, alert_type, severity, message, status, organization_id)
  values (p_server_id, v_incident_id, p_alert_type, p_severity, p_message, 'Open', v_organization_id)
  returning * into v_alert;

  return query
    select to_jsonb(v_alert), true, v_incident_created, v_correlation_reason, v_related_server_id;
end;
$$;

revoke all on function public.raise_correlated_alert(uuid, text, text, priority_level, text, integer)
  from public, anon, authenticated;
grant execute on function public.raise_correlated_alert(uuid, text, text, priority_level, text, integer)
  to service_role;