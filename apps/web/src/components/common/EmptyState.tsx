import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Inbox } from "lucide-react";

interface EmptyStateProps {
  title: string;
  hint?: string;
  icon?: LucideIcon;
  action?: ReactNode;
}

export function EmptyState({ title, hint, icon: Icon = Inbox, action }: EmptyStateProps) {
  return (
    <div className="card flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="inline-flex h-11 w-11 items-center justify-center rounded-full bg-muted/10 text-muted">
        <Icon size={20} />
      </span>
      <h3 className="mt-4 text-[15px] font-semibold">{title}</h3>
      {hint ? <p className="mt-1.5 max-w-sm text-[13px] leading-relaxed text-muted">{hint}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}
