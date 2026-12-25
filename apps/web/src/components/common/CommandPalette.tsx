import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  BarChart3,
  BookOpen,
  Boxes,
  Gauge,
  GitPullRequest,
  Inbox,
  LayoutDashboard,
  Plus,
  Search,
  Siren,
  Ticket,
  UserRound,
  Users,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { UserRole } from "@pulsedesk/shared/types";
import { Modal } from "./Modal";

interface CommandItem {
  label: string;
  description: string;
  to: string;
  icon: LucideIcon;
  state?: { openNew?: boolean };
  roles?: UserRole[];
}

const COMMANDS: CommandItem[] = [
  { label: "Dashboard", description: "View operational overview", to: "/", icon: LayoutDashboard },
  { label: "Open tickets", description: "Search and manage the service desk queue", to: "/tickets", icon: Ticket },
  { label: "Create ticket", description: "Open the new ticket form", to: "/tickets", icon: Plus, state: { openNew: true }, roles: ["ADMIN", "ENGINEER", "EMPLOYEE"] },
  { label: "Incidents", description: "Review major outages", to: "/incidents", icon: Siren, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Monitoring", description: "Check server and website health", to: "/monitoring", icon: Gauge, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Analytics", description: "Analyze performance and SLA trends", to: "/analytics", icon: BarChart3, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Change management", description: "Plan, approve and track changes", to: "/changes", icon: GitPullRequest },
  { label: "Knowledge base", description: "Search runbooks and how-to articles", to: "/knowledge", icon: BookOpen },
  { label: "Asset inventory", description: "Browse hardware and software assets", to: "/assets", icon: Boxes, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Portal requests", description: "Triage public customer portal requests", to: "/portal-requests", icon: Inbox, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Admin console", description: "Manage users and workspace settings", to: "/admin", icon: Users, roles: ["ADMIN"] },
  { label: "Profile", description: "Update account details", to: "/profile", icon: UserRound },
];

export function CommandPalette({
  open,
  onOpenChange,
  role,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  role: UserRole | null;
}) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");

  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  const items = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return COMMANDS.filter((command) => {
      if (command.roles && (!role || !command.roles.includes(role))) return false;
      if (!normalized) return true;
      return `${command.label} ${command.description}`.toLowerCase().includes(normalized);
    });
  }, [query, role]);

  const run = (command: CommandItem) => {
    onOpenChange(false);
    navigate(command.to, command.state ? { state: command.state } : undefined);
  };

  return (
    <Modal open={open} onClose={() => onOpenChange(false)} title="Quick navigation" width="max-w-xl">
      <div className="relative">
        <Search size={16} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input
          autoFocus
          type="search"
          className="input pl-9"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search pages and actions..."
          aria-label="Search pages and actions"
          onKeyDown={(event) => {
            if (event.key === "Enter" && items[0]) run(items[0]);
          }}
        />
      </div>
      <div className="mt-3 space-y-1">
        {items.length === 0 ? (
          <p className="py-8 text-center text-[13px] text-muted">No matching actions</p>
        ) : (
          items.map((command) => (
            <button
              key={`${command.label}-${command.to}`}
              type="button"
              onClick={() => run(command)}
              className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-bg"
            >
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                <command.icon size={17} />
              </span>
              <span className="min-w-0">
                <span className="block text-[13px] font-semibold text-ink">{command.label}</span>
                <span className="block truncate text-[12px] text-muted">{command.description}</span>
              </span>
            </button>
          ))
        )}
      </div>
    </Modal>
  );
}
