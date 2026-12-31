-- Add source column to alerts table for metric origin tracking
alter table public.alerts add column if not exists source text check (source in ('agent', 'probe', 'demo'));

-- Update the raise_correlated_alert function to accept and store source
create or replace function public.raise_correlated_alert(
  p_server_id uuid,
  p_server_name text,
  p_alert_type text,
  p_severity pulsedesk.priority_level,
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
            then coalesce(edge.dependent_server_id, edge.dependency_service_id)
          when current_resource.resource_type = 'server'
            and edge.dependent_server_id = current_resource.resource_id
            then coalesce(edge.dependent_server_id, edge.dependency_service_id)
          else coalesce(edge.dependent_server_id, edge.dependency_service_id)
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

  -- Insert the new alert scoped to organization with source
  insert into public.alerts (server_id, incident_id, alert_type, severity, message, status, organization_id, source)
  values (p_server_id, v_incident_id, p_alert_type, p_severity, p_message, 'Open', v_organization_id, p_source)
  returning * into v_alert;

  return query
    select to_jsonb(v_alert), true, v_incident_created, v_correlation_reason, v_related_server_id;
end;
$$;

revoke all on function public.raise_correlated_alert(uuid, text, text, priority_level, text, integer, text)
  from public, anon, authenticated;
grant execute on function public.raise_correlated_alert(uuid, text, text, priority_level, text, integer, text)
  to service_role;

comment on column public.alerts.source is 'Metric source: agent, probe, or demo';
