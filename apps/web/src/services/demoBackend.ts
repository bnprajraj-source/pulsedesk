// ---------------------------------------------------------------------------
// SIMULATED DEMO DATA — only used when Supabase is not configured; never
// presented as real monitoring output. This module mirrors the Express API
// contract (`server/src/routes/*`) with an in-memory dataset so the web app
// can be demonstrated fully offline.
// ---------------------------------------------------------------------------
import type {
  Alert,
  AuditLog,
  EngineerPerformanceRow,
  Incident,
  IncidentComment,
  MetricSource,
  Notification,
  Paginated,
  Profile,
  SlaPolicy,
  Server,
  ServerMetric,
  Ticket,
  TicketAttachment,
  TicketComment,
  TicketPriority,
  TicketStatus,
  TrendPoint,
  UserRole,
} from "@pulsedesk/shared/types";
import { TICKET_STATUSES } from "@pulsedesk/shared/constants";
import type { PlatformContext } from "@pulsedesk/shared/platform/model";
import { handleDemoPlatform } from "./demoPlatform";

// ---------------------------------------------------------------------------
// Demo identity (persisted so a reload keeps the chosen demo role)
// ---------------------------------------------------------------------------

export const DEMO_ROLE_KEY = "pulsedesk-demo-role";

const ROLE_IDS: Record<UserRole, string> = {
  ADMIN: "demo-admin",
  ENGINEER: "demo-engineer",
  EMPLOYEE: "demo-employee",
  VIEWER: "demo-viewer",
};

export function currentDemoRole(): UserRole {
  try {
    const raw = sessionStorage.getItem(DEMO_ROLE_KEY);
    if (raw === "ADMIN" || raw === "ENGINEER" || raw === "EMPLOYEE" || raw === "VIEWER") return raw;
  } catch {
    /* sessionStorage unavailable */
  }
  return "ADMIN";
}

export function setDemoRole(role: UserRole): void {
  try {
    sessionStorage.setItem(DEMO_ROLE_KEY, role);
  } catch {
    /* ignore */
  }
}

export function clearDemoRole(): void {
  try {
    sessionStorage.removeItem(DEMO_ROLE_KEY);
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------

const NOW = Date.now();
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

function iso(msAgo: number): string {
  return new Date(NOW - msAgo).toISOString();
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a += 0x6d2b79f5;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const profiles: Profile[] = [
  { id: "demo-admin", full_name: "Demo Admin", email: "demo@pulsedesk.dev", role: "ADMIN", avatar_url: null, is_active: true, created_at: iso(90 * DAY), updated_at: iso(2 * DAY) },
  { id: "admin-nadia", full_name: "Nadia Farouk", email: "nadia@pulsedesk.dev", role: "ADMIN", avatar_url: null, is_active: true, created_at: iso(200 * DAY), updated_at: iso(40 * DAY) },
  { id: "demo-engineer", full_name: "Demo Engineer", email: "engineer@pulsedesk.dev", role: "ENGINEER", avatar_url: null, is_active: true, created_at: iso(120 * DAY), updated_at: iso(5 * DAY) },
  { id: "eng-rohan", full_name: "Rohan Mehta", email: "rohan@pulsedesk.dev", role: "ENGINEER", avatar_url: null, is_active: true, created_at: iso(150 * DAY), updated_at: iso(9 * DAY) },
  { id: "demo-employee", full_name: "Demo Employee", email: "employee@pulsedesk.dev", role: "EMPLOYEE", avatar_url: null, is_active: true, created_at: iso(60 * DAY), updated_at: iso(60 * DAY) },
  { id: "emp-priya", full_name: "Priya Sharma", email: "priya@pulsedesk.dev", role: "EMPLOYEE", avatar_url: null, is_active: true, created_at: iso(45 * DAY), updated_at: iso(45 * DAY) },
  { id: "emp-arjun", full_name: "Arjun Patel", email: "arjun@pulsedesk.dev", role: "EMPLOYEE", avatar_url: null, is_active: false, created_at: iso(30 * DAY), updated_at: iso(3 * DAY) },
  { id: "demo-viewer", full_name: "Demo Viewer", email: "viewer@pulsedesk.dev", role: "VIEWER", avatar_url: null, is_active: true, created_at: iso(20 * DAY), updated_at: iso(20 * DAY) },
];

function profileById(id: string | null | undefined): Profile | undefined {
  if (!id) return undefined;
  return profiles.find((p) => p.id === id);
}

export function getDemoProfile(role: UserRole): Profile {
  const found = profileById(ROLE_IDS[role]);
  // Defensive copy — callers must never mutate the seed table.
  return { ...(found ?? profiles[0]), id: ROLE_IDS[role], role };
}

const slaPolicies: SlaPolicy[] = [
  { id: "sla-critical", name: "Critical — P1 response", priority: "Critical", response_minutes: 15, resolution_minutes: 240, is_active: true, created_at: iso(88 * DAY) },
  { id: "sla-high", name: "High — P2 response", priority: "High", response_minutes: 30, resolution_minutes: 480, is_active: true, created_at: iso(88 * DAY) },
  { id: "sla-medium", name: "Standard — P3 response", priority: "Medium", response_minutes: 120, resolution_minutes: 1440, is_active: true, created_at: iso(88 * DAY) },
  { id: "sla-low", name: "Best effort — P4", priority: "Low", response_minutes: 480, resolution_minutes: 4320, is_active: false, created_at: iso(88 * DAY) },
];

function dueFor(priority: TicketPriority, fromMs = NOW): string | null {
  const policy = slaPolicies.find((s) => s.priority === priority && s.is_active);
  if (!policy) return null;
  return new Date(fromMs + policy.resolution_minutes * 60_000).toISOString();
}

interface SeedTicket {
  id: string;
  number: number;
  title: string;
  description: string | null;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  requester_id: string;
  assignee_id: string | null;
  createdAgo: number;
  updatedAgo: number;
  resolvedAgo?: number;
}

const TICKET_SEED: SeedTicket[] = [
  { id: "t-1001", number: 1001, title: "VPN disconnects every few minutes", description: "The corporate VPN drops after 5–10 minutes of use on the new laptop. Reconnecting works but interrupts calls and uploads.", category: "Network", priority: "High", status: "In Progress", requester_id: "demo-employee", assignee_id: "demo-engineer", createdAgo: 2 * DAY + 3 * HOUR, updatedAgo: 40 * 60_000 },
  { id: "t-1002", number: 1002, title: "Payroll portal returns error 500", description: "Opening the payroll portal shows HTTP 500 for everyone in finance since this morning's release.", category: "Software", priority: "Critical", status: "Open", requester_id: "emp-priya", assignee_id: "demo-admin", createdAgo: 5 * HOUR, updatedAgo: 25 * 60_000 },
  { id: "t-1003", number: 1003, title: "Laptop battery will not charge above 40%", description: "Battery health reported at 41%. Charger works with a colleague's laptop, so likely a failing cell.", category: "Hardware", priority: "Medium", status: "Pending", requester_id: "demo-employee", assignee_id: "demo-engineer", createdAgo: 3 * DAY, updatedAgo: 6 * HOUR },
  { id: "t-1004", number: 1004, title: "Request access to the design shared drive", description: "Need read/write access to \\\\files\\design\\2026 for the campaign artwork handover.", category: "Access & Permissions", priority: "Low", status: "Open", requester_id: "emp-arjun", assignee_id: null, createdAgo: 1 * DAY + 2 * HOUR, updatedAgo: 1 * DAY + 2 * HOUR },
  { id: "t-1005", number: 1005, title: "Emails landing in recipients' spam folder", description: "Bulk campaign emails to customers are being flagged as spam. SPF/DKIM were recently changed.", category: "Email", priority: "High", status: "Resolved", requester_id: "demo-employee", assignee_id: "eng-rohan", createdAgo: 6 * DAY, updatedAgo: 4 * DAY, resolvedAgo: 4 * DAY },
  { id: "t-1006", number: 1006, title: "Printer on floor 3 shows paper jam constantly", description: "Tray 2 sensor appears stuck — paper jam warning even when the tray is empty.", category: "Printing", priority: "Low", status: "Closed", requester_id: "emp-priya", assignee_id: "eng-rohan", createdAgo: 9 * DAY, updatedAgo: 7 * DAY, resolvedAgo: 7 * DAY },
  { id: "t-1007", number: 1007, title: "MFA push notifications not arriving on new phone", description: "Switched handsets and no longer receive authentication pushes. Need to re-enrol the device.", category: "Security", priority: "High", status: "Resolved", requester_id: "demo-employee", assignee_id: "demo-engineer", createdAgo: 11 * DAY, updatedAgo: 10 * DAY, resolvedAgo: 10 * DAY },
  { id: "t-1008", number: 1008, title: "Salesforce login loop after SSO change", description: "Users are redirected between Salesforce and the IdP without completing sign-in.", category: "Access & Permissions", priority: "Critical", status: "Resolved", requester_id: "emp-priya", assignee_id: "demo-admin", createdAgo: 14 * DAY, updatedAgo: 13 * DAY, resolvedAgo: 13 * DAY },
  { id: "t-1009", number: 1009, title: "Desktop workstation blue-screens on boot", description: "Stop code CRITICAL_PROCESS_DIED. Started after a Windows update.", category: "Hardware", priority: "Medium", status: "Resolved", requester_id: "emp-arjun", assignee_id: "eng-rohan", createdAgo: 17 * DAY, updatedAgo: 16 * DAY, resolvedAgo: 16 * DAY },
  { id: "t-1010", number: 1010, title: "Wi-Fi drops in the meeting rooms", description: "Coverage is weak in rooms B-201 and B-203 — access point seems to restart periodically.", category: "Network", priority: "Medium", status: "Resolved", requester_id: "demo-employee", assignee_id: "demo-engineer", createdAgo: 20 * DAY, updatedAgo: 19 * DAY, resolvedAgo: 19 * DAY },
  { id: "t-1011", number: 1011, title: "Install design suite licence on new machine", description: "Creative Cloud seat needs reassigning to the new starter in marketing.", category: "Software", priority: "Low", status: "Closed", requester_id: "emp-priya", assignee_id: "demo-engineer", createdAgo: 24 * DAY, updatedAgo: 23 * DAY, resolvedAgo: 23 * DAY },
  { id: "t-1012", number: 1012, title: "Shared mailbox missing from Outlook", description: "The support@ mailbox no longer appears in the folder tree after the last Office update.", category: "Email", priority: "Medium", status: "Closed", requester_id: "demo-employee", assignee_id: "eng-rohan", createdAgo: 27 * DAY, updatedAgo: 26 * DAY, resolvedAgo: 26 * DAY },
];

interface DemoTicketRow extends SeedTicket {
  archived_at: string | null;
  sla_policy_id: string | null;
  due_at: string | null;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
}

const tickets: DemoTicketRow[] = TICKET_SEED.map((seed) => {
  const created = iso(seed.createdAgo);
  const resolved = seed.resolvedAgo ? iso(seed.resolvedAgo) : null;
  const resolvedMs = seed.resolvedAgo ? NOW - seed.resolvedAgo : null;
  return {
    ...seed,
    archived_at: null,
    sla_policy_id: `sla-${seed.priority.toLowerCase()}`,
    due_at: dueFor(seed.priority, NOW - seed.createdAgo),
    resolved_at: resolved,
    created_at: created,
    updated_at: iso(seed.updatedAgo),
    ...(resolvedMs ? {} : {}),
  };
});

function withJoins(row: DemoTicketRow): Ticket {
  const { createdAgo: _c, updatedAgo: _u, resolvedAgo: _r, ...rest } = row as DemoTicketRow & SeedTicket;
  void _c;
  void _u;
  void _r;
  return {
    ...rest,
    requester: profileById(row.requester_id)
      ? { id: row.requester_id, full_name: profileById(row.requester_id)!.full_name, email: profileById(row.requester_id)!.email }
      : null,
    assignee: row.assignee_id && profileById(row.assignee_id)
      ? { id: row.assignee_id, full_name: profileById(row.assignee_id)!.full_name, email: profileById(row.assignee_id)!.email }
      : null,
  };
}

// --- comments / attachments -------------------------------------------------

const comments: TicketComment[] = [
  { id: "c-1", ticket_id: "t-1001", author_id: "demo-engineer", body: "Thanks for the report — could you share the VPN client version (Help → About)?", created_at: iso(2 * DAY) },
  { id: "c-2", ticket_id: "t-1001", author_id: "demo-employee", body: "It is 6.2.4. I can reproduce the drop on both home and office networks.", created_at: iso(1 * DAY - 2 * HOUR) },
  { id: "c-3", ticket_id: "t-1001", author_id: "demo-engineer", body: "Found a matching defect in 6.2.4 — rolling you back to 6.2.2 this afternoon.", created_at: iso(45 * 60_000) },
  { id: "c-4", ticket_id: "t-1002", author_id: "demo-admin", body: "Investigating — looks like the payroll service failed to start after the 05:00 deploy.", created_at: iso(4 * HOUR) },
  { id: "c-5", ticket_id: "t-1003", author_id: "demo-engineer", body: "Battery health is at 41%. Ordering a replacement part under warranty.", created_at: iso(6 * HOUR) },
];

const attachments: TicketAttachment[] = [
  { id: "a-1", ticket_id: "t-1001", uploader_id: "demo-employee", file_name: "vpn-error-screenshot.txt", storage_path: "demo/vpn-error-screenshot.txt", mime_type: "text/plain", size_bytes: 1840, created_at: iso(2 * DAY + 2 * HOUR) },
  { id: "a-2", ticket_id: "t-1002", uploader_id: "emp-priya", file_name: "payroll-500-trace.txt", storage_path: "demo/payroll-500-trace.txt", mime_type: "text/plain", size_bytes: 5120, created_at: iso(4 * HOUR + 30 * 60_000) },
];

// --- servers & metrics ------------------------------------------------------

interface ServerSeed {
  id: string;
  name: string;
  hostname: string;
  environment: string;
  cpu: number;
  memory: number;
  disk: number;
  response: number;
  jitter: number;
  offlineEvery?: number[];
  health_check_url: string;
}

const SERVER_SEED: ServerSeed[] = [
  { id: "srv-1", name: "web-01", hostname: "web-01.pulsedesk.internal", environment: "production", cpu: 46, memory: 62, disk: 55, response: 240, jitter: 9, health_check_url: "https://web-01.pulsedesk.internal/health" },
  { id: "srv-2", name: "db-01", hostname: "db-01.pulsedesk.internal", environment: "production", cpu: 78, memory: 84, disk: 71, response: 95, jitter: 7, offlineEvery: [17], health_check_url: "https://db-01.pulsedesk.internal/health" },
  { id: "srv-3", name: "mail-01", hostname: "mail-01.pulsedesk.internal", environment: "staging", cpu: 22, memory: 44, disk: 88, response: 410, jitter: 12, offlineEvery: [22, 23], health_check_url: "https://mail-01.pulsedesk.internal/health" },
];

const METRIC_POINTS = 24;
const METRIC_STEP_MIN = 30;

function buildMetrics(seed: ServerSeed): ServerMetric[] {
  const rand = mulberry32(seed.id.length * 977 + seed.cpu * 13 + seed.memory);
  const source: MetricSource = "demo";
  return Array.from({ length: METRIC_POINTS }, (_, i) => {
    const collectedAt = new Date(NOW - (METRIC_POINTS - 1 - i) * METRIC_STEP_MIN * 60_000).toISOString();
    const wave = Math.sin(i / 3.4) * seed.jitter;
    const available = !(seed.offlineEvery ?? []).includes(i);
    return {
      id: `m-${seed.id}-${i}`,
      server_id: seed.id,
      cpu_percent: Math.max(2, Math.min(99, Math.round((seed.cpu + wave + (rand() - 0.5) * 8) * 10) / 10)),
      memory_percent: Math.max(5, Math.min(99, Math.round((seed.memory + wave * 0.6 + (rand() - 0.5) * 5) * 10) / 10)),
      disk_percent: Math.max(5, Math.min(99, Math.round(seed.disk + i * 0.05 + (rand() - 0.5) * 1.5))),
      network_rx_bytes: Math.round(2_000_000 + rand() * 9_000_000),
      network_tx_bytes: Math.round(1_500_000 + rand() * 7_000_000),
      uptime_seconds: available ? Math.round(90 * DAY + i * METRIC_STEP_MIN * 60) : 0,
      api_response_time_ms: Math.max(20, Math.round(seed.response + wave * 6 + (rand() - 0.5) * 60)),
      is_available: available,
      source,
      collected_at: collectedAt,
    };
  });
}

const metricHistory = new Map<string, ServerMetric[]>();
const servers: Server[] = SERVER_SEED.map((seed) => {
  const history = buildMetrics(seed);
  metricHistory.set(seed.id, history);
  return {
    id: seed.id,
    name: seed.name,
    hostname: seed.hostname,
    environment: seed.environment,
    cpu_threshold: 85,
    memory_threshold: 90,
    disk_threshold: 90,
    response_time_threshold_ms: 1500,
    criticality: "MEDIUM",
    health_check_url: seed.health_check_url,
    is_active: true,
    created_at: iso(80 * DAY),
    updated_at: iso(6 * DAY),
    latest_metric: history[history.length - 1],
  };
});

function withLatest(server: Server): Server {
  const history = metricHistory.get(server.id) ?? [];
  return { ...server, latest_metric: history[history.length - 1] ?? null };
}

// --- incidents --------------------------------------------------------------

const incidents: Incident[] = [
  {
    id: "inc-1", title: "Payroll portal outage (HTTP 500)", description: "Payroll service crashed after the 05:00 release; all finance users affected.", priority: "Critical", status: "Investigating",
    root_cause: null, resolution_notes: null, server_id: "srv-2", assignee_id: "demo-admin", related_ticket_id: "t-1002",
    started_at: iso(4 * HOUR + 20 * 60_000), resolved_at: null, created_at: iso(4 * HOUR + 20 * 60_000), updated_at: iso(30 * 60_000),
  },
  {
    id: "inc-2", title: "Mail server disk approaching capacity", description: "mail-01 /var partition above 88% — risk of queue stalls.", priority: "High", status: "Monitoring",
    root_cause: "Archive job skipped the last two nightly runs.", resolution_notes: "Archive re-enabled; watching utilisation for 24h.",
    server_id: "srv-3", assignee_id: "demo-engineer", related_ticket_id: null,
    started_at: iso(2 * DAY), resolved_at: null, created_at: iso(2 * DAY), updated_at: iso(5 * HOUR),
  },
  {
    id: "inc-3", title: "Database failover blip", description: "db-01 was unreachable for 4 minutes during a planned failover test.", priority: "Medium", status: "Resolved",
    root_cause: "Health check timeout too aggressive during failover.", resolution_notes: "Increased probe timeout to 10s and re-ran the test successfully.",
    server_id: "srv-2", assignee_id: "eng-rohan", related_ticket_id: null,
    started_at: iso(8 * DAY), resolved_at: iso(8 * DAY - 55 * 60_000), created_at: iso(8 * DAY), updated_at: iso(8 * DAY - 50 * 60_000),
  },
];

const incidentComments: IncidentComment[] = [
  { id: "ic-1", incident_id: "inc-1", author_id: "demo-admin", body: "Incident command assigned. Reviewing the 05:00 release and current health checks.", created_at: iso(3 * HOUR) },
  { id: "ic-2", incident_id: "inc-1", author_id: "demo-engineer", body: "Database responses are elevated; comparing application and database metrics before attributing cause.", created_at: iso(2 * HOUR) },
];

// --- alerts -----------------------------------------------------------------

const alerts: Alert[] = [
  { id: "al-1", server_id: "srv-2", incident_id: "inc-1", alert_type: "API_RESPONSE_TIME", severity: "Critical", message: "db-01 API response time 1.8s exceeds 1.5s threshold", status: "Open", acknowledged_by: null, acknowledged_at: null, escalated_at: null, opened_at: iso(3 * HOUR), resolved_at: null },
  { id: "al-2", server_id: "srv-3", incident_id: "inc-2", alert_type: "DISK_THRESHOLD", severity: "High", message: "mail-01 disk usage 88% exceeds 90% warning band", status: "Acknowledged", acknowledged_by: "demo-engineer", acknowledged_at: iso(6 * HOUR), escalated_at: null, opened_at: iso(7 * HOUR), resolved_at: null },
  { id: "al-3", server_id: "srv-1", incident_id: null, alert_type: "CPU_THRESHOLD", severity: "Medium", message: "web-01 CPU spike to 91% during batch window", status: "Escalated", acknowledged_by: "demo-admin", acknowledged_at: iso(1 * DAY - 3 * HOUR), escalated_at: iso(20 * HOUR), opened_at: iso(1 * DAY - 4 * HOUR), resolved_at: null },
  { id: "al-4", server_id: "srv-3", incident_id: null, alert_type: "SERVER_DOWN", severity: "Critical", message: "mail-01 missed 3 consecutive health checks", status: "Resolved", acknowledged_by: "eng-rohan", acknowledged_at: iso(4 * DAY), escalated_at: null, opened_at: iso(4 * DAY + 20 * 60_000), resolved_at: iso(4 * DAY - 10 * 60_000) },
  { id: "al-5", server_id: "srv-2", incident_id: null, alert_type: "MEMORY_THRESHOLD", severity: "Medium", message: "db-01 memory usage 93% exceeds 90% threshold", status: "Resolved", acknowledged_by: "demo-engineer", acknowledged_at: iso(6 * DAY), escalated_at: null, opened_at: iso(6 * DAY + 15 * 60_000), resolved_at: iso(6 * DAY - 30 * 60_000) },
  { id: "al-6", server_id: "srv-1", incident_id: null, alert_type: "WEBSITE_DOWN", severity: "High", message: "Customer portal returned HTTP 503 for 2 minutes", status: "Resolved", acknowledged_by: "demo-admin", acknowledged_at: iso(11 * DAY), escalated_at: null, opened_at: iso(11 * DAY), resolved_at: iso(11 * DAY - 12 * 60_000) },
];

function alertWithJoins(alert: Alert): Alert {
  const server = servers.find((s) => s.id === alert.server_id);
  const ack = profileById(alert.acknowledged_by);
  return {
    ...alert,
    server: server ? { id: server.id, name: server.name } : null,
    acknowledged_by_profile: ack ? { id: ack.id, full_name: ack.full_name } : null,
  };
}

// --- notifications ----------------------------------------------------------

const notifications: Notification[] = [
  { id: "n-1", recipient_id: "demo-engineer", title: "Ticket #1001 assigned to you", body: "VPN disconnects every few minutes", link: "/tickets/t-1001", is_read: false, created_at: iso(40 * 60_000) },
  { id: "n-2", recipient_id: "demo-engineer", title: "Critical alert: db-01 response time", body: "API response time 1.8s exceeds 1.5s threshold", link: "/monitoring", is_read: false, created_at: iso(3 * HOUR) },
  { id: "n-3", recipient_id: "demo-engineer", title: "Incident created: Payroll portal outage", body: "Priority Critical — investigating", link: "/incidents/inc-1", is_read: false, created_at: iso(4 * HOUR + 20 * 60_000) },
  { id: "n-4", recipient_id: "demo-engineer", title: "Ticket #1005 is now Resolved", body: "Emails landing in recipients' spam folder", link: "/tickets/t-1005", is_read: true, created_at: iso(4 * DAY) },
  { id: "n-5", recipient_id: "demo-engineer", title: "Disk alert acknowledged", body: "mail-01 disk usage 88% exceeds warning band", link: "/monitoring", is_read: true, created_at: iso(6 * HOUR) },
  { id: "n-6", recipient_id: "demo-engineer", title: "Weekly monitoring digest", body: "99.94% availability across 3 servers this week.", link: "/monitoring", is_read: true, created_at: iso(3 * DAY) },
];

// --- audit log --------------------------------------------------------------

const auditLogs: AuditLog[] = [
  { id: "log-1", actor_id: "demo-admin", action: "ticket.update", entity_type: "ticket", entity_id: "t-1002", metadata: { changed: ["status"], status: "Open" }, ip_address: "10.0.0.4", created_at: iso(4 * HOUR), actor: { id: "demo-admin", full_name: "Demo Admin", email: "demo@pulsedesk.dev" } },
  { id: "log-2", actor_id: "demo-engineer", action: "alert.acknowledge", entity_type: "alert", entity_id: "al-2", metadata: {}, ip_address: "10.0.0.9", created_at: iso(6 * HOUR), actor: { id: "demo-engineer", full_name: "Demo Engineer", email: "engineer@pulsedesk.dev" } },
  { id: "log-3", actor_id: "demo-admin", action: "incident.create", entity_type: "incident", entity_id: "inc-1", metadata: { priority: "Critical" }, ip_address: "10.0.0.4", created_at: iso(4 * HOUR + 20 * 60_000), actor: { id: "demo-admin", full_name: "Demo Admin", email: "demo@pulsedesk.dev" } },
  { id: "log-4", actor_id: "demo-engineer", action: "ticket.update", entity_type: "ticket", entity_id: "t-1001", metadata: { changed: ["assignee_id"], status: "In Progress" }, ip_address: "10.0.0.9", created_at: iso(2 * DAY - HOUR), actor: { id: "demo-engineer", full_name: "Demo Engineer", email: "engineer@pulsedesk.dev" } },
  { id: "log-5", actor_id: "admin-nadia", action: "admin.profile_update", entity_type: "profile", entity_id: "emp-arjun", metadata: { fields: ["is_active"], previous_role: "EMPLOYEE" }, ip_address: "10.0.0.2", created_at: iso(3 * DAY), actor: { id: "admin-nadia", full_name: "Nadia Farouk", email: "nadia@pulsedesk.dev" } },
  { id: "log-6", actor_id: "demo-admin", action: "server.update", entity_type: "server", entity_id: "srv-3", metadata: { fields: ["disk_threshold"] }, ip_address: "10.0.0.4", created_at: iso(6 * DAY), actor: { id: "demo-admin", full_name: "Demo Admin", email: "demo@pulsedesk.dev" } },
  { id: "log-7", actor_id: "demo-engineer", action: "ticket.attachment_add", entity_type: "ticket", entity_id: "t-1001", metadata: { file_name: "vpn-error-screenshot.txt", size_bytes: 1840 }, ip_address: "10.0.0.9", created_at: iso(2 * DAY + 2 * HOUR), actor: { id: "demo-engineer", full_name: "Demo Engineer", email: "engineer@pulsedesk.dev" } },
  { id: "log-8", actor_id: "admin-nadia", action: "sla.update", entity_type: "sla_policy", entity_id: "sla-low", metadata: { fields: ["is_active"] }, ip_address: "10.0.0.2", created_at: iso(9 * DAY), actor: { id: "admin-nadia", full_name: "Nadia Farouk", email: "nadia@pulsedesk.dev" } },
  { id: "log-9", actor_id: "demo-admin", action: "server.create", entity_type: "server", entity_id: "srv-3", metadata: { name: "mail-01" }, ip_address: "10.0.0.4", created_at: iso(80 * DAY), actor: { id: "demo-admin", full_name: "Demo Admin", email: "demo@pulsedesk.dev" } },
];

// ---------------------------------------------------------------------------
// Demo request handling
// ---------------------------------------------------------------------------

export class DemoApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "DemoApiError";
  }
}

/** Simulated network latency so loading states are visible in the demo. */
function latency(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 120 + Math.random() * 180));
}

function parseQuery(url: string): { path: string; params: URLSearchParams } {
  const qIndex = url.indexOf("?");
  if (qIndex === -1) return { path: url, params: new URLSearchParams() };
  return { path: url.slice(0, qIndex), params: new URLSearchParams(url.slice(qIndex + 1)) };
}

function paginate<T>(items: T[], params: URLSearchParams): Paginated<T> {
  const page = Math.max(1, Number(params.get("page") ?? 1) || 1);
  const size = Math.min(100, Math.max(1, Number(params.get("size") ?? 20) || 20));
  const start = (page - 1) * size;
  return { items: items.slice(start, start + size), page, size, total: items.length };
}

function daysInRange(params: URLSearchParams): { from: Date; to: Date } {
  const to = params.get("to") ? new Date(params.get("to") as string) : new Date();
  const from = params.get("from")
    ? new Date(params.get("from") as string)
    : new Date(to.getTime() - 30 * DAY);
  if (Number.isNaN(from.getTime()) || Number.isNaN(to.getTime())) {
    return { from: new Date(to.getTime() - 30 * DAY), to };
  }
  return { from, to };
}

function inRange(isoStr: string, from: Date, to: Date): boolean {
  const t = new Date(isoStr).getTime();
  return t >= from.getTime() && t <= to.getTime() + DAY;
}

function dayKey(isoStr: string): string {
  return isoStr.slice(0, 10);
}

function dailyFill(from: Date, to: Date, counts: Map<string, number>): TrendPoint[] {
  const points: TrendPoint[] = [];
  const cursor = new Date(from);
  const end = new Date(to);
  while (cursor <= end) {
    const key = cursor.toISOString().slice(0, 10);
    points.push({ bucket: key, count: counts.get(key) ?? 0 });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return points;
}

const PRIORITY_RANK: Record<TicketPriority, number> = { Low: 0, Medium: 1, High: 2, Critical: 3 };

function visibleTickets(role: UserRole, me: Profile): DemoTicketRow[] {
  const rows = tickets.filter((t) => !t.archived_at);
  if (role === "EMPLOYEE") return rows.filter((t) => t.requester_id === me.id);
  if (role === "ENGINEER") return rows.filter((t) => t.requester_id === me.id || t.assignee_id === me.id);
  return rows;
}

function ticketById(id: string, role: UserRole, me: Profile): DemoTicketRow {
  const row = tickets.find((t) => t.id === id && !t.archived_at);
  if (!row) throw new DemoApiError(404, "Ticket not found");
  if (role === "EMPLOYEE" && row.requester_id !== me.id && row.assignee_id !== me.id) {
    throw new DemoApiError(404, "Ticket not found");
  }
  return row;
}

function logAudit(action: string, entityType: string, entityId: string | null, metadata: Record<string, unknown>): void {
  const actor = currentProfile();
  auditLogs.unshift({
    id: `log-${Date.now()}-${Math.round(Math.random() * 1e5)}`,
    actor_id: actor.id,
    action,
    entity_type: entityType,
    entity_id: entityId,
    metadata,
    ip_address: "127.0.0.1",
    created_at: new Date().toISOString(),
    actor: { id: actor.id, full_name: actor.full_name, email: actor.email },
  });
}

export function currentProfile(): Profile {
  return getDemoProfile(currentDemoRole());
}

// --- analytics builders -----------------------------------------------------

function buildOverview(params: URLSearchParams) {
  const { from, to } = daysInRange(params);
  const category = params.get("category");
  const rows = tickets
    .filter((t) => !t.archived_at)
    .filter((t) => inRange(t.created_at, from, to))
    .filter((t) => !category || t.category === category);

  const countStatus = (s: TicketStatus) => rows.filter((t) => t.status === s).length;
  const byPriority: Record<TicketPriority, number> = { Low: 0, Medium: 0, High: 0, Critical: 0 };
  const byCategory = new Map<string, number>();
  for (const t of rows) {
    byPriority[t.priority] += 1;
    byCategory.set(t.category, (byCategory.get(t.category) ?? 0) + 1);
  }

  const resolvedRows = rows.filter((t) => t.resolved_at);
  const judged = resolvedRows.filter((t) => t.resolved_at && t.due_at);
  const within = judged.filter((t) => (t.resolved_at as string) <= (t.due_at as string));
  const compliance = judged.length ? Math.round((within.length / judged.length) * 1000) / 10 : null;

  const rangeIncidents = incidents.filter((i) => inRange(i.created_at, from, to));
  const durations = rangeIncidents
    .filter((i) => i.resolved_at)
    .map((i) => (new Date(i.resolved_at as string).getTime() - new Date(i.started_at).getTime()) / HOUR);
  const mttr = durations.length ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10 : null;

  const rangeAlerts = alerts.filter((a) => inRange(a.opened_at, from, to));
  const allMetrics = servers.flatMap((s) => metricHistory.get(s.id) ?? []);
  const rangeMetrics = allMetrics.filter((m) => inRange(m.collected_at, from, to));
  const uptime = rangeMetrics.length
    ? Math.round(((rangeMetrics.filter((m) => m.is_available).length / rangeMetrics.length) * 100) * 100) / 100
    : null;

  return {
    tickets: {
      total: rows.length,
      open: countStatus("Open"),
      in_progress: countStatus("In Progress"),
      pending: countStatus("Pending"),
      resolved: countStatus("Resolved"),
      closed: countStatus("Closed"),
      by_priority: byPriority,
      by_category: [...byCategory.entries()].sort((a, b) => b[1] - a[1]).map(([c, count]) => ({ category: c, count })),
    },
    incidents: {
      total: rangeIncidents.length,
      active: rangeIncidents.filter((i) => !["Resolved", "Closed"].includes(i.status)).length,
      resolved: rangeIncidents.filter((i) => ["Resolved", "Closed"].includes(i.status)).length,
      mttr_hours: mttr,
    },
    alerts: {
      total: rangeAlerts.length,
      open: rangeAlerts.filter((a) => ["Open", "Escalated"].includes(a.status)).length,
      critical: rangeAlerts.filter((a) => a.severity === "Critical").length,
    },
    uptime_percent: uptime,
    sla: {
      compliance_percent: compliance,
      breached: judged.length - within.length,
      within_sla: within.length,
    },
  };
}

function buildTrends(params: URLSearchParams) {
  const { from, to } = daysInRange(params);
  const created = new Map<string, number>();
  const resolved = new Map<string, number>();
  for (const t of tickets.filter((t) => !t.archived_at)) {
    if (inRange(t.created_at, from, to)) {
      const k = dayKey(t.created_at);
      created.set(k, (created.get(k) ?? 0) + 1);
    }
    if (t.resolved_at && inRange(t.resolved_at, from, to)) {
      const k = dayKey(t.resolved_at);
      resolved.set(k, (resolved.get(k) ?? 0) + 1);
    }
  }
  return { created: dailyFill(from, to, created), resolved: dailyFill(from, to, resolved) };
}

function buildEngineerPerformance(params: URLSearchParams): EngineerPerformanceRow[] {
  const { from, to } = daysInRange(params);
  const engineers = profiles.filter((p) => p.role === "ENGINEER" && p.is_active);
  const rows = tickets.filter((t) => t.assignee_id && !t.archived_at && inRange(t.created_at, from, to));
  return engineers
    .map((engineer) => {
      const mine = rows.filter((t) => t.assignee_id === engineer.id);
      const done = mine.filter((t) => t.resolved_at);
      const durations = done.map(
        (t) => (new Date(t.resolved_at as string).getTime() - new Date(t.created_at).getTime()) / HOUR,
      );
      return {
        engineer_id: engineer.id,
        full_name: engineer.full_name,
        assigned: mine.length,
        resolved: done.length,
        avg_resolution_hours: durations.length
          ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10
          : null,
        open_critical: mine.filter((t) => t.priority === "Critical" && !["Resolved", "Closed"].includes(t.status)).length,
      };
    })
    .sort((a, b) => b.resolved - a.resolved);
}

function buildInfrastructure(params: URLSearchParams) {
  const { from, to } = daysInRange(params);
  return servers.map((server) => {
    const own = (metricHistory.get(server.id) ?? []).filter((m) => inRange(m.collected_at, from, to));
    const avg = (pick: (m: ServerMetric) => number) =>
      own.length ? Math.round((own.reduce((sum, m) => sum + pick(m), 0) / own.length) * 10) / 10 : null;
    const ownAlerts = alerts.filter((a) => a.server_id === server.id && inRange(a.opened_at, from, to));
    return {
      server_id: server.id,
      name: server.name,
      environment: server.environment,
      is_active: server.is_active,
      uptime_percent: own.length
        ? Math.round(((own.filter((m) => m.is_available).length / own.length) * 100) * 100) / 100
        : null,
      avg_cpu: avg((m) => m.cpu_percent),
      avg_memory: avg((m) => m.memory_percent),
      avg_disk: avg((m) => m.disk_percent),
      samples: own.length,
      alert_count: ownAlerts.length,
      open_alerts: ownAlerts.filter((a) => ["Open", "Escalated"].includes(a.status)).length,
    };
  });
}

function buildAlertStats(params: URLSearchParams) {
  const { from, to } = daysInRange(params);
  const rows = alerts.filter((a) => inRange(a.opened_at, from, to));
  const daily = new Map<string, number>();
  const byType = new Map<string, number>();
  const bySeverity = new Map<string, number>();
  for (const a of rows) {
    const k = dayKey(a.opened_at);
    daily.set(k, (daily.get(k) ?? 0) + 1);
    byType.set(a.alert_type, (byType.get(a.alert_type) ?? 0) + 1);
    bySeverity.set(a.severity, (bySeverity.get(a.severity) ?? 0) + 1);
  }
  return {
    daily: dailyFill(from, to, daily),
    by_type: [...byType.entries()].map(([type, count]) => ({ type, count })).sort((a, b) => b.count - a.count),
    by_severity: [...bySeverity.entries()].map(([severity, count]) => ({ severity, count })),
    total: rows.length,
  };
}

function buildIncidentStats(params: URLSearchParams) {
  const { from, to } = daysInRange(params);
  const rows = incidents.filter((i) => inRange(i.created_at, from, to));
  const daily = new Map<string, number>();
  const byStatus = new Map<string, number>();
  for (const i of rows) {
    const k = dayKey(i.created_at);
    daily.set(k, (daily.get(k) ?? 0) + 1);
    byStatus.set(i.status, (byStatus.get(i.status) ?? 0) + 1);
  }
  const durations = rows
    .filter((i) => i.resolved_at)
    .map((i) => (new Date(i.resolved_at as string).getTime() - new Date(i.started_at).getTime()) / HOUR);
  return {
    daily: dailyFill(from, to, daily),
    by_status: [...byStatus.entries()].map(([status, count]) => ({ status, count })),
    total: rows.length,
    mttr_hours: durations.length ? Math.round((durations.reduce((a, b) => a + b, 0) / durations.length) * 10) / 10 : null,
  };
}

// --- route dispatch ---------------------------------------------------------

function requireStaffRole(me: Profile): void {
  // Mirrors the server's role gates for admin + monitoring surfaces.
  if (!["ADMIN", "ENGINEER", "VIEWER"].includes(me.role)) {
    throw new DemoApiError(403, "Your role cannot access this endpoint");
  }
}

// --- AI-native platform bridge ------------------------------------------------
// Builds the live operational context from the demo dataset and lets Copilot
// raise real demo tickets using the same rules as POST /api/tickets.

function createDemoPlatformTicket(input: {
  title: string;
  description: string;
  priority: TicketPriority;
  category: string;
}): { id: string; number: number; title: string } {
  const actor = currentProfile();
  const nextNumber = Math.max(...tickets.map((t) => t.number)) + 1;
  const nowIso = new Date().toISOString();
  const row: DemoTicketRow = {
    id: `t-${nextNumber}`,
    number: nextNumber,
    title: input.title,
    description: input.description,
    category: input.category,
    priority: input.priority,
    status: "Open",
    requester_id: actor.id,
    assignee_id: null,
    archived_at: null,
    sla_policy_id: `sla-${input.priority.toLowerCase()}`,
    due_at: dueFor(input.priority),
    resolved_at: null,
    created_at: nowIso,
    updated_at: nowIso,
    createdAgo: 0,
    updatedAgo: 0,
  };
  tickets.unshift(row);
  notifications.unshift({
    id: `n-${Date.now()}`,
    recipient_id: actor.id,
    title: `Ticket #${nextNumber} created by Copilot`,
    body: input.title,
    link: `/tickets/${row.id}`,
    is_read: false,
    created_at: nowIso,
  });
  logAudit("ticket.create", "ticket", row.id, { number: nextNumber, priority: input.priority, source: "copilot" });
  return { id: row.id, number: row.number, title: row.title };
}

function buildDemoPlatformContext(): Omit<PlatformContext, "user"> {
  return {
    organizationName: "PulseDesk Demo Workspace",
    servers: servers.map((s) => ({
      id: s.id,
      name: s.name,
      environment: s.environment,
      cpu_percent: s.latest_metric?.cpu_percent,
      memory_percent: s.latest_metric?.memory_percent,
      disk_percent: s.latest_metric?.disk_percent,
    })),
    alerts: alerts.map((a) => ({
      id: a.id,
      message: a.message,
      severity: a.severity,
      status: a.status,
      source: a.source ?? "demo",
      at: a.opened_at,
      server_id: a.server_id,
    })),
    tickets: tickets
      .filter((t) => !t.archived_at)
      .map((t) => ({
        id: t.id,
        number: t.number,
        title: t.title,
        priority: t.priority,
        status: t.status,
        due_at: t.due_at,
        created_at: t.created_at,
        description: t.description,
        category: t.category,
        requester_name: profileById(t.requester_id)?.full_name ?? null,
        assignee_name: profileById(t.assignee_id)?.full_name ?? null,
        assignee_id: t.assignee_id,
      })),
    incidents: incidents.map((i) => ({
      id: i.id,
      title: i.title,
      status: i.status,
      severity: i.priority,
      created_at: i.created_at,
      description: i.description,
      root_cause: i.root_cause,
      server_id: i.server_id,
    })),
    createTicket: createDemoPlatformTicket,
  };
}

async function route(method: string, url: string, body: unknown): Promise<unknown> {
  const { path, params } = parseQuery(url);
  const me = currentProfile();
  const b = (body ?? {}) as Record<string, unknown>;
  const segments = path.split("/").filter(Boolean); // e.g. ["api","tickets","t-1001","comments"]

  if (path === "/api/topology" && method === "GET") {
    requireStaffRole(me);
    return { nodes: [], edges: [] };
  }

  // ---------------------------------------------------------------- profile
  if (path === "/api/profile" && method === "GET") return me;
  if (path === "/api/profile" && method === "PATCH") {
    const target = profiles.find((p) => p.id === me.id);
    if (target) {
      if (typeof b.full_name === "string") target.full_name = b.full_name;
      if ("avatar_url" in b) target.avatar_url = (b.avatar_url as string | null) ?? null;
      target.updated_at = new Date().toISOString();
      return { ...target };
    }
    return { ...me };
  }

  if (path === "/api/engineers" && method === "GET") {
    return profiles.filter((p) => p.role === "ENGINEER" && p.is_active).map(({ id, full_name, email, role }) => ({ id, full_name, email, role }));
  }

  // ---------------------------------------------------------------- tickets
  if (path === "/api/tickets" && method === "GET") {
    let rows = visibleTickets(me.role, me);
    const status = params.get("status");
    const priority = params.get("priority");
    const category = params.get("category");
    const assigneeId = params.get("assignee_id");
    const requesterId = params.get("requester_id");
    const search = (params.get("search") ?? "").trim().toLowerCase();
    if (status) rows = rows.filter((t) => t.status === status);
    if (priority) rows = rows.filter((t) => t.priority === priority);
    if (category) rows = rows.filter((t) => t.category === category);
    if (assigneeId) rows = rows.filter((t) => t.assignee_id === assigneeId);
    if (requesterId) rows = rows.filter((t) => t.requester_id === requesterId);
    if (search) {
      rows = rows.filter(
        (t) => t.title.toLowerCase().includes(search) || (t.description ?? "").toLowerCase().includes(search),
      );
    }
    const sort = params.get("sort") ?? "created_at";
    const order = params.get("order") ?? "desc";
    const dir = order === "asc" ? 1 : -1;
    rows = [...rows].sort((a, bRow) => {
      let cmp = 0;
      if (sort === "priority") cmp = PRIORITY_RANK[a.priority] - PRIORITY_RANK[bRow.priority];
      else if (sort === "status") cmp = TICKET_STATUSES.indexOf(a.status) - TICKET_STATUSES.indexOf(bRow.status);
      else if (sort === "updated_at") cmp = new Date(a.updated_at).getTime() - new Date(bRow.updated_at).getTime();
      else cmp = new Date(a.created_at).getTime() - new Date(bRow.created_at).getTime();
      if (cmp === 0) cmp = a.number - bRow.number;
      return cmp * dir;
    });
    const paged = paginate(rows, params);
    return { ...paged, items: paged.items.map(withJoins) };
  }

  if (path === "/api/tickets" && method === "POST") {
    const title = String(b.title ?? "").trim();
    if (title.length < 3) throw new DemoApiError(400, "Title must be at least 3 characters");
    const priority = (b.priority as TicketPriority) ?? "Medium";
    const nextNumber = Math.max(...tickets.map((t) => t.number)) + 1;
    const nowIso = new Date().toISOString();
    const row: DemoTicketRow = {
      id: `t-${nextNumber}`,
      number: nextNumber,
      title,
      description: (b.description as string) ?? null,
      category: String(b.category ?? "General"),
      priority,
      status: "Open",
      requester_id: me.id,
      assignee_id: (b.assignee_id as string | null) ?? null,
      archived_at: null,
      sla_policy_id: `sla-${priority.toLowerCase()}`,
      due_at: dueFor(priority),
      resolved_at: null,
      created_at: nowIso,
      updated_at: nowIso,
      createdAgo: 0,
      updatedAgo: 0,
    };
    tickets.unshift(row);
    const assignee = profileById(row.assignee_id);
    if (assignee && assignee.id !== me.id) {
      notifications.unshift({
        id: `n-${Date.now()}`,
        recipient_id: assignee.id,
        title: `Ticket #${nextNumber} assigned to you`,
        body: title,
        link: `/tickets/${row.id}`,
        is_read: false,
        created_at: nowIso,
      });
    }
    logAudit("ticket.create", "ticket", row.id, { number: nextNumber, priority });
    return withJoins(row);
  }

  if (segments[1] === "tickets" && segments.length === 3 && method !== "DELETE") {
    const row = ticketById(segments[2], me.role, me);
    if (method === "GET") return withJoins(row);
    if (method === "PATCH") {
      const changed: string[] = [];
      const allowed = ["title", "description", "category", "priority", "status", "assignee_id"] as const;
      const isStaff = me.role === "ADMIN" || me.role === "ENGINEER";
      for (const key of allowed) {
        if (!(key in b)) continue;
        if (!isStaff && (key === "status" || key === "assignee_id")) {
          throw new DemoApiError(403, "Only support staff can change status or assignment");
        }
        changed.push(key);
      }
      const input = b as Partial<Pick<DemoTicketRow, "title" | "description" | "category" | "priority" | "status" | "assignee_id">>;
      Object.assign(row, input);
      if (row.status === "Resolved" && !row.resolved_at) row.resolved_at = new Date().toISOString();
      if (row.status && row.status !== "Resolved") row.resolved_at = null;
      if (row.priority && row.resolved_at === null) row.due_at = dueFor(row.priority);
      row.updated_at = new Date().toISOString();
      logAudit("ticket.update", "ticket", row.id, { changed, status: row.status });
      return withJoins(row);
    }
  }

  if (segments[1] === "tickets" && segments.length === 3 && method === "DELETE") {
    const row = ticketById(segments[2], me.role, me);
    row.archived_at = new Date().toISOString();
    logAudit("ticket.archive", "ticket", row.id, { number: row.number });
    return null; // 204
  }

  // comments
  if (segments[1] === "tickets" && segments[3] === "comments" && segments.length === 4) {
    const row = ticketById(segments[2], me.role, me);
    if (method === "GET") {
      return comments
        .filter((c) => c.ticket_id === row.id)
        .map((c) => ({
          ...c,
          author: profileById(c.author_id)
            ? { id: c.author_id, full_name: profileById(c.author_id)!.full_name, avatar_url: profileById(c.author_id)!.avatar_url }
            : null,
        }));
    }
    if (method === "POST") {
      const text = String(b.body ?? "").trim();
      if (!text) throw new DemoApiError(400, "Comment cannot be empty");
      const comment: TicketComment = {
        id: `c-${Date.now()}`,
        ticket_id: row.id,
        author_id: me.id,
        body: text,
        created_at: new Date().toISOString(),
      };
      comments.push(comment);
      row.updated_at = comment.created_at;
      return { ...comment, author: { id: me.id, full_name: me.full_name, avatar_url: me.avatar_url } };
    }
  }

  // history
  if (segments[1] === "tickets" && segments[3] === "history" && segments.length === 4 && method === "GET") {
    const row = ticketById(segments[2], me.role, me);
    return auditLogs.filter((l) => l.entity_type === "ticket" && l.entity_id === row.id);
  }

  // attachments
  if (segments[1] === "tickets" && segments[3] === "attachments" && segments.length === 4) {
    const row = ticketById(segments[2], me.role, me);
    if (method === "GET") return attachments.filter((a) => a.ticket_id === row.id);
    if (method === "POST") {
      const file: TicketAttachment = {
        id: `a-${Date.now()}`,
        ticket_id: row.id,
        uploader_id: me.id,
        file_name: String(b.file_name ?? "file"),
        storage_path: `demo/${b.file_name}`,
        mime_type: String(b.mime_type ?? "application/octet-stream"),
        size_bytes: Number(b.size_bytes ?? 0),
        created_at: new Date().toISOString(),
      };
      attachments.unshift(file);
      logAudit("ticket.attachment_add", "ticket", row.id, { file_name: file.file_name });
      return file;
    }
  }
  if (segments[1] === "tickets" && segments[3] === "attachments" && segments[5] === "url" && segments.length === 6 && method === "GET") {
    const file = attachments.find((a) => a.id === segments[4]);
    if (!file) throw new DemoApiError(404, "Attachment not found");
    // Demo attachments never touch real storage — return an inline preview payload.
    const payload = `PulseDesk demo attachment\nFile: ${file.file_name}\nSize: ${file.size_bytes} bytes\nThis file is simulated and contains no real user data.`;
    return { url: `data:text/plain;charset=utf-8,${encodeURIComponent(payload)}`, expires_in: 600 };
  }
  if (segments[1] === "tickets" && segments[3] === "attachments" && segments[5] !== "url" && segments.length === 5 && method === "DELETE") {
    const index = attachments.findIndex((a) => a.id === segments[4]);
    if (index === -1) throw new DemoApiError(404, "Attachment not found");
    const [removed] = attachments.splice(index, 1);
    logAudit("ticket.attachment_delete", "ticket", segments[2], { file_name: removed.file_name });
    return null; // 204
  }

  // --------------------------------------------------------------- servers
  if (path === "/api/servers" && method === "GET") {
    requireStaffRole(me);
    return servers.map(withLatest);
  }
  if (path === "/api/servers" && method === "POST") {
    const name = String(b.name ?? "").trim();
    if (name.length < 2) throw new DemoApiError(400, "Server name is too short");
    if (servers.some((s) => s.name === name)) throw new DemoApiError(400, "A server with this name already exists");
    const server: Server = {
      id: `srv-${servers.length + 1}-${Date.now()}`,
      name,
      hostname: String(b.hostname ?? name),
      environment: String(b.environment ?? "production"),
      cpu_threshold: Number(b.cpu_threshold ?? 85),
      memory_threshold: Number(b.memory_threshold ?? 90),
      disk_threshold: Number(b.disk_threshold ?? 90),
      response_time_threshold_ms: Number(b.response_time_threshold_ms ?? 1500),
      criticality: (b.criticality as Server["criticality"]) ?? "MEDIUM",
      health_check_url: (b.health_check_url as string | null) ?? null,
      is_active: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      latest_metric: null,
    };
    servers.push(server);
    metricHistory.set(server.id, []);
    logAudit("server.create", "server", server.id, { name });
    return server;
  }
  if (segments[1] === "servers" && segments.length === 3) {
    const server = servers.find((s) => s.id === segments[2]);
    if (!server) throw new DemoApiError(404, "Server not found");
    if (method === "PATCH") {
      const fields = ["hostname", "environment", "health_check_url", "cpu_threshold", "memory_threshold", "disk_threshold", "response_time_threshold_ms", "is_active"] as const;
      const changed: string[] = [];
      for (const key of fields) {
        if (key in b) {
          (server as unknown as Record<string, unknown>)[key] = b[key];
          changed.push(key);
        }
      }
      server.updated_at = new Date().toISOString();
      logAudit("server.update", "server", server.id, { fields: changed });
      return withLatest(server);
    }
    if (method === "DELETE") {
      const index = servers.findIndex((s) => s.id === server.id);
      servers.splice(index, 1);
      metricHistory.delete(server.id);
      logAudit("server.delete", "server", server.id, { name: server.name });
      return null; // 204
    }
  }
  if (segments[1] === "servers" && segments[3] === "metrics" && segments.length === 4 && method === "GET") {
    requireStaffRole(me);
    const limit = Math.min(1000, Math.max(1, Number(params.get("limit") ?? 120) || 120));
    const history = metricHistory.get(segments[2]) ?? [];
    return history.slice(-limit);
  }

  // ------------------------------------------------------------- incidents
  if (path === "/api/incidents" && method === "GET") {
    requireStaffRole(me);
    let rows = [...incidents];
    const status = params.get("status");
    const priority = params.get("priority");
    const serverId = params.get("server_id");
    if (status) rows = rows.filter((i) => i.status === status);
    if (priority) rows = rows.filter((i) => i.priority === priority);
    if (serverId) rows = rows.filter((i) => i.server_id === serverId);
    return rows.sort((a, bRow) => new Date(bRow.created_at).getTime() - new Date(a.created_at).getTime());
  }
  if (path === "/api/incidents" && method === "POST") {
    if (!["ADMIN", "ENGINEER"].includes(me.role)) throw new DemoApiError(403, "Only staff can create incidents");
    const title = String(b.title ?? "").trim();
    if (title.length < 3) throw new DemoApiError(400, "Title must be at least 3 characters");
    const now = new Date().toISOString();
    const incident: Incident = {
      id: `inc-${Date.now()}`,
      title,
      description: (b.description as string) ?? null,
      priority: (b.priority as TicketPriority) ?? "High",
      status: "Investigating",
      root_cause: null,
      resolution_notes: null,
      server_id: (b.server_id as string | null) ?? null,
      assignee_id: (b.assignee_id as string | null) ?? null,
      related_ticket_id: (b.related_ticket_id as string | null) ?? null,
      started_at: now,
      resolved_at: null,
      created_at: now,
      updated_at: now,
    };
    incidents.unshift(incident);
    logAudit("incident.create", "incident", incident.id, { priority: incident.priority });
    return incidentWithJoins(incident);
  }
  if (segments[1] === "incidents" && segments.length === 4 && segments[3] === "comments") {
    requireStaffRole(me);
    const incident = incidents.find((item) => item.id === segments[2]);
    if (!incident) throw new DemoApiError(404, "Incident not found");
    if (method === "GET") {
      return incidentComments
        .filter((comment) => comment.incident_id === incident.id)
        .sort((left, right) => new Date(left.created_at).getTime() - new Date(right.created_at).getTime())
        .slice(-100)
        .map((comment) => ({
          ...comment,
          author: profileById(comment.author_id)
            ? {
                id: comment.author_id,
                full_name: profileById(comment.author_id)!.full_name,
                avatar_url: profileById(comment.author_id)!.avatar_url,
              }
            : null,
        }));
    }
    if (method === "POST") {
      if (!["ADMIN", "ENGINEER"].includes(me.role)) throw new DemoApiError(403, "Only staff can comment on incidents");
      const body = String(b.body ?? "").trim();
      if (!body || body.length > 5000) throw new DemoApiError(400, "Comment must be between 1 and 5000 characters");
      const comment: IncidentComment = {
        id: `ic-${Date.now()}`,
        incident_id: incident.id,
        author_id: me.id,
        body,
        created_at: new Date().toISOString(),
      };
      incidentComments.push(comment);
      logAudit("incident.comment", "incident", incident.id, { comment_id: comment.id });
      return {
        ...comment,
        author: profileById(comment.author_id)
          ? {
              id: comment.author_id,
              full_name: profileById(comment.author_id)!.full_name,
              avatar_url: profileById(comment.author_id)!.avatar_url,
            }
          : null,
      };
    }
  }
  if (segments[1] === "incidents" && segments.length === 4 && segments[3] === "history" && method === "GET") {
    requireStaffRole(me);
    const incident = incidents.find((item) => item.id === segments[2]);
    if (!incident) throw new DemoApiError(404, "Incident not found");
    return auditLogs
      .filter((entry) => entry.entity_type === "incident" && entry.entity_id === incident.id)
      .slice(0, 100);
  }
  if (segments[1] === "incidents" && segments.length === 3) {
    const incident = incidents.find((i) => i.id === segments[2]);
    if (!incident) throw new DemoApiError(404, "Incident not found");
    if (method === "GET") return incidentWithJoins(incident);
    if (method === "PATCH") {
      if (!["ADMIN", "ENGINEER"].includes(me.role)) throw new DemoApiError(403, "Only staff can update incidents");
      const allowed = ["title", "description", "priority", "status", "assignee_id", "related_ticket_id", "root_cause", "resolution_notes"] as const;
      const changed: string[] = [];
      for (const key of allowed) {
        if (key in b) {
          (incident as unknown as Record<string, unknown>)[key] = b[key];
          changed.push(key);
        }
      }
      if (incident.status === "Resolved" || incident.status === "Closed") {
        if (!incident.resolved_at) incident.resolved_at = new Date().toISOString();
      } else {
        incident.resolved_at = null;
      }
      incident.updated_at = new Date().toISOString();
      logAudit("incident.update", "incident", incident.id, { changed, status: incident.status });
      return incidentWithJoins(incident);
    }
  }

  // ---------------------------------------------------------------- alerts
  if (path === "/api/alerts" && method === "GET") {
    requireStaffRole(me);
    let rows = [...alerts];
    const status = params.get("status");
    const severity = params.get("severity");
    const type = params.get("alert_type");
    const serverId = params.get("server_id");
    const limit = Math.min(200, Math.max(1, Number(params.get("limit") ?? 100) || 100));
    if (status) rows = rows.filter((a) => a.status === status);
    if (severity) rows = rows.filter((a) => a.severity === severity);
    if (type) rows = rows.filter((a) => a.alert_type === type);
    if (serverId) rows = rows.filter((a) => a.server_id === serverId);
    return rows
      .sort((a, bRow) => new Date(bRow.opened_at).getTime() - new Date(a.opened_at).getTime())
      .slice(0, limit)
      .map(alertWithJoins);
  }
  if (segments[1] === "alerts" && segments.length === 4 && method === "PATCH") {
    if (!["ADMIN", "ENGINEER"].includes(me.role)) throw new DemoApiError(403, "Only staff can manage alerts");
    const alert = alerts.find((a) => a.id === segments[2]);
    if (!alert) throw new DemoApiError(404, "Alert not found");
    const action = segments[3];
    const now = new Date().toISOString();
    if (action === "acknowledge") {
      if (!["Open", "Escalated"].includes(alert.status)) throw new DemoApiError(404, "Alert not found or already acknowledged");
      alert.status = "Acknowledged";
      alert.acknowledged_by = me.id;
      alert.acknowledged_at = now;
    } else if (action === "escalate") {
      if (!["Open", "Acknowledged"].includes(alert.status)) throw new DemoApiError(404, "Alert not found or not escalatable");
      alert.status = "Escalated";
      alert.escalated_at = now;
    } else if (action === "resolve") {
      if (alert.status === "Resolved") throw new DemoApiError(404, "Alert not found or already resolved");
      alert.status = "Resolved";
      alert.resolved_at = now;
    } else {
      throw new DemoApiError(404, "Unknown alert action");
    }
    logAudit(`alert.${action}`, "alert", alert.id, {});
    return alertWithJoins(alert);
  }

  // ---------------------------------------------------------- notifications
  if (path === "/api/notifications" && method === "GET") {
    const unreadOnly = params.get("unread") === "true";
    const limit = Math.min(200, Math.max(1, Number(params.get("limit") ?? 50) || 50));
    return notifications.filter((n) => !unreadOnly || !n.is_read).slice(0, limit);
  }
  if (path === "/api/notifications/unread-count" && method === "GET") {
    return { count: notifications.filter((n) => !n.is_read).length };
  }
  if (path === "/api/notifications/read-all" && method === "POST") {
    for (const n of notifications) n.is_read = true;
    return null; // 204
  }
  if (segments[1] === "notifications" && segments[3] === "read" && segments.length === 4 && method === "PATCH") {
    const notification = notifications.find((n) => n.id === segments[2]);
    if (!notification) throw new DemoApiError(404, "Notification not found");
    notification.is_read = true;
    return notification;
  }

  // ------------------------------------------------------------- analytics
  if (path === "/api/analytics/overview" && method === "GET") {
    requireStaffRole(me);
    return buildOverview(params);
  }
  if (path === "/api/analytics/trends" && method === "GET") {
    requireStaffRole(me);
    return buildTrends(params);
  }
  if (path === "/api/analytics/engineers" && method === "GET") {
    requireStaffRole(me);
    return buildEngineerPerformance(params);
  }
  if (path === "/api/analytics/infrastructure" && method === "GET") {
    requireStaffRole(me);
    return buildInfrastructure(params);
  }
  if (path === "/api/analytics/alerts" && method === "GET") {
    requireStaffRole(me);
    return buildAlertStats(params);
  }
  if (path === "/api/analytics/incidents" && method === "GET") {
    requireStaffRole(me);
    return buildIncidentStats(params);
  }

  // ----------------------------------------------------------------- admin
  if (path.startsWith("/api/admin/") && me.role !== "ADMIN") {
    throw new DemoApiError(403, "Administrator access required");
  }
  if (path === "/api/admin/profiles" && method === "GET") {
    let rows = [...profiles];
    const role = params.get("role");
    const search = (params.get("search") ?? "").trim().toLowerCase();
    if (role) rows = rows.filter((p) => p.role === role);
    if (search) rows = rows.filter((p) => p.full_name.toLowerCase().includes(search) || p.email.toLowerCase().includes(search));
    rows.sort((a, bRow) => new Date(bRow.created_at).getTime() - new Date(a.created_at).getTime());
    return paginate(rows, params);
  }
  if (segments[1] === "admin" && segments[2] === "profiles" && segments.length === 4 && method === "PATCH") {
    const target = profiles.find((p) => p.id === segments[3]);
    if (!target) throw new DemoApiError(404, "User not found");
    const losesAdmin = typeof b.role === "string" && target.role === "ADMIN" && b.role !== "ADMIN";
    const deactivatesAdmin = target.role === "ADMIN" && b.is_active === false;
    if (losesAdmin || deactivatesAdmin) {
      const remaining = profiles.filter((p) => p.role === "ADMIN" && p.is_active && p.id !== target.id);
      if (remaining.length === 0) throw new DemoApiError(400, "At least one active administrator must remain");
    }
    if (typeof b.role === "string") target.role = b.role as UserRole;
    if (typeof b.is_active === "boolean") target.is_active = b.is_active;
    if (typeof b.full_name === "string") target.full_name = b.full_name;
    target.updated_at = new Date().toISOString();
    logAudit("admin.profile_update", "profile", target.id, { fields: Object.keys(b) });
    return target;
  }
  if (path === "/api/admin/stats" && method === "GET") {
    const byRole: Record<UserRole, number> = { ADMIN: 0, ENGINEER: 0, EMPLOYEE: 0, VIEWER: 0 };
    let active = 0;
    for (const p of profiles) {
      byRole[p.role] += 1;
      if (p.is_active) active += 1;
    }
    return { total: profiles.length, active, by_role: byRole };
  }
  if (path === "/api/admin/sla-policies" && method === "GET") {
    return [...slaPolicies].sort((a, bRow) => a.resolution_minutes - bRow.resolution_minutes);
  }
  if (path === "/api/admin/sla-policies" && method === "POST") {
    const policy: SlaPolicy = {
      id: `sla-${Date.now()}`,
      name: String(b.name ?? "Policy"),
      priority: (b.priority as TicketPriority) ?? "Medium",
      response_minutes: Number(b.response_minutes ?? 60),
      resolution_minutes: Number(b.resolution_minutes ?? 1440),
      is_active: b.is_active !== false,
      created_at: new Date().toISOString(),
    };
    slaPolicies.push(policy);
    logAudit("sla.create", "sla_policy", policy.id, {});
    return policy;
  }
  if (segments[1] === "admin" && segments[2] === "sla-policies" && segments.length === 4) {
    const index = slaPolicies.findIndex((s) => s.id === segments[3]);
    if (index === -1) throw new DemoApiError(404, "SLA policy not found");
    if (method === "PATCH") {
      Object.assign(slaPolicies[index], b);
      logAudit("sla.update", "sla_policy", segments[3], { fields: Object.keys(b) });
      return slaPolicies[index];
    }
    if (method === "DELETE") {
      slaPolicies.splice(index, 1);
      logAudit("sla.delete", "sla_policy", segments[3], {});
      return null; // 204
    }
  }
  if (path === "/api/admin/audit-logs" && method === "GET") {
    let rows = [...auditLogs];
    const action = params.get("action");
    const entityType = params.get("entity_type");
    if (action) rows = rows.filter((l) => l.action.toLowerCase().includes(action.toLowerCase()));
    if (entityType) rows = rows.filter((l) => l.entity_type === entityType);
    rows.sort((a, bRow) => new Date(bRow.created_at).getTime() - new Date(a.created_at).getTime());
    return paginate(rows, params);
  }

  // ------------------------------------------------- AI-native platform modules
  const platformResult = await handleDemoPlatform(
    method,
    path,
    params,
    b,
    { id: me.id, name: me.full_name, email: me.email, role: me.role },
    buildDemoPlatformContext(),
  );
  if (platformResult) {
    if (platformResult.status >= 400) {
      const errorBody = platformResult.body as { error?: string } | null;
      throw new DemoApiError(platformResult.status, errorBody?.error ?? "Request failed");
    }
    return platformResult.status === 204 ? null : platformResult.body;
  }

  throw new DemoApiError(404, `Demo mode: no handler for ${method} ${path}`);
}

function incidentWithJoins(incident: Incident): Incident {
  const server = servers.find((s) => s.id === incident.server_id);
  const assignee = profileById(incident.assignee_id);
  const ticket = tickets.find((t) => t.id === incident.related_ticket_id);
  return {
    ...incident,
    server: server ? { id: server.id, name: server.name } : null,
    assignee: assignee ? { id: assignee.id, full_name: assignee.full_name } : null,
    related_ticket: ticket ? { id: ticket.id, number: ticket.number, title: ticket.title } : null,
  };
}

/**
 * Demo-mode API entrypoint. Matches the Express route contract one-for-one so
 * pages can switch between live and demo data without any special-casing.
 */
export async function handle(method: string, url: string, body: unknown): Promise<unknown> {
  await latency();
  return route(method.toUpperCase(), url, body);
}
