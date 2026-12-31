import { useState } from "react";
import { Award, BarChart3, Crown, Lightbulb, RefreshCw, Target, TrendingUp, Users } from "lucide-react";
import type { BenchmarkOverview } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { timeAgo } from "../../utils/format";
import { Loading, ScoreRing, TableWrap, Td, Th, useAction } from "./ui";
import { downloadCsv } from "./ui";

export default function Benchmarking() {
  const benchmark = useApi<BenchmarkOverview>(() => api.get("/api/benchmarking"), []);
  const { busy, run } = useAction();
  const [sortKey, setSortKey] = useState<keyof BenchmarkOverview["entries"][number]>("overall_score");
  const data = benchmark.data;

  const exportBenchmark = () => {
    if (!data) return;
    void run(
      "export",
      async () => {
        downloadCsv(
          "pulsedesk-industry-benchmark.csv",
          data.entries.map((e, i) => ({
            rank: i + 1,
            organisation: e.name,
            is_you: e.is_you,
            industry: e.industry,
            overall_score: e.overall_score,
            health_score: e.health_score,
            security_score: e.security_score,
            compliance_score: e.compliance_score,
            patch_compliance: e.patch_compliance,
            mttr_hours: e.mttr_hours,
            automation_rate: e.automation_rate,
            user_sentiment: e.user_sentiment,
          })),
        );
        return true;
      },
      "Benchmark exported as CSV",
    );
  };

  const entries = data ? [...data.entries].sort((a, b) => Number(b[sortKey]) - Number(a[sortKey])) : [];
  const overallPercentile = data?.percentiles.find((p) => p.metric === "overall_score") ?? data?.percentiles[0];
  const you = data?.you;

  return (
    <div>
      <PageHeader
        title="Tenant Benchmarking"
        subtitle={data ? `${data.cohort} — see how your IT operations compare with peers and leaders across seven outcome metrics, and where to invest next.` : "Compare your IT operations with industry peers and leaders."}
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={benchmark.reload}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="btn" disabled={!data || busy === "export"} onClick={exportBenchmark}>
              <BarChart3 size={15} /> Export CSV
            </button>
          </>
        }
      />

      {benchmark.error ? <ErrorState error={benchmark.error} onRetry={benchmark.reload} /> : null}
      {benchmark.loading && !data ? <Loading label="Building your peer cohort…" /> : null}

      {data ? (
        <div className="space-y-5">
          <div className="grid gap-4 xl:grid-cols-[minmax(300px,1fr)_3fr]">
            <Card className="flex flex-col items-center justify-center gap-3 py-6">
              <ScoreRing value={you?.overall_score ?? 0} size={160} stroke={13} sublabel="Overall score" />
              <p className="text-[13px] font-semibold">{you?.name ?? "Your organisation"}</p>
              <div className="flex flex-wrap justify-center gap-1.5">
                <Pill label={overallPercentile ? `${overallPercentile.percentile}th percentile` : "—"} tone={(overallPercentile?.percentile ?? 0) >= 75 ? "emerald" : (overallPercentile?.percentile ?? 0) >= 50 ? "blue" : "amber"} />
                <Pill label={`Peer avg ${data.industry_averages.overall_score}`} tone="gray" />
                <Pill label={`Leader ${data.leaders.overall_score}`} tone="indigo" />
              </div>
              <p className="text-center text-[11px] text-muted">
                Cohort: {data.cohort} · generated {timeAgo(data.generated_at)}
              </p>
            </Card>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <StatCard label="Overall score" value={you?.overall_score ?? "—"} hint={`Peer avg ${data.industry_averages.overall_score}`} icon={Award} tone="blue" />
              <StatCard label="Health score" value={you?.health_score ?? "—"} hint={`Leader ${data.leaders.health_score}`} icon={TrendingUp} tone="emerald" />
              <StatCard label="Security score" value={you?.security_score ?? "—"} hint={`Leader ${data.leaders.security_score}`} icon={Target} tone="indigo" />
              <StatCard label="Automation rate" value={you ? `${you.automation_rate}%` : "—"} hint={`Peer avg ${data.industry_averages.automation_rate}%`} icon={BarChart3} tone="amber" />
              <StatCard label="MTTR" value={you ? `${you.mttr_hours}h` : "—"} hint={`Leader ${data.leaders.mttr_hours}h`} icon={RefreshCw} tone={you && you.mttr_hours <= data.leaders.mttr_hours ? "emerald" : "amber"} />
              <StatCard label="User sentiment" value={you?.user_sentiment ?? "—"} hint={`Leader ${data.leaders.user_sentiment}`} icon={Users} tone="blue" />
            </div>
          </div>

          <div>
            <SectionTitle action={<span className="text-[11px] text-muted">Your value vs peer average and leader</span>}>Percentile breakdown</SectionTitle>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {data.percentiles.map((p) => {
                const max = Math.max(p.value, p.industry_avg, p.leader, 1) * 1.15;
                return (
                  <Card key={p.metric} className="space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[13px] font-semibold">{p.label}</p>
                        <p className="text-[11px] text-muted">{p.higher_is_better ? "Higher is better" : "Lower is better"}</p>
                      </div>
                      <Pill label={`${p.percentile}th %ile`} tone={p.percentile >= 75 ? "emerald" : p.percentile >= 50 ? "blue" : p.percentile >= 25 ? "amber" : "red"} />
                    </div>
                    <div className="space-y-1.5">
                      <BarRow label="You" text={`${p.value}${p.unit}`} pct={(p.value / max) * 100} color="#60a5fa" />
                      <BarRow label="Peer avg" text={`${p.industry_avg}${p.unit}`} pct={(p.industry_avg / max) * 100} color="#94a3b8" />
                      <BarRow label="Leader" text={`${p.leader}${p.unit}`} pct={(p.leader / max) * 100} color="#34d399" />
                    </div>
                  </Card>
                );
              })}
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <Card className="p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4">
                <SectionTitle className="mb-0">Cohort leaderboard</SectionTitle>
                <select className="input mb-3 w-auto py-1.5 text-[12px]" value={String(sortKey)} onChange={(e) => setSortKey(e.target.value as keyof BenchmarkOverview["entries"][number])} aria-label="Sort leaderboard by">
                  <option value="overall_score">Sort: Overall score</option>
                  <option value="health_score">Sort: Health score</option>
                  <option value="security_score">Sort: Security score</option>
                  <option value="compliance_score">Sort: Compliance score</option>
                  <option value="patch_compliance">Sort: Patch compliance</option>
                  <option value="automation_rate">Sort: Automation rate</option>
                  <option value="mttr_hours">Sort: MTTR (lowest)</option>
                </select>
              </div>
              {entries.length === 0 ? (
                <EmptyState title="No cohort entries" hint="Benchmark data will appear once the cohort is populated." icon={Users} />
              ) : (
                <TableWrap>
                  <thead>
                    <tr className="border-b border-line/70">
                      <Th>#</Th>
                      <Th>Organisation</Th>
                      <Th>Overall</Th>
                      <Th>Health</Th>
                      <Th>Security</Th>
                      <Th>Compliance</Th>
                      <Th>Patch</Th>
                      <Th>MTTR</Th>
                      <Th>Automation</Th>
                      <Th>Sentiment</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {entries.map((e, index) => (
                      <tr key={e.id} className={e.is_you ? "bg-accent/10" : ""}>
                        <Td>
                          <span className="inline-flex items-center gap-1 font-semibold">
                            {index === 0 ? <Crown size={13} className="text-amber-500" /> : null}
                            {index + 1}
                          </span>
                        </Td>
                        <Td>
                          <p className="font-medium">{e.name}</p>
                          <p className="text-[11px] text-muted">{e.industry}</p>
                        </Td>
                        <Td>
                          <span className="font-semibold">{e.overall_score}</span>
                        </Td>
                        <Td>{e.health_score}</Td>
                        <Td>{e.security_score}</Td>
                        <Td>{e.compliance_score}</Td>
                        <Td>{e.patch_compliance}%</Td>
                        <Td>{e.mttr_hours}h</Td>
                        <Td>{e.automation_rate}%</Td>
                        <Td>{e.user_sentiment}</Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
            </Card>

            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">{data.improvement_plan.length} focus areas</span>}>Improvement plan</SectionTitle>
              {data.improvement_plan.length === 0 ? (
                <p className="py-4 text-center text-[13px] text-muted">You are at or above leader level across every metric — nice work.</p>
              ) : (
                <div className="space-y-3">
                  {data.improvement_plan.map((item) => (
                    <div key={item.area} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
                          <Lightbulb size={13} className="text-amber-500" /> {item.area}
                        </h3>
                        <Pill label={item.priority} tone={item.priority === "High" ? "red" : item.priority === "Medium" ? "amber" : "gray"} />
                      </div>
                      <p className="mt-1 text-xs text-muted">Gap: {item.gap}</p>
                      <ul className="mt-1.5 space-y-1">
                        {item.actions.map((a) => (
                          <li key={a} className="flex items-start gap-1.5 text-xs leading-relaxed">
                            <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" /> {a}
                          </li>
                        ))}
                      </ul>
                      <p className="mt-1.5 text-[11px] font-medium text-emerald-500">Expected impact: {item.expected_impact}</p>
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

function BarRow({ label, text, pct, color }: { label: string; text: string; pct: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-[11px] text-muted">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted/15">
        <div className="h-full rounded-full" style={{ width: `${Math.min(100, Math.max(2, pct))}%`, backgroundColor: color }} />
      </div>
      <span className="w-12 shrink-0 text-right text-[11px] font-semibold">{text}</span>
    </div>
  );
}
