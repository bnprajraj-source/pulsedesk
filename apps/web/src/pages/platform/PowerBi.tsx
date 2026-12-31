import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Bot,
  Download,
  Gauge,
  Layers,
  PieChart,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Ticket,
  TrendingUp,
  Wallet,
} from "lucide-react";
import type { AireOverview, AnalyticsOverview, CommandCenterOverview, CostOverview, EngineerPerformanceRow, TrendPoint } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Tabs } from "../../components/common/Tabs";
import { ErrorState } from "../../components/common/ErrorState";
import { TrendLine, BarBreakdown, CHART_COLORS } from "../../components/charts/Charts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { useToast } from "../../context/ToastContext";
import { downloadCsv, Loading, Meter, money, number, percent } from "./ui";

type TabId = "executive" | "service-desk" | "operations" | "automation";

const TABS: Array<{ id: TabId; label: string; icon: typeof BarChart3 }> = [
  { id: "executive", label: "Executive overview", icon: Gauge },
  { id: "service-desk", label: "Service desk", icon: Ticket },
  { id: "operations", label: "Operations & security", icon: ShieldCheck },
  { id: "automation", label: "Automation & cost", icon: Bot },
];

export default function PowerBi() {
  const toast = useToast();
  const [tab, setTab] = useState<TabId>("executive");
  const overview = useApi<AnalyticsOverview>(() => api.get("/api/analytics/overview"), []);
  const trends = useApi<{ created: TrendPoint[]; resolved: TrendPoint[] }>(() => api.get("/api/analytics/trends"), []);
  const engineers = useApi<EngineerPerformanceRow[]>(() => api.get("/api/analytics/engineers"), []);
  const commandCenter = useApi<CommandCenterOverview>(() => api.get("/api/command-center/overview"), []);
  const aire = useApi<AireOverview>(() => api.get("/api/aire/overview"), []);
  const cost = useApi<CostOverview>(() => api.get("/api/cost/overview"), []);

  const o = overview.data;
  const cc = commandCenter.data;
  const ai = aire.data;
  const co = cost.data;

  const trendData = useMemo(() => {
    const created = trends.data?.created ?? [];
    const resolved = trends.data?.resolved ?? [];
    const resolvedMap = new Map(resolved.map((r) => [r.bucket, r.count]));
    return created.map((c) => ({ bucket: c.bucket, created: c.count, resolved: resolvedMap.get(c.bucket) ?? 0 }));
  }, [trends.data]);

  const reloadAll = () => {
    overview.reload();
    trends.reload();
    engineers.reload();
    commandCenter.reload();
    aire.reload();
    cost.reload();
  };

  const exportCurrent = () => {
    let rows: Array<Record<string, unknown>> = [];
    let filename = "pulsedesk-powerbi.csv";
    if (tab === "executive") {
      filename = "pulsedesk-executive-kpis.csv";
      rows = [
        { metric: "MRI score", value: cc?.mri_score, detail: cc?.mri_label },
        { metric: "Infrastructure score", value: cc?.infrastructure_score },
        { metric: "Device health score", value: cc?.device_health_score },
        { metric: "Security score", value: cc?.security_score },
        { metric: "Compliance score", value: cc?.compliance_score },
        { metric: "Automation rate", value: cc?.automation_rate },
        { metric: "SLA compliance %", value: o?.sla.compliance_percent },
        { metric: "SLA breached tickets", value: o?.sla.breached },
        { metric: "MTTR (hours)", value: o?.incidents.mttr_hours },
        { metric: "Uptime %", value: o?.uptime_percent },
        { metric: "Open alerts", value: o?.alerts.open },
        { metric: "Critical alerts", value: o?.alerts.critical },
        { metric: "Open tickets", value: o?.tickets.open },
      ];
    } else if (tab === "service-desk") {
      filename = "pulsedesk-service-desk.csv";
      rows = (engineers.data ?? []).map((e) => ({
        engineer: e.full_name,
        assigned: e.assigned,
        resolved: e.resolved,
        avg_resolution_hours: e.avg_resolution_hours,
        open_critical: e.open_critical,
      }));
      if (rows.length === 0) rows = trendData.map((t) => ({ date: t.bucket, tickets_created: t.created, tickets_resolved: t.resolved }));
    } else if (tab === "operations") {
      filename = "pulsedesk-operations-security.csv";
      rows = (cc?.health_series ?? []).map((d) => ({ date: d.bucket, health: d.health, security: d.security, compliance: d.compliance }));
      if (rows.length === 0) {
        rows = (cc?.defense_layers ?? []).map((l) => ({ layer: l.layer, name: l.name, score: l.score, status: l.status, signals: l.signals, blocked: l.blocked }));
      }
    } else {
      filename = "pulsedesk-automation-cost.csv";
      rows = (co?.findings ?? []).map((f) => ({
        title: f.title,
        category: f.category,
        resource: f.resource,
        tenant: f.tenant_name,
        current_monthly_cost: f.current_monthly_cost,
        projected_monthly_savings: f.projected_monthly_savings,
        projected_annual_savings: f.projected_annual_savings,
        effort: f.effort,
        risk: f.risk,
        status: f.status,
      }));
      if (rows.length === 0) {
        rows = (ai?.events ?? []).map((e) => ({ title: e.title, kind: e.kind, status: e.status, confidence: e.confidence, autonomy_level: e.autonomy_level }));
      }
    }
    if (rows.length === 0) {
      toast.info("Nothing to export in this dashboard yet");
      return;
    }
    downloadCsv(filename, rows);
    toast.success(`Exported ${rows.length} row${rows.length === 1 ? "" : "s"} to ${filename}`);
  };

  const loading = (overview.loading && !o) || (commandCenter.loading && !cc);
  const firstError = overview.error ?? commandCenter.error;

  return (
    <div>
      <PageHeader
        title="Power BI Analytics"
        subtitle="Board-ready KPI dashboards that pull from the same live data as PulseDesk — ready for Power BI Service, Excel and CSV export."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={reloadAll}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="btn" onClick={exportCurrent}>
              <Download size={15} /> Export this dashboard (CSV)
            </button>
          </>
        }
      />

      <Tabs
        tabs={TABS.map((t) => ({
          id: t.id,
          label: t.label,
          icon: t.icon,
          count: t.id === "service-desk" ? (engineers.data?.length ?? undefined) : t.id === "automation" ? (cost.data?.findings.length ?? undefined) : undefined,
        }))}
        active={tab}
        onChange={(id) => setTab(id as TabId)}
        className="mb-5"
      />

      {firstError ? <ErrorState error={firstError} onRetry={reloadAll} /> : null}
      {loading ? <Loading label="Composing dashboards…" /> : null}

      {tab === "executive" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="MRI score" value={cc?.mri_score ?? "—"} hint={cc?.mri_label ?? "Managed Readiness Index"} icon={Gauge} tone="blue" />
            <StatCard label="SLA compliance" value={o?.sla.compliance_percent !== null && o?.sla.compliance_percent !== undefined ? `${Math.round(o.sla.compliance_percent)}%` : "—"} hint={`${o?.sla.breached ?? 0} breached`} icon={ShieldCheck} tone={(o?.sla.compliance_percent ?? 100) >= 90 ? "emerald" : "amber"} />
            <StatCard label="MTTR" value={o?.incidents.mttr_hours !== null && o?.incidents.mttr_hours !== undefined ? `${o.incidents.mttr_hours}h` : "—"} hint={`${o?.incidents.active ?? 0} active incidents`} icon={Activity} tone="indigo" />
            <StatCard label="Uptime" value={o?.uptime_percent !== null && o?.uptime_percent !== undefined ? `${o.uptime_percent}%` : "—"} hint="Monitored services" icon={TrendingUp} tone="emerald" />
            <StatCard label="Open tickets" value={o?.tickets.open ?? "—"} hint={`${o?.tickets.total ?? 0} total this period`} icon={Ticket} tone="amber" />
            <StatCard label="Automation rate" value={cc ? `${cc.automation_rate}%` : "—"} hint={`${ai?.self_heals_today ?? 0} self-heals today`} icon={Bot} tone="indigo" />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Card className="xl:col-span-2">
              <SectionTitle action={<span className="text-[11px] text-muted">Last 7 days</span>}>Health, security &amp; compliance trend</SectionTitle>
              {cc ? (
                <TrendLine
                  data={cc.health_series}
                  xKey="bucket"
                  height={240}
                  area
                  series={[
                    { key: "health", name: "Device health", color: CHART_COLORS[0] },
                    { key: "security", name: "Security", color: CHART_COLORS[1] },
                    { key: "compliance", name: "Compliance", color: CHART_COLORS[2] },
                  ]}
                />
              ) : (
                <p className="py-10 text-center text-[13px] text-muted">No trend data available.</p>
              )}
            </Card>
            <Card>
              <SectionTitle>Readiness pillars</SectionTitle>
              {cc ? (
                <div className="space-y-3">
                  {[
                    { label: "Infrastructure", value: cc.infrastructure_score },
                    { label: "Device health", value: cc.device_health_score },
                    { label: "Security", value: cc.security_score },
                    { label: "Compliance", value: cc.compliance_score },
                    { label: "Patch compliance", value: cc.stats.patch_compliance },
                    { label: "Automation", value: cc.automation_rate },
                  ].map((item) => (
                    <div key={item.label}>
                      <div className="mb-1 flex items-baseline justify-between text-xs">
                        <span className="font-medium">{item.label}</span>
                        <span className="font-semibold">{item.value}</span>
                      </div>
                      <Meter value={item.value} />
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <Card className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
                  <BarChart3 size={16} />
                </span>
                <h3 className="text-[14px] font-semibold">Power BI connector</h3>
              </div>
              <p className="text-xs leading-relaxed text-muted">Connect Power BI Desktop or Service to the PulseDesk API using the OData/JSON feed or a scheduled CSV refresh. Each dashboard here mirrors a Power BI report page.</p>
              <Link to="/integrations" className="mt-auto text-xs font-medium text-accent hover:underline">
                Open Integrations Marketplace →
              </Link>
            </Card>
            <Card className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
                  <PieChart size={16} />
                </span>
                <h3 className="text-[14px] font-semibold">Board-ready metrics</h3>
              </div>
              <p className="text-xs leading-relaxed text-muted">Every number on this page is computed live from tickets, alerts, incidents, devices and AIRE — no static snapshots, no stale decks.</p>
              <Link to="/benchmarking" className="mt-auto text-xs font-medium text-accent hover:underline">
                Compare with your industry →
              </Link>
            </Card>
            <Card className="flex flex-col gap-2">
              <div className="flex items-center gap-2">
                <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
                  <Sparkles size={16} />
                </span>
                <h3 className="text-[14px] font-semibold">Export anything</h3>
              </div>
              <p className="text-xs leading-relaxed text-muted">Each dashboard tab has its own CSV export. Use the button above to download the active view with one click.</p>
              <button type="button" className="btn-soft mt-auto self-start px-3 py-1.5 text-[12px]" onClick={exportCurrent}>
                <Download size={13} /> Export current view
              </button>
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "service-desk" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            <StatCard label="Total tickets" value={o?.tickets.total ?? "—"} hint={`${o?.tickets.open ?? 0} open`} icon={Ticket} tone="blue" />
            <StatCard label="Resolved" value={o?.tickets.resolved ?? "—"} hint={`${o?.tickets.in_progress ?? 0} in progress`} icon={ShieldCheck} tone="emerald" />
            <StatCard label="SLA compliance" value={o?.sla.compliance_percent !== null && o?.sla.compliance_percent !== undefined ? `${Math.round(o.sla.compliance_percent)}%` : "—"} hint={`${o?.sla.within_sla ?? 0} within SLA`} icon={Gauge} tone={(o?.sla.compliance_percent ?? 100) >= 90 ? "emerald" : "amber"} />
            <StatCard label="SLA breached" value={o?.sla.breached ?? "—"} hint="Past due" icon={Activity} tone={(o?.sla.breached ?? 0) > 0 ? "red" : "emerald"} />
            <StatCard label="Active incidents" value={o?.incidents.active ?? "—"} hint={`MTTR ${o?.incidents.mttr_hours ?? "—"}h`} icon={Layers} tone="indigo" />
          </div>

          <Card>
            <SectionTitle action={<span className="text-[11px] text-muted">Created vs resolved per day</span>}>Ticket flow</SectionTitle>
            {trendData.length > 0 ? (
              <TrendLine
                data={trendData}
                xKey="bucket"
                height={240}
                area
                series={[
                  { key: "created", name: "Created", color: CHART_COLORS[0] },
                  { key: "resolved", name: "Resolved", color: CHART_COLORS[2] },
                ]}
              />
            ) : (
              <p className="py-10 text-center text-[13px] text-muted">No ticket trend data for this period.</p>
            )}
          </Card>

          <div className="grid gap-4 xl:grid-cols-2">
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Assigned in period</span>}>Engineer performance</SectionTitle>
              {(engineers.data ?? []).length === 0 ? (
                <p className="py-8 text-center text-[13px] text-muted">No engineer activity in this period.</p>
              ) : (
                <div className="space-y-2.5">
                  {(engineers.data ?? []).map((e) => (
                    <div key={e.engineer_id} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-[13px] font-semibold">{e.full_name}</p>
                        <div className="flex flex-wrap gap-1.5">
                          <Pill label={`${e.assigned} assigned`} tone="blue" />
                          <Pill label={`${e.resolved} resolved`} tone="emerald" />
                          {e.open_critical > 0 ? <Pill label={`${e.open_critical} critical open`} tone="red" /> : null}
                        </div>
                      </div>
                      <div className="mt-2 flex items-center gap-2">
                        <Meter value={e.assigned ? (e.resolved / e.assigned) * 100 : 0} className="flex-1" />
                        <span className="text-[11px] text-muted">
                          {e.assigned ? Math.round((e.resolved / e.assigned) * 100) : 0}% resolved
                          {e.avg_resolution_hours !== null ? ` · avg ${e.avg_resolution_hours}h` : ""}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Daily created / resolved</span>}>Ticket volume by day</SectionTitle>
              {trendData.length > 0 ? (
                <BarBreakdown data={trendData} xKey="bucket" yKey="created" name="Tickets created" height={240} />
              ) : (
                <p className="py-10 text-center text-[13px] text-muted">No data.</p>
              )}
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "operations" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Infrastructure" value={cc?.infrastructure_score ?? "—"} hint="Composite score" icon={Activity} tone="blue" />
            <StatCard label="Device health" value={cc?.device_health_score ?? "—"} hint={`${cc?.stats.devices_online ?? 0}/${cc?.stats.devices ?? 0} online`} icon={Gauge} tone="emerald" />
            <StatCard label="Security posture" value={cc?.security_score ?? "—"} hint={`${cc?.stats.critical_alerts ?? 0} critical alerts`} icon={ShieldCheck} tone={(cc?.security_score ?? 0) >= 80 ? "emerald" : "amber"} />
            <StatCard label="Compliance" value={cc?.compliance_score ?? "—"} hint="Weighted control score" icon={Layers} tone="indigo" />
            <StatCard label="Open incidents" value={cc?.stats.open_incidents ?? "—"} hint="Major incident desk" icon={Activity} tone={(cc?.stats.open_incidents ?? 0) > 0 ? "amber" : "emerald"} />
            <StatCard label="Patch compliance" value={cc ? `${cc.stats.patch_compliance}%` : "—"} hint={`${cc?.stats.devices_at_risk ?? 0} devices at risk`} icon={ShieldCheck} tone="blue" />
          </div>

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Last 7 days</span>}>Operational trend</SectionTitle>
              {cc ? (
                <TrendLine
                  data={cc.health_series}
                  xKey="bucket"
                  height={260}
                  area
                  series={[
                    { key: "health", name: "Device health", color: CHART_COLORS[0] },
                    { key: "security", name: "Security", color: CHART_COLORS[1] },
                    { key: "compliance", name: "Compliance", color: CHART_COLORS[2] },
                  ]}
                />
              ) : null}
            </Card>
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Mythos 8-layer defense</span>}>Defense layer scores</SectionTitle>
              {cc ? (
                <div className="space-y-2.5">
                  {cc.defense_layers.map((layer) => (
                    <div key={layer.id} className="flex items-center gap-3">
                      <span className="w-6 shrink-0 text-center font-display text-[11px] font-bold text-muted">{layer.layer}</span>
                      <div className="min-w-0 flex-1">
                        <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                          <span className="truncate font-medium">{layer.name}</span>
                          <span className="shrink-0 font-semibold">{layer.score}</span>
                        </div>
                        <Meter value={layer.score} />
                      </div>
                      <Pill label={layer.status === "operational" ? "OK" : layer.status === "degraded" ? "Degraded" : "At risk"} tone={layer.status === "operational" ? "emerald" : layer.status === "degraded" ? "amber" : "red"} />
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <SectionTitle action={<Link to="/security" className="text-xs font-medium text-accent hover:underline">Security Ops →</Link>}>Top priorities</SectionTitle>
              {(cc?.priorities ?? []).length === 0 ? (
                <p className="py-6 text-center text-[13px] text-muted">No open priorities.</p>
              ) : (
                <div className="space-y-2">
                  {(cc?.priorities ?? []).map((p) => (
                    <div key={p.id} className="flex items-start gap-2.5 rounded-xl border border-line/70 bg-bg/40 p-2.5">
                      <Pill label={p.severity} tone={p.severity === "Critical" || p.severity === "High" ? "red" : p.severity === "Medium" ? "amber" : "gray"} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium">{p.title}</p>
                        <p className="text-[11px] text-muted">{p.module} · {p.reason}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card>
              <SectionTitle action={<Link to="/devices" className="text-xs font-medium text-accent hover:underline">Devices →</Link>}>Fleet snapshot</SectionTitle>
              {cc ? (
                <div className="grid grid-cols-2 gap-2.5">
                  {[
                    ["Devices", cc.stats.devices],
                    ["Online", cc.stats.devices_online],
                    ["At risk", cc.stats.devices_at_risk],
                    ["Active alerts", cc.stats.active_alerts],
                    ["Critical alerts", cc.stats.critical_alerts],
                    ["Pending approvals", cc.stats.pending_approvals],
                  ].map(([label, value]) => (
                    <div key={String(label)} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                      <p className="text-lg font-bold">{value}</p>
                      <p className="text-[11px] text-muted">{label}</p>
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "automation" ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Self-heals today" value={ai?.self_heals_today ?? "—"} hint="Resolved by AIRE" icon={Bot} tone="emerald" />
            <StatCard label="Autonomous resolutions" value={ai?.autonomous_resolutions ?? "—"} hint="No human touch" icon={Sparkles} tone="indigo" />
            <StatCard label="Hours saved" value={ai ? `${ai.hours_saved}h` : "—"} hint="This month" icon={TrendingUp} tone="blue" />
            <StatCard label="Automation rate" value={ai ? `${ai.automation_rate}%` : "—"} hint="Without escalation" icon={Gauge} tone="amber" />
            <StatCard label="Identified savings" value={co ? `${money(co.stats.total_identified_savings)}/mo` : "—"} hint={`${co?.stats.open_findings ?? 0} open findings`} icon={Wallet} tone="emerald" />
            <StatCard label="Realized savings" value={co ? `${money(co.stats.applied_savings)}/mo` : "—"} hint={`${money(co?.stats.total_annual_savings ?? 0)}/yr potential`} icon={BarChart3} tone="blue" />
          </div>

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Last 6 months</span>}>Spend vs savings</SectionTitle>
              {co ? (
                <TrendLine
                  data={co.trend}
                  xKey="bucket"
                  height={240}
                  area
                  series={[
                    { key: "spend", name: "Spend", color: CHART_COLORS[0] },
                    { key: "savings", name: "Savings", color: CHART_COLORS[2] },
                  ]}
                />
              ) : null}
            </Card>
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Share of monthly spend</span>}>Cost breakdown</SectionTitle>
              {co ? (
                <div className="space-y-3">
                  {co.spend_breakdown.map((b) => (
                    <div key={b.category}>
                      <div className="mb-1 flex items-baseline justify-between text-xs">
                        <span className="font-medium">{b.category}</span>
                        <span className="text-muted">
                          {money(b.spend)} · save {money(b.potential_savings)}
                        </span>
                      </div>
                      <Meter value={(b.spend / Math.max(1, co.stats.total_monthly_spend)) * 100} />
                    </div>
                  ))}
                </div>
              ) : null}
            </Card>
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <Card>
              <SectionTitle action={<Link to="/cost" className="text-xs font-medium text-accent hover:underline">Cost Optimization →</Link>}>Top cost opportunities</SectionTitle>
              {(co?.findings ?? []).length === 0 ? (
                <p className="py-6 text-center text-[13px] text-muted">No cost findings yet.</p>
              ) : (
                <div className="space-y-2">
                  {(co?.findings ?? [])
                    .filter((f) => f.status === "open" || f.status === "in_progress")
                    .slice(0, 5)
                    .map((f) => (
                      <div key={f.id} className="flex items-start justify-between gap-3 rounded-xl border border-line/70 bg-bg/40 p-2.5">
                        <div className="min-w-0">
                          <p className="text-[13px] font-medium">{f.title}</p>
                          <p className="text-[11px] text-muted">
                            {f.category} · {f.resource} · effort {f.effort}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="text-[13px] font-semibold text-emerald-500">{money(f.projected_monthly_savings)}/mo</p>
                          <p className="text-[11px] text-muted">{percent((f.projected_monthly_savings / Math.max(1, f.current_monthly_cost)) * 100)} of cost</p>
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </Card>
            <Card>
              <SectionTitle action={<Link to="/aire" className="text-xs font-medium text-accent hover:underline">AIRE →</Link>}>Recent autonomous resolutions</SectionTitle>
              {(ai?.recent_resolutions ?? []).length === 0 ? (
                <p className="py-6 text-center text-[13px] text-muted">No recent resolutions.</p>
              ) : (
                <div className="space-y-2">
                  {(ai?.recent_resolutions ?? []).slice(0, 5).map((r) => (
                    <div key={r.id} className="flex items-start justify-between gap-3 rounded-xl border border-line/70 bg-bg/40 p-2.5">
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium">{r.title}</p>
                        <p className="text-[11px] text-muted">
                          {r.playbook} · {r.duration_seconds}s
                        </p>
                      </div>
                      <Pill label={`${r.confidence}%`} tone="emerald" />
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
          <p className="text-[11px] text-muted">
            Snapshot generated {new Date().toLocaleString()} · {number(ai?.hours_saved ?? 0)} hours saved by automation · {number(o?.tickets.total ?? 0)} tickets in the analytics window.
          </p>
        </div>
      ) : null}
    </div>
  );
}
