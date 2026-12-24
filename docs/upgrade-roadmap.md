# PulseDesk Enterprise Upgrade Roadmap

This is a prioritized implementation plan based on an initial code and
configuration audit of the existing monorepo. The current platform already has
React web and Expo clients, an Express API, Supabase migrations/RLS, tickets,
incidents, alerts, metric ingestion, Socket.IO, and automated tests. It is a
useful foundation, but it does not yet satisfy the full enterprise scope.

## Audit findings

| Priority | Finding | Current impact |
|----------|---------|----------------|
| P0 | A server that stops sending metrics did not produce an offline alert; server cards could render missing utilization as zero. | Silent monitoring gaps and misleading current-state display. Heartbeat detection and honest empty/stale UI are implemented in this increment. |
| P1 | Agent ingestion uses one shared secret and auto-registers any new server name. There is no packaged Linux agent, per-device credential lifecycle, or configurable agent collection interval. | A leaked shared secret can impersonate agents; onboarding and credential revocation are coarse-grained. |
| P1 | There is no organization/tenant identifier in the current schema; role checks and RLS are user/role based. | The current data model is not suitable for isolating multiple customer organizations. |
| P1 | Analytics services cap some reads at 5,000 rows, and several paths treat database errors like empty data. | Large installations can show incomplete counts, while query failures can appear as zero-valued reports. |
| P2 | Incident records have assignment and resolution fields, but not the requested comment/note, attachment, verification, or complete assignment-history workflow. | Incident response history is less complete than the ticket workflow. |
| P2 | SLA policies and timing are ticket-oriented; business calendars, incident SLAs, breach escalation rules, and engineer workload forecasting are not complete. | SLA reporting does not cover the full requested operational lifecycle. |
| P2 | Notification delivery is in-app/realtime; email, Slack, Teams, preference management, durable background retries, and delivery status are not implemented. | External notification delivery is not reliable or configurable yet. |
| P3 | AI assistant, knowledge base, service request approvals, asset inventory, maintenance windows, and customer-facing status pages are not implemented. | Major requested product areas remain absent and should build on tenant-aware authorization. |
| P3 | The web production bundle exceeds Vite's 500 kB chunk advisory. | Initial page download can be improved with route-level code splitting. |

## Phased plan and acceptance criteria

1. **Monitoring correctness and baseline** — heartbeat-based stale detection,
   honest disconnected/empty states, and persisted metric provenance. Acceptance:
   a previously reporting agent generates one outage alert after the configured
   deadline, recovery closes it, and unregistered/no-history servers do not
   generate false outages. **Heartbeat and UI portions implemented; tests added.**
2. **Agent lifecycle and security** — ship a supported Linux service, bounded
   configurable polling, per-device registration/revocation, hashed credentials,
   rotation, and onboarding documentation. Acceptance: one device cannot
   impersonate another, and revoked devices cannot ingest new metrics.
3. **Tenant model and authorization** — define organizations, membership and
   roles; migrate every tenant-owned table and API query; add RLS and cross-tenant
   authorization tests. Acceptance: authenticated users cannot read or mutate
   another tenant's records through REST, sockets, storage, or direct PostgREST.
4. **Dashboard and analytics reliability** — expose range/filter controls and
   historical comparisons, eliminate silent query fallbacks, use bounded/paginated
   aggregation, and support CSV reports. Acceptance: displayed totals reconcile
   against database fixtures at/above current query limits.
5. **Incident and SLA workflow** — add incident comments/internal notes,
   attachments, full event history, verification, business-hour policies,
   escalation rules, and measurable response/resolution timestamps. Acceptance:
   state transitions and SLA outcomes are covered by persistence-backed tests.
6. **Notifications and operations** — notification preferences, email/chat
   adapters, durable retry/outbox processing, maintenance suppression, and
   recovery notifications. Acceptance: delivery attempts are observable and
   retryable without duplicate user notifications.
7. **AI and knowledge** — backend-only LLM integration with environment-held
   credentials, explicit unverified suggestion labeling, historical incident
   retrieval, and searchable knowledge articles. Acceptance: AI is unavailable
   without configured credentials and never marks generated advice as verified.
8. **Service catalog and assets** — assets, ownership/maintenance/warranty,
   service requests, approval states, and links to incidents. Acceptance: each
   record is tenant-scoped, auditable, searchable, and usable from the UI.
9. **Public status pages** — administrator-controlled service publication,
   maintenance and incident updates, plus uptime history. Acceptance: public
   endpoints expose only explicitly published information.
10. **Production readiness** — finish responsive/accessibility checks, split
    oversized web chunks, add integration coverage, verify deployment/secret
    rotation/retention, and run staged production validation. Acceptance: CI
    passes, deployment health is observable, and release checklists are complete.

The order intentionally establishes trustworthy monitoring, tenant isolation,
and reliable data handling before adding AI or public-facing features.
