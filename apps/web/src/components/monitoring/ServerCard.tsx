import type { Server } from "@pulsedesk/shared/types";
import { formatDuration, formatMs, pct, timeAgo } from "../../utils/format";

export type MetricSourceLabel = "Simulated" | "Agent sample" | "HTTP probe" | "No data";

const SOURCE_META: Record<string, { label: MetricSourceLabel; className: string }> = {
  demo: { label: "Simulated", className: "border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-400" },
  agent: { label: "Agent sample", className: "border-emerald-500/40 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" },
  probe: { label: "HTTP probe", className: "border-blue-500/40 bg-blue-500/10 text-blue-600 dark:text-emerald-400" },
  none: { label: "No data", className: "border-muted/40 bg-muted/10 text-muted dark:text-muted-foreground" },
};

function barColor(value: number, threshold: number): string {
  if (value >= threshold) return "#ef4444";
  if (value >= threshold * 0.85) return "#f59e0b";
  return "#10b981";
}

export function sourceBadgeClass(source: string | undefined): string {
  return (source ? SOURCE_META[source]?.className : undefined) ?? SOURCE_META.none.className;
}

export function sourceBadgeLabel(source: string | undefined): string {
  return (source ? SOURCE_META[source]?.label : undefined) ?? SOURCE_META.none.label;
}

/** Thin utilisation meter with threshold-aware colouring. */
function UtilBar({ label, value, threshold }: { label: string; value: number | null; threshold: number }) {
  const hasValue = value !== null && Number.isFinite(value);
  const width = hasValue ? Math.max(0, Math.min(100, value)) : 0;
  const color = hasValue ? barColor(value, threshold) : "rgb(var(--line))";
  return (
    <div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-muted">{label}</span>
        <span className="font-medium tabular-nums">{hasValue ? `${Math.round(value)}%` : "—"}</span>
      </div>
      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-line/60">
        <div
          className="h-full rounded-full transition-[width] duration-500"
          style={{ width: `${width}%`, backgroundColor: color }}
        />
      </div>
    </div>
  );
}

interface ServerCardProps {
  server: Server;
  uptimePercent?: number | null;
  onOpen: (server: Server) => void;
  onEdit?: (server: Server) => void;
}

export function ServerCard({ server, uptimePercent, onOpen, onEdit }: ServerCardProps) {
  const metric = server.latest_metric ?? null;
  const agentMetric = server.latest_agent_metric ?? (metric?.source === "agent" ? metric : null);
  const agentConnected = server.agent_connected ?? agentMetric !== null;
  const displayMetric = agentConnected
    ? agentMetric
    : metric?.source === "demo"
      ? metric
      : null;
  const available = metric?.is_available ?? null;
  const source = metric ? SOURCE_META[metric.source] : undefined;
  const responseOver =
    metric?.api_response_time_ms !== null && metric?.api_response_time_ms !== undefined
      ? metric.api_response_time_ms >= server.response_time_threshold_ms
      : false;

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onOpen(server)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(server);
        }
      }}
      className="card cursor-pointer p-4 transition-shadow hover:shadow-md focus-visible:shadow-md"
      aria-label={`Open metrics for ${server.name}`}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[14px] font-semibold">{server.name}</h3>
            <span className="rounded-full border border-line bg-bg px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
              {server.environment}
            </span>
            <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
              {server.criticality}
            </span>
            {!server.is_active ? (
              <span className="rounded-full border border-gray-400/40 bg-gray-400/10 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted">
                Disabled
              </span>
            ) : null}
          </div>
          <p className="mt-1 truncate text-[11px] text-muted">{server.hostname}</p>
        </div>
        {onEdit ? (
          <button
            type="button"
            className="btn-ghost px-2 py-1 text-[11px]"
            onClick={(e) => {
              e.stopPropagation();
              onEdit(server);
            }}
            aria-label={`Edit thresholds for ${server.name}`}
          >
            Thresholds
          </button>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px]">
        <span className="inline-flex items-center gap-1.5">
          <span
            className={`h-2 w-2 rounded-full ${
              available === null ? "bg-muted" : available ? "bg-emerald-500" : "bg-red-500"
            }`}
          />
          <span className="text-muted">
            {available === null ? "No health check data" : available ? "Available" : "Unavailable"} · seen {timeAgo(metric?.collected_at)}
          </span>
        </span>
        <span className={agentConnected ? "text-emerald-600 dark:text-emerald-400" : "text-muted"}>
          {agentConnected ? "Agent connected" : "Not Connected"} · agent seen {timeAgo(server.agent_last_seen_at)}
        </span>
        {source ? <span className={`rounded-full border px-2 py-0.5 font-medium ${source.className}`}>{source.label}</span> : null}
      </div>

      <div className="mt-4 space-y-3">
        <UtilBar label="CPU" value={displayMetric?.cpu_percent ?? null} threshold={server.cpu_threshold} />
        <UtilBar label="Memory" value={displayMetric?.memory_percent ?? null} threshold={server.memory_threshold} />
        <UtilBar label="Disk" value={displayMetric?.disk_percent ?? null} threshold={server.disk_threshold} />
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3 border-t border-line pt-3">
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted">Uptime</p>
          <p className="text-[15px] font-semibold tabular-nums">
            {uptimePercent === undefined || uptimePercent === null ? "—" : pct(uptimePercent, 2)}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted">Response</p>
          <p className="text-[15px] font-semibold tabular-nums" style={{ color: responseOver ? "#ef4444" : undefined }}>
            {formatMs(metric?.api_response_time_ms ?? null)}
          </p>
        </div>
        <div>
          <p className="text-[10px] uppercase tracking-wider text-muted">System up</p>
          <p className="text-[15px] font-semibold tabular-nums">{formatDuration(displayMetric?.uptime_seconds ?? -1)}</p>
        </div>
      </div>
    </div>
  );
}
