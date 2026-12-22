import { useEffect, useState } from "react";
import { Search, X } from "lucide-react";
import { TICKET_CATEGORIES, TICKET_PRIORITIES, TICKET_STATUSES } from "@pulsedesk/shared/constants";

export interface TicketFilterValue {
  search: string;
  status: string;
  priority: string;
  category: string;
}

const EMPTY: TicketFilterValue = { search: "", status: "", priority: "", category: "" };

interface TicketFiltersProps {
  value: TicketFilterValue;
  onChange: (next: TicketFilterValue) => void;
  /** Emit the search term after 300 ms of quiet typing. */
  debounceMs?: number;
}

export function TicketFilters({ value, onChange, debounceMs = 300 }: TicketFiltersProps) {
  const [search, setSearch] = useState(value.search);

  // Debounced search emission — parent keeps `value.search` as the source of truth.
  useEffect(() => {
    const id = window.setTimeout(() => {
      if (search !== value.search) onChange({ ...value, search });
    }, debounceMs);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search, debounceMs]);

  const set = (patch: Partial<TicketFilterValue>) => onChange({ ...value, ...patch });
  const dirty = search !== "" || value.status !== "" || value.priority !== "" || value.category !== "";

  return (
    <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
      <div className="min-w-[220px] flex-1">
        <label className="label" htmlFor="ticket-search">
          Search
        </label>
        <div className="relative">
          <Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            id="ticket-search"
            type="search"
            className="input pl-8"
            placeholder="Title or description…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      <div>
        <label className="label" htmlFor="ticket-status">
          Status
        </label>
        <select id="ticket-status" className="input min-w-[140px]" value={value.status} onChange={(e) => set({ status: e.target.value })}>
          <option value="">All statuses</option>
          {TICKET_STATUSES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="label" htmlFor="ticket-priority">
          Priority
        </label>
        <select id="ticket-priority" className="input min-w-[130px]" value={value.priority} onChange={(e) => set({ priority: e.target.value })}>
          <option value="">All priorities</option>
          {TICKET_PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
      </div>

      <div>
        <label className="label" htmlFor="ticket-category">
          Category
        </label>
        <select id="ticket-category" className="input min-w-[160px]" value={value.category} onChange={(e) => set({ category: e.target.value })}>
          <option value="">All categories</option>
          {TICKET_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      <button
        type="button"
        className="btn-ghost"
        disabled={!dirty}
        onClick={() => {
          setSearch("");
          onChange(EMPTY);
        }}
      >
        <span className="inline-flex items-center gap-1.5">
          <X size={14} /> Clear
        </span>
      </button>
    </div>
  );
}
