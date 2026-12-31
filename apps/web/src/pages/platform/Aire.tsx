import { Link } from "react-router-dom";
import {
  Activity,
  BadgeCheck,
  Bot,
  BrainCircuit,
  CheckCircle2,
  Clock,
  Gauge,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Timer,
  TrendingUp,
  XCircle,
  Zap,
} from "lucide-react";
import type { AireAutonomyMode, AireEvent, AireOverview } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { TrendLine, CHART_COLORS } from "../../components/charts/Charts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { timeAgo } from "../../utils/format";
import { Loading, Meter, ScoreRing, StatusPill, TableWrap, Td, Th, humanize, riskTone, useAction } from "./ui";

const AUTONOMY_MODES: Array<{ id: AireAutonomyMode; label: string; description: string }> = [
  { id: "advisory", label: "Advisory", description: "AIRE recommends actions and opens approvals, but nothing runs automatically." },
  { id: "supervised", label: "Supervised", description: "Low-risk self-heals run automatically; anything impactful waits for a human approval." },
  { id: "full", label: "Autonomous", description: "AIRE executes approved playbooks end-to-end within policy guardrails." },
];

const EVENT_KIND_TONE: Record<AireEvent["kind"], "blue" | "indigo" | "amber" | "emerald" | "gray"> = {
  self_heal: "emerald",
  prediction: "indigo",
  escalation: "amber",
  playbook: "blue",
  ticket_triage: "gray",
};

export default function Aire() {
  const overview = useApi<AireOverview>(() => api.get("/api/aire/overview"), []);
  const { busy, run } = useAction();
  const { role } = useAuth();
  const isAdmin = role === "ADMIN";
  const data = overview.data;

  const setMode = async (mode: AireAutonomyMode) => {
    if (mode === data?.autonomy_mode) return;
    if (!window.confirm(`Switch AIRE autonomy to ${mode}? This changes how much runs without human approval.`)) return;
    const ok = await run("autonomy", () => api.patch<{ autonomy_mode: AireAutonomyMode }>("/api/aire/autonomy", { mode }), `AIRE autonomy set to ${mode}`);
    if (ok) overview.reload();
  };

  const act = async (event: AireEvent, action: "approve" | "reject") => {
    if (action === "reject" && !window.confirm(`Reject AIRE's proposal "${event.title}"?`)) return;
    const ok = await run(`ev-${event.id}-${action}`, () => api.post<AireEvent>(`/api/aire/events/${event.id}/${action}`), action === "approve" ? `Approved — "${event.title}"` : `Rejected — "${event.title}"`);
    if (ok) overview.reload();
  };

  const pending = (data?.events ?? []).filter((e) => e.status === "pending_approval");

  return (
    <div>
      <PageHeader
        hero
        title="AIRE — Autonomous IT Reasoning Engine"
        subtitle="Self-healing remediations, predictive alerts, supervised approvals and a learning loop — all auditable, all bounded by your autonomy policy."
        actions={
          <>
            <Link to="/aire/predictions" className="btn-ghost">
              <TrendingUp size={15} /> Predictions
            </Link>
            <Link to="/aire/playbooks" className="btn">
              <Sparkles size={15} /> Playbooks
            </Link>
          </>
        }
      />

      {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}
      {overview.loading && !data ? <Loading label="Loading AIRE…" /> : null}

      {data ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Self-heals today" value={data.self_heals_today} hint="Incidents resolved automatically" icon={Zap} tone="emerald" />
            <StatCard label="Autonomous resolutions" value={data.autonomous_resolutions} hint="No human touch" icon={Bot} tone="indigo" />
            <StatCard label="Pending approvals" value={data.pending_approvals} hint="Waiting on a person" icon={ShieldAlert} tone={data.pending_approvals > 0 ? "amber" : "emerald"} />
            <StatCard label="Avg confidence" value={`${data.avg_confidence}%`} hint="Across AIRE decisions" icon={Gauge} tone="blue" />
            <StatCard label="Hours saved" value={`${data.hours_saved}h`} hint="This month" icon={Timer} tone="emerald" />
            <StatCard label="Automation rate" value={`${data.automation_rate}%`} hint="Resolved without escalation" icon={Activity} tone="amber" />
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(320px,2fr)_3fr]">
            <Card>
              <SectionTitle action={!isAdmin ? <span className="text-[11px] text-muted">Admin only</span> : undefined}>Autonomy mode</SectionTitle>
              <div className="space-y-2">
                {AUTONOMY_MODES.map((mode) => {
                  const active = data.autonomy_mode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      disabled={!isAdmin || busy === "autonomy"}
                      onClick={() => setMode(mode.id)}
                      className={`w-full rounded-xl border p-3 text-left transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                        active ? "border-accent bg-accent/10" : "border-line/70 bg-bg/40 hover:border-accent/50"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[13px] font-semibold">{mode.label}</span>
                        {active ? <Pill label="Active" tone="emerald" /> : null}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-muted">{mode.description}</p>
                    </button>
                  );
                })}
              </div>
              {!isAdmin ? <p className="mt-2 text-[11px] text-muted">Ask an administrator to change the autonomy mode.</p> : null}
            </Card>

            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Last 7 days</span>}>Confidence &amp; resolutions</SectionTitle>
              <TrendLine
                data={data.confidence_series}
                xKey="bucket"
                height={200}
                area
                series={[
                  { key: "confidence", name: "Confidence %", color: CHART_COLORS[0] },
                  { key: "resolutions", name: "Resolutions", color: CHART_COLORS[1] },
                  { key: "autonomous", name: "Autonomous", color: CHART_COLORS[2] },
                ]}
              />
            </Card>
          </div>

          {pending.length > 0 ? (
            <div>
              <SectionTitle action={<span className="text-[11px] text-muted">{pending.length} awaiting decision</span>}>Approval queue</SectionTitle>
              <div className="grid gap-3 lg:grid-cols-2">
                {pending.map((ev) => (
                  <Card key={ev.id} className="flex flex-col gap-2.5 border-amber-500/40">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill label={ev.kind === "self_heal" ? "Self-heal" : humanize(ev.kind)} tone={EVENT_KIND_TONE[ev.kind]} />
                          <Pill label={`${ev.confidence}% confidence`} tone="indigo" />
                        </div>
                        <h3 className="mt-1.5 text-[14px] font-semibold">{ev.title}</h3>
                        <p className="mt-0.5 text-xs leading-relaxed text-muted">{ev.description}</p>
                      </div>
                      <ScoreRing value={ev.confidence} size={54} stroke={5} />
                    </div>
                    <p className="text-[11px] text-muted">
                      Source: {ev.source} · raised {timeAgo(ev.created_at)}
                    </p>
                    <div className="mt-auto flex flex-wrap justify-end gap-2">
                      <button type="button" className="btn-ghost" disabled={busy === `ev-${ev.id}-reject`} onClick={() => act(ev, "reject")}>
                        <XCircle size={14} /> Reject
                      </button>
                      <button type="button" className="btn" disabled={busy === `ev-${ev.id}-approve`} onClick={() => act(ev, "approve")}>
                        <CheckCircle2 size={14} /> {busy === `ev-${ev.id}-approve` ? "Approving…" : "Approve & run"}
                      </button>
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          ) : null}

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <Card className="p-0">
              <div className="flex items-center justify-between gap-2 px-4 pt-4">
                <SectionTitle className="mb-0">AIRE activity</SectionTitle>
                <Link to="/aire/learning" className="mb-3 text-xs font-medium text-accent hover:underline">
                  Learning loop
                </Link>
              </div>
              {data.events.length === 0 ? (
                <EmptyState title="No AIRE activity yet" hint="Run a playbook or a stress simulation to see AIRE in action." icon={BrainCircuit} />
              ) : (
                <TableWrap>
                  <thead>
                    <tr className="border-b border-line/70">
                      <Th>Event</Th>
                      <Th>Kind</Th>
                      <Th>Status</Th>
                      <Th>Confidence</Th>
                      <Th>When</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {data.events.map((ev) => (
                      <tr key={ev.id}>
                        <Td className="max-w-[320px]">
                          <p className="font-medium">{ev.title}</p>
                          <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{ev.description}</p>
                        </Td>
                        <Td>
                          <Pill label={ev.kind === "self_heal" ? "Self-heal" : humanize(ev.kind)} tone={EVENT_KIND_TONE[ev.kind]} />
                        </Td>
                        <Td>
                          <StatusPill label={humanize(ev.status)} tone={ev.status === "auto_resolved" || ev.status === "approved" ? "emerald" : ev.status === "pending_approval" ? "amber" : ev.status === "rejected" ? "red" : "blue"} />
                        </Td>
                        <Td>
                          <div className="flex items-center gap-2">
                            <Meter value={ev.confidence} className="w-16" />
                            <span className="text-[11px] font-semibold">{ev.confidence}%</span>
                          </div>
                        </Td>
                        <Td>
                          <span className="text-[12px] text-muted">{timeAgo(ev.created_at)}</span>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
            </Card>

            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Executed autonomously or after approval</span>}>Recent resolutions</SectionTitle>
              {data.recent_resolutions.length === 0 ? (
                <p className="py-6 text-center text-[13px] text-muted">No resolutions recorded yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.recent_resolutions.map((r) => (
                    <div key={r.id} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <p className="text-[13px] font-semibold">{r.title}</p>
                        <Pill label={`${r.confidence}%`} tone={riskTone(r.confidence >= 90 ? "good" : "medium")} />
                      </div>
                      <p className="mt-1 text-[11px] text-muted">
                        {r.playbook} · resolved in {r.duration_seconds >= 60 ? `${Math.round(r.duration_seconds / 60)}m` : `${r.duration_seconds}s`} · {timeAgo(r.resolved_at)}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : null}
    </div>
  );
}

void Clock;
void BadgeCheck;
