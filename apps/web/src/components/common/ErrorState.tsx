import { AlertTriangle, RefreshCw } from "lucide-react";

interface ErrorStateProps {
  error: unknown;
  onRetry?: () => void;
  title?: string;
  compact?: boolean;
}

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  if (typeof error === "string" && error) return error;
  return "Something went wrong while loading this data.";
}

/** Red-tinted failure card with the message and a Retry action. */
export function ErrorState({ error, onRetry, title = "Couldn't load data", compact = false }: ErrorStateProps) {
  return (
    <div
      role="alert"
      className={`flex flex-col items-start gap-3 rounded-xl border border-red-500/30 bg-red-500/10 ${compact ? "p-3" : "p-5"} sm:flex-row sm:items-center sm:justify-between`}
    >
      <div className="flex items-start gap-3">
        <AlertTriangle size={18} className="mt-0.5 shrink-0 text-red-500" />
        <div>
          <p className="text-[13px] font-semibold text-red-600 dark:text-red-400">{title}</p>
          <p className="mt-0.5 text-[13px] leading-relaxed text-muted">{messageOf(error)}</p>
        </div>
      </div>
      {onRetry ? (
        <button type="button" className="btn-ghost shrink-0" onClick={onRetry}>
          <span className="inline-flex items-center gap-1.5">
            <RefreshCw size={14} /> Retry
          </span>
        </button>
      ) : null}
    </div>
  );
}
