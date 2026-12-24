import type { ReactNode } from "react";

interface PageHeaderProps {
  title: string;
  subtitle?: string;
  actions?: ReactNode;
  /** Wrap the header in a cinematic nebula banner (dashboard-style pages). */
  hero?: boolean;
}

export function PageHeader({ title, subtitle, actions, hero = false }: PageHeaderProps) {
  return (
    <div className={`mb-5 ${hero ? "hero-banner px-5 py-5 sm:px-7 sm:py-6" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="gradient-text font-display text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
          {subtitle ? <p className="mt-1 text-[13px] text-muted">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </div>
  );
}
