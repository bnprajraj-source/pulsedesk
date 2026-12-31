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
