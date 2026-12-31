-- Migration: 202612290001_ticket_feedback.sql
-- Add ticket feedback/rating system

-- Create ticket_feedback table
create table if not exists ticket_feedback (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets(id) on delete cascade,
  requester_id uuid not null references profiles(id) on delete cascade,
  rating integer not null check (rating >= 1 and rating <= 5),
  title text not null,
  comment text,
  is_anonymous boolean default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- Constraints
  constraint uq_ticket_feedback unique (ticket_id, requester_id)
);

-- Add comment
comment on table ticket_feedback is 'User feedback/rating for ticket resolution (1-5 scale)';

-- Create indexes for frequent lookups
create index if not exists idx_ticket_feedback_ticket_id on ticket_feedback(ticket_id);
create index if not exists idx_ticket_feedback_requester_id on ticket_feedback(requester_id);

-- Grant permissions
grant all on ticket_feedback to service_role;
grant select on ticket_feedback to authenticated;

-- Enable RLS
alter table ticket_feedback enable row level security;

-- RLS policies
create policy "Admins can read all ticket feedback"
  on ticket_feedback
  for all using (
    exists (
      select 1 from profiles
      where profiles.id = auth.uid() and profiles.role = 'ADMIN'
    )
  );

create policy "Engineers can read ticket feedback"
  on ticket_feedback
  for all using (
    exists (
      select 1 from profiles
      where profiles.id = auth.uid() and profiles.role = 'ENGINEER'
    )
  );

create policy "VIEWERS can read ticket feedback"
  on ticket_feedback
  for select using (true);

create policy "Requesters can create their own feedback"
  on ticket_feedback
  for insert with check (
    requester_id = auth.uid()
  );
