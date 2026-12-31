import { useMemo, useState } from "react";
import { BadgeDollarSign, CheckCircle2, CircleDollarSign, Clock, Coins, PiggyBank, RefreshCw, RotateCcw, Sparkles, TrendingDown, XCircle } from "lucide-react";
import type { CostFinding, CostOverview } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { TrendLine, CHART_COLORS } from "../../components/charts/Charts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { timeAgo } from "../../utils/format";
import { Loading, Meter, StatusPill, humanize, money, riskTone, useAction } from "./ui";

const STATUS_OPTIONS = ["all", "open", "in_progress", "applied", "dismissed"];

export default function Cost() {
  const overview = useApi<CostOverview>(() => api.get("/api/cost/overview"), []);
  const { busy, run } = useAction();
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");

  const data = overview.data;
  const findings = data?.findings ?? [];
  const s = data?.stats;

  const categories = useMemo(() => ["all", ...Array.from(new Set(findings.map((f) => f.category)))], [findings]);
  const filtered = useMemo(
    () =>
      findings.filter((f) => {
        if (status !== "all" && f.status !== status) return false;
        if (category !== "all" && f.category !== category) return false;
        return true;
      }),
    [findings, status, category],
  );

  const analyze = async () => {
    const result = await run("analyze", () => api.post<CostOverview>("/api/cost/analyze"), (res) => {
      const newest = res.findings.find((f) => f.status === "open");
      return newest ? `New opportunity found: ${newest.title}` : "Cost analysis complete";
    });
    if (result) overview.reload();
  };

  const act = async (finding: CostFinding, action: "apply" | "dismiss" | "progress" | "reopen", label: string) => {
    if (action === "apply" && !window.confirm(`Apply "${finding.title}"? This is recorded as ${money(finding.projected_monthly_savings)}/mo in realized savings.`)) return;
    const ok = await run(
      `cost-${finding.id}-${action}`,
      () => api.post<CostFinding>(`/api/cost/findings/${finding.id}/action`, { action }),
      `${label} — ${finding.title}`,
    );
    if (ok) overview.reload();
  };

  const maxSpend = Math.max(1, ...(data?.spend_breakdown.map((b) => b.spend) ?? [1]));

  return (
    <div>
      <PageHeader
        title="Cost Optimization"
        subtitle="PulseDesk AI continuously scans licensing, compute, storage, SaaS and cloud spend to surface concrete savings — then tracks them from recommendation to realized."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={overview.reload}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="btn" disabled={busy === "analyze"} onClick={analyze}>
              <Sparkles size={15} /> {busy === "analyze" ? "Analysing spend…" : "Run AI cost analysis"}
            </button>
          </>
        }
      />

      {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}
      {overview.loading && !data ? <Loading label="Analysing spend…" /> : null}

      {data && s ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Monthly spend" value={money(s.total_monthly_spend)} hint="Tracked across all tenants" icon={CircleDollarSign} tone="blue" />
            <StatCard label="Identified savings" value={`${money(s.total_identified_savings)}/mo`} hint={`${s.avg_savings_percent}% of spend`} icon={PiggyBank} tone="amber" />
            <StatCard label="Annual savings potential" value={money(s.total_annual_savings)} hint="If every finding is applied" icon={TrendingDown} tone="indigo" />
            <StatCard label="Realized savings" value={`${money(s.applied_savings)}/mo`} hint={`${s.applied_findings} applied findings`} icon={BadgeDollarSign} tone="emerald" />
            <StatCard label="Open findings" value={s.open_findings} hint="Awaiting decision" icon={Coins} tone={s.open_findings > 0 ? "amber" : "emerald"} />
            <StatCard label="Avg savings" value={`${s.avg_savings_percent}%`} hint="Per open opportunity" icon={Clock} tone="blue" />
          </div>

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Last 6 months</span>}>Spend vs savings trend</SectionTitle>
              <TrendLine
                data={data.trend}
                xKey="bucket"
                height={220}
                area
                series={[
                  { key: "spend", name: "Spend", color: CHART_COLORS[0] },
                  { key: "savings", name: "Savings", color: CHART_COLORS[2] },
                ]}
              />
            </Card>
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Spend · potential savings</span>}>Breakdown by category</SectionTitle>
              <div className="space-y-3">
                {data.spend_breakdown.map((b) => (
                  <div key={b.category}>
                    <div className="mb-1 flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-medium">{b.category}</span>
                      <span className="text-muted">
                        {money(b.spend)} <span className="text-emerald-500">· save {money(b.potential_savings)}</span>
                      </span>
                    </div>
                    <div className="relative h-2 w-full overflow-hidden rounded-full bg-muted/15">
                      <div className="h-full rounded-full bg-blue-500/70" style={{ width: `${(b.spend / maxSpend) * 100}%` }} />
                      <div className="absolute inset-y-0 left-0 rounded-full bg-emerald-500/80" style={{ width: `${(b.potential_savings / maxSpend) * 100}%`, opacity: 0.55 }} />
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <Card className="p-0">
            <div className="flex flex-wrap items-center gap-2 border-b border-line/60 p-4">
              <SectionTitle className="mb-0">Findings</SectionTitle>
              <div className="ml-auto flex flex-wrap items-center gap-2">
                <select className="input w-auto py-1.5 text-[12px]" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
                  {STATUS_OPTIONS.map((o) => (
                    <option key={o} value={o}>
                      {o === "all" ? "All statuses" : humanize(o)}
                    </option>
                  ))}
                </select>
                <select className="input w-auto py-1.5 text-[12px]" value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by category">
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c === "all" ? "All categories" : c}
                    </option>
                  ))}
                </select>
                <span className="text-[11px] text-muted">
                  {filtered.length} of {findings.length}
                </span>
              </div>
            </div>
            {filtered.length === 0 ? (
              <EmptyState title="No findings in this view" hint="Try another status or run the AI cost analysis to discover more opportunities." icon={PiggyBank} />
            ) : (
              <div className="divide-y divide-line/50">
                {filtered.map((f) => (
                  <div key={f.id} className={`p-4 ${f.status === "dismissed" ? "opacity-60" : ""}`}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusPill label={humanize(f.status)} tone={f.status === "applied" ? "emerald" : f.status === "in_progress" ? "blue" : f.status === "dismissed" ? "gray" : "amber"} />
                          <Pill label={f.category} tone="blue" />
                          <Pill label={`Effort ${f.effort}`} tone={f.effort === "Low" ? "emerald" : f.effort === "Medium" ? "amber" : "red"} />
                          <Pill label={`Risk ${f.risk}`} tone={riskTone(f.risk)} />
                        </div>
                        <h3 className="mt-1.5 text-[14px] font-semibold">{f.title}</h3>
                        <p className="mt-1 text-xs leading-relaxed text-muted">{f.description}</p>
                        <p className="mt-1.5 text-[11px] text-muted">
                          Resource: <span className="font-medium text-ink">{f.resource}</span>
                          {f.tenant_name ? ` · ${f.tenant_name}` : ""} · identified {timeAgo(f.created_at)}
                        </p>
                        <div className="mt-2 rounded-xl border border-accent/25 bg-accent/5 p-3">
                          <p className="caps flex items-center gap-1.5">
                            <Sparkles size={11} /> Recommendation
                          </p>
                          <p className="mt-1 text-[13px] leading-relaxed">{f.recommendation}</p>
                        </div>
                      </div>
                      <div className="w-full shrink-0 sm:w-56">
                        <div className="rounded-xl border border-line/70 bg-bg/40 p-3">
                          <p className="caps">Current monthly cost</p>
                          <p className="mt-1 text-lg font-bold">{money(f.current_monthly_cost)}</p>
                          <div className="mt-2 border-t border-line/60 pt-2">
                            <p className="caps">Projected savings</p>
                            <p className="mt-1 text-lg font-bold text-emerald-500">{money(f.projected_monthly_savings)}/mo</p>
                            <p className="text-[11px] text-muted">{money(f.projected_annual_savings)} per year</p>
                          </div>
                          <Meter value={(f.projected_monthly_savings / Math.max(1, f.current_monthly_cost)) * 100} className="mt-2" />
                        </div>
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {f.status === "open" ? (
                            <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `cost-${f.id}-progress`} onClick={() => act(f, "progress", "Marked in progress")}>
                              <Clock size={12} /> Start
                            </button>
                          ) : null}
                          {f.status === "open" || f.status === "in_progress" ? (
                            <>
                              <button type="button" className="btn-soft px-2.5 py-1 text-[11px]" disabled={busy === `cost-${f.id}-apply`} onClick={() => act(f, "apply", "Savings applied")}>
                                <CheckCircle2 size={12} /> Apply
                              </button>
                              <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `cost-${f.id}-dismiss`} onClick={() => act(f, "dismiss", "Finding dismissed")}>
                                <XCircle size={12} /> Dismiss
                              </button>
                            </>
                          ) : (
                            <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `cost-${f.id}-reopen`} onClick={() => act(f, "reopen", "Finding reopened")}>
                              <RotateCcw size={12} /> Reopen
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      ) : null}
    </div>
  );
}
