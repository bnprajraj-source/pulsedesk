import { useApi } from "../../hooks/useApi";
import { useRefreshBus } from "../../hooks/useSocket";
import { api } from "../../services/api";
import type { Server, ServerMetric } from "@pulsedesk/shared/types";
import type { ReactNode } from "react";
import { TrendLine } from "../charts/Charts";
import { EmptyState } from "../common/EmptyState";
import { ErrorState } from "../common/ErrorState";
import { SkeletonChart } from "../common/Skeleton";
import { Activity } from "lucide-react";

export const METRIC_RANGES = [
  { key: "1h", label: "1h", limit: 30 },
  { key: "6h", label: "6h", limit: 72 },
  { key: "24h", label: "24h", limit: 288 },
] as const;

export type MetricRangeKey = (typeof METRIC_RANGES)[number]["key"];

interface MetricTrendProps {
  server: Server;
  range: MetricRangeKey;
  onRangeChange: (range: MetricRangeKey) => void;
}

interface ChartRow {
  t: string;
  cpu: number;
  mem: number;
  disk: number;
  api: number | null;
  cpuLine: number;
  memLine: number;
  diskLine: number;
  apiLine: number;
  available: number;
}

/** Metric history panel: availability strip + CPU / MEM / DISK / latency trends. */
export function MetricTrend({ server, range, onRangeChange }: MetricTrendProps) {
  const limit = METRIC_RANGES.find((r) => r.key === range)?.limit ?? 120;

  const state = useApi<ServerMetric[]>(
    () => api.get<ServerMetric[]>(`/api/servers/${server.id}/metrics`, { limit }),
    [server.id, limit],
  );
  useRefreshBus(() => state.reload());

  const metrics = state.data ?? [];
  const rows: ChartRow[] = metrics.map((m) => ({
    t: new Date(m.collected_at).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" }),
    cpu: m.cpu_percent,
    mem: m.memory_percent,
    disk: m.disk_percent,
    api: m.api_response_time_ms,
    cpuLine: server.cpu_threshold,
    memLine: server.memory_threshold,
    diskLine: server.disk_threshold,
    apiLine: server.response_time_threshold_ms,
    available: m.is_available ? 1 : 0,
  }));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="caps">Range</span>
          <div className="inline-flex rounded-md border border-line p-0.5" role="group" aria-label="Metric time range">
            {METRIC_RANGES.map((option) => (
              <button
                key={option.key}
                type="button"
                onClick={() => onRangeChange(option.key)}
                aria-pressed={option.key === range}
                className={`rounded px-2.5 py-1 text-[12px] font-medium transition-colors ${
                  option.key === range ? "bg-accent text-white" : "text-muted hover:text-ink"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
        <p className="text-[11px] text-muted">
          {metrics.length} samples · {server.name}
        </p>
      </div>

      {/* availability strip */}
      <div>
        <p className="caps mb-1.5">Availability</p>
        <div className="flex h-2 w-full gap-[2px] overflow-hidden rounded-full" aria-label="Availability over the selected range">
          {metrics.length === 0 ? (
            <div className="h-full w-full bg-muted/20" />
          ) : (
            metrics.map((m) => (
              <span
                key={m.id}
                title={`${new Date(m.collected_at).toLocaleString()} — ${m.is_available ? "available" : "unavailable"}`}
                className="h-full flex-1 rounded-sm"
                style={{ backgroundColor: m.is_available ? "#10b981" : "#ef4444" }}
              />
            ))
          )}
        </div>
      </div>

      {state.loading ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <SkeletonChart height={200} />
          <SkeletonChart height={200} />
          <SkeletonChart height={200} />
          <SkeletonChart height={200} />
        </div>
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} />
      ) : metrics.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No metrics in this range"
          hint="No samples were collected for this server in the selected window. Widen the range or wait for the next probe."
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <MetricCard title="CPU utilisation" unit="%">
            <TrendLine
              data={rows}
              xKey="t"
              height={190}
              series={[
                { key: "cpu", name: "CPU %", color: "#3b82f6" },
                { key: "cpuLine", name: `Threshold ${server.cpu_threshold}%`, color: "#ef4444", dashed: true },
              ]}
            />
          </MetricCard>
          <MetricCard title="Memory utilisation" unit="%">
            <TrendLine
              data={rows}
              xKey="t"
              height={190}
              series={[
                { key: "mem", name: "Memory %", color: "#8b5cf6" },
                { key: "memLine", name: `Threshold ${server.memory_threshold}%`, color: "#ef4444", dashed: true },
              ]}
            />
          </MetricCard>
          <MetricCard title="Disk utilisation" unit="%">
            <TrendLine
              data={rows}
              xKey="t"
              height={190}
              series={[
                { key: "disk", name: "Disk %", color: "#f59e0b" },
                { key: "diskLine", name: `Threshold ${server.disk_threshold}%`, color: "#ef4444", dashed: true },
              ]}
            />
          </MetricCard>
          <MetricCard title="API response time" unit="ms">
            <TrendLine
              data={rows}
              xKey="t"
              height={190}
              area
              series={[
                { key: "api", name: "Response ms", color: "#0f766e" },
                { key: "apiLine", name: `Threshold ${server.response_time_threshold_ms} ms`, color: "#ef4444", dashed: true },
              ]}
            />
          </MetricCard>
        </div>
      )}
    </div>
  );
}

function MetricCard({ title, unit, children }: { title: string; unit: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-line p-3">
      <div className="mb-1 flex items-baseline justify-between">
        <p className="caps">{title}</p>
        <p className="text-[10px] uppercase tracking-wider text-muted">{unit}</p>
      </div>
      {children}
    </div>
  );
}
