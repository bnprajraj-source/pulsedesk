create table public.incident_comments (
  id uuid primary key default gen_random_uuid(),
  incident_id uuid not null references public.incidents(id) on delete cascade,
  author_id uuid not null references public.profiles(id),
  body text not null check (char_length(btrim(body)) between 1 and 5000),
  created_at timestamptz not null default now()
);

create index incident_comments_incident_created_idx
  on public.incident_comments (incident_id, created_at desc);

alter table public.incident_comments enable row level security;

create policy incident_comments_read on public.incident_comments for select
  using (pulsedesk_current_role() in ('ADMIN', 'ENGINEER', 'VIEWER'));
create policy incident_comments_write on public.incident_comments for insert
  with check (
    pulsedesk_current_role() in ('ADMIN', 'ENGINEER')
    and author_id = auth.uid()
  );

grant select, insert on public.incident_comments to authenticated;
grant all privileges on public.incident_comments to service_role;
