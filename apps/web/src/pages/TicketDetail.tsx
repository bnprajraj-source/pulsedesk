import { useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import type { AuditLog, Ticket, TicketAttachment, TicketComment, TicketPriority, TicketStatus } from "@pulsedesk/shared/types";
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
import { Archive, ArrowLeft, Clock, FileText, History as HistoryIcon, Pencil, Plus, UserRound } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatDateTime, isPast, timeAgo } from "../utils/format";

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
