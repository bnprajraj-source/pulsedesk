// Shared building blocks for the AI-native platform pages. Keeps every module
// visually consistent with the rest of PulseDesk (cards, pills, charts).
import { useCallback, useState } from "react";
import type { ReactNode } from "react";
import { Pill } from "../../components/common/Badge";
import type { PillTone } from "../../components/common/Badge";
import { Spinner } from "../../components/common/Spinner";
import { useToast } from "../../context/ToastContext";
import { errorMessage } from "../../services/api";

// ---------------------------------------------------------------------------
// Loading / layout helpers
// ---------------------------------------------------------------------------

export function Loading({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="card flex items-center justify-center gap-2 py-10 text-[13px] text-muted">
      <Spinner size={16} className="text-accent" />
      {label}
    </div>
  );
}

export function InlineLoading() {
  return <Spinner size={14} className="text-current" />;
}

/** Tiny inline SVG score ring used across Command Center, AIRE and Security. */
export function ScoreRing({
  value,
  size = 120,
  stroke = 10,
  label,
  sublabel,
  color,
}: {
  value: number;
  size?: number;
  stroke?: number;
  label?: string;
  sublabel?: string;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(100, value));
  const radius = (size - stroke) / 2;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 100) * circumference;
  const ringColor = color ?? (clamped >= 85 ? "#34d399" : clamped >= 70 ? "#60a5fa" : clamped >= 55 ? "#fbbf24" : "#f87171");
  return (
    <div className="relative inline-flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="currentColor" strokeWidth={stroke} className="text-muted/15" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={ringColor}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 600ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="font-display text-xl font-bold leading-none tracking-tight">{label ?? Math.round(clamped)}</span>
        {sublabel ? <span className="mt-1 max-w-[80%] text-[10px] font-medium uppercase tracking-wide text-muted">{sublabel}</span> : null}
      </div>
    </div>
  );
}

/** Horizontal meter bar. */
export function Meter({ value, max = 100, tone, className = "" }: { value: number; max?: number; tone?: string; className?: string }) {
  const pctValue = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  const color = tone ?? (pctValue >= 85 ? "#34d399" : pctValue >= 70 ? "#60a5fa" : pctValue >= 50 ? "#fbbf24" : "#f87171");
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-muted/15 ${className}`}>
      <div className="h-full rounded-full transition-all" style={{ width: `${pctValue}%`, backgroundColor: color }} />
    </div>
  );
}

/** Circular progress ring for small inline values (0–100). */
export function TinyGauge({ value, label, color = "#60a5fa" }: { value: number; label: string; color?: string }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <ScoreRing value={value} size={72} stroke={6} color={color} />
      <span className="text-[11px] font-medium text-muted">{label}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tones & formatting
// ---------------------------------------------------------------------------

export function riskTone(level: string | null | undefined): PillTone {
  switch (String(level ?? "").toLowerCase()) {
    case "critical":
    case "high":
    case "at_risk":
    case "at risk":
    case "error":
    case "failed":
    case "non-compliant":
    case "overdue":
    case "rejected":
      return "red";
    case "medium":
    case "degraded":
    case "warning":
    case "partial":
    case "pending":
    case "pending_approval":
    case "investigating":
    case "approval":
    case "trial":
    case "scheduled":
    case "due":
      return "amber";
    case "low":
    case "operational":
    case "good":
    case "compliant":
    case "resolved":
    case "completed":
    case "connected":
    case "active":
    case "approved":
    case "auto_resolved":
    case "pass":
    case "paid":
    case "deployed":
    case "applied":
    case "online":
      return "emerald";
    case "info":
    case "new":
    case "investigating ":
    case "in_progress":
    case "mitigating":
    case "running":
    case "open":
    case "acknowledged":
    case "observed":
      return "blue";
    case "isolated":
    case "contained":
      return "indigo";
    default:
      return "gray";
  }
}

export function humanize(value: string): string {
  return value
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function money(value: number | null | undefined, fractionDigits = 0): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: fractionDigits }).format(Number(value ?? 0));
}

export function number(value: number | null | undefined): string {
  return new Intl.NumberFormat("en-US").format(Number(value ?? 0));
}

export function percent(value: number | null | undefined, digits = 0): string {
  return `${Number(value ?? 0).toFixed(digits)}%`;
}

/** Escape a cell for CSV output. */
export function csvCell(value: unknown): string {
  if (value === null || value === undefined) return "";
  const text = typeof value === "object" ? JSON.stringify(value) : String(value);
  return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** Trigger a browser download of CSV rows. */
export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>): void {
  if (rows.length === 0) return;
  const headers = Array.from(new Set(rows.flatMap((row) => Object.keys(row))));
  const lines = [headers.map(csvCell).join(","), ...rows.map((row) => headers.map((h) => csvCell(row[h])).join(","))];
  const blob = new Blob([`\ufeff${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

// ---------------------------------------------------------------------------
// Action helper: tracks a busy key, toasts success/error
// ---------------------------------------------------------------------------

export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);

  const run = useCallback(
    async <T,>(key: string, fn: () => Promise<T>, successMessage?: string | ((result: T) => string)): Promise<T | undefined> => {
      setBusy(key);
      try {
        const result = await fn();
        if (successMessage) {
          toast.success(typeof successMessage === "function" ? successMessage(result) : successMessage);
        }
        return result;
      } catch (err) {
        toast.error(errorMessage(err, "Action failed"));
        return undefined;
      } finally {
        setBusy(null);
      }
    },
    [toast],
  );

  return { busy, run, setBusy };
}

// ---------------------------------------------------------------------------
// Lightweight markdown renderer for Copilot replies (bold, bullets, code)
// ---------------------------------------------------------------------------

function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*)/g).map((part, index) =>
    part.startsWith("**") && part.endsWith("**") && part.length > 4 ? (
      <strong key={index} className="font-semibold text-ink">
        {part.slice(2, -2)}
      </strong>
    ) : (
      <span key={index}>{part}</span>
    ),
  );
}

export function RichText({ text, className = "" }: { text: string; className?: string }) {
  const blocks = text.split(/```/);
  return (
    <div className={`space-y-1.5 text-[13px] leading-relaxed ${className}`}>
      {blocks.map((block, blockIndex) => {
        if (blockIndex % 2 === 1) {
          const firstBreak = block.indexOf("\n");
          const lang = firstBreak > 0 ? block.slice(0, firstBreak).trim() : "";
          const code = firstBreak > 0 ? block.slice(firstBreak + 1) : block;
          return (
            <pre key={blockIndex} className="overflow-x-auto rounded-xl border border-line bg-bg/80 p-3 text-[11.5px] leading-relaxed">
              {lang ? <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted">{lang}</div> : null}
              <code className="font-mono">{code.replace(/\n$/, "")}</code>
            </pre>
          );
        }
        return block.split("\n").map((line, lineIndex) => {
          const trimmed = line.trim();
          if (!trimmed) return <div key={`${blockIndex}-${lineIndex}`} className="h-1" />;
          if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
            return (
              <div key={`${blockIndex}-${lineIndex}`} className="flex gap-2 pl-1">
                <span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-accent" />
                <span>{inline(trimmed.slice(2))}</span>
              </div>
            );
          }
          const numbered = trimmed.match(/^(\d+)\.\s+(.*)$/);
          if (numbered) {
            return (
              <div key={`${blockIndex}-${lineIndex}`} className="flex gap-2 pl-1">
                <span className="shrink-0 font-medium text-muted">{numbered[1]}.</span>
                <span>{inline(numbered[2])}</span>
              </div>
            );
          }
          return (
            <p key={`${blockIndex}-${lineIndex}`} className="whitespace-pre-wrap">
              {inline(trimmed)}
            </p>
          );
        });
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Small presentational table primitives
// ---------------------------------------------------------------------------

export function Th({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <th className={`px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-muted ${className}`}>{children}</th>;
}

export function Td({ children, className = "" }: { children?: ReactNode; className?: string }) {
  return <td className={`px-3 py-2.5 align-top text-[13px] ${className}`}>{children}</td>;
}

export function TableWrap({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <div className={`overflow-x-auto ${className}`}>
      <table className="w-full min-w-[640px] border-collapse">{children}</table>
    </div>
  );
}

export function StatusPill({ label, tone }: { label: string; tone?: PillTone }) {
  return <Pill label={label} tone={tone ?? riskTone(label)} />;
}
