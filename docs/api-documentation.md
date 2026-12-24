# PulseDesk — REST API Reference

Base URL (development): `http://localhost:4000`

* All `/api/*` routes require `Authorization: Bearer <supabase_access_token>`
  except `POST /api/agents/metrics`.
* Errors: `{ "error": string, "details"?: object }` with the appropriate HTTP status.
* Validation failures return `400` with Zod's flattened `details`.
* Rate limit: 150 req/min/IP globally, 40 writes/min on write-heavy routes.
* Role gates: `ADMIN` · `ENGINEER` · `EMPLOYEE` · `VIEWER` (see each route).

## Health

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/health` | none | Liveness + configuration state (`ok`, `database`, `collector`, `probes`) |

## Profile & people

| Method | Path | Roles | Description |
|--------|------|-------|-------------|
| GET | `/api/profile` | any | Caller's profile row |
| PATCH | `/api/profile` | any | Update `full_name`, `avatar_url` (role immutable) |
| GET | `/api/engineers` | ADMIN, ENGINEER | Active engineers for assignment dropdowns |

## Tickets

| Method | Path | Roles | Description |
|--------|------|-------|-------------|
| GET | `/api/tickets` | any | Paginated, filtered list → `{items, page, size, total}` |
| POST | `/api/tickets` | ADMIN, ENGINEER, EMPLOYEE | Create (SLA `due_at` stamped automatically) |
| GET | `/api/tickets/:id` | scoped | Single ticket with `requester`/`assignee` |
| PATCH | `/api/tickets/:id` | see below | Update fields/status/assignment |
| DELETE | `/api/tickets/:id` | ADMIN | Soft-archive (`archived_at`) → 204 |
| GET | `/api/tickets/:id/comments` | scoped | Comment thread with authors |
| POST | `/api/tickets/:id/comments` | scoped | Add comment; notifies participants |
| GET | `/api/tickets/:id/history` | scoped | Audit trail entries for the ticket |
| GET | `/api/tickets/:id/attachments` | scoped | Attachment metadata list |
| POST | `/api/tickets/:id/attachments` | ADMIN, ENGINEER, EMPLOYEE | Upload (see body below) |
| GET | `/api/tickets/:id/attachments/:attachmentId/url` | scoped | 10-minute signed download URL |
| DELETE | `/api/tickets/:id/attachments/:attachmentId` | uploader or ADMIN | Remove attachment → 204 |

**Visibility scoping** (mirrors RLS): `ADMIN`/`VIEWER` see all; `ENGINEER` sees
tickets where they are requester or assignee; `EMPLOYEE` sees own tickets only.

**PATCH rules**: `ADMIN`/`ENGINEER` may change anything. `EMPLOYEE` (requester)
may edit title/description/category/priority but **not** `status` or
`assignee_id` (403). Setting `status: Resolved` stamps `resolved_at`; moving out
of Resolved clears it. Priority changes recompute the SLA `due_at`.

**Query parameters** (GET `/api/tickets`): `page` (default 1), `size` (default 20,
max 100), `status`, `priority`, `category`, `assignee_id`, `requester_id`,
`search` (title/description ilike), `sort` (`created_at|updated_at|priority|status`),
`order` (`asc|desc`).

**Attachment upload body** (JSON, ≤16 MB transport limit, ≤10 MB file):

```json
{
  "file_name": "error-log.txt",
  "mime_type": "text/plain",
  "content_base64": "<base64>",
  "size_bytes": 4210
}
```

Allowed MIME types: `application/pdf`, `image/png`, `image/jpeg`, `text/plain`,
`application/vnd.openxmlformats-officedocument.wordprocessingml.document`.
Declared size must match the decoded buffer (±16 bytes).

## Servers & metrics

| Method | Path | Roles | Description |
|--------|------|-------|-------------|
| GET | `/api/servers` | ADMIN, ENGINEER, VIEWER | Servers + `latest_metric`, `latest_agent_metric`, `agent_connected`, and `agent_last_seen_at` |
| POST | `/api/servers` | ADMIN | Register server (name regex `[a-zA-Z0-9._-]`) |
| PATCH | `/api/servers/:id` | ADMIN | Thresholds, `health_check_url`, `criticality`, `is_active` |
| DELETE | `/api/servers/:id` | ADMIN | Remove server + metrics → 204 |
| GET | `/api/servers/:id/metrics?limit=120&source=agent` | ADMIN, ENGINEER, VIEWER | Metric history, ascending by time |

## Dependency topology

All topology endpoints require a Supabase bearer token. `GET` is available to
ADMIN, ENGINEER, and VIEWER; writes are limited to ADMIN and ENGINEER.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/topology` | Registered servers/services, real health state, and explicitly stored dependency edges |
| POST | `/api/topology/services` | Register an application, business service, database, or network resource |
| POST | `/api/topology/relationships` | Add a dependency edge between two registered resources; cycles and duplicates are rejected |
| DELETE | `/api/topology/relationships/:id` | Remove an explicitly registered edge |

Topology IDs are `server:<uuid>` or `service:<uuid>`. Relationship direction is
`from_node_id` (dependent) → `to_node_id` (dependency). Example:

```json
{
  "from_node_id": "service:11111111-2222-4333-8444-555555555555",
  "to_node_id": "server:aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",
  "relation_type": "HOSTED_ON"
}
```

Impact paths traverse only persisted edges. Resources with no telemetry remain
`UNKNOWN`, not healthy. A high/critical business service's dependency path is
shown as a single-point-of-failure **candidate** because redundancy is not yet
represented by the topology model.

## Monitoring agent ingestion

```http
POST /api/agents/metrics
x-agent-secret: <MONITORING_AGENT_SECRET>
Content-Type: application/json

{
  "server_name": "edge-01",
  "hostname": "edge-01.dc1",
  "cpu_percent": 42.5,
  "memory_percent": 61.2,
  "disk_percent": 70.0,
  "network_rx_bytes": 1048576,
  "network_tx_bytes": 524288,
  "uptime_seconds": 86400,
  "is_available": true,
  "api_response_time_ms": 230,
  "source": "agent"
}
```

* Unknown `server_name` values auto-register the server.
* Response `201` with the stored `ServerMetric` row.
* Every payload runs through threshold evaluation: deduplicated alerts,
  critical auto-incidents, recovery resolution and Socket.IO fan-out. Active
  duplicate alerts are suppressed atomically. Critical alerts on explicitly
  related topology resources are linked to an active incident when their
  existing alerts are within the 10-minute correlation window. Original alert
  rows are retained and appear in incident detail; the link records correlation,
  not a verified root cause.
* Wrong/missing secret → `401`; invalid payload → `400`; database unconfigured → `503`.
* A previously connected agent is marked disconnected after
  `AGENT_HEARTBEAT_TIMEOUT_SECONDS` (default 120). A `SERVER_DOWN` alert is
  opened once per outage and resolved when the agent reports a fresh metric.
  Servers that have never reported an agent metric are shown as **Not Connected**
  but do not generate a downtime alert until the first heartbeat is received.

## Incidents

| Method | Path | Roles | Description |
|--------|------|-------|-------------|
| GET | `/api/incidents` | ADMIN, ENGINEER, VIEWER | List with `?status=&priority=&server_id=` |
| GET | `/api/incidents/:id` | same | Detail (`server`, `assignee`, `related_ticket`, latest 100 linked original alerts) |
| GET | `/api/incidents/:id/comments` | ADMIN, ENGINEER, VIEWER | Newest 100 staff notes with authors |
| POST | `/api/incidents/:id/comments` | ADMIN, ENGINEER | Add an internal collaboration note (notifies the assigned lead) |
| GET | `/api/incidents/:id/history` | ADMIN, ENGINEER, VIEWER | Latest 100 incident audit events with actors |
| POST | `/api/incidents` | ADMIN, ENGINEER | Manual creation (notifies staff) |
| PATCH | `/api/incidents/:id` | ADMIN, ENGINEER | Status, assignment, `root_cause`, `resolution_notes`, `related_ticket_id`; resolving stamps `resolved_at` |

Incident comments are append-only and staff-visible; only ADMIN/ENGINEER can
post. Comment and incident changes are represented in the audit history.

## Alerts

| Method | Path | Roles | Description |
|--------|------|-------|-------------|
| GET | `/api/alerts` | ADMIN, ENGINEER, VIEWER | `?status=&severity=&alert_type=&server_id=&limit=` |
| GET | `/api/alerts/:id` | same | Detail |
| PATCH | `/api/alerts/:id/acknowledge` | ADMIN, ENGINEER | Open/Escalated → Acknowledged |
| PATCH | `/api/alerts/:id/escalate` | ADMIN, ENGINEER | Open/Acknowledged → Escalated (notifies admins) |
| PATCH | `/api/alerts/:id/resolve` | ADMIN, ENGINEER | → Resolved |

## Notifications

| Method | Path | Roles | Description |
|--------|------|-------|-------------|
| GET | `/api/notifications?limit=50&unread=true` | any | Own inbox, newest first |
| GET | `/api/notifications/unread-count` | any | `{count}` for the bell badge |
| PATCH | `/api/notifications/:id/read` | owner | Mark one read |
| POST | `/api/notifications/read-all` | owner | Mark all read → 204 |

## Analytics (ADMIN, ENGINEER, VIEWER)

All accept `?from=ISO&to=ISO` (default: last 30 days) and optionally
`?category=` where noted.

| Path | Returns |
|------|---------|
| `/api/analytics/overview` | `AnalyticsOverview`: ticket counts by status/priority/category, incident totals + MTTR, alert totals, uptime %, SLA compliance % |
| `/api/analytics/trends` | `{created: TrendPoint[], resolved: TrendPoint[]}` daily curves |
| `/api/analytics/engineers` | `EngineerPerformanceRow[]` (assigned, resolved, avg resolution hours, open critical) |
| `/api/analytics/infrastructure` | per-server uptime %, avg cpu/mem/disk, sample count, alert counts |
| `/api/analytics/alerts` | `{daily, by_type, by_severity, total}` |
| `/api/analytics/incidents` | `{daily, by_status, total, mttr_hours}` |

## Administration (ADMIN only)

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/admin/profiles?page&size&role&search` | Paginated user accounts |
| PATCH | `/api/admin/profiles/:id` | Change `role`, `is_active`, `full_name` (guards last active admin) |
| GET | `/api/admin/stats` | `{total, active, by_role}` |
| GET | `/api/admin/sla-policies` | List SLA policies |
| POST | `/api/admin/sla-policies` | Create `{name, priority, response_minutes, resolution_minutes, is_active}` |
| PATCH | `/api/admin/sla-policies/:id` | Update |
| DELETE | `/api/admin/sla-policies/:id` | Delete → 204 |
| GET | `/api/admin/audit-logs?page&size&action&entity_type` | Paginated audit trail with actor join |

## Socket.IO contract

Connect: `io(API_URL, { auth: { token: <access_token> }, transports: ['websocket'] })`.

Server → client events (see `shared/types/index.ts` → `ServerToClientEvents`):

| Event | Payload | Emitted to |
|-------|---------|------------|
| `notification` | `Notification` | `user:<id>` room |
| `alert:new`, `alert:updated` | `Alert` | `role:ADMIN`, `role:ENGINEER`, `role:VIEWER` |
| `ticket:created`, `ticket:updated` | `Ticket` | staff roles + requester/assignee rooms |
| `incident:created`, `incident:updated` | `Incident` | staff roles |
| `metric:new` | `ServerMetric` | staff roles |
| `topology:updated` | no payload | staff/viewer topology views |

Handshake authentication failure closes the socket with
`Authentication required` / `Invalid or expired session`.
