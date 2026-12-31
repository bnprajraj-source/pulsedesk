import type { CSSProperties, ReactNode } from "react";
import type { LucideIcon } from "lucide-react";
import { ArrowRight, Inbox, Info } from "lucide-react";
import { Skeleton } from "../common/Skeleton";

/* -------------------------------------------------------------------------- */
/*  Tone maps (static class strings so Tailwind can see every variant)        */
/* -------------------------------------------------------------------------- */

export type KpiTone = "sky" | "violet" | "amber" | "emerald" | "slate";

const KPI_TONES: Record<
  KpiTone,
  { icon: string; chip: string; strip: string; ring: string; dot: string }
> = {
  sky: {
    icon: "text-sky-500 dark:text-sky-400",
    chip: "bg-sky-500/10 ring-sky-500/20",
    strip: "from-sky-400/90 via-sky-400/30",
    ring: "hover:border-sky-400/45",
    dot: "bg-sky-400",
  },
  violet: {
    icon: "text-accent",
    chip: "bg-accent/10 ring-accent/25",
    strip: "from-accent/90 via-accent/30",
    ring: "hover:border-accent/50",
    dot: "bg-accent",
  },
  amber: {
    icon: "text-amber-500 dark:text-amber-400",
    chip: "bg-amber-500/10 ring-amber-500/20",
    strip: "from-amber-400/90 via-amber-400/30",
    ring: "hover:border-amber-400/45",
    dot: "bg-amber-400",
  },
  emerald: {
    icon: "text-emerald-600 dark:text-emerald-400",
    chip: "bg-emerald-500/10 ring-emerald-500/20",
    strip: "from-emerald-400/90 via-emerald-400/30",
    ring: "hover:border-emerald-400/45",
    dot: "bg-emerald-400",
  },
  slate: {
    icon: "text-slate-500 dark:text-slate-400",
    chip: "bg-slate-500/10 ring-slate-500/20",
    strip: "from-slate-400/80 via-slate-400/25",
    ring: "hover:border-slate-400/45",
    dot: "bg-slate-400",
  },
};

/* -------------------------------------------------------------------------- */
/*  KPI card                                                                  */
/* -------------------------------------------------------------------------- */

interface KpiCardProps {
  label: string;
  value: number | string;
  hint?: string;
  icon: LucideIcon;
  tone?: KpiTone;
  onClick?: () => void;
  loading?: boolean;
  index?: number;
  className?: string;
}

/** Five-across operational KPI tile with a semantic accent top-rail. */
export function KpiCard({
  label,
  value,
  hint,
  icon: Icon,
  tone = "violet",
  onClick,
  loading = false,
  index = 0,
  className = "",
}: KpiCardProps) {
  const style = KPI_TONES[tone];
  const animation: CSSProperties = { animationDelay: `${Math.min(index, 8) * 45}ms` };

  return (
    <button
      type="button"
      onClick={onClick}
      style={animation}
      className={`group relative animate-fade-up overflow-hidden rounded-2xl border border-line/70 bg-surface/70 p-4 text-left shadow-panel backdrop-blur-xl transition-all duration-200 hover:-translate-y-0.5 hover:bg-surface hover:shadow-lift sm:p-5 ${style.ring} ${className}`}
    >
      <span
        className={`absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r to-transparent opacity-70 transition-opacity duration-200 group-hover:opacity-100 ${style.strip}`}
        aria-hidden="true"
      />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold uppercase tracking-[0.09em] text-muted">{label}</p>
          {loading ? (
            <Skeleton className="mt-3 h-8 w-14" />
          ) : (
            <p className="mt-2.5 font-display text-[30px] font-semibold leading-none tracking-tight tabular-nums text-ink">
              {value}
            </p>
          )}
          {hint ? (
            <p className="mt-2.5 text-[11.5px] leading-snug text-muted" title={hint}>
              {hint}
            </p>
          ) : null}
        </div>
        <span
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ring-inset transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:scale-105 ${style.chip}`}
        >
          <Icon size={17} className={style.icon} />
        </span>
      </div>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*  Panel                                                                     */
/* -------------------------------------------------------------------------- */

interface PanelProps {
  title?: string;
  subtitle?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  /** Class for the body wrapper. Defaults to horizontal padding + bottom padding. */
  bodyClassName?: string;
  delay?: number;
}

/** Elevated glass panel with an optional header. The dashboard's main surface. */
export function Panel({
  title,
  subtitle,
  icon: Icon,
  action,
  children,
  className = "",
  bodyClassName,
  delay = 0,
}: PanelProps) {
  const animation: CSSProperties = { animationDelay: `${Math.min(delay, 12) * 45}ms` };
  return (
    <section
      style={animation}
      className={`relative animate-fade-up overflow-hidden rounded-2xl border border-line/70 bg-surface/70 shadow-panel backdrop-blur-xl ${className}`}
    >
      {title ? (
        <header className="flex flex-wrap items-start justify-between gap-3 px-5 pb-4 pt-5">
          <div className="flex min-w-0 items-start gap-3">
            {Icon ? (
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent ring-1 ring-inset ring-accent/20">
                <Icon size={15} />
              </span>
            ) : null}
            <div className="min-w-0">
              <h2 className="font-display text-[15px] font-semibold leading-tight tracking-tight">{title}</h2>
              {subtitle ? <p className="mt-1 text-[12px] leading-snug text-muted">{subtitle}</p> : null}
            </div>
          </div>
          {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
        </header>
      ) : null}
      <div className={bodyClassName ?? "px-5 pb-5"}>{children}</div>
    </section>
  );
}

/** Small text action used in panel headers. */
export function PanelLink({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[12px] font-medium text-accent transition-colors hover:bg-accent/10"
    >
      {label}
      <ArrowRight size={13} />
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/*  Empty / error / skeleton placeholders                                     */
/* -------------------------------------------------------------------------- */

/** Compact dashed empty state that sits neatly inside a Panel. */
export function PanelEmpty({
  icon: Icon = Inbox,
  title,
  hint,
  action,
}: {
  icon?: LucideIcon;
  title: string;
  hint?: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-line/70 bg-surface2/30 px-4 py-8 text-center">
      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface2 text-muted">
        <Icon size={17} />
      </span>
      <p className="mt-2.5 text-[13px] font-medium">{title}</p>
      {hint ? <p className="mt-1 max-w-xs text-[12px] leading-relaxed text-muted">{hint}</p> : null}
      {action ? <div className="mt-3">{action}</div> : null}
    </div>
  );
}

/** Neutral skeleton used while a panel is loading. */
export function PanelSkeleton({ rows = 4, className = "" }: { rows?: number; className?: string }) {
  return (
    <div className={`space-y-3 ${className}`} aria-hidden="true">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-3">
          <Skeleton className="h-9 w-9 rounded-xl" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-2.5 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

/** Chart-shaped skeleton (columns) for trend/breakdown panels. */
export function ChartSkeleton({ height = 220 }: { height?: number }) {
  const bars = [42, 68, 54, 80, 62, 90, 58, 74, 48, 84, 66, 76];
  return (
    <div className="flex items-end gap-2 px-1" style={{ height }} aria-hidden="true">
      {bars.map((h, i) => (
        <div key={i} className="skeleton flex-1 rounded-t-md" style={{ height: `${h}%` }} />
      ))}
    </div>
  );
}

/** Small inline notice explaining that data comes from the sample backend. */
export function DemoNotice() {
  return (
    <div className="alert alert-warning mb-5 items-center py-2.5 text-[12.5px]">
      <Info size={15} className="shrink-0 text-amber-500" />
      <p className="min-w-0">
        <span className="font-semibold">Demo workspace ·</span>{" "}
        <span className="text-muted">
          every number below is calculated live from the in-browser sample dataset. Connect Supabase for production data.
        </span>
      </p>
    </div>
  );
}
