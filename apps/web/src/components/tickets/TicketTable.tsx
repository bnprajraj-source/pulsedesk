import type { Ticket } from "@pulsedesk/shared/types";
import { PriorityBadge, StatusBadge } from "../common/Badge";
import { EmptyState } from "../common/EmptyState";
import { timeAgo } from "../../utils/format";
import { Ticket as TicketIcon } from "lucide-react";

interface TicketTableProps {
  tickets: Ticket[];
  onOpen: (ticket: Ticket) => void;
}

function Person({ name, fallback = "Unassigned" }: { name?: string | null; fallback?: string }) {
  if (!name) return <span className="text-muted">{fallback}</span>;
  return <span className="truncate">{name}</span>;
}

export function TicketTable({ tickets, onOpen }: TicketTableProps) {
  if (tickets.length === 0) {
    return (
      <EmptyState
        icon={TicketIcon}
        title="No tickets found"
        hint="Nothing matches the current filters. Try clearing them or create a new ticket."
      />
    );
  }

  return (
    <div className="card overflow-x-auto">
      <table className="w-full min-w-[880px] text-left text-[13px]">
        <thead>
          <tr className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
            <th className="px-4 py-3 font-medium">Ticket</th>
            <th className="px-4 py-3 font-medium">Requester</th>
            <th className="px-4 py-3 font-medium">Assignee</th>
            <th className="px-4 py-3 font-medium">Priority</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 text-right font-medium">Updated</th>
          </tr>
        </thead>
        <tbody>
          {tickets.map((ticket) => (
            <tr
              key={ticket.id}
              tabIndex={0}
              role="button"
              aria-label={`Open ticket ${ticket.number}: ${ticket.title}`}
              onClick={() => onOpen(ticket)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onOpen(ticket);
                }
              }}
              className="cursor-pointer border-b border-line transition-colors last:border-0 hover:bg-bg/70 focus-visible:bg-bg/70"
            >
              <td className="max-w-[340px] px-4 py-3">
                <div className="flex items-baseline gap-2">
                  <span className="shrink-0 text-muted tabular-nums">#{ticket.number}</span>
                  <span className="truncate font-medium text-ink">{ticket.title}</span>
                </div>
                <span className="mt-0.5 block text-[11px] text-muted">{ticket.category}</span>
              </td>
              <td className="max-w-[160px] px-4 py-3">
                <Person name={ticket.requester?.full_name} fallback="—" />
              </td>
              <td className="max-w-[160px] px-4 py-3">
                <Person name={ticket.assignee?.full_name} />
              </td>
              <td className="px-4 py-3">
                <PriorityBadge priority={ticket.priority} />
              </td>
              <td className="px-4 py-3">
                <StatusBadge status={ticket.status} />
              </td>
              <td className="whitespace-nowrap px-4 py-3 text-right text-muted">{timeAgo(ticket.updated_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
