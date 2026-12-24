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
| P1 | There was no dependency model between servers and services. | Failure impact could not be explained; an explicit service catalog and operator-managed topology with path analysis are implemented in this increment. |
| P1 | Agent ingestion uses one shared secret and auto-registers any new server name. There is no packaged Linux agent, per-device credential lifecycle, or configurable agent collection interval. | A leaked shared secret can impersonate agents; onboarding and credential revocation are coarse-grained. |
| P1 | There is no organization/tenant identifier in the current schema; role checks and RLS are user/role based. | The current data model is not suitable for isolating multiple customer organizations. |
| P1 | Critical alerts created incidents but only reused an incident on the same server, without a bounded time window or registered dependency correlation; concurrent ingestion could race on duplicate alert creation. | Related failures could create separate work items, and repeated events could race into duplicate records. Atomic duplicate suppression and topology-based incident correlation are implemented by the new alert-correlation migration. |
| P1 | Analytics services cap some reads at 5,000 rows, and several paths treat database errors like empty data. | Large installations can show incomplete counts, while query failures can appear as zero-valued reports. |
| P2 | Incident records now support staff comments and audit-history retrieval, but do not yet have attachments, resolution verification, or complete assignment/escalation history. | Incident response collaboration is improved; evidence management and full workflow controls remain incomplete. |
| P2 | SLA policies and timing are ticket-oriented; business calendars, incident SLAs, breach escalation rules, and engineer workload forecasting are not complete. | SLA reporting does not cover the full requested operational lifecycle. |
| P2 | Notification delivery is in-app/realtime; email, Slack, Teams, preference management, durable background retries, and delivery status are not implemented. | External notification delivery is not reliable or configurable yet. |
| P3 | AI assistant, knowledge base, service request approvals, asset inventory, maintenance windows, and customer-facing status pages are not implemented. | Major requested product areas remain absent and should build on tenant-aware authorization. |
| P3 | The web production bundle exceeds Vite's 500 kB chunk advisory. | Initial page download can be improved with route-level code splitting. |

## Phased plan and acceptance criteria

1. **Monitoring correctness** — heartbeat stale detection, honest disconnected
   states, and no fabricated metrics. Acceptance: an agent outage is alerted
   once after its deadline and recovery resolves it. **Implemented and tested.**
2. **Dependency intelligence** — register service/application/database/network
   resources, link them to existing servers, browse/filter/zoom the graph, and
   calculate impact paths from stored edges. Acceptance: no edge is inferred;
   cycles/duplicates are rejected; unknown telemetry stays unknown.
   **Implemented; migration `202612240001_dependency_topology.sql` must be
   applied to the target Supabase database.**
3. **Tenant and agent security** — introduce organizations/memberships, migrate
   row scoping/RLS, and replace the shared agent secret with revocable,
   per-device credentials. Acceptance: cross-tenant and revoked-agent writes
   fail at the API and database boundaries.
4. **Reliable telemetry and alert correlation** — package a configurable Linux
   agent; correlate alerts by resource, time window, and registered dependencies;
   group noise while preserving every original alert. Acceptance: deterministic
   replay tests produce one linked incident for a correlated failure and retain
   all evidence. **Alert correlation is partially implemented:** active duplicate
   suppression and incident linking across explicit dependency paths are atomic;
   incident detail lists the retained alert records. Migration
   `202612240002_alert_correlation.sql` must be applied. Linux agent packaging
   and persistence-backed integration execution remain outstanding.
5. **Evidence-led incident investigation** — correlate incidents with telemetry,
   alerts, registered dependency paths, imported logs, and tracked deployments;
   add similar-incident search and ranked root-cause hypotheses. Acceptance:
   every hypothesis cites timestamped evidence, and AI output is labeled
   unverified until an engineer confirms it.
6. **Safe runbooks and change/deployment management** — provide allowlisted
   health/diagnostic operations, explicit approvals for restart/destructive
   actions, timeouts, audit history, GitHub release events, change approvals,
   maintenance windows, and post-deploy verification. Acceptance: there is no
   arbitrary user-supplied shell execution; deployment correlation is evidence,
   not automatic causal attribution.
7. **Reliability and capacity planning** — configurable SLIs/SLOs/error budgets,
   availability formulas, latency percentiles, burn-rate alerts, and
   trend-based CPU/memory/disk/network saturation warnings. Acceptance: formulas
   are documented, based on actual telemetry, and return unknown when evidence
   is insufficient.
8. **Employee service portal** — accessible issue/service-request workflows,
   approval tracking, knowledge search, ticket updates, and resolution feedback.
   Acceptance: employee access remains scoped to the requester and approved
   workflow transitions are auditable.
9. **FinOps and operational security** — ingest provider billing or imported
   cost records, budgets/anomalies, utilization recommendations, defensive
   security events and trusted scanner findings. Acceptance: no billing values
   are invented; security findings link to their source and are permissioned.
10. **Production readiness and integrations** — reliable email/chat delivery,
    public status pages with explicit publishing controls, analytics exports,
    responsive/accessibility checks, and deployment validation. Acceptance: CI
    and persistence-backed tests pass, delivery is observable, and public
    responses expose only approved information.

The order establishes trustworthy telemetry, explicit dependency data, and
tenant isolation before enabling automation, AI, cost data, or public-facing
features. The supplied 3.0 request ends during capacity-planning requirements;
additional criteria after that point should be added before declaring the
roadmap complete.
