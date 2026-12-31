import { useState } from "react";
import { Link } from "react-router-dom";
import { Activity, AlertTriangle, BellRing, CheckCircle2, Clock, Play, RefreshCw, Sparkles, TrendingUp, XCircle } from "lucide-react";
import type { Prediction } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { Card } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { formatDateTime, timeAgo } from "../../utils/format";
import { Loading, Meter, StatusPill, humanize, riskTone, useAction } from "./ui";

const STATUS_OPTIONS = ["all", "active", "acknowledged", "resolved", "dismissed"];
const TARGET_OPTIONS = ["all", "server", "device", "service", "tenant"];

export default function AirePredictions() {
  const [status, setStatus] = useState("all");
  const [targetType, setTargetType] = useState("all");
  const predictions = useApi<Prediction[]>(() => api.get("/api/aire/predictions", { status, target_type: targetType }), [status, targetType]);
  const { busy, run } = useAction();
  const list = predictions.data ?? [];

  const act = async (pred: Prediction, action: string, label: string, confirm?: string) => {
    if (confirm && !window.confirm(confirm)) return;
    const ok = await run(
      `pred-${pred.id}-${action}`,
      () => api.post<Prediction>(`/api/aire/predictions/${pred.id}/action`, { action }),
      `${label} — ${pred.target_name}`,
    );
    if (ok) predictions.reload();
  };

  const active = list.filter((p) => p.status === "active");
  const highRisk = list.filter((p) => p.risk_score >= 70 && (p.status === "active" || p.status === "acknowledged"));

  return (
    <div>
      <PageHeader
        title="Predictive Alerts"
        subtitle="PulseReason forecasts failures before thresholds breach — with confidence, contributing factors, a recommended playbook and enough lead time to act."
        actions={
          <>
            <Link to="/aire/playbooks" className="btn-ghost">
              <Sparkles size={15} /> Playbooks
            </Link>
            <button type="button" className="btn" onClick={predictions.reload}>
              <RefreshCw size={15} /> Refresh
            </button>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="flex items-center gap-3 py-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent/10 text-accent">
            <TrendingUp size={17} />
          </span>
          <div>
            <p className="text-[11px] text-muted">Forecasts in view</p>
            <p className="text-lg font-bold leading-none">{list.length}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 py-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/10 text-amber-500">
            <BellRing size={17} />
          </span>
          <div>
            <p className="text-[11px] text-muted">Active warnings</p>
            <p className="text-lg font-bold leading-none">{active.length}</p>
          </div>
        </Card>
        <Card className="flex items-center gap-3 py-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-red-500/10 text-red-500">
            <AlertTriangle size={17} />
          </span>
          <div>
            <p className="text-[11px] text-muted">High risk (≥70) still open</p>
            <p className="text-lg font-bold leading-none">{highRisk.length}</p>
          </div>
        </Card>
      </div>

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            {STATUS_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o === "all" ? "All statuses" : humanize(o)}
              </option>
            ))}
          </select>
          <select className="input w-auto" value={targetType} onChange={(e) => setTargetType(e.target.value)} aria-label="Filter by target type">
            {TARGET_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o === "all" ? "All targets" : humanize(o)}
              </option>
            ))}
          </select>
          <span className="text-[11px] text-muted">
            {list.length} prediction{list.length === 1 ? "" : "s"}
          </span>
        </div>
      </Card>

      {predictions.error ? <ErrorState error={predictions.error} onRetry={predictions.reload} /> : null}
      {predictions.loading && !predictions.data ? <Loading label="Scoring predictive models…" /> : null}

      {predictions.data && list.length === 0 ? (
        <Card>
          <EmptyState title="No predictions match these filters" hint="Try another status or target type — or run a stress test from the Command Center to generate a forecast." icon={TrendingUp} />
        </Card>
      ) : null}

      {list.length > 0 ? (
        <div className="grid gap-4 lg:grid-cols-2">
          {list.map((pred) => {
            const open = pred.status === "active" || pred.status === "acknowledged";
            return (
              <Card key={pred.id} className={`flex flex-col gap-3 ${pred.risk_score >= 70 && open ? "border-red-500/40" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill label={pred.status} tone={pred.status === "active" ? "red" : pred.status === "acknowledged" ? "amber" : pred.status === "resolved" ? "emerald" : "gray"} />
                      <Pill label={`${humanize(pred.target_type)} · ${pred.target_name}`} tone="blue" />
                    </div>
                    <h3 className="mt-1.5 text-[14px] font-semibold leading-snug">{pred.title}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">{pred.description}</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="font-display text-2xl font-bold leading-none" style={{ color: pred.risk_score >= 70 ? "#f87171" : pred.risk_score >= 45 ? "#fbbf24" : "#34d399" }}>
                      {pred.risk_score}
                    </p>
                    <p className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-muted">Risk score</p>
                  </div>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="rounded-xl border border-line/70 bg-bg/40 p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Current</p>
                    <p className="mt-0.5 text-[13px] font-semibold">{pred.current_value}</p>
                  </div>
                  <div className="rounded-xl border border-line/70 bg-bg/40 p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Threshold</p>
                    <p className="mt-0.5 text-[13px] font-semibold">{pred.threshold}</p>
                  </div>
                  <div className="rounded-xl border border-line/70 bg-bg/40 p-2.5">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Metric</p>
                    <p className="mt-0.5 truncate text-[13px] font-semibold" title={pred.metric}>
                      {humanize(pred.metric)}
                    </p>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex items-baseline justify-between text-[11px]">
                      <span className="text-muted">Model confidence</span>
                      <span className="font-semibold">{pred.confidence}%</span>
                    </div>
                    <Meter value={pred.confidence} />
                  </div>
                  <div>
                    <div className="mb-1 flex items-baseline justify-between text-[11px]">
                      <span className="text-muted">Time to predicted failure</span>
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Clock size={11} /> {pred.horizon_hours}h
                      </span>
                    </div>
                    <Meter value={Math.max(4, 100 - Math.min(100, pred.horizon_hours))} tone={pred.horizon_hours <= 12 ? "#f87171" : pred.horizon_hours <= 36 ? "#fbbf24" : "#60a5fa"} />
                  </div>
                </div>

                <p className="text-[11px] text-muted">
                  Trend: {pred.trend} · predicted {formatDateTime(pred.predicted_failure_at)} · raised {timeAgo(pred.created_at)}
                </p>

                {pred.factors.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {pred.factors.map((factor) => (
                      <Pill key={factor} label={factor} tone="gray" />
                    ))}
                  </div>
                ) : null}

                <div className="rounded-xl border border-accent/25 bg-accent/5 p-3">
                  <p className="caps flex items-center gap-1.5">
                    <Sparkles size={11} /> Recommended action
                  </p>
                  <p className="mt-1 text-[13px] leading-relaxed">{pred.recommended_action}</p>
                </div>

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
                  <span className="text-[11px] text-muted">
                    {pred.playbook_id ? (
                      <Link to="/aire/playbooks" className="font-medium text-accent hover:underline">
                        Linked playbook →
                      </Link>
                    ) : (
                      "No linked playbook"
                    )}
                  </span>
                  {open ? (
                    <div className="flex flex-wrap gap-1.5">
                      {pred.status === "active" ? (
                        <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `pred-${pred.id}-acknowledge`} onClick={() => act(pred, "acknowledge", "Acknowledged")}>
                          <BellRing size={12} /> Acknowledge
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="btn-soft px-2.5 py-1 text-[11px]"
                        disabled={busy === `pred-${pred.id}-run_playbook`}
                        onClick={() => act(pred, "run_playbook", "Playbook triggered from prediction", `Run the recommended remediation playbook on ${pred.target_name}?`)}
                      >
                        <Play size={12} /> {busy === `pred-${pred.id}-run_playbook` ? "Running…" : "Run playbook"}
                      </button>
                      <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `pred-${pred.id}-resolve`} onClick={() => act(pred, "resolve", "Marked resolved")}>
                        <CheckCircle2 size={12} /> Resolve
                      </button>
                      <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `pred-${pred.id}-dismiss`} onClick={() => act(pred, "dismiss", "Dismissed")}>
                        <XCircle size={12} /> Dismiss
                      </button>
                    </div>
                  ) : null}
                </div>
              </Card>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

void Activity;
void riskTone;
