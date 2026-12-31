import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Alert, ResourceCriticality, Server } from "@pulsedesk/shared/types";
import { api, errorMessage } from "../services/api";
import { useApi } from "../hooks/useApi";
import { useRefreshBus } from "../hooks/useSocket";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { PageHeader } from "../components/common/PageHeader";
import { ErrorState } from "../components/common/ErrorState";
import { EmptyState } from "../components/common/EmptyState";
import { Modal } from "../components/common/Modal";
import { SkeletonCards } from "../components/common/Skeleton";
import { ServerCard } from "../components/monitoring/ServerCard";
import { MetricTrend } from "../components/monitoring/MetricTrend";
import type { MetricRangeKey } from "../components/monitoring/MetricTrend";
import { AlertFeed } from "../components/monitoring/AlertFeed";
import { Activity, Server as ServerIcon, Settings2 } from "lucide-react";

interface InfrastructureRow {
  server_id: string;
  name: string;
  environment: string;
  is_active: boolean;
  uptime_percent: number | null;
  avg_cpu: number | null;
  avg_memory: number | null;
  avg_disk: number | null;
  samples: number;
  alert_count: number;
  open_alerts: number;
}

interface ThresholdForm {
  cpu_threshold: string;
  memory_threshold: string;
  disk_threshold: string;
  response_time_threshold_ms: string;
  criticality: ResourceCriticality;
  health_check_url: string;
  is_active: boolean;
  status_page_enabled: boolean;
}

export default function Monitoring() {
  const { role, isDemo, organization_id } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const canAct = role === "ADMIN" || role === "ENGINEER";
  const isAdmin = role === "ADMIN";
  const orgId = organization_id ?? undefined;

  const serversState = useApi<Server[]>(() => api.get<Server[]>("/api/servers", { organization_id: orgId }), []);
  const alertsState = useApi<Alert[]>(() => api.get<Alert[]>("/api/alerts", { limit: 50, organization_id: orgId }), []);
  const infraState = useApi<InfrastructureRow[]>(() => api.get<InfrastructureRow[]>("/api/analytics/infrastructure", { organization_id: orgId }), []);

  const [detailServer, setDetailServer] = useState<Server | null>(null);
  const [range, setRange] = useState<MetricRangeKey>("6h");
  const [editServer, setEditServer] = useState<Server | null>(null);
  const [form, setForm] = useState<ThresholdForm | null>(null);
  const [saving, setSaving] = useState(false);

  useRefreshBus(() => {
    serversState.reload();
    alertsState.reload();
    infraState.reload();
  });

  // Keep the open detail modal in sync with refreshed server rows.
  useEffect(() => {
    if (!detailServer) return;
    const fresh = (serversState.data ?? []).find((s) => s.id === detailServer.id);
    if (fresh) setDetailServer(fresh);
    else setDetailServer(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [serversState.data]);

  const openEdit = (server: Server) => {
    setEditServer(server);
    setForm({
      cpu_threshold: String(server.cpu_threshold),
      memory_threshold: String(server.memory_threshold),
      disk_threshold: String(server.disk_threshold),
      response_time_threshold_ms: String(server.response_time_threshold_ms),
      criticality: server.criticality,
      health_check_url: server.health_check_url ?? "",
      is_active: server.is_active,
      status_page_enabled: Boolean(server.status_page_enabled),
    });
  };

  const saveThresholds = async () => {
    if (!editServer || !form) return;
    setSaving(true);
    try {
      await api.patch(`/api/servers/${editServer.id}`, {
        cpu_threshold: Number(form.cpu_threshold),
        memory_threshold: Number(form.memory_threshold),
        disk_threshold: Number(form.disk_threshold),
        response_time_threshold_ms: Number(form.response_time_threshold_ms),
        criticality: form.criticality,
        health_check_url: form.health_check_url.trim() ? form.health_check_url.trim() : null,
        is_active: form.is_active,
        status_page_enabled: form.status_page_enabled,
      });
      toast.success(`Thresholds updated for ${editServer.name}`);
      setEditServer(null);
      serversState.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const servers = serversState.data ?? [];
  const uptimeById = new Map((infraState.data ?? []).map((row) => [row.server_id, row.uptime_percent]));
  const openAlerts = (alertsState.data ?? []).filter((a) => a.status === "Open" || a.status === "Escalated");

  const demoMode = isDemo;

  return (
    <div>
      <PageHeader
        title="Monitoring"
        subtitle={
          demoMode
            ? "Demo mode — showing sample infrastructure data"
            : orgId
              ? `${servers.length} server${servers.length === 1 ? "" : "s"} monitored (Organization: ${orgId.substring(0, 8)}...) · ${openAlerts.length} open alert${openAlerts.length === 1 ? "" : "s"}`
              : `${servers.length} server${servers.length === 1 ? "" : "s"} monitored · ${openAlerts.length} open alert${openAlerts.length === 1 ? "" : "s"}`
        }
        actions={
          <button type="button" className="btn-ghost" onClick={() => { serversState.reload(); alertsState.reload(); infraState.reload(); }}>
            Refresh
          </button>
        }
      />

      {demoMode && (
        <div className="alert alert-info mb-4">
          <svg xmlns="http://www.w3.org/2000/svg" className="h-5 w-5 mb-2 text-warning" viewBox="0 0 20 20" fill="currentColor">
            <path d="M10 .5a9.5 9.5 0 1 0 9.5 9.5A9.51 9.51 0 0 0 10 .5ZM9.5 4a.5.5 0 0 1 .5.865l.5 1a.5.5 0 0 1-.13.801l-.75.66a.5.5 0 0 1-.66-.25l.66-.75a.5.5 0 0 1 .25-.13l1 .5a.5.5 0 0 1-.865.5l-1 .5a.5.5 0 1 1-.5-.865l-.75-.66a.5.5 0 0 1-.25-.66l-.66.75a.5.5 0 0 1 .13-.801l.5-1a.5.5 0 0 1 .865-.5Zm.746 6.864L11.34 9.5l-.75-.66a.5.5 0 0 1-.25-.66l.66-.75a.5.5 0 0 1 .13-.801l-.5-1a.5.5 0 1 1 .5-.865l.75.66a.5.5 0 0 1 .25.66l-.66.75a.5.5 0 0 1-.13.801l.5 1Zm-4.5 8.5a.5.5 0 0 1 .5-.865l.5-1a.5.5 0 0 1 .13-.801l-.75-.66a.5.5 0 0 1-.66-.25l.66-.75a.5.5 0 0 1 .25-.13l.5 1a.5.5 0 0 1-.865.5l-.5-1a.5.5 0 1 1-.5-.865l-.75.66a.5.5 0 0 1 .25-.66l.66-.75a.5.5 0 0 1 .13.801l.5 1Z"/>
          </svg>
          <span>This is demo mode — metrics are simulated. Configure SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY for real infrastructure monitoring.</span>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          {serversState.loading ? (
            <SkeletonCards count={4} />
          ) : serversState.error ? (
            <ErrorState error={serversState.error} onRetry={serversState.reload} title="Couldn't load servers" />
          ) : servers.length === 0 ? (
            <EmptyState
              icon={ServerIcon}
              title="No servers registered"
              hint={isAdmin ? "Register your first server to start collecting metrics." : "Ask an administrator to register servers."}
              action={isAdmin ? <button type="button" className="btn" onClick={() => navigate("/admin")}>Add a server</button> : undefined}
            />
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {servers.map((server) => (
                <ServerCard
                  key={server.id}
                  server={server}
                  uptimePercent={uptimeById.get(server.id) ?? null}
                  onOpen={(s) => {
                    setRange("6h");
                    setDetailServer(s);
                  }}
                  onEdit={isAdmin ? openEdit : undefined}
                />
              ))}
            </div>
          )}
        </div>

        <aside aria-label="Alert feed">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="caps">Alert feed</h2>
            <span className="text-[11px] text-muted">{alertsState.data?.length ?? 0} recent</span>
          </div>
          <AlertFeed
            alerts={alertsState.data ?? []}
            loading={alertsState.loading}
            error={alertsState.error}
            onReload={alertsState.reload}
            canAct={canAct}
            limit={20}
          />
        </aside>
      </div>

      {/* ------------------------------------------------- server detail modal */}
      <Modal
        open={detailServer !== null}
        onClose={() => setDetailServer(null)}
        title={detailServer ? `${detailServer.name} — metrics` : "Metrics"}
        width="max-w-4xl"
      >
        {detailServer ? (
          <>
            <div className="mb-4 flex flex-wrap items-center gap-2 text-[12px] text-muted">
              <span className="rounded-full border border-line px-2 py-0.5">{detailServer.hostname}</span>
              <span className="rounded-full border border-line px-2 py-0.5">{detailServer.environment}</span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-2 py-0.5">
                <Activity size={12} /> {detailServer.health_check_url ?? "agent collection"}
              </span>
            </div>
            <MetricTrend server={detailServer} range={range} onRangeChange={setRange} />
          </>
        ) : null}
      </Modal>

      {/* ------------------------------------------------- thresholds modal */}
      <Modal
        open={editServer !== null && form !== null}
        onClose={() => setEditServer(null)}
        title={editServer ? `Thresholds — ${editServer.name}` : "Thresholds"}
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={() => setEditServer(null)} disabled={saving}>
              Cancel
            </button>
            <button type="button" className="btn" onClick={() => void saveThresholds()} disabled={saving}>
              {saving ? "Saving…" : "Save thresholds"}
            </button>
          </>
        }
      >
        {form ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="th-cpu">
                  CPU alert (%)
                </label>
                <input id="th-cpu" type="number" min={1} max={100} className="input" value={form.cpu_threshold} onChange={(e) => setForm({ ...form, cpu_threshold: e.target.value })} />
              </div>
              <div>
                <label className="label" htmlFor="th-mem">
                  Memory alert (%)
                </label>
                <input id="th-mem" type="number" min={1} max={100} className="input" value={form.memory_threshold} onChange={(e) => setForm({ ...form, memory_threshold: e.target.value })} />
              </div>
              <div>
                <label className="label" htmlFor="th-disk">
                  Disk alert (%)
                </label>
                <input id="th-disk" type="number" min={1} max={100} className="input" value={form.disk_threshold} onChange={(e) => setForm({ ...form, disk_threshold: e.target.value })} />
              </div>
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <label className="label" htmlFor="th-criticality">Infrastructure criticality</label>
                <select id="th-criticality" className="input" value={form.criticality} onChange={(e) => setForm({ ...form, criticality: e.target.value as ResourceCriticality })}>
                  {(["LOW", "MEDIUM", "HIGH", "CRITICAL"] as ResourceCriticality[]).map((value) => (
                    <option key={value} value={value}>{value}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="th-resp">
                  Response time alert (ms)
                </label>
                <input id="th-resp" type="number" min={50} max={60000} className="input" value={form.response_time_threshold_ms} onChange={(e) => setForm({ ...form, response_time_threshold_ms: e.target.value })} />
              </div>
              <div>
                <label className="label" htmlFor="th-url">
                  Health check URL
                </label>
                <input id="th-url" type="url" className="input" placeholder="https://…" value={form.health_check_url} onChange={(e) => setForm({ ...form, health_check_url: e.target.value })} />
              </div>
            </div>
            <div className="space-y-2">
              <label className="flex items-center gap-2 text-[13px]">
                <input type="checkbox" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} className="h-4 w-4 accent-[rgb(var(--accent))]" />
                Server is active (collecting metrics)
              </label>
              <label className="flex items-center gap-2 text-[13px]">
                <input
                  type="checkbox"
                  checked={form.status_page_enabled}
                  onChange={(e) => setForm({ ...form, status_page_enabled: e.target.checked })}
                  className="h-4 w-4 accent-[rgb(var(--accent))]"
                />
                Publish this component on the public status page
              </label>
            </div>
            <div className="flex items-center gap-2 rounded-lg border border-line bg-bg px-3 py-2 text-[12px] text-muted">
              <Settings2 size={14} /> Alerts fire when a metric crosses its threshold for consecutive samples.
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
