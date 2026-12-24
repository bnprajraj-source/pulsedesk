import type { AlertStatus, IncidentStatus, TicketPriority, TicketStatus, UserRole } from "@pulsedesk/shared/types";

/**
 * Central badge palette — single source of truth so every page renders the
 * same colour for the same state. Colours are fixed hex + 12% tint so they
 * read correctly on both light and dark surfaces.
 */
export type PillTone = "blue" | "indigo" | "amber" | "emerald" | "gray" | "red";

const TONE_HEX: Record<PillTone, string> = {
  blue: "#60a5fa",
  indigo: "#a78bfa",
  amber: "#fbbf24",
  emerald: "#34d399",
  gray: "#a79fd4",
  red: "#f87171",
};

const STATUS_TONES: Record<string, PillTone> = {
  Open: "blue",
  "In Progress": "indigo",
  Pending: "amber",
  Resolved: "emerald",
  Closed: "gray",
};

const INCIDENT_STATUS_TONES: Record<string, PillTone> = {
  Investigating: "red",
  Identified: "amber",
  Monitoring: "indigo",
  Resolved: "emerald",
  Closed: "gray",
};

const ALERT_STATUS_TONES: Record<string, PillTone> = {
  Open: "red",
  Escalated: "red",
  Acknowledged: "amber",
  Resolved: "emerald",
};

const PRIORITY_TONES: Record<string, PillTone> = {
  Low: "gray",
  Medium: "blue",
  High: "amber",
  Critical: "red",
};

const ROLE_TONES: Record<string, PillTone> = {
  ADMIN: "indigo",
  ENGINEER: "blue",
  EMPLOYEE: "emerald",
  VIEWER: "gray",
};

const SEVERITY_TONES: Record<string, PillTone> = PRIORITY_TONES;

function hex(tone: PillTone): string {
  return TONE_HEX[tone];
}

export function Pill({ label, tone }: { label: string; tone: PillTone }) {
  const color = hex(tone);
  return (
    <span
      className="inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-medium leading-4"
      style={{ color, backgroundColor: `${color}1f`, border: `1px solid ${color}33` }}
    >
      {label}
    </span>
  );
}

export function StatusBadge({ status }: { status: TicketStatus | string }) {
  return <Pill label={status} tone={STATUS_TONES[status] ?? "gray"} />;
}

export function IncidentStatusBadge({ status }: { status: IncidentStatus | string }) {
  return <Pill label={status} tone={INCIDENT_STATUS_TONES[status] ?? "gray"} />;
}

export function AlertStatusBadge({ status }: { status: AlertStatus | string }) {
  return <Pill label={status} tone={ALERT_STATUS_TONES[status] ?? "gray"} />;
}

export function PriorityBadge({ priority }: { priority: TicketPriority | string }) {
  return <Pill label={priority} tone={PRIORITY_TONES[priority] ?? "gray"} />;
}

export function SeverityBadge({ severity }: { severity: TicketPriority | string }) {
  return <Pill label={severity} tone={SEVERITY_TONES[severity] ?? "gray"} />;
}

export function RoleBadge({ role }: { role: UserRole | string }) {
  return <Pill label={role} tone={ROLE_TONES[role] ?? "gray"} />;
}
