import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { AuditLog, Ticket, TicketAttachment, TicketComment, TicketPriority, TicketStatus } from "@pulsedesk/shared/types";
import type { TicketTriage } from "@pulsedesk/shared/platform/router";
import { TICKET_PRIORITIES, TICKET_STATUSES } from "@pulsedesk/shared/constants";
import { api, errorMessage } from "../services/api";
import { useApi } from "../hooks/useApi";
import { useRefreshBus } from "../hooks/useSocket";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { PriorityBadge, StatusBadge } from "../components/common/Badge";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { ErrorState } from "../components/common/ErrorState";
import { Skeleton, SkeletonText } from "../components/common/Skeleton";
import { Spinner } from "../components/common/Spinner";
import { CommentThread } from "../components/tickets/CommentThread";
import { AttachmentList } from "../components/tickets/AttachmentList";
import { Archive, ArrowLeft, CheckCircle2, Clock, Copy, FileText, History as HistoryIcon, Pencil, Plus, RefreshCw, Sparkles, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatDateTime, isPast, timeAgo } from "../utils/format";
import { RichText } from "./platform/ui";

interface EngineerRow {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

function actionIcon(action: string): LucideIcon {
  if (action.includes("archive")) return Archive;
  if (action.includes("attachment")) return FileText;
  if (action.includes("create")) return Plus;
  if (action.includes("comment")) return Pencil;
  if (action.includes("update")) return Pencil;
  return Clock;
}

function MetaRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 py-2">
      <dt className="text-[11px] uppercase tracking-wider text-muted">{label}</dt>
      <dd className="text-right text-[13px]">{children}</dd>
    </div>
  );
}

export default function TicketDetail() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const { role } = useAuth();
  const toast = useToast();
  const isStaff = role === "ADMIN" || role === "ENGINEER";
  const isAdmin = role === "ADMIN";

  const [posting, setPosting] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);

  const ticketState = useApi<Ticket>(() => api.get<Ticket>(`/api/tickets/${id}`), [id]);
  const commentsState = useApi<TicketComment[]>(() => api.get<TicketComment[]>(`/api/tickets/${id}/comments`), [id]);
  const historyState = useApi<AuditLog[]>(() => api.get<AuditLog[]>(`/api/tickets/${id}/history`), [id]);
  const attachmentsState = useApi<TicketAttachment[]>(
    () => api.get<TicketAttachment[]>(`/api/tickets/${id}/attachments`),
    [id],
  );
  const engineersState = useApi<EngineerRow[]>(
    () => (isStaff ? api.get<EngineerRow[]>("/api/engineers") : Promise.resolve([])),
    [isStaff],
  );

  useRefreshBus(() => ticketState.reload());

  const ticket = ticketState.data;

  const patch = async (body: Record<string, unknown>, successMessage: string) => {
    setActionBusy(true);
    try {
      const updated = await api.patch<Ticket>(`/api/tickets/${id}`, body);
      ticketState.reload();
      historyState.reload();
      toast.success(successMessage);
      return updated;
    } catch (error) {
      toast.error(errorMessage(error));
      return null;
    } finally {
      setActionBusy(false);
    }
  };

  const postComment = async (body: string) => {
    setPosting(true);
    try {
      const created = await api.post<TicketComment>(`/api/tickets/${id}/comments`, { body });
      commentsState.reload();
      historyState.reload();
      void created;
    } catch (error) {
      toast.error(errorMessage(error));
      throw error;
    } finally {
      setPosting(false);
    }
  };

  const archive = async () => {
    setActionBusy(true);
    try {
      await api.del(`/api/tickets/${id}`);
      toast.success("Ticket archived");
      navigate("/tickets");
    } catch (error) {
      toast.error(errorMessage(error));
      setActionBusy(false);
      setConfirmArchive(false);
    }
  };

  if (ticketState.loading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-7 w-2/3" />
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="space-y-4 lg:col-span-2">
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-56 w-full" />
          </div>
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    );
  }

  if (ticketState.error || !ticket) {
    return <ErrorState error={ticketState.error ?? new Error("Ticket not found")} onRetry={ticketState.reload} title="Couldn't load this ticket" />;
  }

  const overdue = Boolean(ticket.due_at && !ticket.resolved_at && isPast(ticket.due_at));

  return (
    <div>
      <button type="button" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-muted transition-colors hover:text-ink" onClick={() => navigate("/tickets")}>
        <ArrowLeft size={14} /> All tickets
      </button>

      {/* ------------------------------------------------------- header */}
      <div className="card mb-4 p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[13px] font-medium text-muted tabular-nums">#{ticket.number}</span>
              <StatusBadge status={ticket.status} />
              <PriorityBadge priority={ticket.priority} />
            </div>
            <h1 className="mt-2 text-xl font-semibold leading-snug tracking-tight">{ticket.title}</h1>
            <p className="mt-1 text-[12px] text-muted">
              {ticket.category} · opened {timeAgo(ticket.created_at)} by {ticket.requester?.full_name ?? "unknown"}
            </p>
          </div>

          {isStaff ? (
            <div className="flex flex-wrap items-end gap-2">
              <div>
                <label className="label" htmlFor="td-status">
                  Status
                </label>
                <select
                  id="td-status"
                  className="input min-w-[130px]"
                  value={ticket.status}
                  disabled={actionBusy}
                  onChange={(e) => void patch({ status: e.target.value as TicketStatus }, `Status → ${e.target.value}`)}
                >
                  {TICKET_STATUSES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="td-priority">
                  Priority
                </label>
                <select
                  id="td-priority"
                  className="input min-w-[120px]"
                  value={ticket.priority}
                  disabled={actionBusy}
                  onChange={(e) => void patch({ priority: e.target.value as TicketPriority }, `Priority → ${e.target.value}`)}
                >
                  {TICKET_PRIORITIES.map((p) => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="label" htmlFor="td-assignee">
                  Assignee
                </label>
                <select
                  id="td-assignee"
                  className="input min-w-[160px]"
                  value={ticket.assignee_id ?? ""}
                  disabled={actionBusy}
                  onChange={(e) =>
                    void patch({ assignee_id: e.target.value || null }, e.target.value ? "Ticket reassigned" : "Ticket unassigned")
                  }
                >
                  <option value="">Unassigned</option>
                  {(engineersState.data ?? []).map((engineer) => (
                    <option key={engineer.id} value={engineer.id}>
                      {engineer.full_name}
                    </option>
                  ))}
                </select>
              </div>
              {isAdmin ? (
                <button type="button" className="btn-ghost text-red-500" disabled={actionBusy} onClick={() => setConfirmArchive(true)}>
                  <span className="inline-flex items-center gap-1.5">
                    <Archive size={14} /> Archive
                  </span>
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {/* -------------------------------------------------------- body */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="card p-4" aria-label="Description">
            <h2 className="caps mb-2">Description</h2>
            <p className="whitespace-pre-wrap break-words text-[13px] leading-relaxed text-ink/90">
              {ticket.description || "No description provided."}
            </p>
          </section>

          <AttachmentList
            ticketId={ticket.id}
            attachments={attachmentsState.data ?? []}
            loading={attachmentsState.loading}
            canUpload={role !== "VIEWER"}
            onChanged={() => attachmentsState.reload()}
          />

          <CommentThread
            comments={commentsState.data ?? []}
            loading={commentsState.loading}
            posting={posting}
            onPost={postComment}
          />
        </div>

        <div className="space-y-4">
          {/* meta card */}
          <section className="card p-4" aria-label="Ticket details">
            <h2 className="caps mb-1">Details</h2>
            <dl className="divide-y divide-line">
              <MetaRow label="Requester">{ticket.requester?.full_name ?? "—"}</MetaRow>
              <MetaRow label="Assignee">{ticket.assignee?.full_name ?? <span className="text-muted">Unassigned</span>}</MetaRow>
              <MetaRow label="Category">{ticket.category}</MetaRow>
              <MetaRow label="Created">{formatDateTime(ticket.created_at)}</MetaRow>
              <MetaRow label="Updated">{formatDateTime(ticket.updated_at)}</MetaRow>
              <MetaRow label="SLA due">
                {ticket.due_at ? (
                  <span className={overdue ? "font-semibold text-red-500" : ""}>
                    {formatDateTime(ticket.due_at)}
                    {overdue ? " · Overdue" : ""}
                  </span>
                ) : (
                  <span className="text-muted">—</span>
                )}
              </MetaRow>
              <MetaRow label="Resolved">
                {ticket.resolved_at ? formatDateTime(ticket.resolved_at) : <span className="text-muted">Not yet</span>}
              </MetaRow>
            </dl>
          </section>

          {isStaff ? (
            <TicketTriageCard ticketId={ticket.id} onApply={(body, message) => patch(body, message)} />
          ) : null}

          {/* history timeline */}
          <section className="card p-4" aria-label="History">
            <h2 className="caps mb-3">History</h2>
            {historyState.loading ? (
              <SkeletonText lines={5} />
            ) : historyState.error ? (
              <p className="text-[12px] text-red-500">{errorMessage(historyState.error)}</p>
            ) : (historyState.data ?? []).length === 0 ? (
              <div className="flex items-center gap-2 text-[13px] text-muted">
                <HistoryIcon size={14} /> No recorded changes yet.
              </div>
            ) : (
              <ol className="relative space-y-4 border-l border-line pl-4">
                {(historyState.data ?? []).map((entry) => {
                  const Icon = actionIcon(entry.action);
                  const changed = Array.isArray(entry.metadata?.changed) ? (entry.metadata.changed as string[]) : null;
                  return (
                    <li key={entry.id} className="relative">
                      <span className="absolute -left-[23px] top-0.5 inline-flex h-4 w-4 items-center justify-center rounded-full bg-accent/15 text-accent">
                        <Icon size={10} />
                      </span>
                      <p className="text-[13px] font-medium">
                        {entry.action}
                        {changed && changed.length > 0 ? <span className="font-normal text-muted"> — {changed.join(", ")}</span> : null}
                      </p>
                      <p className="text-[11px] text-muted">
                        {entry.actor?.full_name ?? "System"} · {timeAgo(entry.created_at)}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {ticket.assignee_id ? null : (
            <p className="flex items-center gap-2 rounded-lg border border-dashed border-line px-3 py-2.5 text-[12px] text-muted">
              <UserRound size={14} /> Unassigned — pick an assignee above to route this ticket.
            </p>
          )}
          <Link to="/tickets" className="hidden text-[12px] text-accent hover:underline lg:inline">
            Back to queue
          </Link>
        </div>
      </div>

      {actionBusy && !confirmArchive ? (
        <div className="pointer-events-none fixed bottom-4 right-4 z-50 flex items-center gap-2 rounded-full border border-line bg-surface px-3 py-1.5 text-[12px] shadow-lg">
          <Spinner size={13} className="text-accent" /> Saving…
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmArchive}
        title="Archive ticket?"
        message={`Ticket #${ticket.number} will be removed from the queue. The record is kept for audit purposes but hidden from lists.`}
        confirmLabel="Archive"
        danger
        loading={actionBusy}
        onConfirm={() => void archive()}
        onClose={() => setConfirmArchive(false)}
      />
    </div>
  );
}

function TriageRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b border-line/60 py-2 last:border-0">
      <span className="text-[11px] uppercase tracking-wider text-muted">{label}</span>
      <span className="text-right text-[12.5px]">{children}</span>
    </div>
  );
}

function TicketTriageCard({
  ticketId,
  onApply,
}: {
  ticketId: string;
  onApply: (body: Record<string, unknown>, message: string) => Promise<unknown>;
}) {
  const toast = useToast();
  const [data, setData] = useState<TicketTriage | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setData(null);
    setError(null);
  }, [ticketId]);

  const runTriage = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.post<TicketTriage>(`/api/tickets/${ticketId}/triage`);
      setData(res);
    } catch (err) {
      setError(errorMessage(err, "AI triage failed"));
    } finally {
      setLoading(false);
    }
  };

  const apply = async () => {
    if (!data) return;
    setApplying(true);
    try {
      await onApply(
        { category: data.suggested_category, priority: data.suggested_priority },
        `Applied AI triage: ${data.suggested_category} · ${data.suggested_priority}`,
      );
    } finally {
      setApplying(false);
    }
  };

  const copyResponse = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(data.suggested_response);
      setCopied(true);
      toast.success("Suggested response copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Couldn't copy to clipboard");
    }
  };

  return (
    <section className="card p-4" aria-label="AI triage">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h2 className="caps flex items-center gap-1.5">
          <Sparkles size={12} className="text-accent" /> AI triage
        </h2>
        {data ? (
          <span className="rounded-full bg-accent/10 px-2 py-0.5 text-[10.5px] font-semibold text-accent">
            {Math.round(data.confidence * 100)}% confidence
          </span>
        ) : null}
      </div>

      {!data ? (
        <div>
          <p className="text-[12px] leading-relaxed text-muted">
            Let PulseDesk classify this ticket, suggest priority and routing, find similar historical tickets and draft a response from verified facts.
          </p>
          <button type="button" className="btn mt-3 w-full" disabled={loading} onClick={() => void runTriage()}>
            {loading ? (
              <>
                <RefreshCw size={14} className="animate-spin" /> Triaging…
              </>
            ) : (
              <>
                <Sparkles size={14} /> Run AI triage
              </>
            )}
          </button>
          {error ? <p className="mt-2 text-[12px] text-red-500">{error}</p> : null}
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-lg border border-accent/25 bg-accent/5 p-2.5">
            <RichText text={data.summary} />
          </div>

          <div>
            <TriageRow label="Category">
              <span className="font-medium">{data.suggested_category}</span>
              <p className="mt-0.5 text-[11px] text-muted">{data.category_reason}</p>
            </TriageRow>
            <TriageRow label="Priority">
              <span className="font-medium">{data.suggested_priority}</span>
              <p className="mt-0.5 text-[11px] text-muted">{data.priority_reason}</p>
            </TriageRow>
            <TriageRow label="Suggested team">
              <span className="font-medium">{data.suggested_assignee.team}</span>
              <p className="mt-0.5 text-[11px] text-muted">{data.suggested_assignee.reason}</p>
            </TriageRow>
          </div>

          <button type="button" className="btn w-full" disabled={applying} onClick={() => void apply()}>
            <CheckCircle2 size={14} /> {applying ? "Applying…" : "Apply category & priority"}
          </button>

          {data.next_steps.length > 0 ? (
            <div>
              <p className="caps mb-1.5">Next steps</p>
              <ul className="space-y-1">
                {data.next_steps.map((step) => (
                  <li key={step} className="flex items-start gap-1.5 text-[12px] leading-relaxed text-muted">
                    <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-accent" /> {step}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {data.similar_tickets.length > 0 ? (
            <div>
              <p className="caps mb-1.5">Similar tickets</p>
              <div className="space-y-1">
                {data.similar_tickets.map((sim) => (
                  <Link
                    key={sim.id}
                    to={`/tickets/${sim.id}`}
                    className="flex items-start justify-between gap-2 rounded-lg border border-line/70 bg-bg/40 px-2.5 py-1.5 text-[12px] transition-colors hover:border-accent/50"
                  >
                    <span className="min-w-0">
                      <span className="font-medium">#{sim.number}</span> <span className="text-muted">{sim.title}</span>
                    </span>
                    <span className="shrink-0 text-[11px] font-semibold text-accent">{sim.similarity}%</span>
                  </Link>
                ))}
              </div>
            </div>
          ) : null}

          <div>
            <div className="mb-1.5 flex items-center justify-between gap-2">
              <p className="caps">Suggested response</p>
              <button type="button" className="inline-flex items-center gap-1 text-[11px] font-medium text-accent hover:underline" onClick={() => void copyResponse()}>
                {copied ? <CheckCircle2 size={11} /> : <Copy size={11} />} {copied ? "Copied" : "Copy"}
              </button>
            </div>
            <p className="whitespace-pre-wrap rounded-lg border border-line/70 bg-bg/40 p-2.5 text-[12px] leading-relaxed text-ink/90">
              {data.suggested_response}
            </p>
          </div>

          <button type="button" className="btn-ghost w-full px-3 py-1.5 text-[12px]" disabled={loading} onClick={() => void runTriage()}>
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} /> {loading ? "Re-running…" : "Re-run triage"}
          </button>
        </div>
      )}
    </section>
  );
}
