import type { LucideIcon } from "lucide-react";
import { Card } from "./Card";

type Tone = "default" | "blue" | "amber" | "red" | "emerald" | "indigo";

interface StatCardProps {
  label: string;
  value: string | number;
  hint?: string;
  icon?: LucideIcon;
  tone?: Tone;
}

/** Static class maps (Tailwind cannot see interpolated class names). */
const TONE_STYLE: Record<Tone, { chip: string; icon: string; dot: string }> = {
  default: { chip: "bg-muted/10", icon: "text-muted", dot: "bg-muted" },
  blue: { chip: "bg-blue-500/10", icon: "text-blue-500", dot: "bg-blue-500" },
  amber: { chip: "bg-amber-500/10", icon: "text-amber-500", dot: "bg-amber-500" },
  red: { chip: "bg-red-500/10", icon: "text-red-500", dot: "bg-red-500" },
  emerald: { chip: "bg-emerald-500/10", icon: "text-emerald-500", dot: "bg-emerald-500" },
  indigo: { chip: "bg-indigo-500/10", icon: "text-indigo-500", dot: "bg-indigo-500" },
};

export function StatCard({ label, value, hint, icon: Icon, tone = "default" }: StatCardProps) {
  const style = TONE_STYLE[tone];
  return (
    <Card className="flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="caps truncate">{label}</p>
        <p className="mt-2 font-display text-2xl font-bold leading-none tracking-tight">{value}</p>
        {hint ? <p className="mt-2 text-xs text-muted">{hint}</p> : null}
      </div>
      {Icon ? (
        <span className={`mt-1 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${style.chip}`}>
          <Icon size={16} className={style.icon} />
        </span>
      ) : (
        <span className={`mt-1 h-2 w-2 shrink-0 rounded-full ${style.dot}`} />
      )}
    </Card>
  );
}
