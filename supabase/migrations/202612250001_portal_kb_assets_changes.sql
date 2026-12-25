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
