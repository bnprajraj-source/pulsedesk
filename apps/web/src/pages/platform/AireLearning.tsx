import { useState } from "react";
import { Link } from "react-router-dom";
import { BookOpen, BrainCircuit, Database, GraduationCap, RefreshCw, Send, Sparkles, ThumbsDown, ThumbsUp, TrendingUp } from "lucide-react";
import type { AireLearningOverview } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { ErrorState } from "../../components/common/ErrorState";
import { TrendLine, CHART_COLORS } from "../../components/charts/Charts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { formatDateTime, timeAgo } from "../../utils/format";
import { Loading, Meter, ScoreRing, TableWrap, Td, Th, humanize, useAction } from "./ui";

export default function AireLearning() {
  const learning = useApi<AireLearningOverview>(() => api.get("/api/aire/learning"), []);
  const { busy, run } = useAction();
  const [rating, setRating] = useState<"helpful" | "not_helpful">("helpful");
  const [source, setSource] = useState("Copilot");
  const [comment, setComment] = useState("");

  const data = learning.data;

  const submitFeedback = async () => {
    const result = await run(
      "feedback",
      () => api.post<AireLearningOverview>("/api/aire/feedback", { rating, source, comment }),
      "Feedback recorded — AIRE will use it in the next training cycle",
    );
    if (result) {
      setComment("");
      learning.reload();
    }
  };

  return (
    <div>
      <PageHeader
        title="AIRE Learning Loop"
        subtitle="Model accuracy, knowledge growth and human feedback that retrains PulseReason — the improve stage of the AIDEO loop."
        actions={
          <>
            <Link to="/aire" className="btn-ghost">
              <Sparkles size={15} /> AIRE dashboard
            </Link>
            <button type="button" className="btn" onClick={learning.reload}>
              <RefreshCw size={15} /> Refresh
            </button>
          </>
        }
      />

      {learning.error ? <ErrorState error={learning.error} onRetry={learning.reload} /> : null}
      {learning.loading && !data ? <Loading label="Loading learning metrics…" /> : null}

      {data ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Model accuracy" value={`${data.model.accuracy}%`} hint={`${data.model.name} ${data.model.version}`} icon={BrainCircuit} tone={data.model.accuracy >= 90 ? "emerald" : "amber"} />
            <StatCard label="Precision" value={`${data.model.precision}%`} hint="Correct positive calls" icon={TrendingUp} tone="blue" />
            <StatCard label="Recall" value={`${data.model.recall}%`} hint="Issues caught" icon={Database} tone="indigo" />
            <StatCard label="F1 score" value={data.model.f1} hint="Harmonic mean" icon={GraduationCap} tone="amber" />
            <StatCard label="Helpful rate" value={`${data.feedback.helpful_rate}%`} hint={`${data.feedback.helpful}/${data.feedback.total} responses`} icon={ThumbsUp} tone={data.feedback.helpful_rate >= 80 ? "emerald" : "amber"} />
            <StatCard label="Training samples" value={data.model.training_samples.toLocaleString()} hint={`Last trained ${timeAgo(data.model.last_trained_at)}`} icon={BookOpen} tone="default" />
          </div>

          <div className="grid gap-4 xl:grid-cols-[minmax(280px,1fr)_2fr]">
            <Card className="flex flex-col items-center justify-center gap-3 py-6">
              <ScoreRing value={data.model.accuracy} size={156} stroke={12} sublabel="Model accuracy" />
              <p className="text-[13px] font-semibold">
                {data.model.name} <span className="text-muted">· {data.model.version}</span>
              </p>
              <p className="text-center text-xs leading-relaxed text-muted">
                Trained on {data.model.training_samples.toLocaleString()} verified incidents, tickets and playbook outcomes. Last trained {formatDateTime(data.model.last_trained_at)}.
              </p>
              <div className="grid w-full grid-cols-3 gap-2 px-2">
                {[
                  ["Precision", data.model.precision],
                  ["Recall", data.model.recall],
                  ["F1", data.model.f1 * 100],
                ].map(([label, value]) => (
                  <div key={String(label)} className="rounded-xl border border-line/70 bg-bg/40 p-2.5 text-center">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted">{label}</p>
                    <p className="mt-0.5 text-[15px] font-bold">{Math.round(Number(value))}%</p>
                  </div>
                ))}
              </div>
            </Card>
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Rolling 14 days</span>}>Accuracy, precision &amp; recall</SectionTitle>
              <TrendLine
                data={data.accuracy_series}
                xKey="bucket"
                height={240}
                series={[
                  { key: "accuracy", name: "Accuracy %", color: CHART_COLORS[0] },
                  { key: "precision", name: "Precision %", color: CHART_COLORS[1] },
                  { key: "recall", name: "Recall %", color: CHART_COLORS[2] },
                ]}
              />
            </Card>
          </div>

          <div className="grid gap-4 xl:grid-cols-[2fr_3fr]">
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">+{data.knowledge.growth_30d}% in 30 days</span>}>Knowledge base</SectionTitle>
              <div className="grid grid-cols-2 gap-2.5">
                {[
                  { label: "Knowledge articles", value: data.knowledge.articles },
                  { label: "Playbooks learned", value: data.knowledge.playbooks },
                  { label: "Resolved incidents", value: data.knowledge.resolved_incidents },
                  { label: "Learned patterns", value: data.knowledge.learned_patterns },
                ].map((item) => (
                  <div key={item.label} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                    <p className="text-xl font-bold">{item.value.toLocaleString()}</p>
                    <p className="mt-0.5 text-[11px] text-muted">{item.label}</p>
                  </div>
                ))}
              </div>
              <div className="mt-4 rounded-xl border border-accent/25 bg-accent/5 p-3">
                <p className="caps mb-2">Leave feedback</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setRating("helpful")}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      rating === "helpful" ? "border-emerald-500 bg-emerald-500/10 text-emerald-500" : "border-line/70 text-muted hover:border-emerald-500/50"
                    }`}
                  >
                    <ThumbsUp size={13} /> Helpful
                  </button>
                  <button
                    type="button"
                    onClick={() => setRating("not_helpful")}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition-colors ${
                      rating === "not_helpful" ? "border-red-500 bg-red-500/10 text-red-500" : "border-line/70 text-muted hover:border-red-500/50"
                    }`}
                  >
                    <ThumbsDown size={13} /> Not helpful
                  </button>
                </div>
                <div className="mt-2 grid gap-2 sm:grid-cols-[140px_1fr]">
                  <select className="input w-full py-1.5 text-[12px]" value={source} onChange={(e) => setSource(e.target.value)} aria-label="Feedback source">
                    {["Copilot", "AIRE Playbook", "Predictive Alert", "Ticket Triage"].map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <input className="input py-1.5 text-[12px]" value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Optional comment on what worked or what was missed" />
                </div>
                <button type="button" className="btn mt-2 w-full" disabled={busy === "feedback"} onClick={submitFeedback}>
                  <Send size={14} /> {busy === "feedback" ? "Recording…" : "Submit feedback"}
                </button>
              </div>
            </Card>

            <div className="space-y-4">
              <Card className="p-0">
                <div className="px-4 pt-4">
                  <SectionTitle action={<span className="text-[11px] text-muted">Highest-confidence patterns</span>}>Top learned patterns</SectionTitle>
                </div>
                <TableWrap>
                  <thead>
                    <tr className="border-b border-line/70">
                      <Th>Pattern</Th>
                      <Th>Occurrences</Th>
                      <Th>Confidence</Th>
                      <Th>Last seen</Th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {data.top_learned_patterns.map((p) => (
                      <tr key={p.pattern}>
                        <Td>
                          <span className="font-medium">{p.pattern}</span>
                        </Td>
                        <Td>{p.occurrences}</Td>
                        <Td>
                          <div className="flex items-center gap-2">
                            <Meter value={p.confidence} className="w-20" />
                            <span className="text-[11px] font-semibold">{p.confidence}%</span>
                          </div>
                        </Td>
                        <Td>
                          <span className="text-[12px] text-muted">{timeAgo(p.last_seen)}</span>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              </Card>

              <Card>
                <SectionTitle action={<span className="text-[11px] text-muted">{data.feedback.total} total responses</span>}>Recent feedback</SectionTitle>
                {data.recent_feedback.length === 0 ? (
                  <p className="py-4 text-center text-[13px] text-muted">No feedback yet — be the first to rate an AIRE answer or playbook.</p>
                ) : (
                  <div className="divide-y divide-line/60">
                    {data.recent_feedback.map((fb) => (
                      <div key={fb.id} className="flex items-start gap-2.5 py-2.5 first:pt-0 last:pb-0">
                        {fb.rating === "helpful" ? <ThumbsUp size={14} className="mt-0.5 shrink-0 text-emerald-500" /> : <ThumbsDown size={14} className="mt-0.5 shrink-0 text-red-500" />}
                        <div className="min-w-0 flex-1">
                          <p className="text-[13px] leading-snug">{fb.comment}</p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {fb.source} · {humanize(fb.rating)} · {timeAgo(fb.created_at)}
                          </p>
                        </div>
                        <Pill label={fb.rating === "helpful" ? "Helpful" : "Not helpful"} tone={fb.rating === "helpful" ? "emerald" : "red"} />
                      </div>
                    ))}
                  </div>
                )}
              </Card>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
