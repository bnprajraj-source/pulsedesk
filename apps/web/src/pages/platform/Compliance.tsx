import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  BookOpen,
  CheckCircle2,
  ClipboardCheck,
  FileCheck2,
  Flame,
  Plus,
  RefreshCw,
  Scale,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import type { ComplianceControl, ComplianceOverview, GovernancePolicy, RiskItem, RiskOverview } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Tabs } from "../../components/common/Tabs";
import { Modal } from "../../components/common/Modal";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { timeAgo } from "../../utils/format";
import { Loading, Meter, ScoreRing, StatusPill, TableWrap, Td, Th, riskTone, useAction } from "./ui";

type TabId = "compliance" | "governance";

const TABS: Array<{ id: TabId; label: string; icon: typeof ShieldCheck }> = [
  { id: "compliance", label: "Compliance & Governance", icon: ShieldCheck },
  { id: "governance", label: "Risk & Governance", icon: Scale },
];

const CONTROL_STATUSES: ComplianceControl["status"][] = ["Compliant", "Partial", "Non-compliant", "Not assessed"];
const RISK_CATEGORIES: RiskItem["category"][] = ["Operational", "Security", "Compliance", "Vendor", "Strategic", "Financial"];
const RISK_STATUSES: RiskItem["status"][] = ["Open", "Mitigating", "Accepted", "Closed"];

export default function Compliance() {
  const [tab, setTab] = useState<TabId>("compliance");
  const compliance = useApi<ComplianceOverview>(() => api.get("/api/compliance/overview"), []);
  const governance = useApi<RiskOverview>(() => api.get("/api/governance/risks"), []);
  const { busy, run } = useAction();
  const { role } = useAuth();
  const isAdmin = role === "ADMIN";

  const [framework, setFramework] = useState("all");
  const [controlStatus, setControlStatus] = useState("all");
  const [controlSearch, setControlSearch] = useState("");
  const [riskModalOpen, setRiskModalOpen] = useState(false);
  const [editingRisk, setEditingRisk] = useState<RiskItem | null>(null);

  const cData = compliance.data;
  const gData = governance.data;
  const controls = cData?.controls ?? [];

  const filteredControls = useMemo(() => {
    const term = controlSearch.trim().toLowerCase();
    return controls.filter((c) => {
      if (framework !== "all" && c.framework !== framework) return false;
      if (controlStatus !== "all" && c.status !== controlStatus) return false;
      if (term && ![c.control_ref, c.title, c.description, c.category, c.owner ?? ""].some((v) => v.toLowerCase().includes(term))) return false;
      return true;
    });
  }, [controls, framework, controlStatus, controlSearch]);

  const refreshAll = () => {
    compliance.reload();
    governance.reload();
  };

  const setStatus = async (control: ComplianceControl, status: string) => {
    const ok = await run(
      `ctl-${control.id}-status`,
      () => api.patch<ComplianceControl>(`/api/compliance/controls/${control.id}`, { status }),
      `${control.control_ref} marked ${status}`,
    );
    if (ok) compliance.reload();
  };

  const remediate = async (control: ComplianceControl) => {
    const ok = await run(
      `ctl-${control.id}-remediate`,
      () => api.post<ComplianceControl>(`/api/compliance/controls/${control.id}/remediate`, {}),
      `${control.control_ref} remediated with evidence attached`,
    );
    if (ok) compliance.reload();
  };

  const reviewPolicy = async (policy: GovernancePolicy) => {
    const ok = await run(`pol-${policy.id}`, () => api.post<GovernancePolicy>(`/api/governance/policies/${policy.id}/review`), `"${policy.name}" review completed and enforced`);
    if (ok) governance.reload();
  };

  const moveRisk = async (risk: RiskItem, status: string) => {
    const ok = await run(`risk-${risk.id}-status`, () => api.patch<RiskItem>(`/api/governance/risks/${risk.id}`, { status }), `"${risk.title}" is now ${status}`);
    if (ok) governance.reload();
  };

  const deleteRisk = async (risk: RiskItem) => {
    if (!window.confirm(`Delete risk "${risk.title}"? This cannot be undone.`)) return;
    const ok = await run(`risk-${risk.id}-del`, () => api.del(`/api/governance/risks/${risk.id}`), "Risk deleted");
    if (ok) governance.reload();
  };

  const heatCell = (likelihood: number, impact: number) => gData?.heat_map.find((h) => h.likelihood === likelihood && h.impact === impact);

  return (
    <div>
      <PageHeader
        title="Compliance & Governance"
        subtitle="Unified control tracking across SOC 2, ISO 27001, HIPAA, PCI DSS and GDPR alongside enterprise risk, heat mapping and policy governance."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={refreshAll}>
              <RefreshCw size={15} /> Refresh
            </button>
            {tab === "governance" ? (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setEditingRisk(null);
                  setRiskModalOpen(true);
                }}
              >
                <Plus size={15} /> Add risk
              </button>
            ) : null}
          </>
        }
      />

      <Tabs tabs={TABS} active={tab} onChange={(id) => setTab(id as TabId)} className="mb-5" />

      {tab === "compliance" ? (
        <div className="space-y-5">
          {compliance.error ? <ErrorState error={compliance.error} onRetry={compliance.reload} /> : null}
          {compliance.loading && !cData ? <Loading label="Loading compliance posture…" /> : null}
          {cData ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatCard label="Overall readiness" value={`${cData.overall_score}%`} hint="Across all frameworks" icon={ShieldCheck} tone={cData.overall_score >= 80 ? "emerald" : "amber"} />
                <StatCard label="Controls tracked" value={controls.length} hint={`${cData.frameworks.length} frameworks`} icon={ClipboardCheck} tone="blue" />
                <StatCard label="Remediated this month" value={cData.remediated_this_month} hint="Controls brought to compliant" icon={CheckCircle2} tone="emerald" />
                <StatCard label="Last audit" value={cData.last_audit ? timeAgo(cData.last_audit) : "—"} hint="Most recent external audit" icon={FileCheck2} tone="indigo" />
              </div>

              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
                {cData.frameworks.map((f) => (
                  <Card key={f.id} hoverLift className={`flex flex-col gap-2.5 ${framework === f.id ? "border-accent" : ""}`}>
                    <button type="button" className="text-left" onClick={() => setFramework(framework === f.id ? "all" : f.id)}>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-[14px] font-semibold">{f.name}</h3>
                        <span className="font-display text-lg font-bold">{f.score}%</span>
                      </div>
                      <p className="mt-0.5 text-[11px] leading-snug text-muted">{f.full_name}</p>
                    </button>
                    <Meter value={f.score} />
                    <div className="flex flex-wrap gap-1.5 text-[11px]">
                      <Pill label={`${f.compliant} compliant`} tone="emerald" />
                      <Pill label={`${f.partial} partial`} tone="amber" />
                      <Pill label={`${f.non_compliant} gaps`} tone={f.non_compliant > 0 ? "red" : "gray"} />
                    </div>
                    <p className="mt-auto text-[11px] text-muted">
                      {f.total_controls} controls · {f.last_assessed ? `assessed ${timeAgo(f.last_assessed)}` : "not assessed"}
                    </p>
                  </Card>
                ))}
              </div>

              <Card className="p-0">
                <div className="flex flex-wrap items-center gap-2 border-b border-line/60 p-4">
                  <input className="input min-w-[220px] flex-1" placeholder="Search controls, references, owners…" value={controlSearch} onChange={(e) => setControlSearch(e.target.value)} />
                  <select className="input w-auto" value={framework} onChange={(e) => setFramework(e.target.value)} aria-label="Filter by framework">
                    <option value="all">All frameworks</option>
                    {cData.frameworks.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.name}
                      </option>
                    ))}
                  </select>
                  <select className="input w-auto" value={controlStatus} onChange={(e) => setControlStatus(e.target.value)} aria-label="Filter by status">
                    <option value="all">All statuses</option>
                    {CONTROL_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                  <span className="text-[11px] text-muted">
                    {filteredControls.length} of {controls.length} controls
                  </span>
                </div>
                {filteredControls.length === 0 ? (
                  <EmptyState title="No controls match these filters" hint="Clear the search or pick another framework." icon={ClipboardCheck} />
                ) : (
                  <TableWrap>
                    <thead>
                      <tr className="border-b border-line/70">
                        <Th>Control</Th>
                        <Th>Framework</Th>
                        <Th>Status</Th>
                        <Th>Owner</Th>
                        <Th>Last checked</Th>
                        <Th>Update</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/50">
                      {filteredControls.map((c) => (
                        <tr key={c.id}>
                          <Td className="max-w-[360px]">
                            <p className="font-medium">
                              <span className="mr-1.5 font-mono text-[11px] text-muted">{c.control_ref}</span>
                              {c.title}
                            </p>
                            <p className="mt-0.5 text-[11px] leading-relaxed text-muted">{c.remediation_plan ? `Plan: ${c.remediation_plan}` : c.description}</p>
                          </Td>
                          <Td>
                            <Pill label={c.framework} tone="blue" />
                          </Td>
                          <Td>
                            <StatusPill label={c.status} tone={c.status === "Compliant" ? "emerald" : c.status === "Partial" ? "amber" : c.status === "Non-compliant" ? "red" : "gray"} />
                          </Td>
                          <Td>
                            <span className="text-[12px]">{c.owner ?? "Unassigned"}</span>
                          </Td>
                          <Td>
                            <span className="text-[12px] text-muted">{c.last_checked_at ? timeAgo(c.last_checked_at) : "Never"}</span>
                          </Td>
                          <Td>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <select
                                className="input w-auto py-1 text-[12px]"
                                value={c.status}
                                disabled={busy === `ctl-${c.id}-status`}
                                onChange={(e) => setStatus(c, e.target.value)}
                                aria-label={`Set status for ${c.control_ref}`}
                              >
                                {CONTROL_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                              {c.status !== "Compliant" ? (
                                <button type="button" className="btn-soft whitespace-nowrap px-2.5 py-1 text-[11px]" disabled={busy === `ctl-${c.id}-remediate`} onClick={() => remediate(c)}>
                                  <BadgeCheck size={13} /> Remediate
                                </button>
                              ) : null}
                            </div>
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </TableWrap>
                )}
              </Card>
            </>
          ) : null}
        </div>
      ) : null}

      {tab === "governance" ? (
        <div className="space-y-5">
          {governance.error ? <ErrorState error={governance.error} onRetry={governance.reload} /> : null}
          {governance.loading && !gData ? <Loading label="Loading risk register…" /> : null}
          {gData ? (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <StatCard label="Total risks" value={gData.total_risks} hint={`${gData.high_risks} high or critical`} icon={AlertTriangle} tone={gData.high_risks > 0 ? "amber" : "emerald"} />
                <StatCard label="High / critical" value={gData.high_risks} hint="Score 12 or above" icon={Flame} tone={gData.high_risks > 0 ? "red" : "emerald"} />
                <StatCard label="Average score" value={gData.avg_score} hint="Likelihood × impact (max 25)" icon={Scale} tone="blue" />
                <StatCard label="Mitigated / closed" value={gData.mitigated} hint="Accepted, mitigating or closed" icon={BadgeCheck} tone="emerald" />
              </div>

              <div className="grid gap-4 xl:grid-cols-[minmax(300px,2fr)_3fr]">
                <Card>
                  <SectionTitle action={<span className="text-[11px] text-muted">Impact → · Likelihood ↑</span>}>Risk heat map</SectionTitle>
                  <div className="grid grid-cols-[auto_repeat(5,1fr)] gap-1.5">
                    {[5, 4, 3, 2, 1].map((likelihood) => (
                      <div key={likelihood} className="contents">
                        <div className="flex w-5 items-center justify-center text-[11px] font-semibold text-muted">{likelihood}</div>
                        {[1, 2, 3, 4, 5].map((impact) => {
                          const cell = heatCell(likelihood, impact);
                          const score = likelihood * impact;
                          const bg = score >= 15 ? "bg-red-500/25" : score >= 9 ? "bg-amber-500/25" : score >= 4 ? "bg-blue-500/20" : "bg-emerald-500/15";
                          return (
                            <div
                              key={impact}
                              title={cell ? cell.risk_ids.join(", ") : "No risks in this cell"}
                              className={`flex aspect-square flex-col items-center justify-center rounded-lg border border-line/50 text-center ${bg} ${cell ? "ring-1 ring-inset ring-white/10" : "opacity-50"}`}
                            >
                              <span className={`font-display text-base font-bold ${cell ? "" : "text-muted/60"}`}>{cell?.count ?? "·"}</span>
                              <span className="text-[9px] font-medium text-muted">{score}</span>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                    <div />
                    {[1, 2, 3, 4, 5].map((impact) => (
                      <div key={impact} className="pt-0.5 text-center text-[11px] font-semibold text-muted">
                        {impact}
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted">
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/40" /> Low
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-blue-500/40" /> Medium
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-amber-500/50" /> High
                    </span>
                    <span className="inline-flex items-center gap-1">
                      <span className="h-2.5 w-2.5 rounded-sm bg-red-500/50" /> Critical
                    </span>
                  </div>
                </Card>

                <Card className="p-0">
                  <div className="px-4 pt-4">
                    <SectionTitle action={<span className="text-[11px] text-muted">{gData.risks.length} entries</span>}>Risk register</SectionTitle>
                  </div>
                  {gData.risks.length === 0 ? (
                    <EmptyState title="No risks logged" hint="Use “Add risk” to capture the first entry in your register." icon={Scale} />
                  ) : (
                    <TableWrap>
                      <thead>
                        <tr className="border-b border-line/70">
                          <Th>Risk</Th>
                          <Th>Category</Th>
                          <Th>Score</Th>
                          <Th>Status</Th>
                          <Th>Owner</Th>
                          <Th />
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line/50">
                        {gData.risks.map((r) => (
                          <tr key={r.id}>
                            <Td className="max-w-[280px]">
                              <button
                                type="button"
                                className="text-left"
                                onClick={() => {
                                  setEditingRisk(r);
                                  setRiskModalOpen(true);
                                }}
                              >
                                <p className="font-medium hover:text-accent">{r.title}</p>
                                <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted">{r.description}</p>
                              </button>
                            </Td>
                            <Td>
                              <Pill label={r.category} tone="blue" />
                            </Td>
                            <Td>
                              <div className="flex items-center gap-1.5">
                                <Pill label={`${r.score} · ${r.level}`} tone={riskTone(r.level)} />
                                <span className="text-[10px] text-muted">
                                  {r.likelihood}×{r.impact}
                                </span>
                              </div>
                            </Td>
                            <Td>
                              <select
                                className="input w-auto py-1 text-[12px]"
                                value={r.status}
                                disabled={busy === `risk-${r.id}-status`}
                                onChange={(e) => moveRisk(r, e.target.value)}
                                aria-label={`Set status for ${r.title}`}
                              >
                                {RISK_STATUSES.map((s) => (
                                  <option key={s} value={s}>
                                    {s}
                                  </option>
                                ))}
                              </select>
                            </Td>
                            <Td>
                              <span className="text-[12px] text-muted">{r.owner ?? "—"}</span>
                            </Td>
                            <Td>
                              {isAdmin ? (
                                <button type="button" className="rounded-md p-1.5 text-muted hover:bg-red-500/10 hover:text-red-500" aria-label={`Delete ${r.title}`} disabled={busy === `risk-${r.id}-del`} onClick={() => deleteRisk(r)}>
                                  <Trash2 size={14} />
                                </button>
                              ) : null}
                            </Td>
                          </tr>
                        ))}
                      </tbody>
                    </TableWrap>
                  )}
                </Card>
              </div>

              <Card>
                <SectionTitle action={<span className="text-[11px] text-muted">Review marks a policy enforced</span>}>Governance policies</SectionTitle>
                <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                  {gData.policies.map((p) => (
                    <div key={p.id} className="flex flex-col gap-2 rounded-xl border border-line/70 bg-bg/40 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[13px] font-semibold">{p.name}</p>
                          <p className="text-[11px] text-muted">{p.category}</p>
                        </div>
                        <StatusPill label={p.status} tone={p.status === "Enforced" ? "emerald" : p.status === "Review" ? "amber" : "gray"} />
                      </div>
                      <p className="text-xs leading-relaxed text-muted">{p.description}</p>
                      <div className="mt-auto space-y-1.5">
                        <div className="flex items-baseline justify-between text-[11px]">
                          <span className="text-muted">Compliance rate</span>
                          <span className="font-semibold">{p.compliance_rate}%</span>
                        </div>
                        <Meter value={p.compliance_rate} />
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] text-muted">
                            {p.owner ?? "Unowned"} · {p.last_reviewed_at ? `reviewed ${timeAgo(p.last_reviewed_at)}` : "never reviewed"}
                          </span>
                          <button type="button" className="btn-ghost px-2 py-1 text-[11px]" disabled={busy === `pol-${p.id}`} onClick={() => reviewPolicy(p)}>
                            <BookOpen size={12} /> Review
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </>
          ) : null}
        </div>
      ) : null}

      <RiskModal
        open={riskModalOpen}
        onClose={() => setRiskModalOpen(false)}
        risk={editingRisk}
        onSaved={() => {
          governance.reload();
          compliance.reload();
        }}
      />
    </div>
  );
}

function RiskModal({ open, onClose, risk, onSaved }: { open: boolean; onClose: () => void; risk: RiskItem | null; onSaved: () => void }) {
  const { busy, run } = useAction();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<RiskItem["category"]>("Operational");
  const [likelihood, setLikelihood] = useState(3);
  const [impact, setImpact] = useState(3);
  const [owner, setOwner] = useState("");
  const [plan, setPlan] = useState("");
  const [status, setStatus] = useState<RiskItem["status"]>("Open");
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);

  const key = open ? (risk ? risk.id : "new") : null;
  if (key !== hydratedFor) {
    setHydratedFor(key);
    if (open) {
      setTitle(risk?.title ?? "");
      setDescription(risk?.description ?? "");
      setCategory(risk?.category ?? "Operational");
      setLikelihood(risk?.likelihood ?? 3);
      setImpact(risk?.impact ?? 3);
      setOwner(risk?.owner ?? "");
      setPlan(risk?.mitigation_plan ?? "");
      setStatus(risk?.status ?? "Open");
    }
  }

  const submit = async () => {
    const payload = { title, description, category, likelihood, impact, owner, mitigation_plan: plan, status };
    const result = await run(
      "save-risk",
      () => (risk ? api.patch<RiskItem>(`/api/governance/risks/${risk.id}`, payload) : api.post<RiskItem>("/api/governance/risks", payload)),
      risk ? "Risk updated" : "Risk added to the register",
    );
    if (result) {
      onSaved();
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={risk ? "Edit risk" : "Add risk"}
      width="max-w-xl"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy === "save-risk" || title.trim().length < 3} onClick={submit}>
            {busy === "save-risk" ? "Saving…" : risk ? "Save changes" : "Add risk"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="risk-title">
            Title
          </label>
          <input id="risk-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Single admin account for billing platform" />
        </div>
        <div>
          <label className="label" htmlFor="risk-desc">
            Description
          </label>
          <textarea id="risk-desc" className="input min-h-[70px]" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Drivers, affected assets and potential business impact" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="risk-category">
              Category
            </label>
            <select id="risk-category" className="input" value={category} onChange={(e) => setCategory(e.target.value as RiskItem["category"])}>
              {RISK_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="risk-owner">
              Owner
            </label>
            <input id="risk-owner" className="input" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="Defaults to you" />
          </div>
          <div>
            <label className="label" htmlFor="risk-likelihood">
              Likelihood (1–5)
            </label>
            <select id="risk-likelihood" className="input" value={likelihood} onChange={(e) => setLikelihood(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="risk-impact">
              Impact (1–5)
            </label>
            <select id="risk-impact" className="input" value={impact} onChange={(e) => setImpact(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex items-center justify-between rounded-xl border border-line/70 bg-bg/40 px-3 py-2 text-[13px]">
          <span className="text-muted">Calculated score</span>
          <Pill label={`${likelihood * impact} · ${likelihood * impact >= 15 ? "Critical" : likelihood * impact >= 9 ? "High" : likelihood * impact >= 4 ? "Medium" : "Low"}`} tone={likelihood * impact >= 15 ? "red" : likelihood * impact >= 9 ? "amber" : likelihood * impact >= 4 ? "blue" : "emerald"} />
        </div>
        {risk ? (
          <div>
            <label className="label" htmlFor="risk-status">
              Status
            </label>
            <select id="risk-status" className="input" value={status} onChange={(e) => setStatus(e.target.value as RiskItem["status"])}>
              {RISK_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        ) : null}
        <div>
          <label className="label" htmlFor="risk-plan">
            Mitigation plan
          </label>
          <textarea id="risk-plan" className="input min-h-[70px]" value={plan} onChange={(e) => setPlan(e.target.value)} placeholder="Actions, owners and target dates" />
        </div>
      </div>
    </Modal>
  );
}
