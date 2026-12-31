import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Bot,
  BrainCircuit,
  CircleDot,
  Crosshair,
  Gauge,
  ListChecks,
  Plug,
  RefreshCw,
  ShieldCheck,
  Siren,
  Sparkles,
  Target,
  Ticket,
  Timer,
  Zap,
} from "lucide-react";
import type {
  CommandCenterOverview,
  ConnectorStatus,
  RiskLevel,
  SetupGuideStep,
  SimulationResult,
} from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Tabs } from "../../components/common/Tabs";
import { EmptyState } from "../../components/common/EmptyState";
import { ErrorState } from "../../components/common/ErrorState";
import { TrendLine, CHART_COLORS } from "../../components/charts/Charts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { formatDateTime, timeAgo } from "../../utils/format";
import { Loading, Meter, ScoreRing, StatusPill, riskTone, useAction } from "./ui";

type TabId = "overview" | "attack" | "stress" | "setup" | "connectors";

const TABS: Array<{ id: TabId; label: string; icon: typeof Gauge }> = [
  { id: "overview", label: "Overview", icon: Gauge },
  { id: "attack", label: "Attack Simulator", icon: Crosshair },
  { id: "stress", label: "Stress Test", icon: Activity },
  { id: "setup", label: "Setup Guide", icon: ListChecks },
  { id: "connectors", label: "Connectors", icon: Plug },
];

const LAYER_STATUS_LABEL: Record<string, string> = {
  operational: "Operational",
  degraded: "Degraded",
  at_risk: "At risk",
};

export default function CommandCenter() {
  const [tab, setTab] = useState<TabId>("overview");
  const overview = useApi<CommandCenterOverview>(() => api.get("/api/command-center/overview"), []);
  const setup = useApi<SetupGuideStep[]>(() => api.get("/api/command-center/setup-guide"), []);
  const connectors = useApi<ConnectorStatus[]>(() => api.get("/api/command-center/connectors"), []);
  const { busy, run } = useAction();

  const [attackId, setAttackId] = useState("ransomware");
  const [attackResult, setAttackResult] = useState<SimulationResult | null>(null);
  const [stressId, setStressId] = useState("cpu-surge");
  const [stressResult, setStressResult] = useState<SimulationResult | null>(null);

  const data = overview.data;
  const setupSteps = setup.data ?? [];
  const setupDone = useMemo(() => setupSteps.filter((s) => s.done).length, [setupSteps]);

  const refreshAll = () => {
    overview.reload();
    setup.reload();
    connectors.reload();
  };

  const runAttack = async () => {
    const result = await run(
      "attack",
      () => api.post<SimulationResult>("/api/command-center/simulate/attack", { simulation_id: attackId }),
      (res) => `${res.name} completed — ${res.timeline.filter((t) => t.status === "blocked" || t.status === "mitigated").length} defenses engaged`,
    );
    if (result) {
      setAttackResult(result);
      overview.reload();
    }
  };

  const runStress = async () => {
    const result = await run(
      "stress",
      () => api.post<SimulationResult>("/api/command-center/simulate/stress", { simulation_id: stressId }),
      (res) => `${res.name} completed — prediction raised for review`,
    );
    if (result) {
      setStressResult(result);
      overview.reload();
    }
  };

  const toggleStep = async (step: SetupGuideStep) => {
    const ok = await run(
      `step-${step.id}`,
      () => api.post(`/api/command-center/setup-guide/${step.id}/complete`, { done: !step.done }),
      step.done ? `Marked "${step.title}" as not done` : `Completed "${step.title}"`,
    );
    if (ok) setup.reload();
  };

  return (
    <div>
      <PageHeader
        hero
        title="Command Center"
        subtitle="One AI-native view of infrastructure, security, compliance and automation — with Mythos 8-layer defense and built-in attack and stress simulation."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={refreshAll}>
              <RefreshCw size={15} /> Refresh
            </button>
            <Link to="/copilot" className="btn">
              <Bot size={15} /> Ask Copilot
            </Link>
          </>
        }
      />

      <Tabs
        tabs={TABS.map((t) => ({
          id: t.id,
          label: t.label,
          icon: t.icon,
          count: t.id === "setup" ? (setupSteps.length ? setupSteps.length : undefined) : t.id === "connectors" ? (connectors.data?.length ?? undefined) : undefined,
        }))}
        active={tab}
        onChange={(id) => setTab(id as TabId)}
        className="mb-5"
      />

      {overview.loading && !data ? <Loading label="Building your command center…" /> : null}
      {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}

      {tab === "overview" && data ? (
        <div className="space-y-5">
          <div className="grid gap-4 lg:grid-cols-[minmax(320px,1fr)_2fr]">
            <Card className="flex flex-col items-center justify-center gap-4 py-6">
              <div className="flex items-center gap-2 caps">
                <BrainCircuit size={14} className="text-accent" /> MRI · Managed Readiness Index
              </div>
              <ScoreRing value={data.mri_score} size={172} stroke={13} sublabel={data.mri_label} />
              <p className="max-w-xs text-center text-xs leading-relaxed text-muted">
                Composite of infrastructure, device health, security posture and compliance readiness for{" "}
                <span className="font-medium text-ink">{data.organization_name}</span>.
              </p>
              <div className="grid w-full grid-cols-2 gap-x-5 gap-y-3 px-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3">
                {[
                  { label: "Infrastructure", value: data.infrastructure_score },
                  { label: "Device health", value: data.device_health_score },
                  { label: "Security", value: data.security_score },
                  { label: "Compliance", value: data.compliance_score },
                  { label: "Automation", value: data.automation_rate },
                  { label: "Patch compliance", value: data.stats.patch_compliance },
                ].map((item) => (
                  <div key={item.label}>
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-[11px] text-muted">{item.label}</span>
                      <span className="text-[12px] font-semibold">{item.value}</span>
                    </div>
                    <Meter value={item.value} className="mt-1" />
                  </div>
                ))}
              </div>
            </Card>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatCard label="Devices online" value={`${data.stats.devices_online}/${data.stats.devices}`} hint={`${data.stats.devices_at_risk} at risk`} icon={ShieldCheck} tone="blue" />
              <StatCard label="Active alerts" value={data.stats.active_alerts} hint={`${data.stats.critical_alerts} critical`} icon={AlertTriangle} tone={data.stats.critical_alerts > 0 ? "red" : "amber"} />
              <StatCard label="Open tickets" value={data.stats.open_tickets} hint={`${data.stats.sla_breached} past SLA`} icon={Ticket} tone={data.stats.sla_breached > 0 ? "red" : "indigo"} />
              <StatCard label="Open incidents" value={data.stats.open_incidents} hint="Major incident desk" icon={Siren} tone={data.stats.open_incidents > 0 ? "amber" : "emerald"} />
              <StatCard label="Self-heals today" value={data.stats.self_heals_today} hint={`${data.automation_rate}% automation rate`} icon={Zap} tone="emerald" />
              <StatCard label="Pending approvals" value={data.stats.pending_approvals} hint="AIRE human-in-the-loop" icon={BadgeCheck} tone={data.stats.pending_approvals > 0 ? "amber" : "emerald"} />
              <StatCard label="Active predictions" value={data.stats.active_predictions} hint="AIRE predictive alerts" icon={Sparkles} tone="indigo" />
              <StatCard label="Integrations" value={data.stats.connected_integrations} hint="Connected tools" icon={Plug} tone="default" />
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <Card>
              <SectionTitle>Health trend · last 7 days</SectionTitle>
              <TrendLine
                data={data.health_series}
                xKey="bucket"
                height={230}
                area
                series={[
                  { key: "health", name: "Device health", color: CHART_COLORS[0] },
                  { key: "security", name: "Security posture", color: CHART_COLORS[1] },
                  { key: "compliance", name: "Compliance", color: CHART_COLORS[2] },
                ]}
              />
            </Card>
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Ranked by severity</span>}>Today's priorities</SectionTitle>
              {data.priorities.length === 0 ? (
                <EmptyState title="Nothing urgent" hint="All priorities are under control. Run a simulation to test your defenses." icon={BadgeCheck} />
              ) : (
                <div className="space-y-2.5">
                  {data.priorities.map((p) => (
                    <div key={p.id} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <StatusPill label={p.severity} tone={riskTone(p.severity)} />
                        <span className="text-[11px] font-medium uppercase tracking-wide text-muted">{p.module}</span>
                      </div>
                      <p className="mt-1.5 text-[13px] font-semibold">{p.title}</p>
                      <p className="mt-0.5 text-xs leading-relaxed text-muted">{p.reason}</p>
                      <Link to={p.link} className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                        {p.action_label} <ArrowRight size={12} />
                      </Link>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>

          <div>
            <SectionTitle action={<span className="text-[11px] text-muted">8 layers · always on</span>}>Mythos 8-layer defense</SectionTitle>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {data.defense_layers.map((layer) => (
                <Card key={layer.id} hoverLift className="flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-[10px] font-semibold uppercase tracking-wider text-muted">Layer {layer.layer}</p>
                      <h3 className="mt-0.5 text-[14px] font-semibold">{layer.name}</h3>
                    </div>
                    <Pill label={LAYER_STATUS_LABEL[layer.status] ?? layer.status} tone={riskTone(layer.status)} />
                  </div>
                  <p className="text-xs leading-relaxed text-muted">{layer.description}</p>
                  <div className="mt-auto space-y-1.5">
                    <div className="flex items-baseline justify-between text-xs">
                      <span className="text-muted">Layer score</span>
                      <span className="font-semibold">{layer.score}/100</span>
                    </div>
                    <Meter value={layer.score} />
                    <div className="flex items-center justify-between text-[11px] text-muted">
                      <span>{layer.signals} signals</span>
                      <span>{layer.blocked} blocked</span>
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <SectionTitle action={<Link to="/monitoring" className="text-xs font-medium text-accent hover:underline">Open monitoring</Link>}>Active alerts</SectionTitle>
              {data.alerts.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-muted">No active alerts — all monitored services are healthy.</p>
              ) : (
                <div className="divide-y divide-line/60">
                  {data.alerts.map((a) => (
                    <div key={a.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                      <Pill label={a.severity} tone={riskTone(a.severity)} />
                      <div className="min-w-0 flex-1">
                        <p className="text-[13px] font-medium leading-snug">{a.title}</p>
                        <p className="mt-0.5 text-[11px] text-muted">
                          {a.source} · {a.status} · {timeAgo(a.at)}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </Card>
            <Card>
              <SectionTitle action={<Link to="/tickets" className="text-xs font-medium text-accent hover:underline">Open tickets</Link>}>Ticket queue</SectionTitle>
              {data.ticket_queue.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-muted">The queue is empty. Nice work.</p>
              ) : (
                <div className="divide-y divide-line/60">
                  {data.ticket_queue.map((t) => (
                    <Link key={t.id} to={`/tickets/${t.id}`} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0 hover:opacity-80">
                      <span className="w-14 shrink-0 text-xs font-semibold text-muted">#{t.number}</span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{t.title}</span>
                      <Pill label={t.priority} tone={riskTone(t.priority)} />
                      {t.overdue ? <Pill label="Overdue" tone="red" /> : null}
                    </Link>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "attack" && data ? (
        <div className="grid gap-4 xl:grid-cols-[2fr_3fr]">
          <Card>
            <SectionTitle>Choose an attack scenario</SectionTitle>
            <p className="mb-3 text-xs leading-relaxed text-muted">
              Runs a controlled, synthetic attack against a canary host to verify how the 8 Mythos layers detect, block and contain it. Production systems are never touched.
            </p>
            <div className="space-y-2">
              {data.simulations.attack.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setAttackId(s.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    attackId === s.id ? "border-accent bg-accent/10" : "border-line/70 bg-bg/40 hover:border-accent/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold">{s.name}</span>
                    <Pill label={s.severity} tone={riskTone(s.severity)} />
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{s.description}</p>
                  <p className="mt-1.5 text-[11px] font-medium text-muted">MITRE ATT&amp;CK · {s.mitre}</p>
                </button>
              ))}
            </div>
            <button type="button" className="btn mt-4 w-full" disabled={busy === "attack"} onClick={runAttack}>
              <Target size={15} /> {busy === "attack" ? "Running simulation…" : "Run attack simulation"}
            </button>
          </Card>
          <div>
            {attackResult ? (
              <SimulationResultView result={attackResult} linkTo={attackResult.created_event_id ? "/security" : undefined} linkLabel="Review the generated security event" />
            ) : (
              <Card className="flex h-full flex-col items-center justify-center gap-3 py-14 text-center">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accent">
                  <Crosshair size={22} />
                </span>
                <h3 className="text-[15px] font-semibold">No simulation yet</h3>
                <p className="max-w-sm text-[13px] leading-relaxed text-muted">
                  Pick a scenario and run it. You'll see the defense timeline, mean time to detect and contain, and a linked security event you can investigate in Security Ops.
                </p>
              </Card>
            )}
          </div>
        </div>
      ) : null}

      {tab === "stress" && data ? (
        <div className="grid gap-4 xl:grid-cols-[2fr_3fr]">
          <Card>
            <SectionTitle>Choose a stress profile</SectionTitle>
            <p className="mb-3 text-xs leading-relaxed text-muted">
              Drives synthetic resource pressure on canary workloads to verify alerting, AIRE predictive models and playbook proposals ahead of real incidents.
            </p>
            <div className="space-y-2">
              {data.simulations.stress.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setStressId(s.id)}
                  className={`w-full rounded-xl border p-3 text-left transition-colors ${
                    stressId === s.id ? "border-accent bg-accent/10" : "border-line/70 bg-bg/40 hover:border-accent/50"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold">{s.name}</span>
                    <Pill label={s.intensity} tone="amber" />
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{s.description}</p>
                </button>
              ))}
            </div>
            <button type="button" className="btn mt-4 w-full" disabled={busy === "stress"} onClick={runStress}>
              <Activity size={15} /> {busy === "stress" ? "Running stress test…" : "Run stress test"}
            </button>
          </Card>
          <div>
            {stressResult ? (
              <SimulationResultView result={stressResult} linkTo={stressResult.created_prediction_id ? "/aire/predictions" : undefined} linkLabel="Open the generated prediction" />
            ) : (
              <Card className="flex h-full flex-col items-center justify-center gap-3 py-14 text-center">
                <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accent">
                  <Activity size={22} />
                </span>
                <h3 className="text-[15px] font-semibold">No stress test yet</h3>
                <p className="max-w-sm text-[13px] leading-relaxed text-muted">
                  Run a profile to watch alerts fire and AIRE raise a predictive alert with a recommended playbook before the threshold is breached.
                </p>
              </Card>
            )}
          </div>
        </div>
      ) : null}

      {tab === "setup" ? (
        <div className="space-y-4">
          {setup.error ? <ErrorState error={setup.error} onRetry={setup.reload} compact /> : null}
          <Card>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-[15px] font-semibold">Workspace setup progress</h2>
                <p className="mt-0.5 text-xs text-muted">
                  {setupDone} of {setupSteps.length} steps complete · finish these to unlock the full platform.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <div className="h-2 w-40 overflow-hidden rounded-full bg-muted/15">
                  <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${setupSteps.length ? (setupDone / setupSteps.length) * 100 : 0}%` }} />
                </div>
                <span className="text-sm font-semibold">{setupSteps.length ? Math.round((setupDone / setupSteps.length) * 100) : 0}%</span>
              </div>
            </div>
          </Card>
          <div className="grid gap-3 md:grid-cols-2">
            {setupSteps.map((step) => (
              <Card key={step.id} className={`flex items-start gap-3 ${step.done ? "border-emerald-500/40" : ""}`}>
                <button
                  type="button"
                  aria-label={step.done ? `Mark ${step.title} as not done` : `Mark ${step.title} as done`}
                  disabled={busy === `step-${step.id}`}
                  onClick={() => toggleStep(step)}
                  className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition-colors ${
                    step.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-line hover:border-accent"
                  }`}
                >
                  {step.done ? <BadgeCheck size={14} /> : null}
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className={`text-[13px] font-semibold ${step.done ? "line-through opacity-70" : ""}`}>{step.title}</h3>
                    <Pill label={step.category} tone="blue" />
                    <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                      <Timer size={11} /> {step.estimated_minutes} min
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-muted">{step.description}</p>
                  <Link to={step.link} className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
                    Open module <ArrowRight size={12} />
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : null}

      {tab === "connectors" ? (
        <div>
          {connectors.error ? <ErrorState error={connectors.error} onRetry={connectors.reload} compact /> : null}
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {(connectors.data ?? []).map((c) => (
              <Card key={c.id} className="flex flex-col gap-2">
                <div className="flex items-start justify-between gap-2">
                  <h3 className="text-[14px] font-semibold">{c.name}</h3>
                  <Pill
                    label={c.status === "connected" ? "Connected" : c.status === "attention" ? "Needs attention" : "Available"}
                    tone={c.status === "connected" ? "emerald" : c.status === "attention" ? "red" : "gray"}
                  />
                </div>
                <p className="text-[11px] font-medium uppercase tracking-wide text-muted">{c.category}</p>
                <p className="text-xs leading-relaxed text-muted">{c.description}</p>
                <div className="mt-auto flex items-center justify-between pt-2 text-[11px] text-muted">
                  <span>{c.last_sync_at ? `Synced ${timeAgo(c.last_sync_at)}` : "Not synced yet"}</span>
                  <Link to="/integrations" className="font-medium text-accent hover:underline">
                    Manage
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function SimulationResultView({ result, linkTo, linkLabel }: { result: SimulationResult; linkTo?: string; linkLabel?: string }) {
  const metricKeys = Object.keys(result.metrics);
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="caps">Simulation result</p>
          <h2 className="mt-1 font-display text-lg font-bold">{result.name}</h2>
        </div>
        <Pill label={`${result.kind === "attack" ? "Attack" : "Stress"} · completed`} tone="emerald" />
      </div>
      <p className="text-[13px] leading-relaxed text-muted">{result.summary}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {metricKeys.map((key) => (
          <div key={key} className="rounded-xl border border-line/70 bg-bg/40 p-2.5">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">{key}</p>
            <p className="mt-1 text-[13px] font-semibold leading-snug">{String(result.metrics[key])}</p>
          </div>
        ))}
      </div>
      <div>
        <SectionTitle>Defense timeline</SectionTitle>
        <ol className="relative space-y-3 border-l border-line/70 pl-4">
          {result.timeline.map((item, index) => (
            <li key={index} className="relative">
              <span
                className="absolute -left-[22px] top-1 h-2.5 w-2.5 rounded-full ring-4 ring-surface"
                style={{ backgroundColor: item.status === "blocked" ? "#34d399" : item.status === "detected" ? "#fbbf24" : item.status === "mitigated" ? "#60a5fa" : "#94a3b8" }}
              />
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[13px] font-semibold">{item.label}</span>
                <Pill label={item.status} tone={item.status === "blocked" ? "emerald" : item.status === "detected" ? "amber" : "blue"} />
                <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                  <CircleDot size={10} /> +{item.at_offset_seconds}s
                </span>
              </div>
              <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.detail}</p>
            </li>
          ))}
        </ol>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3 text-[11px] text-muted">
        <span>Completed {formatDateTime(result.created_at)}</span>
        {linkTo && linkLabel ? (
          <Link to={linkTo} className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
            {linkLabel} <ArrowRight size={12} />
          </Link>
        ) : null}
      </div>
    </Card>
  );
}

export type { RiskLevel };
