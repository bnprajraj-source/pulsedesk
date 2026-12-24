# PulseDesk — Security Model

## 1. Authentication

* **Supabase Auth** (email/password) issues JWTs; the Express API validates every
  bearer token with `auth.getUser()` on each request — tokens are never trusted
  from the client alone.
* Password reset flows use Supabase's `resetPasswordForEmail` with an explicit
  `redirectTo` allow-listed origin, then `auth.updateUser({ password })`.
* Sessions persist in browser memory/local storage (web) and **expo-secure-store**
  (mobile — device keychain/keystore, not AsyncStorage).
* Deactivated accounts (`profiles.is_active = false`) are rejected with 403 by the
  API even while their JWT is still valid.

## 2. Secret handling

| Secret | Exposure |
|--------|----------|
| `SUPABASE_SERVICE_ROLE_KEY` | **server process only** (root `.env`, excluded from git). Never referenced by web/mobile code or their env schemas (`VITE_*` / `EXPO_PUBLIC_*` only carry the publishable anon key). |
| `MONITORING_AGENT_SECRET` | server env + monitoring agents (sent as `x-agent-secret`). Constant-time comparison is unnecessary for this threat model but the header is never logged. |
| Supabase anon key | publishable by design; all access is constrained by RLS. |

`.env.example` documents every key; `.gitignore` excludes `.env`.

## 3. Authorization — three layers

1. **Route gates** — `authenticate` → `requireRole(...)` per endpoint.
2. **Resource ownership** — handlers re-check row visibility
   (`scopeTicketQuery`, `getAccessibleTicket`, attachment uploader checks,
   notification recipient checks). Employees cannot change ticket status or
   assignment; only admins can archive tickets or manage servers/users/SLA.
3. **PostgreSQL RLS** — policies on *every* user-accessible table
   (`docs/database-schema.md §5`), so even direct PostgREST access from a
   stolen token is limited to owned/authorized rows. `pulsedesk_current_role()`
   reads the role from `profiles`, and profile updates cannot change `role`
   unless performed by an admin.

Role matrix (summary):

| Capability | ADMIN | ENGINEER | EMPLOYEE | VIEWER |
|---|---|---|---|---|
| Create/comment on tickets | ✔ | ✔ | ✔ (own) | ✘ |
| Change ticket status/assignment | ✔ | ✔ | ✘ | ✘ |
| Archive tickets | ✔ | ✘ | ✘ | ✘ |
| Monitoring servers/metrics/incidents/alerts | ✔ | ✔ | ✘ | read |
| Acknowledge/escalate/resolve alerts | ✔ | ✔ | ✘ | ✘ |
| Create/resolve incidents | ✔ | ✔ | ✘ | ✘ |
| Analytics | ✔ | ✔ | ✘ | ✔ |
| Users, roles, thresholds, SLA, audit log | ✔ | ✘ | ✘ | ✘ |

## 4. Input validation

* Every request body/query is parsed with **shared Zod schemas**
  (`shared/validation`) — same code compiles into web and mobile, so client-side
  hints and server-side rules cannot drift.
* Unknown fields are stripped (Zod object semantics), strings are trimmed and
  length-bounded, enums are closed sets, UUIDs must parse, query `page/size` are
  coerced and capped (`size ≤ 100`).
* SQL/PostgREST injection: filters never interpolate raw user input into `.or()`
  expressions — search terms are stripped of `%_,()` metacharacters first.

## 5. File upload protection

* Transport: JSON base64 with a 16 MB parser limit (route-scoped) — no multipart
  parser attack surface.
* Content: declared `size_bytes` must match the decoded buffer (±16 bytes);
  decoded buffer re-checked against the 10 MB cap; **MIME allow-list** (PDF,
  PNG, JPEG, TXT, DOCX) enforced server-side (and by the storage bucket config).
* File names are sanitised (`/ \ ? % * : | " < >` → `_`) and stored under
  `<ticketId>/<uuid>-<name>` so names can never traverse paths.
* Access: bucket has **no client-facing storage policies** — all reads/writes go
  through the API with the service role after authorization; downloads use
  10-minute signed URLs; deletion limited to uploader or admin; failures roll back
  the storage object.

## 6. Transport hardening

* **Helmet** (secure headers), **CORS** restricted to `WEB_ORIGIN` allow-list with
  credentials, JSON body limits (1 MB default).
* **Rate limiting**: 150 req/min/IP globally, 40 writes/min on mutation-heavy
  routes (draft-7 standard headers).
* **Socket.IO handshake authentication**: clients must present a valid Supabase
  token; rooms (`user:<id>`, `role:<ROLE>`) are assigned server-side — clients
  cannot subscribe to arbitrary rooms.
* Agent ingestion requires the `x-agent-secret` header on top of payload Zod
  validation (bounds-checked metrics, closed `source` enum).
* Dependency topology reads are role-gated (ADMIN/ENGINEER/VIEWER); only
  ADMIN/ENGINEER can add or remove explicit service relationships. The API
  rejects unregistered endpoints, duplicates, and dependency cycles.
* Production should terminate TLS at a reverse proxy; Supabase URLs must be
  HTTPS.

## 7. Auditability

* `audit_logs` captures actor, action, entity, metadata and IP for: profile
  updates, ticket create/update/archive, attachment add/delete, incident and
  alert lifecycle, server/SLA changes, admin user changes, session login (seed).
* Visible to admins at **Admin → Audit** with filters and pagination.
* System-generated events (auto-incidents, auto-escalation, alert open/recovery)
  log with `actor_id = NULL`.

## 8. Data protection at rest

* Private Supabase project (RLS enforced on every table; storage bucket private).
* No PII in logs beyond ids/actions; error responses never leak stack traces
  (unknown errors return a generic 500 and are logged server-side only).
* Metrics retention job prunes historical rows (default 7 days).

## 9. Dependency & supply-chain hygiene

* Lockfile committed (`package-lock.json`); `npm ci` recommended in CI.
* Minimal dependency surface on the server (express, helmet, cors,
  express-rate-limit, zod, supabase-js, socket.io, systeminformation).
* `npm audit` reports upstream advisories — review and bump periodically.
