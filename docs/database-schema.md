# PulseDesk — Database Design (PostgreSQL / Supabase)

Migrations live in `supabase/migrations/` and are applied by the Supabase CLI
(`supabase db reset` runs migrations **then** `supabase/seed.sql`).

| Migration | Purpose |
|-----------|---------|
| `202512210001_initial.sql` | Enums, all tables, indexes, auth trigger, RLS policies, storage bucket |
| `202512210002_operational_hardening.sql` | `updated_at` triggers, `servers.health_check_url`, extra indexes, Realtime publication, storage notes |
| `202512210003_api_privileges.sql` | Service-role backend grants and authenticated notification reads for Realtime |
| `202612240001_dependency_topology.sql` | Server criticality, service catalog, explicit dependency edges, topology RLS and indexes |

## 1. Entity relationship overview

```
auth.users ─1:1─ profiles ────────┬──< tickets >──── requester (profiles)
                                  │        │
                                  │        ├──< ticket_comments >── author (profiles)
                                  │        ├──< ticket_attachments >── uploader (profiles)
                                  │        └──< audit_logs >── actor (profiles)
                                  ├──< notifications (recipient)
                                  ├──< incidents (assignee)
                                  └──< alerts (acknowledged_by)

sla_policies ──< tickets (sla_policy_id)
servers ──< server_metrics
servers ──< service_dependencies >── service_catalog
servers ──< alerts ──> incidents ──> tickets (related_ticket_id)
servers ──< incidents (server_id)
```

## 2. Enums

| Enum | Values |
|------|--------|
| `pulsedesk_role` | `ADMIN`, `ENGINEER`, `EMPLOYEE`, `VIEWER` |
| `ticket_status` | `Open`, `In Progress`, `Pending`, `Resolved`, `Closed` |
| `priority_level` | `Low`, `Medium`, `High`, `Critical` |
| `incident_status` | `Investigating`, `Identified`, `Monitoring`, `Resolved`, `Closed` |
| `alert_status` | `Open`, `Acknowledged`, `Resolved`, `Escalated` |

## 3. Tables

### profiles
Extension of `auth.users` (1:1, cascade delete).

| Column | Type | Notes |
|--------|------|-------|
| id | uuid PK → auth.users | trigger `handle_new_user()` auto-inserts on signup |
| full_name | text NOT NULL | |
| email | text NOT NULL UNIQUE | |
| role | pulsedesk_role NOT NULL default `EMPLOYEE` | changed only by admins |
| avatar_url | text | |
| is_active | boolean default true | deactivation blocks API access (403) |
| created_at / updated_at | timestamptz | `updated_at` maintained by trigger |

### sla_policies
`name`, `priority` (PK-ish unique per priority), `response_minutes`,
`resolution_minutes` (both `> 0` checks), `is_active`. Used to stamp
`tickets.due_at` on create/priority change.

### tickets
| Column | Notes |
|--------|-------|
| id | uuid PK |
| number | `bigint generated always as identity` — public ticket key (#1024) |
| title / description | 3–200 chars / ≤5000 (enforced in Zod; `not null` on title) |
| category | text, default `General` (Hardware, Software, Network, Access & Permissions, Email, Printing, Security, General) |
| priority / status | enums with defaults `Medium` / `Open` |
| requester_id | FK profiles NOT NULL |
| assignee_id | FK profiles nullable |
| sla_policy_id | FK sla_policies |
| due_at, resolved_at, archived_at | lifecycle timestamps (soft delete = `archived_at`) |

Indexes: `status`, `requester_id`, `assignee_id`, `priority`, `number desc`,
`created_at desc`.

### ticket_comments
`ticket_id` FK cascade, `author_id` FK, `body` (trimmed 1–5000), `created_at`.

### ticket_attachments
`ticket_id` FK cascade, `uploader_id` FK, `file_name`, `storage_path` (path inside
the `ticket-attachments` bucket), `mime_type`, `size_bytes`
`check (between 1 and 10485760)`.

### servers
| Column | Notes |
|--------|-------|
| name | UNIQUE — agent auto-registration key |
| hostname, environment | inventory metadata |
| agent_secret_hash | reserved for per-agent credentials |
| cpu_threshold / memory_threshold / disk_threshold | numeric(5,2), defaults 85/90/90 |
| response_time_threshold_ms | default 1500 |
| criticality | `LOW`, `MEDIUM`, `HIGH`, `CRITICAL`; editable by monitoring staff |
| health_check_url | added in migration 2 — probed every minute |
| is_active | deactivation stops collection/alerting |

### server_metrics (time series)
`server_id` FK cascade, `cpu_percent`, `memory_percent`, `disk_percent`
(`numeric(5,2)` with `0–100` checks), `network_rx_bytes`, `network_tx_bytes`,
`uptime_seconds`, `api_response_time_ms` nullable, `is_available`,
`source text check in ('agent','probe','demo')`, `collected_at`.
Composite index `(server_id, collected_at desc)`.

### service_catalog and service_dependencies

`service_catalog` stores explicitly registered applications, business services,
databases, and network resources, including a description, criticality, active
state, creator, and timestamps.

`service_dependencies` connects exactly one dependent server/service to exactly
one dependency server/service. `relation_type` is one of `DEPENDS_ON`,
`HOSTED_ON`, `CONNECTS_TO`, or `DATA_STORED_IN`. Duplicate edges and direct
self-dependencies are rejected by database constraints; the API also rejects
cycles. The arrow direction is **dependent → dependency**. Relationships are
created by an authorized operator; the system does not infer or seed edges.

The topology API derives current server health from stored metrics and active
downtime alerts. A service is `IMPACTED` if a registered dependency is down or
impacted; otherwise it remains `UNKNOWN` until service-level telemetry exists.
High/critical business services identify their
registered dependency paths as **single-point-of-failure candidates**; because
redundancy is not yet modeled, that label is a review prompt, not a confirmed
availability conclusion.

### incidents
`title`, `description`, `priority`, `status` (default `Investigating`),
`root_cause`, `resolution_notes`, `server_id` FK, `assignee_id` FK,
`related_ticket_id` FK, `started_at`, `resolved_at`, audit timestamps.
Active set used for incident dedupe: `Investigating | Identified | Monitoring`.

### alerts
`server_id` FK cascade, `incident_id` FK (auto-linked for critical alerts),
`alert_type` (`CPU_THRESHOLD`, `MEMORY_THRESHOLD`, `DISK_THRESHOLD`, `SERVER_DOWN`,
`WEBSITE_DOWN`, `API_RESPONSE_TIME`), `severity`, `message`,
`status` (default `Open`), `acknowledged_by/at`, `escalated_at`, `opened_at`,
`resolved_at`. Indexes: `status`, `(server_id, status)`.

### notifications
`recipient_id` FK cascade, `title`, `body`, `link`, `is_read`, `created_at`;
index `(recipient_id, is_read)`. Published to Supabase Realtime (migration 2).

### audit_logs
`actor_id` FK nullable (system actions use NULL), `action`
(e.g. `ticket.create`, `alert.auto_escalate`), `entity_type`, `entity_id`,
`metadata jsonb`, `ip_address inet`, `created_at`; index `created_at desc`.

## 4. Triggers & functions

| Object | Purpose |
|--------|---------|
| `handle_new_user()` | `AFTER INSERT ON auth.users` → creates the `profiles` row (role `EMPLOYEE`) |
| `pulsedesk_current_role()` | stable SECURITY DEFINER helper returning the caller's role for RLS predicates |
| `set_updated_at()` | BEFORE UPDATE on `profiles`, `tickets`, `servers`, `incidents`, `service_catalog` |

## 5. Row Level Security

RLS is **enabled on every table**, including `audit_logs` and `sla_policies`.
Policies (migration 1):

| Table | SELECT | INSERT/UPDATE/DELETE |
|-------|--------|----------------------|
| profiles | self, or any admin/viewer | update self **only if role unchanged**; admins `FOR ALL` |
| tickets | admin, viewer, requester, assignee | insert: staff role with `requester_id = auth.uid()`; update: admin, requester, assignee, engineer; delete: admin |
| ticket_comments / ticket_attachments | participants of the parent ticket | insert: author/uploader = self |
| servers / server_metrics | admin, engineer, viewer | servers: admin `FOR ALL` |
| incidents / alerts | admin, engineer, viewer | write: admin, engineer |
| notifications | owner only | owner `FOR ALL` (own rows) |
| audit_logs | admin | — (server writes via service role) |
| sla_policies | any authenticated | admin `FOR ALL` |
| service_catalog / service_dependencies | admin, engineer, viewer | admin/engineer `FOR ALL` |

**Defense in depth:** the Express API uses the service-role client (bypasses RLS),
so every handler re-implements the same visibility rules explicitly (see
`scopeTicketQuery`, `getAccessibleTicket`, `requireRole`). A direct PostgREST call
with a user token is still constrained by the policies above.

Migration 3 and the topology migration grant the server-only `service_role` the
SQL privileges required to operate the API and collector. Authenticated clients
receive `SELECT` on notifications (owner-filtered by RLS) and topology catalog
tables (staff-role-filtered by RLS).

## 6. Storage

Bucket `ticket-attachments` (private, 10 MB, MIME allow-list) is created in
migration 1. **No client-facing storage policies exist** — uploads and downloads
are proxied through the API (service role) after authorization, MIME, and size
validation; downloads use 10-minute signed URLs.

## 7. Seed data (`supabase/seed.sql`)

* 4 SLA policies (one per priority).
* 6 demo accounts (password `PulseDesk123!`): admin, 2 engineers, 2 employees,
  viewer — inserted into `auth.users` + `auth.identities`, then roles applied to
  their `profiles`.
* 3 servers (`web-01`, `db-01`, `mail-01`) with thresholds and probe URLs.
* ~144 metric rows covering 24 h at 30-minute steps with `source='demo'`
  (**simulated**), including a simulated mail-01 outage window.
* 10 tickets across all statuses/priorities with comments, 3 incidents
  (Investigating/Identified/Resolved), 5 alerts (Open/Acknowledged/Resolved/Escalated),
  notifications and audit entries.

Re-run everything from scratch with:

```bash
supabase db reset
```

## 8. Conventions

* All timestamps `timestamptz` (UTC); APIs return ISO-8601 strings.
* Soft deletes: tickets use `archived_at` (list queries `.is('archived_at', null)`).
* Numeric percentages are `numeric(5,2)`; byte counters are `bigint`.
* Every FK has an implicit `_fkey` constraint name used by PostgREST embeds
  (`requester:profiles!tickets_requester_id_fkey(...)`).
