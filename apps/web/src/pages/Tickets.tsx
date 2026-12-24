import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import type { Ticket } from "@pulsedesk/shared/types";
import type { Paginated } from "@pulsedesk/shared/types";
import { Download, Plus, RefreshCw } from "lucide-react";
import { api } from "../services/api";
import { useApi } from "../hooks/useApi";
import { useRefreshBus } from "../hooks/useSocket";
import { useAuth } from "../context/AuthContext";
import { PageHeader } from "../components/common/PageHeader";
import { Pagination } from "../components/common/Pagination";
import { SkeletonTable } from "../components/common/Skeleton";
import { ErrorState } from "../components/common/ErrorState";
import { TicketTable } from "../components/tickets/TicketTable";
import { TicketFilters } from "../components/tickets/TicketFilters";
import type { TicketFilterValue } from "../components/tickets/TicketFilters";
import { TicketFormModal } from "../components/tickets/TicketFormModal";
import { TICKET_STATUSES } from "@pulsedesk/shared/constants";

const EMPTY_FILTERS: TicketFilterValue = { search: "", status: "", priority: "", category: "" };
const PAGE_SIZE = 10;

export default function Tickets() {
  const location = useLocation();
  const navigate = useNavigate();
  const { role } = useAuth();
  const canCreate = role === "ADMIN" || role === "ENGINEER" || role === "EMPLOYEE";

  const [filters, setFilters] = useState<TicketFilterValue>(() => {
    const requestedStatus = new URLSearchParams(location.search).get("status");
    const status = TICKET_STATUSES.find((candidate) => candidate === requestedStatus) ?? "";
    return { ...EMPTY_FILTERS, status };
  });
  const [page, setPage] = useState(1);
  const [modalOpen, setModalOpen] = useState(
    () => (location.state as { openNew?: boolean } | null)?.openNew === true,
  );

  // New filters → back to page 1.
  useEffect(() => {
    setPage(1);
  }, [filters.search, filters.status, filters.priority, filters.category]);

  const state = useApi<Paginated<Ticket>>(
    () =>
      api.get<Paginated<Ticket>>("/api/tickets", {
        page,
        size: PAGE_SIZE,
        search: filters.search || undefined,
        status: filters.status || undefined,
        priority: filters.priority || undefined,
        category: filters.category || undefined,
        sort: "updated_at",
        order: "desc",
      }),
    [page, filters.search, filters.status, filters.priority, filters.category],
  );
  useRefreshBus(() => state.reload());

  const result = state.data;
  const filtersActive = Object.values(filters).some((v) => v !== "");

  const exportCsv = () => {
    const rows = result?.items ?? [];
    if (rows.length === 0) return;

    const escape = (value: string | number | null | undefined) => {
      const text = value === null || value === undefined ? "" : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    };
    const header = ["Number", "Title", "Description", "Category", "Priority", "Status", "Requester", "Assignee", "Created", "Updated"];
    const body = rows.map((ticket) => [
      ticket.number,
      ticket.title,
      ticket.description,
      ticket.category,
      ticket.priority,
      ticket.status,
      ticket.requester?.full_name,
      ticket.assignee?.full_name,
      ticket.created_at,
      ticket.updated_at,
    ]);
    const csv = [header, ...body].map((row) => row.map((value) => escape(value)).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `pulsedesk-tickets-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <PageHeader
        title="Tickets"
        subtitle={result ? `${result.total} ticket${result.total === 1 ? "" : "s"} match your view` : "Service desk queue"}
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={state.reload} aria-label="Refresh tickets">
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw size={14} /> Refresh
              </span>
            </button>
            <button
              type="button"
              className="btn-ghost"
              onClick={exportCsv}
              disabled={!result || result.items.length === 0}
              aria-label="Export tickets to CSV"
            >
              <span className="inline-flex items-center gap-1.5">
                <Download size={14} /> Export CSV
              </span>
            </button>
            {canCreate ? (
              <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => setModalOpen(true)}>
                <Plus size={15} /> New ticket
              </button>
            ) : null}
          </>
        }
      />

      <TicketFilters value={filters} onChange={(next) => setFilters(next)} />

      {state.loading ? (
        <SkeletonTable rows={6} cols={6} minWidth={880} />
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} title="Couldn't load tickets" />
      ) : (
        <>
          <TicketTable tickets={result?.items ?? []} onOpen={(ticket) => navigate(`/tickets/${ticket.id}`)} />
          {result && result.total > 0 && (result.total > PAGE_SIZE || filtersActive) ? (
            <div className="card mt-3 px-4 py-1">
              <Pagination page={result.page} size={result.size} total={result.total} onPage={setPage} />
            </div>
          ) : null}
        </>
      )}

      <TicketFormModal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        onCreated={(ticket) => {
          setModalOpen(false);
          state.reload();
          navigate(`/tickets/${ticket.id}`);
        }}
      />
    </div>
  );
}
