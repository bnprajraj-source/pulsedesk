// PulseDesk design tokens — mirrors the web theme (teal accent, light surfaces).
import type { TicketPriority } from "./shared";

export const colors = {
  bg: "#f3f6f5",
  surface: "#ffffff",
  surfaceAlt: "#eef4f3",
  ink: "#102a2e",
  muted: "#566c70",
  line: "#d6e1df",
  accent: "#0f766e",
  accentDark: "#115e59",
  accentSoft: "#e2f4f1",
  white: "#ffffff",
  success: "#15803d",
  warning: "#b45309",
  danger: "#b91c1c",
  info: "#1d4ed8",
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;

export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;

export const font = { small: 13, body: 14, medium: 15, title: 17, headline: 22 } as const;

/** Badge / chip colour pairs. */
export type Tone = "neutral" | "accent" | "success" | "warning" | "danger" | "info";

export const toneStyles: Record<Tone, { bg: string; fg: string }> = {
  neutral: { bg: "#e7edec", fg: "#566c70" },
  accent: { bg: "#e2f4f1", fg: "#0f766e" },
  success: { bg: "#dcfce7", fg: "#15803d" },
  warning: { bg: "#fef3c7", fg: "#b45309" },
  danger: { bg: "#fee2e2", fg: "#b91c1c" },
  info: { bg: "#dbeafe", fg: "#1d4ed8" },
};

/** Ticket / incident / alert status → tone (covers every status union in shared types). */
export const statusTone: Record<string, Tone> = {
  // tickets
  Open: "info",
  "In Progress": "accent",
  Pending: "warning",
  Resolved: "success",
  Closed: "neutral",
  // incidents
  Investigating: "danger",
  Identified: "warning",
  Monitoring: "info",
  // alerts
  Acknowledged: "info",
  Escalated: "danger",
};

/** Ticket priority → tone. Alert severities reuse the same union. */
export const priorityTone: Record<TicketPriority, Tone> = {
  Low: "neutral",
  Medium: "info",
  High: "warning",
  Critical: "danger",
};

export function statusToneFor(status: string): Tone {
  return statusTone[status] ?? "neutral";
}

/** Progress bar colour: danger at/above threshold, warning just under it, otherwise success. */
export function meterColor(value: number, threshold?: number): string {
  const pct = Math.max(0, Math.min(100, value));
  if (threshold) {
    if (pct >= threshold) return colors.danger;
    if (pct >= threshold * 0.8) return colors.warning;
    return colors.success;
  }
  if (pct >= 90) return colors.danger;
  if (pct >= 75) return colors.warning;
  return colors.success;
}
