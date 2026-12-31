// PulseDesk shared constants — single source of truth for enums and limits.

export const TICKET_STATUSES = ["Open", "In Progress", "Pending", "Resolved", "Closed"] as const;
export const TICKET_PRIORITIES = ["Low", "Medium", "High", "Critical"] as const;
export const USER_ROLES = ["ADMIN", "ENGINEER", "EMPLOYEE", "VIEWER"] as const;
export const INCIDENT_STATUSES = ["Investigating", "Identified", "Monitoring", "Resolved", "Closed"] as const;
export const ALERT_STATUSES = ["Open", "Acknowledged", "Resolved", "Escalated"] as const;
export const ALERT_TYPES = [
  "CPU_THRESHOLD",
  "MEMORY_THRESHOLD",
  "DISK_THRESHOLD",
  "SERVER_DOWN",
  "WEBSITE_DOWN",
  "API_RESPONSE_TIME",
] as const;
export const METRIC_SOURCES = ["agent", "probe", "demo"] as const;

export const TICKET_CATEGORIES = [
  "Hardware",
  "Software",
  "Network",
  "Access & Permissions",
  "Email",
  "Printing",
  "Security",
  "General",
] as const;

export const KB_CATEGORIES = [
  "Getting Started",
  "Hardware",
  "Software",
  "Network",
  "Security",
  "Access & Permissions",
  "Troubleshooting",
  "General",
] as const;

export const ASSET_TYPES = [
  "Laptop",
  "Desktop",
  "Server",
  "Monitor",
  "Printer",
  "Network",
  "Mobile",
  "Software License",
  "Other",
] as const;

export const ASSET_STATUSES = ["In Stock", "In Use", "Under Repair", "Retired", "Lost"] as const;

export const CHANGE_TYPES = ["Standard", "Normal", "Emergency"] as const;
export const CHANGE_RISKS = ["Low", "Medium", "High"] as const;
export const CHANGE_STATUSES = [
  "Draft",
  "Pending Approval",
  "Approved",
  "Rejected",
  "Scheduled",
  "Implementing",
  "Completed",
  "Failed",
  "Backed Out",
  "Cancelled",
] as const;

export const PORTAL_REQUEST_STATUSES = ["Submitted", "In Review", "In Progress", "Resolved", "Closed"] as const;

export const DEFAULT_THRESHOLDS = {
  cpu: 85,
  memory: 90,
  disk: 90,
  responseTimeMs: 1500,
} as const;

export const PAGINATION = { defaultSize: 20, maxSize: 100 } as const;

/** Minutes an unacknowledged High/Critical alert stays Open before automatic escalation. */
export const ALERT_ESCALATION_MINUTES = 10;

/** Hours of metric retention in the hot server_metrics table. */
export const METRIC_RETENTION_HOURS = 168; // 7 days

/** Maximum attachment size accepted by the API (10 MB). */
export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024;

/** Allowed attachment MIME types (kept in sync with the storage bucket policy). */
export const ALLOWED_ATTACHMENT_MIME_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/plain",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
] as const;

/** Role → landing route after sign-in. */
export const ROLE_HOME_PATH: Record<string, string> = {
  ADMIN: "/dashboard",
  ENGINEER: "/dashboard",
  EMPLOYEE: "/tickets",
  VIEWER: "/monitoring",
};

export const ROLE_LABELS: Record<string, string> = {
  ADMIN: "Administrator",
  ENGINEER: "Support Engineer",
  EMPLOYEE: "Employee",
  VIEWER: "Viewer",
};

// AI-native platform reference data (defense layers, integrations, frameworks, maturity questions…)
export * from "./platform";
