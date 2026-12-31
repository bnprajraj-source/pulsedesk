import { useMemo, useState } from "react";
import { Award, BarChart3, CheckCircle2, ChevronRight, Gauge, History, Lightbulb, RefreshCw, Target, TrendingUp } from "lucide-react";
import type { MaturityOverview, MaturityResult } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { ErrorState } from "../../components/common/ErrorState";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { timeAgo } from "../../utils/format";
import { Loading, Meter, ScoreRing, useAction } from "./ui";

export default function Maturity() {
  const overview = useApi<MaturityOverview>(() => api.get("/api/maturity"), []);
  const { busy, run } = useAction();
  const [taking, setTaking] = useState(false);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<MaturityResult | null>(null);

  const data = overview.data;
  const questions = data?.questions ?? [];
  const dimensions = data?.dimensions ?? [];
  const shown = result ?? data?.latest ?? null;

  const grouped = useMemo(
    () =>
      dimensions.map((dim) => ({
        dim,
        items: questions.filter((q) => q.dimension === dim.id),
      })),
    [dimensions, questions],
  );

  const answeredCount = questions.filter((q) => answers[q.id] !== undefined).length;
  const progress = questions.length ? Math.round((answeredCount / questions.length) * 100) : 0;

  const startAssessment = () => {
    const prefill: Record<string, number> = {};
    if (data?.latest?.answers) Object.assign(prefill, data.latest.answers);
    questions.forEach((q) => {
      if (prefill[q.id] === undefined) prefill[q.id] = 2;
    });
    setAnswers(prefill);
    setResult(null);
    setTaking(true);
  };

  const submit = async () => {
    const res = await run(
      "assess",
      () => api.post<MaturityResult>("/api/maturity/assess", { answers }),
      (r) => `Assessment saved — ${r.overall_score}/100 · ${r.maturity_level}`,
    );
    if (res) {
      setResult(res);
      setTaking(false);
      overview.reload();
    }
  };

  return (
    <div>
      <PageHeader
        title="Gartner-style Maturity Assessment"
        subtitle="Benchmark your IT operations across six dimensions against peer averages and industry leaders, with a phased roadmap to close every gap."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={overview.reload}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="btn" onClick={startAssessment} disabled={questions.length === 0 || busy === "assess"}>
              <BarChart3 size={15} /> {data?.latest ? "Retake assessment" : "Start assessment"}
            </button>
          </>
        }
      />

      {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}
      {overview.loading && !data ? <Loading label="Loading maturity model…" /> : null}

      {taking ? (
        <Card className="mb-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-lg font-bold">Maturity self-assessment</h2>
              <p className="mt-0.5 text-xs text-muted">Answer all {questions.length} questions. Each maps to one of four maturity levels (1 = Ad hoc, 4 = Optimised).</p>
            </div>
            <div className="flex items-center gap-3">
              <div className="h-2 w-32 overflow-hidden rounded-full bg-muted/15">
                <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${progress}%` }} />
              </div>
              <span className="text-sm font-semibold">{progress}%</span>
            </div>
          </div>

          {grouped.map(({ dim, items }) => (
            <div key={dim.id}>
              <div className="mb-2">
                <h3 className="text-[14px] font-semibold">{dim.name}</h3>
                <p className="text-xs text-muted">{dim.description}</p>
              </div>
              <div className="space-y-2.5">
                {items.map((q) => (
                  <div key={q.id} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                    <p className="text-[13px] font-medium leading-snug">{q.question}</p>
                    <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
                      {q.options.map((opt) => {
                        const active = Number(answers[q.id]) === opt.score;
                        return (
                          <button
                            key={`${q.id}-${opt.score}`}
                            type="button"
                            onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: opt.score }))}
                            className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition-colors ${
                              active ? "border-accent bg-accent/10 font-medium text-ink" : "border-line/70 text-muted hover:border-accent/50"
                            }`}
                          >
                            <span className={`mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold ${active ? "border-accent bg-accent text-white" : "border-line"}`}>{opt.score}</span>
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ))}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-4">
            <span className="text-xs text-muted">
              {answeredCount} of {questions.length} answered
            </span>
            <div className="flex gap-2">
              <button type="button" className="btn-ghost" onClick={() => setTaking(false)}>
                Cancel
              </button>
              <button type="button" className="btn" disabled={busy === "assess" || answeredCount < questions.length} onClick={submit}>
                <CheckCircle2 size={15} /> {busy === "assess" ? "Scoring…" : "Submit assessment"}
              </button>
            </div>
          </div>
        </Card>
      ) : null}

      {shown ? (
        <div className="space-y-5">
          <div className="grid gap-4 xl:grid-cols-[minmax(300px,1fr)_3fr]">
            <Card className="flex flex-col items-center justify-center gap-3 py-6">
              <ScoreRing value={shown.overall_score} size={164} stroke={13} sublabel="Overall maturity" />
              <Pill label={shown.maturity_level} tone={shown.overall_score >= 80 ? "emerald" : shown.overall_score >= 60 ? "blue" : "amber"} />
              <p className="text-center text-xs text-muted">Assessed {timeAgo(shown.assessed_at)}</p>
              <div className="grid w-full grid-cols-2 gap-2 px-2">
                <div className="rounded-xl border border-line/70 bg-bg/40 p-2.5 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Dimensions</p>
                  <p className="mt-0.5 text-[15px] font-bold">{shown.dimensions.length}</p>
                </div>
                <div className="rounded-xl border border-line/70 bg-bg/40 p-2.5 text-center">
                  <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">Roadmap phases</p>
                  <p className="mt-0.5 text-[15px] font-bold">{shown.roadmap.length}</p>
                </div>
              </div>
            </Card>

            <div className="space-y-3">
              <SectionTitle action={<span className="text-[11px] text-muted">You vs peers vs leaders</span>}>Peer comparison</SectionTitle>
              <div className="grid gap-3 md:grid-cols-2">
                {shown.peer_comparison.map((row) => (
                  <Card key={row.dimension} className="space-y-2">
                    <div className="flex items-baseline justify-between gap-2">
                      <p className="text-[13px] font-semibold">{row.dimension}</p>
                      <span className="text-[11px] text-muted">
                        You <span className="font-semibold text-ink">{row.you}</span> · Peer {row.peer_average} · Leader {row.leader}
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      <ComparisonBar label="You" value={row.you} max={5} color="#60a5fa" />
                      <ComparisonBar label="Peer avg" value={row.peer_average} max={5} color="#94a3b8" />
                      <ComparisonBar label="Leader" value={row.leader} max={5} color="#34d399" />
                    </div>
                  </Card>
                ))}
              </div>
            </div>
          </div>

          <div>
            <SectionTitle action={<span className="text-[11px] text-muted">Scores are 1–5 per dimension</span>}>Dimension detail</SectionTitle>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {shown.dimensions.map((dim) => (
                <Card key={dim.id} className="flex flex-col gap-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-[14px] font-semibold">{dim.name}</h3>
                      <p className="mt-0.5 text-[11px] text-muted">{dim.level}</p>
                    </div>
                    <div className="text-right">
                      <p className="font-display text-xl font-bold leading-none">{dim.score}</p>
                      <p className="mt-0.5 text-[10px] uppercase tracking-wide text-muted">of {dim.max_score}</p>
                    </div>
                  </div>
                  <Meter value={(dim.score / Math.max(1, dim.max_score)) * 100} />
                  <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                    <div className="rounded-lg border border-line/70 bg-bg/40 px-1.5 py-1.5">
                      <p className="font-semibold">{dim.peer_average}</p>
                      <p className="text-[10px] text-muted">Peer avg</p>
                    </div>
                    <div className="rounded-lg border border-line/70 bg-bg/40 px-1.5 py-1.5">
                      <p className="font-semibold">{dim.leader_score}</p>
                      <p className="text-[10px] text-muted">Leader</p>
                    </div>
                    <div className="rounded-lg border border-line/70 bg-bg/40 px-1.5 py-1.5">
                      <p className={`font-semibold ${dim.gap > 0 ? "text-amber-500" : "text-emerald-500"}`}>
                        {dim.gap > 0 ? "+" : ""}
                        {dim.gap}
                      </p>
                      <p className="text-[10px] text-muted">Gap to leader</p>
                    </div>
                  </div>
                  <p className="text-xs leading-relaxed text-muted">{dim.description}</p>
                  {dim.recommendations.length > 0 ? (
                    <ul className="mt-auto space-y-1.5 border-t border-line/60 pt-2.5">
                      {dim.recommendations.map((rec) => (
                        <li key={rec} className="flex items-start gap-1.5 text-[12px]">
                          <Lightbulb size={12} className="mt-0.5 shrink-0 text-amber-500" />
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </Card>
              ))}
            </div>
          </div>

          <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Recommended sequence</span>}>Improvement roadmap</SectionTitle>
              <div className="space-y-3">
                {shown.roadmap.map((phase, index) => (
                  <div key={phase.phase} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/10 font-display text-[12px] font-bold text-accent">{index + 1}</span>
                      {index < shown.roadmap.length - 1 ? <span className="mt-1 w-px flex-1 bg-line" /> : null}
                    </div>
                    <div className="min-w-0 flex-1 rounded-xl border border-line/70 bg-bg/40 p-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <Pill label={phase.phase} tone="blue" />
                        <span className="text-[11px] text-muted">{phase.months}</span>
                      </div>
                      <h3 className="mt-1.5 text-[14px] font-semibold">{phase.title}</h3>
                      <ul className="mt-1.5 space-y-1">
                        {phase.items.map((item) => (
                          <li key={item} className="flex items-start gap-1.5 text-xs leading-relaxed text-muted">
                            <ChevronRight size={12} className="mt-0.5 shrink-0 text-accent" /> {item}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ))}
              </div>
            </Card>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <StatCard label="Current score" value={shown.overall_score} hint={shown.maturity_level} icon={Gauge} tone="blue" />
                <StatCard label="Assessments" value={data?.history.length ?? 0} hint="Stored over time" icon={History} tone="indigo" />
              </div>
              <Card>
                <SectionTitle>Assessment history</SectionTitle>
                {!data || data.history.length === 0 ? (
                  <p className="py-4 text-center text-[13px] text-muted">No history yet.</p>
                ) : (
                  <div className="divide-y divide-line/60">
                    {data.history.map((h) => (
                      <div key={h.id} className="flex items-center gap-3 py-2.5 first:pt-0 last:pb-0">
                        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                          <Award size={15} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] font-semibold">{h.overall_score}/100</p>
                          <p className="text-[11px] text-muted">
                            {h.maturity_level} · {timeAgo(h.created_at)}
                          </p>
                        </div>
                        <Meter value={h.overall_score} className="w-20" />
                      </div>
                    ))}
                  </div>
                )}
              </Card>
              <Card tinted>
                <div className="flex items-center gap-2">
                  <Target size={15} className="text-accent" />
                  <p className="text-[13px] font-semibold">How scoring works</p>
                </div>
                <p className="mt-1 text-xs leading-relaxed text-muted">
                  Each answer scores 1–4 and rolls up into its dimension, then into the overall maturity score (0–100). Peer averages and leader scores are modelled on mid-market IT organisations in the same cohort.
                </p>
                <p className="mt-1.5 inline-flex items-center gap-1 text-xs font-medium text-accent">
                  <TrendingUp size={12} /> Re-assess quarterly to track improvement
                </p>
              </Card>
            </div>
          </div>
        </div>
      ) : null}

      {data && !shown && !taking ? (
        <Card className="flex flex-col items-center gap-3 py-12 text-center">
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-full bg-accent/10 text-accent">
            <BarChart3 size={22} />
          </span>
          <h2 className="font-display text-lg font-bold">No maturity assessment yet</h2>
          <p className="max-w-md text-[13px] leading-relaxed text-muted">Answer 18 quick questions across strategy, operations, security, automation, data and experience to get your score, benchmark and roadmap.</p>
          <button type="button" className="btn" onClick={startAssessment}>
            <BarChart3 size={15} /> Start assessment
          </button>
        </Card>
      ) : null}
    </div>
  );
}

function ComparisonBar({ label, value, max, color }: { label: string; value: number; max: number; color: string }) {
  const pctValue = Math.max(0, Math.min(100, (value / (max || 1)) * 100));
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-[11px] text-muted">{label}</span>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted/15">
        <div className="h-full rounded-full" style={{ width: `${pctValue}%`, backgroundColor: color }} />
      </div>
      <span className="w-7 shrink-0 text-right text-[11px] font-semibold">{value}</span>
    </div>
  );
}
