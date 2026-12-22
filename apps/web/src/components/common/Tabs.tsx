import type { LucideIcon } from "lucide-react";

export interface TabItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  count?: number;
}

interface TabsProps {
  tabs: TabItem[];
  active: string;
  onChange: (id: string) => void;
  className?: string;
}

/** Underline-style tab strip (Admin, Notifications, filters). */
export function Tabs({ tabs, active, onChange, className = "" }: TabsProps) {
  return (
    <div className={`flex gap-1 overflow-x-auto border-b border-line ${className}`} role="tablist">
      {tabs.map((tab) => {
        const isActive = tab.id === active;
        const Icon = tab.icon;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`inline-flex shrink-0 items-center gap-1.5 border-b-2 px-3.5 py-2.5 text-[13px] font-medium transition-colors ${
              isActive ? "border-accent text-accent" : "border-transparent text-muted hover:text-ink"
            }`}
          >
            {Icon ? <Icon size={15} /> : null}
            {tab.label}
            {tab.count !== undefined ? (
              <span className={`rounded-full px-1.5 py-0.5 text-[10px] ${isActive ? "bg-accent/15 text-accent" : "bg-muted/10 text-muted"}`}>
                {tab.count}
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}
