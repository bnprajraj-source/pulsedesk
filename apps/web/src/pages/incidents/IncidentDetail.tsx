import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { AuditLog, Incident, IncidentComment, TicketPriority } from "@pulsedesk/shared/types";
import type { IncidentInvestigation } from "@pulsedesk/shared/platform/router";
import { INCIDENT_STATUSES, TICKET_PRIORITIES } from "@pulsedesk/shared/constants";
import { api, errorMessage } from "../../services/api";
import { useApi } from "../../hooks/useApi";
import { useRefreshBus } from "../../hooks/useSocket";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { IncidentStatusBadge, PriorityBadge } from "../../components/common/Badge";
import { ErrorState } from "../../components/common/ErrorState";
import { Skeleton } from "../../components/common/Skeleton";
import { ArrowLeft, ArrowRight, CheckCircle2, Clock, ExternalLink, LifeBuoy, RefreshCw, Server as ServerIcon, ShieldAlert, Sparkles } from "lucide-react";
import { formatDateTime, timeAgo } from "../../utils/format";

interface EngineerRow {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

export default function IncidentDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { role } = useAuth();
  const toast = useToast();
  const canEdit = role === "ADMIN" || role === "ENGINEER";

  const incidentState = useApi<Incident>(() => api.get<Incident>(`/api/incidents/${id}`), [id]);
  const commentsState = useApi<IncidentComment[]>(
    () => api.get<IncidentComment[]>(`/api/incidents/${id}/comments`),
    [id],
  );
  const historyState = useApi<AuditLog[]>(() => api.get<AuditLog[]>(`/api/incidents/${id}/history`), [id]);
  const engineersState = useApi<EngineerRow[]>(
    () => (canEdit ? api.get<EngineerRow[]>("/api/engineers") : Promise.resolve([])),
    [canEdit],
  );
  useRefreshBus(() => {
    incidentState.reload();
    commentsState.reload();
    historyState.reload();
  });

  const incident = incidentState.data;
  const [rootCause, setRootCause] = useState("");
  const [notes, setNotes] = useState("");
  const [commentDraft, setCommentDraft] = useState("");
  const [posting, setPosting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setRootCause(incident?.root_cause ?? "");
    setNotes(incident?.resolution_notes ?? "");
  }, [incident]);

  const patch = async (body: Record<string, unknown>, message: string) => {
    setBusy(true);
    try {
      await api.patch<Incident>(`/api/incidents/${id}`, body);
      incidentState.reload();
      toast.success(message);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const saveAnalysis = async () => {
    setSaving(true);
    try {
      await api.patch<Incident>(`/api/incidents/${id}`, {
        root_cause: rootCause.trim() || null,
        resolution_notes: notes.trim() || null,
      });
      incidentState.reload();
      toast.success("Analysis saved");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const postComment = async () => {
    const body = commentDraft.trim();
    if (!body || posting) return;
    setPosting(true);
    try {
      await api.post<IncidentComment>(`/api/incidents/${id}/comments`, { body });
      setCommentDraft("");
      commentsState.reload();
      historyState.reload();
      toast.success("Incident note added");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setPosting(false);
    }
  };

  if (incidentState.loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-7 w-1/2" />
        <div className="grid gap-4 lg:grid-cols-3">
          <Skeleton className="h-64 w-full lg:col-span-2" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    );
  }

  if (incidentState.error || !incident) {
    return (
      <ErrorState error={incidentState.error ?? new Error("Incident not found")} onRetry={incidentState.reload} title="Couldn't load this incident" />
    );
  }

  const resolved = incident.resolved_at !== null;
  const linkedAlerts = [...(incident.alerts ?? [])].sort(
    (left, right) => Date.parse(left.opened_at) - Date.parse(right.opened_at),
  );
  const incidentComments = [...(commentsState.data ?? [])].sort(
    (left, right) => Date.parse(left.created_at) - Date.parse(right.created_at),
  );

  return (
    <div>
      <button
        type="button"
        className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-muted transition-colors hover:text-ink"
        onClick={() => navigate("/incidents")}
      >
        <ArrowLeft size={14} /> All incidents
      </button>

      {/* header */}
      <div className="card mb-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <PriorityBadge priority={incident.priority} />
              <IncidentStatusBadge status={incident.status} />
            </div>
            <h1 className="mt-2 text-xl font-semibold leading-snug tracking-tight">{incident.title}</h1>
            <p className="mt-1 text-[12px] text-muted">Started {timeAgo(incident.started_at)}</p>
          </div>

          {canEdit ? (
            <div className="flex flex-col items-start gap-2">
              <span className="caps">Transition status</span>
              <div className="flex flex-wrap gap-1.5" role="group" aria-label="Incident status">
                {INCIDENT_STATUSES.map((status) => (
                  <button
                    key={status}
                    type="button"
                    disabled={busy || status === incident.status}
                    onClick={() => void patch({ status }, `Status → ${status}`)}
                    className={`rounded-full border px-3 py-1 text-[12px] font-medium transition-colors ${
                      status === incident.status
                        ? "border-accent bg-accent text-white"
                        : "border-line bg-surface text-muted hover:text-ink disabled:opacity-40"
                    }`}
                    aria-pressed={status === incident.status}
                  >
                    {status}
                  </button>
                ))}
              </div>
              <label className="mt-1 inline-flex cursor-pointer items-center gap-2 text-[12px] text-muted">
                <input
                  type="checkbox"
                  checked={Boolean(incident.is_public)}
                  disabled={busy}
                  onChange={(e) =>
                    void patch(
                      { is_public: e.target.checked },
                      e.target.checked ? "Incident published to status page" : "Incident hidden from status page",
                    )
                  }
                  className="h-3.5 w-3.5 accent-[rgb(var(--accent))]"
                />
                Show on public status page
              </label>
            </div>
          ) : (
            <p className="rounded-lg border border-line bg-bg px-3 py-2 text-[12px] text-muted">
              View-only access — incident changes are made by administrators and engineers.
            </p>
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <IncidentInvestigationCard
            incidentId={incident.id}
            canEdit={canEdit}
            onUseCause={(cause) => void patch({ root_cause: cause }, "Root cause updated from AI investigation")}
          />

          <section className="card p-4" aria-label="Description">
            <h2 className="caps mb-2">Summary</h2>
            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-ink/90">
              {incident.description || "No description recorded."}
            </p>
          </section>

          <section className="card p-4" aria-label="Related monitoring alerts">
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="caps">Related alerts</h2>
              <span className="text-[11px] text-muted">{linkedAlerts.length} records · latest 100 shown</span>
            </div>
            {linkedAlerts.length === 0 ? (
              <p className="text-[12px] text-muted">No monitoring alerts are linked to this incident.</p>
            ) : (
              <ol className="space-y-2">
                {linkedAlerts.map((alert) => (
                  <li key={alert.id} className="rounded-lg border border-line bg-bg p-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <PriorityBadge priority={alert.severity} />
                      <span className="text-[12px] font-medium">{alert.alert_type.replace(/_/g, " ")}</span>
                      <span className="ml-auto text-[11px] text-muted">{alert.status}</span>
                    </div>
                    <p className="mt-1 text-[12px] text-ink/90">{alert.message}</p>
                    <p className="mt-1 text-[11px] text-muted">
                      {alert.server?.name ?? "Unknown server"} · {formatDateTime(alert.opened_at)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="card p-4" aria-label="Incident collaboration notes">
            <h2 className="caps mb-3">Collaboration notes</h2>
            {commentsState.loading ? (
              <Skeleton className="h-20 w-full" />
            ) : commentsState.error ? (
              <ErrorState
                error={commentsState.error}
                onRetry={commentsState.reload}
                title="Couldn't load incident notes"
              />
            ) : incidentComments.length === 0 ? (
              <p className="text-[12px] text-muted">No notes yet. Add investigation updates for the response team.</p>
            ) : (
              <ul className="space-y-4">
                {incidentComments.map((comment) => (
                  <li key={comment.id} className="flex gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="text-[13px] font-medium">{comment.author?.full_name ?? "Unknown user"}</span>
                        <span className="text-[11px] text-muted">{timeAgo(comment.created_at)}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink/90">
                        {comment.body}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {canEdit ? (
              <form
                className="mt-4 border-t border-line pt-4"
                onSubmit={(event) => {
                  event.preventDefault();
                  void postComment();
                }}
              >
                <label className="label" htmlFor="incident-comment">
                  Add an internal note
                </label>
                <textarea
                  id="incident-comment"
                  className="input min-h-[84px] resize-y"
                  value={commentDraft}
                  onChange={(event) => setCommentDraft(event.target.value)}
                  maxLength={5000}
                  disabled={posting}
                  placeholder="Share investigation findings or response updates…"
                />
                <div className="mt-2 flex justify-end">
                  <button type="submit" className="btn px-3 py-1.5 text-[13px]" disabled={posting || !commentDraft.trim()}>
                    {posting ? "Posting…" : "Add note"}
                  </button>
                </div>
              </form>
            ) : (
              <p className="mt-4 border-t border-line pt-3 text-[11px] text-muted">
                View-only access — only administrators and engineers can add notes.
              </p>
            )}
          </section>

          <section className="card p-4" aria-label="Root cause and resolution">
            <h2 className="caps mb-3">Root cause &amp; resolution</h2>
            <div className="space-y-3">
              <div>
                <label className="label" htmlFor="inc-root-cause">
                  Root cause
                </label>
                <textarea
                  id="inc-root-cause"
                  className="input min-h-[90px] resize-y"
                  placeholder="What actually caused the incident?"
                  value={rootCause}
                  onChange={(e) => setRootCause(e.target.value)}
                  disabled={!canEdit || busy}
                />
              </div>
              <div>
                <label className="label" htmlFor="inc-notes">
                  Resolution notes
                </label>
                <textarea
                  id="inc-notes"
                  className="input min-h-[90px] resize-y"
                  placeholder="Actions taken, fixes applied, follow-ups…"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  disabled={!canEdit || busy}
                />
              </div>
              {canEdit ? (
                <div className="flex justify-end">
                  <button type="button" className="btn" disabled={saving || busy} onClick={() => void saveAnalysis()}>
                    {saving ? "Saving…" : "Save analysis"}
                  </button>
                </div>
              ) : null}
            </div>
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-4" aria-label="Incident details">
            <h2 className="caps mb-1">Details</h2>
            <dl className="divide-y divide-line">
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-[11px] uppercase tracking-wider text-muted">Server</dt>
                <dd className="text-[13px]">
                  {incident.server ? (
                    <Link to="/monitoring" className="inline-flex items-center gap-1 text-accent hover:underline">
                      <ServerIcon size={13} /> {incident.server.name}
                    </Link>
                  ) : (
                    <span className="text-muted">Platform-wide</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-[11px] uppercase tracking-wider text-muted">Lead</dt>
                <dd className="text-[13px]">
                  {canEdit ? (
                    <select
                      className="input max-w-[170px] py-1"
                      value={incident.assignee_id ?? ""}
                      disabled={busy}
                      onChange={(e) => void patch({ assignee_id: e.target.value || null }, "Lead updated")}
                      aria-label="Incident lead"
                    >
                      <option value="">Unassigned</option>
                      {(engineersState.data ?? []).map((engineer) => (
                        <option key={engineer.id} value={engineer.id}>
                          {engineer.full_name}
                        </option>
                      ))}
                    </select>
                  ) : (
                    incident.assignee?.full_name ?? <span className="text-muted">Unassigned</span>
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-[11px] uppercase tracking-wider text-muted">Priority</dt>
                <dd>
                  {canEdit ? (
                    <select
                      className="input max-w-[130px] py-1"
                      value={incident.priority}
                      disabled={busy}
                      onChange={(e) => void patch({ priority: e.target.value as TicketPriority }, "Priority updated")}
                      aria-label="Incident priority"
                    >
                      {TICKET_PRIORITIES.map((p) => (
                        <option key={p} value={p}>
                          {p}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <PriorityBadge priority={incident.priority} />
                  )}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-3 py-2">
                <dt className="text-[11px] uppercase tracking-wider text-muted">Related ticket</dt>
                <dd className="text-[13px]">
                  {incident.related_ticket ? (
                    <Link to={`/tickets/${incident.related_ticket.id}`} className="inline-flex items-center gap-1 text-accent hover:underline">
                      <ExternalLink size={13} /> #{incident.related_ticket.number}
                    </Link>
                  ) : (
                    <span className="text-muted">None</span>
                  )}
                </dd>
              </div>
            </dl>
          </section>

          <section className="card p-4" aria-label="Timeline">
            <h2 className="caps mb-3">Timeline</h2>
            <ol className="relative space-y-4 border-l border-line pl-4">
              <li className="relative">
                <span className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-surface bg-red-500" />
                <p className="text-[13px] font-medium">Incident started</p>
                <p className="text-[11px] text-muted">{formatDateTime(incident.started_at)}</p>
              </li>
              {resolved ? (
                <li className="relative">
                  <span className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-surface bg-emerald-500" />
                  <p className="text-[13px] font-medium">Incident resolved</p>
                  <p className="text-[11px] text-muted">{formatDateTime(incident.resolved_at)}</p>
                </li>
              ) : (
                <li className="relative">
                  <span className="absolute -left-[23px] top-1 h-3 w-3 rounded-full border-2 border-surface bg-muted" />
                  <p className="text-[13px] font-medium text-muted">Ongoing</p>
                  <p className="text-[11px] text-muted">Open for {timeAgo(incident.started_at).replace(" ago", "")}</p>
                </li>
              )}
            </ol>
            <p className="mt-4 flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2 text-[12px] text-muted">
              <LifeBuoy size={14} /> Last updated {timeAgo(incident.updated_at)}
            </p>
          </section>

          <section className="card p-4" aria-label="Incident activity history">
            <h2 className="caps mb-3">Activity history</h2>
            {historyState.loading ? (
              <Skeleton className="h-24 w-full" />
            ) : historyState.error ? (
              <ErrorState
                error={historyState.error}
                onRetry={historyState.reload}
                title="Couldn't load activity history"
              />
            ) : (historyState.data ?? []).length === 0 ? (
              <p className="text-[12px] text-muted">No recorded changes yet.</p>
            ) : (
              <ol className="space-y-3">
                {(historyState.data ?? []).map((entry) => {
                  const changed = Array.isArray(entry.metadata.changed)
                    ? entry.metadata.changed.map(String).join(", ")
                    : null;
                  return (
                    <li key={entry.id} className="border-l-2 border-line pl-3">
                      <p className="text-[12px] font-medium">
                        {entry.action.replace(/\./g, " ").replace(/_/g, " ")}
                      </p>
                      {changed ? <p className="text-[11px] text-muted">Updated: {changed}</p> : null}
                      <p className="text-[11px] text-muted">
                        {entry.actor?.full_name ?? "System"} · {timeAgo(entry.created_at)}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

function IncidentInvestigationCard({
  incidentId,
  canEdit,
  onUseCause,
}: {
  incidentId: string;
  canEdit: boolean;
  onUseCause: (cause: string) => void;
}) {
  const [data, setData] = useState<IncidentInvestigation | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setData(null);
    setError(null);
    setExpanded(false);
  }, [incidentId]);

  const investigate = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.post<IncidentInvestigation>(`/api/incidents/${incidentId}/ai-investigate`);
      setData(res);
    } catch (err) {
      setError(errorMessage(err, "AI investigation failed"));
    } finally {
      setLoading(false);
    }
  };

  const priorityTone = (priority: "Immediate" | "High" | "Medium") =>
    priority === "Immediate" ? "bg-red-500/10 text-red-500" : priority === "High" ? "bg-amber-500/10 text-amber-600 dark:text-amber-400" : "bg-blue-500/10 text-blue-500";

  const timeline = data ? [...data.timeline].sort((a, b) => Date.parse(a.at) - Date.parse(b.at)) : [];

  return (
    <section className="card p-4" aria-label="AI investigation">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-accent/10 text-accent">
            <Sparkles size={16} />
          </span>
          <div>
            <h2 className="caps">AI investigation</h2>
            <p className="text-[11px] text-muted">{data ? data.engine : "PulseReason correlates telemetry, alerts, findings and AIRE predictions"}</p>
          </div>
        </div>
        {data ? (
          <div className="flex items-center gap-1.5">
            <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[11px] font-semibold text-accent">
              {Math.round(data.confidence * 100)}% confidence
            </span>
            <button type="button" className="btn-ghost px-2.5 py-1 text-[12px]" disabled={loading} onClick={() => void investigate()}>
              <RefreshCw size={12} className={loading ? "animate-spin" : ""} /> {loading ? "Analyzing…" : "Re-run"}
            </button>
          </div>
        ) : null}
      </div>

      {!data ? (
        <div className="mt-3">
          <p className="text-[12.5px] leading-relaxed text-muted">
            Build an evidence-backed investigation from the incident record, {""}
            latest server metrics, linked monitoring alerts, security events and AIRE predictive findings — with a likely cause, recommended steps and matching playbooks.
          </p>
          <button type="button" className="btn mt-3" disabled={loading} onClick={() => void investigate()}>
            {loading ? (
              <>
                <RefreshCw size={14} className="animate-spin" /> Investigating…
              </>
            ) : (
              <>
                <Sparkles size={14} /> Run AI investigation
              </>
            )}
          </button>
          {error ? <p className="mt-2 text-[12px] text-red-500">{error}</p> : null}
        </div>
      ) : (
        <div className="mt-3 space-y-3">
          <p className="rounded-lg border border-accent/25 bg-accent/5 p-3 text-[13px] leading-relaxed">{data.summary}</p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-lg border border-line bg-bg p-3">
              <p className="caps mb-1 flex items-center gap-1.5">
                <ShieldAlert size={11} /> Likely cause
              </p>
              <p className="text-[13px] leading-relaxed">{data.likely_cause}</p>
              {canEdit ? (
                <button
                  type="button"
                  className="btn-ghost mt-2 px-2.5 py-1 text-[11px]"
                  onClick={() => onUseCause(data.likely_cause)}
                >
                  <CheckCircle2 size={12} /> Save as root cause
                </button>
              ) : null}
            </div>
            <div className="rounded-lg border border-line bg-bg p-3">
              <p className="caps mb-1">Impact</p>
              <p className="text-[13px] leading-relaxed">{data.impact}</p>
            </div>
          </div>

          {data.recommended_steps.length > 0 ? (
            <div>
              <p className="caps mb-2">Recommended steps</p>
              <ol className="space-y-2">
                {data.recommended_steps.map((step, index) => (
                  <li key={`${step.title}-${index}`} className="flex items-start gap-2.5 rounded-lg border border-line bg-bg p-2.5">
                    <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[10px] font-bold text-accent">
                      {index + 1}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[13px] font-medium">{step.title}</p>
                        <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${priorityTone(step.priority)}`}>{step.priority}</span>
                      </div>
                      <p className="mt-0.5 text-[12px] leading-relaxed text-muted">{step.detail}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}

          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <p className="caps mb-2">Evidence ({data.evidence.length})</p>
              <ul className="space-y-1.5">
                {(expanded ? data.evidence : data.evidence.slice(0, 4)).map((item, index) => (
                  <li key={`${item.source}-${index}`} className="rounded-lg border border-line/70 bg-bg/60 px-2.5 py-2">
                    <p className="text-[10.5px] font-semibold uppercase tracking-wide text-accent">{item.source}</p>
                    <p className="mt-0.5 text-[12px] leading-relaxed text-ink/90">{item.fact}</p>
                  </li>
                ))}
              </ul>
            </div>
            <div>
              <p className="caps mb-2">Correlated timeline</p>
              <ol className="relative space-y-2.5 border-l border-line pl-3">
                {timeline.map((event, index) => (
                  <li key={`${event.at}-${index}`} className="relative">
                    <span className="absolute -left-[17px] top-1.5 h-2 w-2 rounded-full bg-accent" />
                    <p className="text-[12px] leading-snug">{event.event}</p>
                    <p className="mt-0.5 inline-flex items-center gap-1 text-[10.5px] text-muted">
                      <Clock size={10} /> {formatDateTime(event.at)}
                    </p>
                  </li>
                ))}
              </ol>
            </div>
          </div>

          {(data.related_playbooks.length > 0 || data.related_predictions.length > 0) ? (
            <div className="grid gap-3 md:grid-cols-2">
              {data.related_playbooks.length > 0 ? (
                <div>
                  <p className="caps mb-2">Matching playbooks</p>
                  <div className="space-y-1.5">
                    {data.related_playbooks.map((pb) => (
                      <Link key={pb.id} to="/aire/playbooks" className="block rounded-lg border border-line/70 bg-bg/60 px-2.5 py-2 transition-colors hover:border-accent/50">
                        <p className="flex items-center justify-between gap-2 text-[12.5px] font-medium">
                          {pb.name} <ArrowRight size={12} className="shrink-0 text-accent" />
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">{pb.reason}</p>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
              {data.related_predictions.length > 0 ? (
                <div>
                  <p className="caps mb-2">Related predictions</p>
                  <div className="space-y-1.5">
                    {data.related_predictions.map((pred) => (
                      <Link key={pred.id} to="/aire/predictions" className="block rounded-lg border border-line/70 bg-bg/60 px-2.5 py-2 transition-colors hover:border-accent/50">
                        <p className="flex items-center justify-between gap-2 text-[12.5px] font-medium">
                          <span className="min-w-0 truncate">{pred.title}</span>
                          <span className="shrink-0 text-[11px] font-semibold text-amber-500">Risk {pred.risk_score}</span>
                        </p>
                        <p className="mt-0.5 text-[11px] text-muted">Confidence {pred.confidence}%</p>
                      </Link>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {data.evidence.length > 4 ? (
            <button type="button" className="text-[12px] font-medium text-accent hover:underline" onClick={() => setExpanded((v) => !v)}>
              {expanded ? "Show fewer evidence items" : `Show all ${data.evidence.length} evidence items`}
            </button>
          ) : null}
        </div>
      )}
      {error ? <p className="mt-2 text-[12px] text-red-500">{error}</p> : null}
    </section>
  );
}
