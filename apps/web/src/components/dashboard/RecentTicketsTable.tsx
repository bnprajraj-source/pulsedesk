import { useMemo, useState } from "react";
import type { ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import type { Ticket, UserRole } from "@pulsedesk/shared/types";
import { TICKET_PRIORITIES, TICKET_STATUSES } from "@pulsedesk/shared/constants";
import { ChevronLeft, ChevronRight, FilterX, Inbox, Search, Ticket as TicketIcon } from "lucide-react";
import { PriorityBadge, StatusBadge } from "../common/Badge";
import { ErrorState } from "../common/ErrorState";
import { Skeleton } from "../common/Skeleton";
import { initials, timeAgo } from "../../utils/format";
import { PanelEmpty } from "./ui";

interface RecentTicketsTableProps {
  tickets: Ticket[];
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  role: UserRole | null;
  pageSize?: number;
  emptyTitle?: string;
  emptyHint?: string;
  emptyAction?: ReactNode;
}

const SELECT_CLASS =
  "h-9 rounded-xl border border-line/70 bg-surface2/60 px-2.5 text-[12.5px] text-ink/90 outline-none transition-colors focus:border-accent/60 focus:ring-2 focus:ring-accent/15";

/**
 * Searchable, filterable, paginated ticket table for the dashboard.
 * Filtering is intentionally client-side: the dashboard already loads the
 * caller's scoped ticket list, so results update instantly without extra calls.
 */
export function RecentTicketsTable({
  tickets,
  loading,
  error,
  onRetry,
  role,
  pageSize = 5,
  emptyTitle = "No tickets yet",
  emptyHint = "Tickets you create or that are assigned to you will appear here.",
  emptyAction,
}: RecentTicketsTableProps) {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [priority, setPriority] = useState("");
  const [page, setPage] = useState(1);

  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    return tickets.filter((ticket) => {
      if (status && ticket.status !== status) return false;
      if (priority && ticket.priority !== priority) return false;
      if (!query) return true;
      const haystack = [
        `#${ticket.number}`,
        String(ticket.number),
        ticket.title,
        ticket.category,
        ticket.requester?.full_name ?? "",
        ticket.assignee?.full_name ?? "",
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(query);
    });
  }, [tickets, search, status, priority]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const startIndex = (currentPage - 1) * pageSize;
  const rows = filtered.slice(startIndex, startIndex + pageSize);
  const filtersActive = search.trim() !== "" || status !== "" || priority !== "";
  const showEmployeeOwner = role === "EMPLOYEE";

  const clearFilters = () => {
    setSearch("");
    setStatus("");
    setPriority("");
    setPage(1);
  };

  const goToPage = (next: number) => setPage(Math.max(1, Math.min(totalPages, next)));

  return (
    <div>
      {/* Toolbar */}
      <div className="mb-4 flex flex-col gap-2.5 lg:flex-row lg:items-center">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">Search tickets</span>
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            type="search"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Search by title, number, category or person…"
            className="h-9 w-full rounded-xl border border-line/70 bg-surface2/60 pl-9 pr-3 text-[12.5px] text-ink outline-none transition-colors placeholder:text-muted/70 focus:border-accent/60 focus:bg-surface focus:ring-2 focus:ring-accent/15"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className={SELECT_CLASS}
          >
            <option value="">All statuses</option>
            {TICKET_STATUSES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by priority"
            value={priority}
            onChange={(event) => {
              setPriority(event.target.value);
              setPage(1);
            }}
            className={SELECT_CLASS}
          >
            <option value="">All priorities</option>
            {TICKET_PRIORITIES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
          {filtersActive ? (
            <button
              type="button"
              onClick={clearFilters}
              title="Clear filters"
              aria-label="Clear filters"
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-line/70 text-muted transition-colors hover:border-accent/40 hover:bg-accent/10 hover:text-accent"
            >
              <FilterX size={15} />
            </button>
          ) : null}
        </div>
      </div>

      {/* Loading */}
      {loading && tickets.length === 0 ? (
        <div className="space-y-2" aria-hidden="true">
          {Array.from({ length: pageSize }, (_, i) => (
            <div key={i} className="flex items-center gap-3 rounded-xl px-1 py-2.5">
              <Skeleton className="h-9 w-9 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3 w-1/2" />
                <Skeleton className="h-2.5 w-1/4" />
              </div>
              <Skeleton className="hidden h-5 w-16 rounded-full sm:block" />
              <Skeleton className="hidden h-5 w-20 rounded-full md:block" />
            </div>
          ))}
        </div>
      ) : error && tickets.length === 0 ? (
        <ErrorState error={error} onRetry={onRetry} title="Couldn't load tickets" compact />
      ) : tickets.length === 0 ? (
        <PanelEmpty icon={TicketIcon} title={emptyTitle} hint={emptyHint} action={emptyAction} />
      ) : filtered.length === 0 ? (
        <PanelEmpty
          icon={Inbox}
          title="No tickets match your filters"
          hint="Try a different search term, or clear the filters to see everything again."
          action={
            <button type="button" className="btn-ghost !py-1.5 text-[12px]" onClick={clearFilters}>
              Clear filters
            </button>
          }
        />
      ) : (
        <>
          <div className="overflow-x-auto">
            {/* Fixed column widths keep the title truncating inside the card
                instead of pushing sparse columns (requester / updated) off-screen. */}
            <table className="w-full table-fixed border-separate border-spacing-0 text-left">
              <thead>
                <tr className="text-[10.5px] uppercase tracking-[0.1em] text-muted">
                  <th scope="col" className="pb-2.5 pl-1 pr-2 font-semibold sm:pr-3">
                    Ticket
                  </th>
                  <th scope="col" className="w-[80px] px-2 pb-2.5 font-semibold sm:w-[92px] sm:px-3 xl:w-[84px] xl:px-2.5 2xl:w-[92px] 2xl:px-3">
                    Priority
                  </th>
                  <th scope="col" className="w-[92px] px-2 pb-2.5 font-semibold sm:w-[106px] sm:px-3 xl:w-[98px] xl:px-2.5 2xl:w-[106px] 2xl:px-3">
                    Status
                  </th>
                  <th scope="col" className="hidden w-[152px] px-3 pb-2.5 font-semibold md:table-cell xl:w-[152px] xl:px-2.5 2xl:w-[164px] 2xl:px-3">
                    {showEmployeeOwner ? "Handled by" : "Requester"}
                  </th>
                  <th scope="col" className="hidden w-[64px] px-3 pb-2.5 text-right font-semibold 2xl:table-cell">
                    Updated
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((ticket) => {
                  const person = showEmployeeOwner ? ticket.assignee : ticket.requester;
                  return (
                    <tr
                      key={ticket.id}
                      onClick={() => navigate(`/tickets/${ticket.id}`)}
                      className="group cursor-pointer"
                    >
                      <td className="border-t border-line/50 py-3 pl-1 pr-2 sm:pr-3">
                        <div className="flex items-center gap-2 sm:gap-3">
                          <span className="hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-line/60 bg-surface2/60 text-[11px] font-semibold tabular-nums text-muted transition-colors group-hover:border-accent/40 group-hover:text-accent sm:flex">
                            #{ticket.number}
                          </span>
                          <div className="min-w-0 flex-1">
                            <Link
                              to={`/tickets/${ticket.id}`}
                              onClick={(event) => event.stopPropagation()}
                              title={ticket.title}
                              className="block truncate text-[13px] font-medium text-ink transition-colors group-hover:text-accent"
                            >
                              {ticket.title}
                            </Link>
                            <p className="mt-0.5 truncate text-[11.5px] text-muted">
                              <span className="sm:hidden">#{ticket.number} · </span>
                              {ticket.category}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="border-t border-line/50 px-2 py-3 sm:px-3 xl:px-2.5 2xl:px-3">
                        <PriorityBadge priority={ticket.priority} />
                      </td>
                      <td className="border-t border-line/50 px-2 py-3 sm:px-3 xl:px-2.5 2xl:px-3">
                        <StatusBadge status={ticket.status} />
                      </td>
                      <td className="hidden border-t border-line/50 px-3 py-3 md:table-cell xl:px-2.5 2xl:px-3">
                        {person ? (
                          <span className="flex min-w-0 items-center gap-2">
                            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[9.5px] font-semibold text-accent ring-1 ring-inset ring-accent/20">
                              {initials(person.full_name)}
                            </span>
                            <span className="min-w-0 truncate text-[12.5px] text-ink/85" title={person.full_name}>
                              {person.full_name}
                            </span>
                          </span>
                        ) : (
                          <span className="block truncate text-[12px] text-muted">
                            {showEmployeeOwner ? "Awaiting triage" : "—"}
                          </span>
                        )}
                      </td>
                      <td className="hidden whitespace-nowrap border-t border-line/50 px-3 py-3 text-right text-[12px] text-muted 2xl:table-cell">
                        {timeAgo(ticket.updated_at)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Pagination */}
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-line/50 pt-3.5">
            <p className="text-[11.5px] text-muted">
              Showing{" "}
              <span className="font-medium tabular-nums text-ink/85">
                {startIndex + 1}–{Math.min(startIndex + pageSize, filtered.length)}
              </span>{" "}
              of <span className="font-medium tabular-nums text-ink/85">{filtered.length}</span>{" "}
              {filtered.length === 1 ? "ticket" : "tickets"}
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => goToPage(currentPage - 1)}
                disabled={currentPage <= 1}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-line/70 bg-surface/50 px-2.5 text-[12px] font-medium text-ink/80 transition-colors hover:border-accent/40 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Previous page"
              >
                <ChevronLeft size={14} /> Prev
              </button>
              <span className="px-2 text-[11.5px] tabular-nums text-muted">
                Page {currentPage} of {totalPages}
              </span>
              <button
                type="button"
                onClick={() => goToPage(currentPage + 1)}
                disabled={currentPage >= totalPages}
                className="inline-flex h-8 items-center gap-1 rounded-lg border border-line/70 bg-surface/50 px-2.5 text-[12px] font-medium text-ink/80 transition-colors hover:border-accent/40 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
                aria-label="Next page"
              >
                Next <ChevronRight size={14} />
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
