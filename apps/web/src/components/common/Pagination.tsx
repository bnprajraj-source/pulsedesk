import { ChevronLeft, ChevronRight } from "lucide-react";

interface PaginationProps {
  page: number;
  size: number;
  total: number;
  onPage: (page: number) => void;
}

function pageWindow(page: number, last: number): number[] {
  const start = Math.max(1, Math.min(page - 2, last - 4));
  const end = Math.min(last, start + 4);
  const pages: number[] = [];
  for (let p = start; p <= end; p += 1) pages.push(p);
  return pages;
}

export function Pagination({ page, size, total, onPage }: PaginationProps) {
  if (total === 0) return null;
  const last = Math.max(1, Math.ceil(total / size));
  const from = (page - 1) * size + 1;
  const to = Math.min(total, page * size);

  return (
    <nav className="flex flex-wrap items-center justify-between gap-3 pt-3" aria-label="Pagination">
      <p className="text-xs text-muted">
        Showing <span className="font-medium text-ink">{from}–{to}</span> of {total}
      </p>
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="btn-ghost px-2"
          disabled={page <= 1}
          onClick={() => onPage(page - 1)}
          aria-label="Previous page"
        >
          <ChevronLeft size={15} />
        </button>
        {pageWindow(page, last).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onPage(p)}
            aria-current={p === page ? "page" : undefined}
            className={`min-w-8 rounded-md px-2 py-1.5 text-[13px] font-medium transition-colors ${
              p === page ? "bg-accent text-white" : "text-muted hover:bg-bg hover:text-ink"
            }`}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          className="btn-ghost px-2"
          disabled={page >= last}
          onClick={() => onPage(page + 1)}
          aria-label="Next page"
        >
          <ChevronRight size={15} />
        </button>
      </div>
    </nav>
  );
}
