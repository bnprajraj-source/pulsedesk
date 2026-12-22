create extension if not exists "pgcrypto";

create type pulsedesk_role as enum ('ADMIN','ENGINEER','EMPLOYEE','VIEWER');
create type ticket_status as enum ('Open','In Progress','Pending','Resolved','Closed');
create type priority_level as enum ('Low','Medium','High','Critical');
create type incident_status as enum ('Investigating','Identified','Monitoring','Resolved','Closed');
create type alert_status as enum ('Open','Acknowledged','Resolved','Escalated');

create table profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text not null unique,
  role pulsedesk_role not null default 'EMPLOYEE',
  avatar_url text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table sla_policies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  priority priority_level not null unique,
  response_minutes integer not null check (response_minutes > 0),
  resolution_minutes integer not null check (resolution_minutes > 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create table tickets (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity,
  title text not null,
  description text,
  category text not null default 'General',
  priority priority_level not null default 'Medium',
  status ticket_status not null default 'Open',
  requester_id uuid not null references profiles(id),
  assignee_id uuid references profiles(id),
  sla_policy_id uuid references sla_policies(id),
  due_at timestamptz,
  resolved_at timestamptz,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index tickets_status_idx on tickets(status);
create index tickets_requester_idx on tickets(requester_id);
create index tickets_assignee_idx on tickets(assignee_id);
create index tickets_priority_idx on tickets(priority);

create table ticket_comments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets(id) on delete cascade,
  author_id uuid not null references profiles(id),
  body text not null,
  created_at timestamptz not null default now()
);

create table ticket_attachments (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets(id) on delete cascade,
  uploader_id uuid not null references profiles(id),
  file_name text not null,
  storage_path text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes between 1 and 10485760),
  created_at timestamptz not null default now()
);

create table servers (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  hostname text not null,
  agent_secret_hash text,
  environment text not null default 'production',
  cpu_threshold numeric(5,2) not null default 85,
  memory_threshold numeric(5,2) not null default 90,
  disk_threshold numeric(5,2) not null default 90,
  response_time_threshold_ms integer not null default 1500,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table server_metrics (
  id uuid primary key default gen_random_uuid(),
  server_id uuid not null references servers(id) on delete cascade,
  cpu_percent numeric(5,2) not null check (cpu_percent between 0 and 100),
  memory_percent numeric(5,2) not null check (memory_percent between 0 and 100),
  disk_percent numeric(5,2) not null check (disk_percent between 0 and 100),
  network_rx_bytes bigint not null default 0,
  network_tx_bytes bigint not null default 0,
  uptime_seconds bigint not null default 0,
  api_response_time_ms integer,
  is_available boolean not null default true,
  source text not null default 'agent' check (source in ('agent','probe','demo')),
  collected_at timestamptz not null default now()
);
create index server_metrics_server_time_idx on server_metrics(server_id,collected_at desc);

create table incidents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  priority priority_level not null default 'High',
  status incident_status not null default 'Investigating',
  root_cause text,
  resolution_notes text,
  server_id uuid references servers(id),
  assignee_id uuid references profiles(id),
  related_ticket_id uuid references tickets(id),
  started_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table alerts (
  id uuid primary key default gen_random_uuid(),
  server_id uuid references servers(id) on delete cascade,
  incident_id uuid references incidents(id),
  alert_type text not null,
  severity priority_level not null,
  message text not null,
  status alert_status not null default 'Open',
  acknowledged_by uuid references profiles(id),
  acknowledged_at timestamptz,
  escalated_at timestamptz,
  opened_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index alerts_status_idx on alerts(status);
create index alerts_server_open_idx on alerts(server_id,status);

create table notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references profiles(id) on delete cascade,
  title text not null,
  body text,
  link text,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);
create index notifications_recipient_idx on notifications(recipient_id,is_read);

create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references profiles(id),
  action text not null,
  entity_type text not null,
  entity_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip_address inet,
  created_at timestamptz not null default now()
);
create index audit_logs_created_idx on audit_logs(created_at desc);

create or replace function pulsedesk_current_role() returns text
language sql stable security definer set search_path = public as
$$ select role::text from profiles where id=auth.uid() $$;

create or replace function handle_new_user() returns trigger
language plpgsql security definer set search_path=public as $$
begin
  insert into profiles(id,full_name,email,role)
  values (new.id,coalesce(new.raw_user_meta_data->>'full_name','PulseDesk User'),new.email,'EMPLOYEE')
  on conflict(id) do update set email=excluded.email;
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
for each row execute function handle_new_user();

alter table profiles enable row level security;
alter table tickets enable row level security;
alter table ticket_comments enable row level security;
alter table ticket_attachments enable row level security;
alter table servers enable row level security;
alter table server_metrics enable row level security;
alter table incidents enable row level security;
alter table alerts enable row level security;
alter table notifications enable row level security;
alter table audit_logs enable row level security;
alter table sla_policies enable row level security;

create policy profiles_read on profiles for select using (id=auth.uid() or pulsedesk_current_role() in ('ADMIN','VIEWER'));
create policy profiles_update on profiles for update using (id=auth.uid()) with check (
  id=auth.uid()
  and role=pulsedesk_current_role()::pulsedesk_role
);
create policy profiles_admin on profiles for all using (pulsedesk_current_role()='ADMIN') with check (pulsedesk_current_role()='ADMIN');

create policy tickets_read on tickets for select using (
  pulsedesk_current_role()='ADMIN' or requester_id=auth.uid() or assignee_id=auth.uid()
  or pulsedesk_current_role()='VIEWER'
);
create policy tickets_insert on tickets for insert with check (pulsedesk_current_role() in ('ADMIN','ENGINEER','EMPLOYEE') and requester_id=auth.uid());
create policy tickets_update on tickets for update using (
  pulsedesk_current_role()='ADMIN' or requester_id=auth.uid() or assignee_id=auth.uid()
  or pulsedesk_current_role()='ENGINEER'
);
create policy tickets_delete on tickets for delete using (pulsedesk_current_role()='ADMIN');

create policy comments_read on ticket_comments for select using (exists(select 1 from tickets t where t.id=ticket_id and (pulsedesk_current_role()='ADMIN' or t.requester_id=auth.uid() or t.assignee_id=auth.uid())));
create policy comments_write on ticket_comments for insert with check (author_id=auth.uid());

create policy attachments_read on ticket_attachments for select using (exists(select 1 from tickets t where t.id=ticket_id and (pulsedesk_current_role()='ADMIN' or t.requester_id=auth.uid() or t.assignee_id=auth.uid())));
create policy attachments_write on ticket_attachments for insert with check (uploader_id=auth.uid());

create policy monitoring_read on servers for select using (pulsedesk_current_role() in ('ADMIN','ENGINEER','VIEWER'));
create policy monitoring_admin on servers for all using (pulsedesk_current_role()='ADMIN') with check (pulsedesk_current_role()='ADMIN');
create policy metrics_read on server_metrics for select using (pulsedesk_current_role() in ('ADMIN','ENGINEER','VIEWER'));
create policy incidents_access on incidents for all using (pulsedesk_current_role() in ('ADMIN','ENGINEER','VIEWER')) with check (pulsedesk_current_role() in ('ADMIN','ENGINEER'));
create policy alerts_access on alerts for all using (pulsedesk_current_role() in ('ADMIN','ENGINEER','VIEWER')) with check (pulsedesk_current_role() in ('ADMIN','ENGINEER'));
create policy notifications_owner on notifications for all using (recipient_id=auth.uid()) with check (recipient_id=auth.uid());
create policy audit_admin on audit_logs for select using (pulsedesk_current_role()='ADMIN');
create policy sla_read on sla_policies for select using (pulsedesk_current_role() is not null);
create policy sla_admin on sla_policies for all using (pulsedesk_current_role()='ADMIN') with check (pulsedesk_current_role()='ADMIN');

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('ticket-attachments','ticket-attachments',false,10485760,array['application/pdf','image/png','image/jpeg','text/plain','application/vnd.openxmlformats-officedocument.wordprocessingml.document'])
on conflict(id) do update set file_size_limit=excluded.file_size_limit;
