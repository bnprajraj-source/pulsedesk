import type { LucideIcon } from "lucide-react";

export type StatTone = "default" | "blue" | "amber" | "red" | "emerald" | "indigo";

interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: StatTone;
  className?: string;
}

interface ToneStyle {
  chip: string;
  icon: string;
  dot: string;
  glow: string;
}

/** Static class maps (Tailwind cannot see interpolated class names). */
const TONE_STYLE: Record<StatTone, ToneStyle> = {
  default: { chip: "bg-muted/10", icon: "text-muted", dot: "bg-muted", glow: "hover:border-muted/50" },
  blue: { chip: "bg-blue-500/10", icon: "text-blue-500", dot: "bg-blue-500", glow: "hover:border-blue-500/50" },
  amber: { chip: "bg-amber-500/10", icon: "text-amber-500", dot: "bg-amber-500", glow: "hover:border-amber-500/50" },
  red: { chip: "bg-red-500/10", icon: "text-red-500", dot: "bg-red-500", glow: "hover:border-red-500/50" },
  emerald: { chip: "bg-emerald-500/10", icon: "text-emerald-500", dot: "bg-emerald-500", glow: "hover:border-emerald-500/50" },
  indigo: { chip: "bg-indigo-500/10", icon: "text-indigo-500", dot: "bg-indigo-500", glow: "hover:border-indigo-500/50" },
};

/** Compact KPI tile with an icon chip, large value and optional hint. */
export function StatCard({ label, value, hint, icon: Icon, tone = "default", className = "" }: StatCardProps) {
  const style = TONE_STYLE[tone];

  return (
    <div
      className={`
        group relative overflow-hidden rounded-2xl border border-line/70 bg-surface/70 p-4
        backdrop-blur-xl transition-all duration-200
        hover:-translate-y-0.5 hover:shadow-lift
        ${style.glow}
        ${className}
      `}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="caps truncate">{label}</p>
          <p className="mt-2 font-display text-[28px] font-bold leading-none tracking-tight">{value}</p>
          {hint ? <p className="mt-2 text-xs text-muted">{hint}</p> : null}
        </div>
        {Icon ? (
          <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.chip}`}>
            <Icon size={17} className={style.icon} />
          </span>
        ) : (
          <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${style.dot}`} />
        )}
      </div>
    </div>
  );
}
