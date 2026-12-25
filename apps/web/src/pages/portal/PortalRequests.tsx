import { useState } from "react";
import { Inbox, Search, ExternalLink } from "lucide-react";
import { Link } from "react-router-dom";
import type { Paginated, PortalRequest } from "@pulsedesk/shared/types";
import { PORTAL_REQUEST_STATUSES } from "@pulsedesk/shared/constants";
import { api, errorMessage } from "../../services/api";
import { useApi } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { PageHeader } from "../../components/common/PageHeader";
import { EmptyState } from "../../components/common/EmptyState";
import { ErrorState } from "../../components/common/ErrorState";
import { Skeleton } from "../../components/common/Skeleton";
import { Pagination } from "../../components/common/Pagination";
import { Modal } from "../../components/common/Modal";
import { Pill } from "../../components/common/Badge";
import type { PillTone } from "../../components/common/Badge";
import { PriorityBadge } from "../../components/common/Badge";
import { formatDateTime, timeAgo } from "../../utils/format";

const STATUS_TONES: Record<string, PillTone> = {
  Submitted: "blue",
  "In Review": "amber",
  "In Progress": "indigo",
  Resolved: "emerald",
  Closed: "gray",
};

export default function PortalRequests() {
  const { role } = useAuth();
  const toast = useToast();
  const canTriage = role === "ADMIN" || role === "ENGINEER";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<PortalRequest | null>(null);
  const [busy, setBusy] = useState(false);

  const state = useApi<Paginated<PortalRequest>>(
    () =>
      api.get<Paginated<PortalRequest>>("/api/portal/requests", {
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        page,
        size: 10,
      }),
    [search, statusFilter, page],
  );

  const items = state.data?.items ?? [];
  const total = state.data?.total ?? 0;

  const resetPage = (fn: () => void) => {
    fn();
    setPage(1);
  };

  const update = async (request: PortalRequest, patch: { status?: string; priority?: string }) => {
    setBusy(true);
    try {
      const updated = await api.patch<PortalRequest>(`/api/portal/requests/${request.id}`, patch);
      toast.success("Request updated");
      setSelected(updated);
      state.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Customer portal requests"
        subtitle="Service requests submitted through the public portal, ready for triage."
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[220px] flex-1">
          <label className="label" htmlFor="portal-search">
            Search
          </label>
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              id="portal-search"
              className="input pl-9"
              placeholder="Reference, subject, name or email…"
              value={search}
              onChange={(e) => resetPage(() => setSearch(e.target.value))}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="portal-status">
            Status
          </label>
          <select
            id="portal-status"
            className="input min-w-[150px]"
            value={statusFilter}
            onChange={(e) => resetPage(() => setStatusFilter(e.target.value))}
          >
            <option value="">All statuses</option>
            {PORTAL_REQUEST_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {state.loading ? (
        <div className="card space-y-3 p-4">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} title="Couldn't load portal requests" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={Inbox}
          title="No portal requests"
          hint={
            search || statusFilter
              ? "No requests match the current filters."
              : "Requests submitted from the customer portal will appear here."
          }
          action={
            <Link to="/portal" target="_blank" rel="noreferrer" className="btn-ghost inline-flex items-center gap-1.5">
              Open public portal <ExternalLink size={13} />
            </Link>
          }
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[780px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-line text-[11px] uppercase tracking-wide text-muted">
                <th className="px-4 py-3 font-semibold">Reference</th>
                <th className="px-4 py-3 font-semibold">Subject</th>
                <th className="px-4 py-3 font-semibold">Requester</th>
                <th className="px-4 py-3 font-semibold">Priority</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {items.map((req) => (
                <tr
                  key={req.id}
                  className="cursor-pointer transition-colors hover:bg-bg/60"
                  onClick={() => setSelected(req)}
                >
                  <td className="px-4 py-3 font-mono text-[12px] font-medium text-accent">{req.reference}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-ink">{req.subject}</p>
                    <p className="text-[11px] text-muted">{req.category}</p>
                  </td>
                  <td className="px-4 py-3 text-muted">
                    <p>{req.name}</p>
                    <p className="text-[11px]">{req.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <PriorityBadge priority={req.priority} />
                  </td>
                  <td className="px-4 py-3">
                    <Pill label={req.status} tone={STATUS_TONES[req.status] ?? "gray"} />
                  </td>
                  <td className="px-4 py-3 text-muted" title={formatDateTime(req.created_at)}>
                    {timeAgo(req.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 ? <Pagination page={page} size={10} total={total} onPage={setPage} /> : null}

      <Modal open={selected !== null} onClose={() => setSelected(null)} title={selected ? `Request ${selected.reference}` : "Request"}>
        {selected ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Pill label={selected.status} tone={STATUS_TONES[selected.status] ?? "gray"} />
              <PriorityBadge priority={selected.priority} />
              <Pill label={selected.category} tone="blue" />
            </div>
            <h3 className="font-display text-[16px] font-semibold">{selected.subject}</h3>
            <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-muted">{selected.description}</p>
            <dl className="grid gap-3 text-[13px] sm:grid-cols-2">
              <div>
                <dt className="caps">Requester</dt>
                <dd className="mt-1">
                  {selected.name} · {selected.email}
                </dd>
              </div>
              <div>
                <dt className="caps">Submitted</dt>
                <dd className="mt-1">{formatDateTime(selected.created_at)}</dd>
              </div>
            </dl>
            {selected.linked_ticket ? (
              <p className="text-[13px]">
                Linked ticket:{" "}
                <Link to={`/tickets/${selected.linked_ticket.id}`} className="font-medium text-accent hover:underline">
                  #{selected.linked_ticket.number} {selected.linked_ticket.title}
                </Link>
              </p>
            ) : null}
            {canTriage ? (
              <div className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
                <div>
                  <label className="label" htmlFor="portal-update-status">
                    Update status
                  </label>
                  <select
                    id="portal-update-status"
                    className="input"
                    disabled={busy}
                    value={selected.status}
                    onChange={(e) => void update(selected, { status: e.target.value })}
                  >
                    {PORTAL_REQUEST_STATUSES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="label" htmlFor="portal-update-priority">
                    Priority
                  </label>
                  <select
                    id="portal-update-priority"
                    className="input"
                    disabled={busy}
                    value={selected.priority}
                    onChange={(e) => void update(selected, { priority: e.target.value })}
                  >
                    {["Low", "Medium", "High", "Critical"].map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
