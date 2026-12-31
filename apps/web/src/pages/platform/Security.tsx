import { useMemo, useState } from "react";
import {
  Activity,
  AlertOctagon,
  Ban,
  Bug,
  CheckCircle2,
  Crosshair,
  FileSearch,
  Fingerprint,
  KeyRound,
  Lock,
  RefreshCw,
  ScanSearch,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Siren,
  Unlock,
} from "lucide-react";
import type { SecurityAssessment, SecurityEvent, SecurityOverview } from "@pulsedesk/shared/types";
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
import { formatDateTime, timeAgo } from "../../utils/format";
import { Loading, Meter, ScoreRing, StatusPill, TableWrap, Td, Th, humanize, riskTone, useAction } from "./ui";

type TabId = "overview" | "events" | "assessment" | "indicators";

const TABS: Array<{ id: TabId; label: string; icon: typeof Shield }> = [
  { id: "overview", label: "Overview", icon: Shield },
  { id: "events", label: "Security Events", icon: Siren },
  { id: "assessment", label: "Cybersecurity Assessment", icon: ScanSearch },
  { id: "indicators", label: "Threat Indicators", icon: Fingerprint },
];

const EVENT_ACTIONS: Array<{ action: string; label: string; icon: typeof Shield; danger?: boolean }> = [
  { action: "investigate", label: "Start investigation", icon: FileSearch },
  { action: "contain", label: "Contain threat", icon: ShieldAlert, danger: true },
  { action: "isolate_device", label: "Isolate device", icon: Ban, danger: true },
  { action: "release_device", label: "Release device", icon: Unlock },
  { action: "rotate_credentials", label: "Rotate credentials", icon: KeyRound },
  { action: "collect_forensics", label: "Collect forensics", icon: Bug },
  { action: "block_ip", label: "Block source IP", icon: Crosshair },
  { action: "resolve", label: "Resolve event", icon: CheckCircle2 },
  { action: "false_positive", label: "Mark false positive", icon: CheckCircle2 },
];

const SEVERITIES = ["all", "Critical", "High", "Medium", "Low"];
const STATUSES = ["all", "New", "Investigating", "Contained", "Resolved", "False Positive"];

export default function Security() {
  const [tab, setTab] = useState<TabId>("overview");
  const overview = useApi<SecurityOverview>(() => api.get("/api/security/overview"), []);
  const assessment = useApi<SecurityAssessment>(() => api.get("/api/security/assessment"), []);
  const { busy, run } = useAction();
  const [selectedEvent, setSelectedEvent] = useState<SecurityEvent | null>(null);
  const [severityFilter, setSeverityFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  const data = overview.data;
  const assessmentData = assessment.data;
  const events = data?.events ?? [];
  const liveSelected = selectedEvent ? events.find((e) => e.id === selectedEvent.id) ?? selectedEvent : null;

  const filteredEvents = useMemo(
    () =>
      events.filter((e) => {
        if (severityFilter !== "all" && e.severity !== severityFilter) return false;
        if (statusFilter !== "all" && e.status !== statusFilter) return false;
        return true;
      }),
    [events, severityFilter, statusFilter],
  );

  const doEventAction = async (event: SecurityEvent, action: string, label: string) => {
    if ((action === "isolate_device" || action === "resolve" || action === "false_positive" || action === "contain") && !window.confirm(`${label}? This will update the event and any linked device.`)) return;
    const updated = await run(
      `ev-${event.id}-${action}`,
      () => api.post<SecurityEvent>(`/api/security/events/${event.id}/action`, { action }),
      `${label} — ${event.title}`,
    );
    if (updated) {
      overview.reload();
      setSelectedEvent(updated);
    }
  };

  const rescan = async () => {
    const result = await run("scan", () => api.post<SecurityAssessment>("/api/security/assessment/scan"), (res) => `Assessment refreshed — score ${res.score}/100 (${res.grade})`);
    if (result) {
      assessment.reload();
      overview.reload();
    }
  };

  return (
    <div>
      <PageHeader
        title="Security Operations"
        subtitle="PulseDetect threat stream with MITRE ATT&CK mapping, zero-trust posture, indicators and full cybersecurity assessment."
        actions={
          <>
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                overview.reload();
                assessment.reload();
              }}
            >
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="btn" disabled={busy === "scan"} onClick={rescan}>
              <ScanSearch size={15} /> {busy === "scan" ? "Scanning…" : "Run assessment scan"}
            </button>
          </>
        }
      />

      <Tabs
        tabs={TABS.map((t) => ({
          id: t.id,
          label: t.label,
          icon: t.icon,
          count: t.id === "events" ? (data ? data.open_events : undefined) : t.id === "indicators" ? (data?.indicators.length ?? undefined) : undefined,
        }))}
        active={tab}
        onChange={(id) => setTab(id as TabId)}
        className="mb-5"
      />

      {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}
      {overview.loading && !data ? <Loading label="Loading security operations…" /> : null}

      {tab === "overview" && data ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Posture score" value={data.posture_score} hint="0–100 overall" icon={ShieldCheck} tone={data.posture_score >= 80 ? "emerald" : "amber"} />
            <StatCard label="Zero-trust score" value={data.zero_trust_score} hint={`${data.pillars.length} pillars`} icon={Lock} tone="indigo" />
            <StatCard label="Open events" value={data.open_events} hint={`${data.critical_events} critical`} icon={Siren} tone={data.open_events > 0 ? "red" : "emerald"} />
            <StatCard label="Contained today" value={data.contained_today} hint="Closed in 24h" icon={CheckCircle2} tone="emerald" />
            <StatCard label="Avg response" value={`${Math.round(data.avg_response_seconds / 60)}m`} hint={`${data.avg_response_seconds}s mean`} icon={Activity} tone="blue" />
            <StatCard label="Detection rate" value={`${data.detection_rate}%`} hint="MITRE-mapped detections" icon={Crosshair} tone="amber" />
          </div>

          <div className="grid gap-4 xl:grid-cols-[2fr_3fr]">
            <Card className="flex flex-col items-center justify-center gap-4 py-6">
              <ScoreRing value={data.posture_score} size={150} stroke={12} sublabel="Security posture" />
              <div className="grid w-full grid-cols-2 gap-3">
                <div className="rounded-xl border border-line/70 bg-bg/40 p-3 text-center">
                  <p className="caps">Zero trust</p>
                  <p className="mt-1 text-lg font-bold">{data.zero_trust_score}%</p>
                </div>
                <div className="rounded-xl border border-line/70 bg-bg/40 p-3 text-center">
                  <p className="caps">Detection</p>
                  <p className="mt-1 text-lg font-bold">{data.detection_rate}%</p>
                </div>
              </div>
            </Card>
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">Zero-trust pillars</span>}>Pillar posture</SectionTitle>
              <div className="grid gap-3 sm:grid-cols-2">
                {data.pillars.map((p) => (
                  <div key={p.id} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-[13px] font-semibold">{p.name}</p>
                        <p className="mt-0.5 text-[11px] text-muted">{p.detail}</p>
                      </div>
                      <Pill label={p.status} tone={p.status === "Pass" ? "emerald" : p.status === "Warning" ? "amber" : "red"} />
                    </div>
                    <div className="mt-2 flex items-center gap-2">
                      <Meter value={(p.score / Math.max(1, p.max_score)) * 100} className="flex-1" />
                      <span className="text-[11px] font-semibold">
                        {p.score}/{p.max_score}
                      </span>
                    </div>
                    <ul className="mt-2 space-y-1">
                      {p.checks.map((c) => (
                        <li key={c.name} className="flex items-start gap-1.5 text-[11px] text-muted">
                          {c.passed ? <CheckCircle2 size={12} className="mt-0.5 shrink-0 text-emerald-500" /> : <AlertOctagon size={12} className="mt-0.5 shrink-0 text-red-500" />}
                          <span className={c.passed ? "" : "text-ink"}>{c.name}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <SectionTitle action={<span className="text-[11px] text-muted">MITRE ATT&amp;CK tactics</span>}>Detection coverage</SectionTitle>
              <div className="space-y-3">
                {data.mitre_coverage.map((m) => (
                  <div key={m.tactic}>
                    <div className="mb-1 flex items-baseline justify-between text-xs">
                      <span className="font-medium">{m.tactic}</span>
                      <span className="text-muted">
                        {m.detections} detection{m.detections === 1 ? "" : "s"} · {m.coverage}%
                      </span>
                    </div>
                    <Meter value={m.coverage} />
                  </div>
                ))}
              </div>
            </Card>
            <Card>
              <SectionTitle action={<button type="button" className="text-xs font-medium text-accent hover:underline" onClick={() => setTab("events")}>All events</button>}>Latest events</SectionTitle>
              {events.length === 0 ? (
                <EmptyState title="No security events" hint="Nothing has been detected yet." icon={ShieldCheck} />
              ) : (
                <div className="divide-y divide-line/60">
                  {[...events]
                    .sort((a, b) => new Date(b.detected_at).getTime() - new Date(a.detected_at).getTime())
                    .slice(0, 5)
                    .map((e) => (
                      <button key={e.id} type="button" className="flex w-full items-start gap-3 py-2.5 text-left first:pt-0 last:pb-0 hover:opacity-80" onClick={() => setSelectedEvent(e)}>
                        <Pill label={e.severity} tone={riskTone(e.severity)} />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[13px] font-medium">{e.title}</p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {e.category} · {e.device_name ?? e.user_email ?? "Unknown asset"} · {timeAgo(e.detected_at)}
                          </p>
                        </div>
                        <StatusPill label={e.status} />
                      </button>
                    ))}
                </div>
              )}
            </Card>
          </div>
        </div>
      ) : null}

      {tab === "events" && data ? (
        <div className="space-y-4">
          <Card>
            <div className="flex flex-wrap items-center gap-2">
              <select className="input w-auto" value={severityFilter} onChange={(e) => setSeverityFilter(e.target.value)} aria-label="Filter severity">
                {SEVERITIES.map((o) => (
                  <option key={o} value={o}>
                    {o === "all" ? "All severities" : o}
                  </option>
                ))}
              </select>
              <select className="input w-auto" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter status">
                {STATUSES.map((o) => (
                  <option key={o} value={o}>
                    {o === "all" ? "All statuses" : o}
                  </option>
                ))}
              </select>
              <span className="text-[11px] text-muted">
                {filteredEvents.length} of {events.length} events
              </span>
            </div>
          </Card>
          <Card className="p-0">
            {filteredEvents.length === 0 ? (
              <EmptyState title="No events match these filters" hint="Adjust the severity or status filters." icon={Shield} />
            ) : (
              <TableWrap>
                <thead>
                  <tr className="border-b border-line/70">
                    <Th>Event</Th>
                    <Th>Severity</Th>
                    <Th>Status</Th>
                    <Th>Asset / user</Th>
                    <Th>MITRE</Th>
                    <Th>Detected</Th>
                    <Th>Actions</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {filteredEvents.map((e) => (
                    <tr key={e.id} className="cursor-pointer transition-colors hover:bg-bg/50" onClick={() => setSelectedEvent(e)}>
                      <Td>
                        <p className="font-medium">{e.title}</p>
                        <p className="text-[11px] text-muted">
                          {e.category} · {e.confidence}% confidence
                        </p>
                      </Td>
                      <Td>
                        <Pill label={e.severity} tone={riskTone(e.severity)} />
                      </Td>
                      <Td>
                        <StatusPill label={e.status} />
                      </Td>
                      <Td>
                        <p>{e.device_name ?? "—"}</p>
                        <p className="text-[11px] text-muted">{e.user_email ?? e.source_ip ?? "—"}</p>
                      </Td>
                      <Td>
                        <span className="text-[12px] text-muted">{e.mitre_technique ?? "—"}</span>
                      </Td>
                      <Td>
                        <span className="text-[12px] text-muted">{timeAgo(e.detected_at)}</span>
                      </Td>
                      <Td>
                        <span className="text-[11px] text-muted">{e.actions_taken.length} logged</span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>
        </div>
      ) : null}

      {tab === "assessment" ? (
        <div className="space-y-5">
          {assessment.error ? <ErrorState error={assessment.error} onRetry={assessment.reload} /> : null}
          {assessment.loading && !assessmentData ? <Loading label="Loading cybersecurity assessment…" /> : null}
          {assessmentData ? (
            <>
              <div className="grid gap-4 lg:grid-cols-[minmax(280px,1fr)_2fr]">
                <Card className="flex flex-col items-center justify-center gap-3 py-6">
                  <ScoreRing value={assessmentData.score} size={160} stroke={13} sublabel={`Grade ${assessmentData.grade}`} />
                  <p className="text-xs text-muted">Assessed {timeAgo(assessmentData.assessed_at)}</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <Pill label={`${assessmentData.vulnerabilities.filter((v) => v.status === "Open").length} open CVEs`} tone={assessmentData.vulnerabilities.some((v) => v.status === "Open") ? "amber" : "emerald"} />
                    <Pill label={`${assessmentData.recommendations.length} recommendations`} tone="blue" />
                  </div>
                </Card>
                <Card>
                  <SectionTitle>Assessment categories</SectionTitle>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {assessmentData.categories.map((c) => (
                      <div key={c.name} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                        <div className="flex items-baseline justify-between gap-2">
                          <p className="text-[13px] font-semibold">{c.name}</p>
                          <p className="text-[12px] font-semibold">
                            {c.score}/{c.max_score}
                          </p>
                        </div>
                        <Meter value={(c.score / Math.max(1, c.max_score)) * 100} className="mt-1.5" />
                        <p className="mt-1.5 text-[11px] leading-relaxed text-muted">{c.summary}</p>
                        <p className="mt-1 text-[11px] font-medium text-muted">{c.findings} finding{c.findings === 1 ? "" : "s"}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>

              <Card>
                <SectionTitle action={<span className="text-[11px] text-muted">Last pen test {assessmentData.pen_test_summary.last_test ? timeAgo(assessmentData.pen_test_summary.last_test) : "—"}</span>}>Penetration test summary</SectionTitle>
                <p className="text-[13px] leading-relaxed text-muted">{assessmentData.pen_test_summary.summary}</p>
                <p className="mt-1 text-[11px] text-muted">Scope: {assessmentData.pen_test_summary.scope}</p>
                <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(
                    [
                      ["Critical", assessmentData.pen_test_summary.critical, "red"],
                      ["High", assessmentData.pen_test_summary.high, "amber"],
                      ["Medium", assessmentData.pen_test_summary.medium, "blue"],
                      ["Low", assessmentData.pen_test_summary.low, "gray"],
                    ] as const
                  ).map(([label, count, tone]) => (
                    <div key={label} className="rounded-xl border border-line/70 bg-bg/40 p-3 text-center">
                      <p className="text-lg font-bold">{count}</p>
                      <p className="mt-0.5 text-[11px] text-muted">{label}</p>
                      <div className="mt-1.5 flex justify-center">
                        <Pill label={label} tone={tone} />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>

              <div className="grid gap-4 xl:grid-cols-2">
                <Card className="p-0">
                  <div className="px-4 pt-4">
                    <SectionTitle>Vulnerabilities</SectionTitle>
                  </div>
                  <TableWrap>
                    <thead>
                      <tr className="border-b border-line/70">
                        <Th>CVE</Th>
                        <Th>Severity</Th>
                        <Th>CVSS</Th>
                        <Th>Assets</Th>
                        <Th>Status</Th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-line/50">
                      {assessmentData.vulnerabilities.map((v) => (
                        <tr key={v.id}>
                          <Td>
                            <p className="font-medium">{v.cve_id}</p>
                            <p className="text-[11px] text-muted">{v.title}</p>
                          </Td>
                          <Td>
                            <Pill label={v.severity} tone={riskTone(v.severity)} />
                          </Td>
                          <Td>
                            <span className="font-semibold">{v.cvss}</span>
                          </Td>
                          <Td>{v.affected_assets}</Td>
                          <Td>
                            <StatusPill label={v.status} />
                          </Td>
                        </tr>
                      ))}
                    </tbody>
                  </TableWrap>
                </Card>
                <Card>
                  <SectionTitle>Prioritized recommendations</SectionTitle>
                  <div className="space-y-2.5">
                    {assessmentData.recommendations.map((r) => (
                      <div key={r.id} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-semibold text-muted">#{r.priority}</span>
                          <span className="text-[13px] font-semibold">{r.title}</span>
                          <Pill label={`Impact ${r.impact}`} tone={r.impact === "High" ? "red" : r.impact === "Medium" ? "amber" : "gray"} />
                          <Pill label={`Effort ${r.effort}`} tone={r.effort === "Low" ? "emerald" : r.effort === "Medium" ? "amber" : "red"} />
                        </div>
                        <p className="mt-1 text-xs leading-relaxed text-muted">{r.description}</p>
                        <p className="mt-1 text-[11px] font-medium text-muted">{r.category}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {tab === "indicators" && data ? (
        <Card className="p-0">
          {data.indicators.length === 0 ? (
            <EmptyState title="No threat indicators" hint="Indicators are added as events are investigated." icon={Fingerprint} />
          ) : (
            <TableWrap>
              <thead>
                <tr className="border-b border-line/70">
                  <Th>Indicator</Th>
                  <Th>Type</Th>
                  <Th>Threat</Th>
                  <Th>Severity</Th>
                  <Th>Confidence</Th>
                  <Th>Last seen</Th>
                  <Th>Source</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/50">
                {data.indicators.map((ioc) => (
                  <tr key={ioc.id}>
                    <Td>
                      <span className="break-all font-mono text-[12px]">{ioc.indicator}</span>
                    </Td>
                    <Td>
                      <Pill label={ioc.type.toUpperCase()} tone="blue" />
                    </Td>
                    <Td>{ioc.threat_type}</Td>
                    <Td>
                      <Pill label={ioc.severity} tone={riskTone(ioc.severity)} />
                    </Td>
                    <Td>{ioc.confidence}%</Td>
                    <Td>
                      <span className="text-[12px] text-muted">{timeAgo(ioc.last_seen)}</span>
                    </Td>
                    <Td>
                      <span className="text-[12px] text-muted">{ioc.source}</span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
        </Card>
      ) : null}

      <Modal
        open={Boolean(liveSelected)}
        onClose={() => setSelectedEvent(null)}
        title={liveSelected ? liveSelected.title : "Security event"}
        width="max-w-2xl"
        footer={
          liveSelected ? (
            <div className="flex flex-wrap justify-end gap-2">
              {EVENT_ACTIONS.filter((a) => {
                if (liveSelected.status === "Resolved" || liveSelected.status === "False Positive") return false;
                if (a.action === "release_device") return Boolean(liveSelected.device_id);
                if (a.action === "isolate_device") return Boolean(liveSelected.device_id);
                if (a.action === "block_ip") return Boolean(liveSelected.source_ip);
                if (a.action === "resolve" || a.action === "false_positive") return liveSelected.status !== "Contained";
                return true;
              }).map((a) => {
                const Icon = a.icon;
                return (
                  <button
                    key={a.action}
                    type="button"
                    className={a.danger ? "btn bg-red-500/90 text-white hover:bg-red-500" : "btn-ghost"}
                    disabled={busy === `ev-${liveSelected.id}-${a.action}`}
                    onClick={() => doEventAction(liveSelected, a.action, a.label)}
                  >
                    <Icon size={14} /> {busy === `ev-${liveSelected.id}-${a.action}` ? "Working…" : a.label}
                  </button>
                );
              })}
            </div>
          ) : null
        }
      >
        {liveSelected ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill label={liveSelected.severity} tone={riskTone(liveSelected.severity)} />
              <StatusPill label={liveSelected.status} />
              <Pill label={liveSelected.category} tone="blue" />
              <Pill label={`${liveSelected.confidence}% confidence`} tone="indigo" />
            </div>
            <p className="text-[13px] leading-relaxed text-muted">{liveSelected.description}</p>
            <div className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
              <Field label="Device" value={liveSelected.device_name ?? "—"} />
              <Field label="User" value={liveSelected.user_email ?? "—"} />
              <Field label="Source IP" value={liveSelected.source_ip ?? "—"} />
              <Field label="MITRE technique" value={liveSelected.mitre_technique ?? "—"} />
              <Field label="Detected" value={formatDateTime(liveSelected.detected_at)} />
              <Field label="Response time" value={liveSelected.response_time_seconds === null ? "Awaiting response" : `${liveSelected.response_time_seconds}s`} />
            </div>
            <div>
              <p className="caps mb-2">Response timeline</p>
              {liveSelected.actions_taken.length === 0 ? (
                <p className="text-xs text-muted">No analyst actions recorded yet. Start with “Start investigation” or contain the threat.</p>
              ) : (
                <ol className="space-y-2.5 border-l border-line/70 pl-4">
                  {[...liveSelected.actions_taken].reverse().map((a, idx) => (
                    <li key={`${a.action}-${a.at}-${idx}`} className="relative">
                      <span className="absolute -left-[22px] top-1.5 h-2 w-2 rounded-full bg-accent ring-4 ring-surface" />
                      <p className="text-[13px] font-semibold">{humanize(a.action)}</p>
                      <p className="text-xs leading-relaxed text-muted">{a.detail}</p>
                      <p className="mt-0.5 text-[11px] text-muted">
                        {a.by} · {timeAgo(a.at)}
                      </p>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/50 py-1.5">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}
