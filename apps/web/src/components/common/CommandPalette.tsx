import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Award,
  BarChart3,
  BookOpen,
  Bot,
  Boxes,
  BrainCircuit,
  Building2,
  CloudCog,
  ClipboardCheck,
  Gauge,
  GitPullRequest,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Layers,
  MonitorSmartphone,
  PiggyBank,
  Plug,
  Plus,
  Radar,
  Search,
  ShieldCheck,
  Siren,
  Sparkles,
  Terminal,
  Ticket,
  TrendingUp,
  Trophy,
  UserRound,
  Users,
  Workflow,
  Wrench,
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
  { label: "Command Center", description: "MRI score, setup guide, connectors and simulations", to: "/command-center", icon: Radar, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Copilot", description: "Ask grounded questions across live IT data", to: "/copilot", icon: Bot, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "AIRE dashboard", description: "Autonomous resolutions, autonomy mode and approvals", to: "/aire", icon: BrainCircuit, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Predictive alerts", description: "Forecast failures before thresholds breach", to: "/aire/predictions", icon: TrendingUp, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Remediation playbooks", description: "Create, run and approve AIRE playbooks", to: "/aire/playbooks", icon: Workflow, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "AIRE learning loop", description: "Model accuracy, patterns and human feedback", to: "/aire/learning", icon: GraduationCap, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "AIDEO framework", description: "Data, Intelligence, Orchestration and Experience layers", to: "/aideo", icon: Layers, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Power BI analytics", description: "Board-ready KPI dashboards and CSV export", to: "/power-bi", icon: BarChart3, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Maturity assessment", description: "Gartner-style maturity score, peers and roadmap", to: "/maturity", icon: Award, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Benchmarking", description: "Compare outcomes against industry peers and leaders", to: "/benchmarking", icon: Trophy, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Device management", description: "Fleet health, posture and device actions", to: "/devices", icon: MonitorSmartphone, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Security operations", description: "Mythos 8-layer defense, events, indicators and assessment", to: "/security", icon: ShieldCheck, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Compliance & risk", description: "Framework controls, risk heat map and policies", to: "/compliance", icon: ClipboardCheck, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Patch management", description: "Patch catalog, approval and deployment rings", to: "/patching", icon: Wrench, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Runbooks", description: "Request, approve and execute allow-listed operations", to: "/runbooks", icon: Terminal, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Cost optimization", description: "AI spend analysis and tracked savings opportunities", to: "/cost", icon: PiggyBank, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "MSP dashboard", description: "Multi-tenant console, billing and white-label branding", to: "/msp", icon: Building2, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Cloud Sync", description: "Microsoft 365 and Google Workspace delta sync", to: "/cloud-sync", icon: CloudCog, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
  { label: "Integrations marketplace", description: "Connect 60+ certified IT tools", to: "/integrations", icon: Plug, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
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
