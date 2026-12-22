-- PulseDesk demonstration seed data
-- Run with: supabase db reset   (applies migrations, then this file)
--
-- Demo accounts (local development only, password: PulseDesk123!):
--   admin@pulsedesk.dev      ADMIN
--   riya.engineer@pulsedesk.dev   ENGINEER
--   sam.engineer@pulsedesk.dev    ENGINEER
--   arjun.employee@pulsedesk.dev  EMPLOYEE
--   neha.employee@pulsedesk.dev   EMPLOYEE
--   viewer@pulsedesk.dev     VIEWER
--
-- Everything in server_metrics with source='demo' is SIMULATED demonstration
-- data. Real metrics use source='agent' (local collector / remote agents) or
-- source='probe' (HTTP availability probes).

-- ---------------------------------------------------------------------------
-- SLA policies
-- ---------------------------------------------------------------------------
insert into sla_policies(name,priority,response_minutes,resolution_minutes) values
('Critical response','Critical',15,240),
('High response','High',60,480),
('Medium response','Medium',240,1440),
('Low response','Low',480,2880)
on conflict(priority) do update
set name=excluded.name, response_minutes=excluded.response_minutes, resolution_minutes=excluded.resolution_minutes;

-- ---------------------------------------------------------------------------
-- Demo users (auth trigger creates the matching profiles rows)
-- ---------------------------------------------------------------------------
do $$
declare
  u_id uuid := 'a0000000-0000-4000-8000-000000000001';
  e1_id uuid := 'a0000000-0000-4000-8000-000000000002';
  e2_id uuid := 'a0000000-0000-4000-8000-000000000003';
  r1_id uuid := 'a0000000-0000-4000-8000-000000000004';
  r2_id uuid := 'a0000000-0000-4000-8000-000000000005';
  v_id  uuid := 'a0000000-0000-4000-8000-000000000006';
begin
  insert into auth.users (id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
    raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (u_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'admin@pulsedesk.dev', crypt('PulseDesk123!', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{"full_name":"Ava Admin"}', now(), now()),
    (e1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'riya.engineer@pulsedesk.dev', crypt('PulseDesk123!', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{"full_name":"Riya Sharma"}', now(), now()),
    (e2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'sam.engineer@pulsedesk.dev', crypt('PulseDesk123!', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{"full_name":"Sam Verma"}', now(), now()),
    (r1_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'arjun.employee@pulsedesk.dev', crypt('PulseDesk123!', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{"full_name":"Arjun Mehta"}', now(), now()),
    (r2_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'neha.employee@pulsedesk.dev', crypt('PulseDesk123!', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{"full_name":"Neha Iyer"}', now(), now()),
    (v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
     'viewer@pulsedesk.dev', crypt('PulseDesk123!', gen_salt('bf')), now(),
     '{"provider":"email","providers":["email"]}', '{"full_name":"Vikram Viewer"}', now(), now())
  on conflict (id) do nothing;

  insert into auth.identities (id, user_id, provider, provider_id, identity_data, last_sign_in_at, created_at, updated_at)
  select gen_random_uuid(), u.id, 'email', u.email,
         jsonb_build_object('sub', u.id::text, 'email', u.email, 'email_verified', true),
         now(), now(), now()
  from auth.users u
  where u.email in ('admin@pulsedesk.dev','riya.engineer@pulsedesk.dev','sam.engineer@pulsedesk.dev',
                    'arjun.employee@pulsedesk.dev','neha.employee@pulsedesk.dev','viewer@pulsedesk.dev')
    and not exists (select 1 from auth.identities i where i.user_id = u.id and i.provider = 'email');

  update profiles set role = 'ADMIN'    where id = u_id;
  update profiles set role = 'ENGINEER' where id in (e1_id, e2_id);
  update profiles set role = 'EMPLOYEE' where id in (r1_id, r2_id);
  update profiles set role = 'VIEWER'   where id = v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Registered servers (with optional probe targets)
-- ---------------------------------------------------------------------------
insert into servers(name,hostname,environment,cpu_threshold,memory_threshold,disk_threshold,response_time_threshold_ms,health_check_url) values
('web-01','web-01.internal','production',85,90,90,1500,'https://example.com'),
('db-01','db-01.internal','production',85,90,90,800,null),
('mail-01','mail-01.internal','production',80,85,90,2000,'https://example.org')
on conflict(name) do update
set hostname=excluded.hostname, health_check_url=excluded.health_check_url;

-- ---------------------------------------------------------------------------
-- SIMULATED metrics for the last 24 hours (source='demo')
-- ---------------------------------------------------------------------------
insert into server_metrics (server_id, cpu_percent, memory_percent, disk_percent,
  network_rx_bytes, network_tx_bytes, uptime_seconds, api_response_time_ms, is_available, source, collected_at)
select
  s.id,
  least(99, greatest(4, round((38 + 32 * sin(extract(epoch from ts) / 5400) + random() * 14)::numeric, 2))),
  least(99, greatest(12, round((56 + 24 * sin(extract(epoch from ts) / 7200) + random() * 9)::numeric, 2))),
  least(99, greatest(25, round((58 + 12 * sin(extract(epoch from ts) / 14400) + random() * 6)::numeric, 2))),
  (random() * 6000000)::bigint,
  (random() * 3000000)::bigint,
  604800 + (random() * 200000)::bigint,
  (180 + random() * 700)::int,
  true,
  'demo',
  ts
from servers s
cross join generate_series(date_trunc('hour', now()) - interval '23 hours', now(), interval '30 minutes') ts;

-- A simulated outage window on mail-01 (three failed checks -> downtime alert demo)
update server_metrics
set is_available = false, api_response_time_ms = null
where server_id = (select id from servers where name = 'mail-01')
  and collected_at between now() - interval '6 hours' and now() - interval '5 hours'
  and extract(minute from collected_at) < 30;

-- ---------------------------------------------------------------------------
-- Tickets
-- ---------------------------------------------------------------------------
do $$
declare
  e1 uuid := 'a0000000-0000-4000-8000-000000000002';
  e2 uuid := 'a0000000-0000-4000-8000-000000000003';
  r1 uuid := 'a0000000-0000-4000-8000-000000000004';
  r2 uuid := 'a0000000-0000-4000-8000-000000000005';
  admin uuid := 'a0000000-0000-4000-8000-000000000001';
begin
  insert into tickets (title, description, category, priority, status, requester_id, assignee_id, due_at, resolved_at, created_at, updated_at)
  values
    ('VPN disconnects every few minutes', 'VPN drops after 5-10 minutes on the corporate network. Affects all sites.', 'Network', 'High', 'In Progress', r1, e1, now() + interval '3 hours', null, now() - interval '2 days', now() - interval '6 hours'),
    ('Laptop battery will not charge', 'Battery stuck at 12% even when plugged in.', 'Hardware', 'Medium', 'Open', r1, null, now() + interval '1 day', null, now() - interval '1 day', now() - interval '1 day'),
    ('Payroll portal returns error 500', 'Every login attempt to the payroll portal fails with HTTP 500.', 'Software', 'Critical', 'In Progress', r2, e2, now() + interval '2 hours', null, now() - interval '8 hours', now() - interval '1 hour'),
    ('Request access to shared finance drive', 'Need read/write access for the quarterly closing.', 'Access & Permissions', 'Low', 'Resolved', r2, e1, now() - interval '1 day', now() - interval '20 hours', now() - interval '3 days', now() - interval '20 hours'),
    ('Printer on floor 3 shows paper jam', 'Jam indicator stays on after clearing the tray.', 'Printing', 'Low', 'Closed', r1, e2, now() - interval '2 days', now() - interval '40 hours', now() - interval '5 days', now() - interval '40 hours'),
    ('Email attachments blocked by gateway', 'PDF attachments to external domains are rejected.', 'Email', 'High', 'Pending', r2, e1, now() + interval '5 hours', null, now() - interval '1 day', now() - interval '4 hours'),
    ('New joiner account provisioning', 'Create accounts for three new hires starting Monday.', 'Access & Permissions', 'Medium', 'Open', admin, null, now() + interval '2 days', null, now() - interval '5 hours', now() - interval '5 hours'),
    ('CRM dashboard loads slowly', 'Dashboard takes over 20 seconds to render since yesterday.', 'Software', 'Medium', 'Open', r1, null, now() + interval '1 day', null, now() - interval '10 hours', now() - interval '10 hours'),
    ('MFA prompt loops on mobile app', 'Authenticator code rejected repeatedly on iOS.', 'Security', 'High', 'Resolved', r2, e2, now() - interval '1 day', now() - interval '26 hours', now() - interval '4 days', now() - interval '26 hours'),
    ('Second monitor not detected', 'External display works only after a reboot.', 'Hardware', 'Medium', 'Pending', r1, e1, now() + interval '8 hours', null, now() - interval '18 hours', now() - interval '2 hours')
  on conflict do nothing;

  insert into ticket_comments (ticket_id, author_id, body, created_at)
  select t.id, a.author_id, a.body, now() - a.ago
  from tickets t
  cross join (values
    (r1, 'It started after the last Windows update.', interval '1 day'),
    (e1, 'Could you share the VPN client version and the router model?', interval '22 hours'),
    (r1, 'Client is 5.2.1, router is the office FortiGate.', interval '21 hours')
  ) as a(author_id, body, ago)
  where t.title like 'VPN disconnects%'
  limit 3;

  insert into ticket_comments (ticket_id, author_id, body, created_at)
  select t.id, a.author_id, a.body, now() - a.ago
  from tickets t
  cross join (values
    (r2, 'Error started around 9 AM for everyone in finance.', interval '7 hours'),
    (e2, 'Reproduced on staging. Escalating to the application team.', interval '3 hours')
  ) as a(author_id, body, ago)
  where t.title like 'Payroll portal%'
  limit 2;
end $$;

-- ---------------------------------------------------------------------------
-- Incidents
-- ---------------------------------------------------------------------------
do $$
declare
  e1 uuid := 'a0000000-0000-4000-8000-000000000002';
  e2 uuid := 'a0000000-0000-4000-8000-000000000003';
  db_id uuid;
  mail_id uuid;
  payroll_ticket uuid;
begin
  select id into db_id from servers where name = 'db-01';
  select id into mail_id from servers where name = 'mail-01';
  select id into payroll_ticket from tickets where title like 'Payroll portal%' limit 1;

  insert into incidents (title, description, priority, status, server_id, assignee_id, related_ticket_id, started_at, created_at, updated_at)
  values
    ('db-01 disk latency spike', 'Sustained disk utilisation above threshold caused slow queries for finance users.', 'Critical', 'Investigating', db_id, e2, null, now() - interval '4 hours', now() - interval '4 hours', now() - interval '1 hour'),
    ('Payroll portal outage', 'HTTP 500 responses on login for all users.', 'High', 'Identified', null, e1, payroll_ticket, now() - interval '7 hours', now() - interval '7 hours', now() - interval '2 hours'),
    ('mail-01 nightly backup failure', 'Backup job failed twice; resolved after rotating the storage certificate.', 'Medium', 'Resolved', mail_id, e2, null, now() - interval '3 days', now() - interval '3 days', now() - interval '60 hours');

  update incidents set resolved_at = now() - interval '60 hours', root_cause = 'Expired certificate in the backup chain', resolution_notes = 'Renewed certificate and re-ran the job successfully.'
  where title like 'mail-01 nightly%';
end $$;

-- ---------------------------------------------------------------------------
-- Alerts (mix of open, acknowledged and resolved)
-- ---------------------------------------------------------------------------
do $$
declare
  db_id uuid;
  mail_id uuid;
  web_id uuid;
  e1 uuid := 'a0000000-0000-4000-8000-000000000002';
  inc_id uuid;
begin
  select id into db_id from servers where name = 'db-01';
  select id into mail_id from servers where name = 'mail-01';
  select id into web_id from servers where name = 'web-01';
  select id into inc_id from incidents where title like 'db-01 disk%' limit 1;

  insert into alerts (server_id, incident_id, alert_type, severity, message, status, acknowledged_by, acknowledged_at, opened_at, resolved_at)
  values
    (db_id, inc_id, 'DISK_THRESHOLD', 'Critical', 'Disk reached 93.4% on db-01', 'Acknowledged', e1, now() - interval '3 hours', now() - interval '4 hours', null),
    (db_id, null, 'CPU_THRESHOLD', 'High', 'CPU reached 91.2% on db-01', 'Open', null, null, now() - interval '25 minutes', null),
    (mail_id, null, 'WEBSITE_DOWN', 'Critical', 'mail-01 failed 3 consecutive availability checks', 'Resolved', e1, now() - interval '5 hours', now() - interval '6 hours', now() - interval '5 hours'),
    (web_id, null, 'API_RESPONSE_TIME', 'Medium', 'API response time 2100ms exceeded 1500ms threshold on web-01', 'Open', null, null, now() - interval '12 minutes', null),
    (web_id, null, 'MEMORY_THRESHOLD', 'High', 'Memory reached 92.0% on web-01', 'Escalated', null, null, now() - interval '45 minutes', null);
end $$;

-- ---------------------------------------------------------------------------
-- Notifications, audit trail
-- ---------------------------------------------------------------------------
insert into notifications (recipient_id, title, body, link, is_read, created_at)
select p.id, n.title, n.body, n.link, n.is_read, now() - n.ago
from profiles p
cross join (values
  ('New critical ticket #3 assigned to you', 'Payroll portal returns error 500', '/tickets', false, interval '7 hours'),
  ('Alert escalated', 'Memory threshold breached on web-01', '/monitoring', false, interval '40 minutes'),
  ('Welcome to PulseDesk', 'Your account is ready. Create a ticket from the Tickets page.', '/tickets', true, interval '3 days')
) as n(title, body, link, is_read, ago)
where p.email in ('riya.engineer@pulsedesk.dev','sam.engineer@pulsedesk.dev','admin@pulsedesk.dev')
limit 9;

insert into audit_logs (actor_id, action, entity_type, entity_id, metadata, created_at)
select u.id, a.action, a.entity_type, a.entity_id, a.metadata::jsonb, now() - a.ago
from profiles u
cross join (values
  ('ticket.create', 'ticket', '1', '{"source":"seed"}', interval '2 days'),
  ('ticket.assign', 'ticket', '1', '{"assignee":"riya.engineer@pulsedesk.dev"}', interval '2 days'),
  ('incident.create', 'incident', '1', '{"source":"auto"}', interval '4 hours'),
  ('alert.acknowledge', 'alert', '1', '{"by":"riya.engineer@pulsedesk.dev"}', interval '3 hours'),
  ('auth.login', 'session', null, '{"method":"password"}', interval '1 hour')
) as a(action, entity_type, entity_id, metadata, ago)
where u.email = 'admin@pulsedesk.dev';
