import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  ArrowUpRight,
  Award,
  BarChart3,
  Bell,
  BookOpen,
  Bot,
  Boxes,
  BrainCircuit,
  Building2,
  CalendarClock,
  CheckCheck,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  ClipboardList,
  CloudCog,
  Gauge,
  GitPullRequest,
  Globe,
  GraduationCap,
  Inbox,
  LayoutDashboard,
  Layers,
  LifeBuoy,
  LogOut,
  Menu,
  MonitorSmartphone,
  Moon,
  Network,
  PanelLeftClose,
  PanelLeftOpen,
  PiggyBank,
  Plug,
  Plus,
  Radar,
  Search,
  Settings,
  ShieldCheck,
  Siren,
  Sparkles,
  Sun,
  Terminal,
  Ticket,
  TrendingUp,
  Trophy,
  User as UserIcon,
  Users,
  Workflow,
  Wrench,
  X,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { Notification, UserRole } from "@pulsedesk/shared/types";
import { ROLE_LABELS } from "@pulsedesk/shared/constants";
import { useAuth } from "../context/AuthContext";
import { useTheme } from "../context/ThemeContext";
import { useToast } from "../context/ToastContext";
import { api } from "../services/api";
import { useApi } from "../hooks/useApi";
import { connectSocket, disconnectSocket, invalidateRefresh, useRefreshBus, useSocketEvent } from "../hooks/useSocket";
import { initials, timeAgo } from "../utils/format";
import { CommandPalette } from "../components/common/CommandPalette";

// ---------------------------------------------------------------------------
// Navigation model
// ---------------------------------------------------------------------------

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
  roles?: UserRole[];
  /** Rendered as a plain link opening in a new tab (public pages). */
  external?: boolean;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

const NAV_SECTIONS: NavSection[] = [
  {
    title: "Workspace",
    items: [{ to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, end: true }],
  },
  {
    title: "Service desk",
    items: [
      { to: "/tickets", label: "Tickets", icon: Ticket },
      { to: "/incidents", label: "Incidents", icon: Siren, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/changes", label: "Change management", icon: GitPullRequest },
      { to: "/knowledge", label: "Knowledge base", icon: BookOpen },
      { to: "/portal-requests", label: "Portal requests", icon: Inbox, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
    ],
  },
  {
    title: "Observability",
    items: [
      { to: "/monitoring", label: "Monitoring", icon: Gauge, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/topology", label: "Topology", icon: Network, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/analytics", label: "Analytics", icon: BarChart3, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/assets", label: "Asset inventory", icon: Boxes, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
    ],
  },
  {
    title: "AI operations",
    items: [
      { to: "/command-center", label: "Command Center", icon: Radar, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/copilot", label: "Copilot", icon: Bot, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/aire", label: "AIRE dashboard", icon: BrainCircuit, end: true, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/aire/predictions", label: "Predictive alerts", icon: TrendingUp, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/aire/playbooks", label: "Playbooks", icon: Workflow, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/aire/learning", label: "Learning loop", icon: GraduationCap, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/aideo", label: "AIDEO framework", icon: Layers, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/power-bi", label: "Power BI analytics", icon: BarChart3, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/maturity", label: "Maturity assessment", icon: Award, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/benchmarking", label: "Benchmarking", icon: Trophy, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
    ],
  },
  {
    title: "IT operations",
    items: [
      { to: "/devices", label: "Device management", icon: MonitorSmartphone, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/security", label: "Security operations", icon: ShieldCheck, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/compliance", label: "Compliance & risk", icon: ClipboardCheck, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/patching", label: "Patch management", icon: Wrench, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/runbooks", label: "Runbooks", icon: Terminal, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/cost", label: "Cost optimization", icon: PiggyBank, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
    ],
  },
  {
    title: "MSP & platform",
    items: [
      { to: "/msp", label: "MSP dashboard", icon: Building2, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/cloud-sync", label: "Cloud Sync", icon: CloudCog, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
      { to: "/integrations", label: "Integrations", icon: Plug, roles: ["ADMIN", "ENGINEER", "VIEWER"] },
    ],
  },
  {
    title: "Administration",
    items: [
      { to: "/admin", label: "Admin console", icon: Users, roles: ["ADMIN"] },
      { to: "/maintenance", label: "Maintenance windows", icon: CalendarClock, roles: ["ADMIN"] },
    ],
  },
  {
    title: "Public pages",
    items: [
      { to: "/status", label: "Status page", icon: Globe, external: true },
      { to: "/portal", label: "Help portal", icon: LifeBuoy, external: true },
    ],
  },
];

const ACCOUNT_NAV: NavItem[] = [
  { to: "/notifications", label: "Notifications", icon: Bell },
  { to: "/profile", label: "Profile & settings", icon: Settings },
];

function visibleSections(role: UserRole | null): NavSection[] {
  return NAV_SECTIONS.map((section) => ({
    ...section,
    items: section.items.filter((item) => !item.roles || (role !== null && item.roles.includes(role))),
  })).filter((section) => section.items.length > 0);
}

const TITLES: Array<[RegExp, string]> = [
  [/^\/dashboard$/, "Dashboard"],
  [/^\/tickets\/[^/]+$/, "Ticket detail"],
  [/^\/tickets$/, "Tickets"],
  [/^\/monitoring$/, "Monitoring"],
  [/^\/topology$/, "Dependency topology"],
  [/^\/incidents\/[^/]+$/, "Incident detail"],
  [/^\/incidents$/, "Incidents"],
  [/^\/analytics$/, "Analytics"],
  [/^\/admin$/, "Admin console"],
  [/^\/knowledge$/, "Knowledge base"],
  [/^\/assets$/, "Asset inventory"],
  [/^\/changes$/, "Change management"],
  [/^\/portal-requests$/, "Portal requests"],
  [/^\/maintenance$/, "Maintenance windows"],
  [/^\/notifications$/, "Notifications"],
  [/^\/profile$/, "Profile"],
  [/^\/command-center$/, "Command Center"],
  [/^\/copilot$/, "Copilot"],
  [/^\/aire\/predictions$/, "Predictive alerts"],
  [/^\/aire\/playbooks$/, "Playbooks"],
  [/^\/aire\/learning$/, "Learning loop"],
  [/^\/aire$/, "AIRE"],
  [/^\/aideo$/, "AIDEO framework"],
  [/^\/power-bi$/, "Power BI analytics"],
  [/^\/maturity$/, "Maturity assessment"],
  [/^\/benchmarking$/, "Benchmarking"],
  [/^\/devices$/, "Device management"],
  [/^\/security$/, "Security operations"],
  [/^\/compliance$/, "Compliance & risk"],
  [/^\/patching$/, "Patch management"],
  [/^\/runbooks$/, "Runbooks"],
  [/^\/cost$/, "Cost optimization"],
  [/^\/msp$/, "MSP dashboard"],
  [/^\/cloud-sync$/, "Cloud Sync"],
  [/^\/integrations$/, "Integrations"],
];

const SECTION_FOR_PATH: Array<[RegExp, string]> = [
  [/^\/dashboard$/, "Workspace"],
  [/^\/(tickets|incidents|changes|knowledge|portal-requests)/, "Service desk"],
  [/^\/(monitoring|topology|analytics|assets)/, "Observability"],
  [/^\/(admin|maintenance)/, "Administration"],
  [/^\/(command-center|copilot|aire|aideo|power-bi|maturity|benchmarking)/, "AI operations"],
  [/^\/(devices|security|compliance|patching|runbooks|cost)/, "IT operations"],
  [/^\/(msp|cloud-sync|integrations)/, "MSP & platform"],
  [/^\/(notifications|profile)/, "Account"],
];

function pageTitle(pathname: string): string {
  for (const [pattern, title] of TITLES) if (pattern.test(pathname)) return title;
  return "PulseDesk";
}

function pageSection(pathname: string): string {
  for (const [pattern, section] of SECTION_FOR_PATH) if (pattern.test(pathname)) return section;
  return "Workspace";
}

function useOutsideClick(ref: RefObject<HTMLElement | null>, onOutside: () => void): void {
  const handler = useRef(onOutside);
  handler.current = onOutside;
  useEffect(() => {
    const listener = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) handler.current();
    };
    document.addEventListener("mousedown", listener);
    return () => document.removeEventListener("mousedown", listener);
  }, [ref]);
}

function Avatar({ name, size = 32, className = "" }: { name: string; size?: number; className?: string }) {
  return (
    <span
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-accent/15 font-semibold text-accent ring-1 ring-inset ring-accent/25 ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

const SIDEBAR_STORAGE_KEY = "pulsedesk-sidebar-collapsed";

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export default function AppLayout() {
  const { profile, role, isDemo, session, signOut } = useAuth();
  const { theme, toggle } = useTheme();
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  const [collapsed, setCollapsed] = useState<boolean>(readCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [commandOpen, setCommandOpen] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);

  const bellRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useOutsideClick(bellRef, () => setBellOpen(false));
  useOutsideClick(menuRef, () => setMenuOpen(false));

  const toggleCollapsed = useCallback(() => {
    setCollapsed((value) => {
      const next = !value;
      try {
        localStorage.setItem(SIDEBAR_STORAGE_KEY, next ? "1" : "0");
      } catch {
        /* storage unavailable — collapse still works for this session */
      }
      return next;
    });
  }, []);

  // Global command palette shortcut.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setCommandOpen(true);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // Close transients on navigation.
  useEffect(() => {
    setDrawerOpen(false);
    setBellOpen(false);
    setMenuOpen(false);
  }, [location.pathname]);

  // ---------------------------------------------------------- socket lifecycle
  const accessToken = session?.access_token;
  useEffect(() => {
    if (isDemo || !accessToken) {
      // Demo mode runs fully offline — no live socket, no connection errors.
      disconnectSocket();
      return;
    }
    connectSocket(accessToken);
    return () => disconnectSocket();
  }, [isDemo, accessToken]);

  const recent = useApi<Notification[]>(() => api.get<Notification[]>("/api/notifications", { limit: 6 }), []);

  const refreshUnread = useCallback(() => {
    void api
      .get<{ count: number }>("/api/notifications/unread-count")
      .then((res) => setUnreadCount(res.count))
      .catch(() => setUnreadCount(0));
  }, []);

  useEffect(() => {
    refreshUnread();
  }, [refreshUnread, profile?.id]);

  // Refresh the bell whenever a refresh-bus ping fires (ticket / alert changes).
  useRefreshBus(() => {
    void recent.reload();
    refreshUnread();
  });

  useSocketEvent("notification", (notification) => {
    setUnreadCount((count) => count + 1);
    void recent.reload();
    toast.info(notification.title);
  });
  useSocketEvent("alert:new", (alert) => {
    toast.error(`New alert — ${alert.message}`);
    invalidateRefresh();
  });
  useSocketEvent("alert:updated", () => invalidateRefresh());
  useSocketEvent("ticket:created", () => invalidateRefresh());
  useSocketEvent("ticket:updated", () => invalidateRefresh());
  useSocketEvent("incident:created", () => invalidateRefresh());
  useSocketEvent("incident:updated", () => invalidateRefresh());
  useSocketEvent("metric:new", () => invalidateRefresh());
  useSocketEvent("topology:updated", () => invalidateRefresh());

  // ------------------------------------------------------------------ actions
  const openNotification = useCallback(
    async (notification: Notification) => {
      setBellOpen(false);
      if (!notification.is_read) {
        try {
          await api.patch(`/api/notifications/${notification.id}/read`);
          setUnreadCount((c) => Math.max(0, c - 1));
          void recent.reload();
        } catch {
          /* navigation still works if the mark-read call fails */
        }
      }
      if (notification.link) navigate(notification.link);
      else navigate("/notifications");
    },
    [navigate, recent],
  );

  const markAllRead = useCallback(async () => {
    if (markingAll) return;
    setMarkingAll(true);
    try {
      await api.post("/api/notifications/read-all");
      setUnreadCount(0);
      void recent.reload();
      toast.success("All notifications marked as read");
    } catch {
      toast.error("Couldn't mark notifications as read");
    } finally {
      setMarkingAll(false);
    }
  }, [markingAll, recent, toast]);

  const handleSignOut = useCallback(async () => {
    await signOut();
    navigate("/login", { replace: true });
  }, [signOut, navigate]);

  const goCreateTicket = useCallback(() => {
    setDrawerOpen(false);
    navigate("/tickets", { state: { openNew: true } });
  }, [navigate]);

  const sections = useMemo(() => visibleSections(role), [role]);
  const title = pageTitle(location.pathname);
  const section = pageSection(location.pathname);
  const canCreateTicket = role === "ADMIN" || role === "ENGINEER" || role === "EMPLOYEE";
  const notifications = recent.data ?? [];
  const displayName = profile?.full_name ?? "Signed out";
  const roleLabel = role ? ROLE_LABELS[role] ?? role : "";

  // ------------------------------------------------------------------ sidebar
  const renderSidebar = (isCollapsed: boolean) => {
    const itemBase = isCollapsed
      ? "relative flex h-10 w-10 mx-auto items-center justify-center rounded-xl text-muted transition-all hover:bg-surface2 hover:text-ink"
      : "relative flex items-center gap-3 rounded-xl px-3 py-2 text-[13px] font-medium text-muted transition-all hover:bg-surface2 hover:text-ink";
    const itemActive = isCollapsed
      ? "bg-accent/15 !text-accent ring-1 ring-inset ring-accent/30 shadow-[0_8px_20px_-10px_rgb(139_92_246/0.8)]"
      : "bg-accent/10 !text-ink ring-1 ring-inset ring-accent/25 shadow-[0_8px_20px_-14px_rgb(139_92_246/0.8)]";

    return (
      <>
        {/* Brand */}
        <div className={`flex h-16 shrink-0 items-center border-b border-line/60 ${isCollapsed ? "justify-center px-2" : "px-4"}`}>
          <Link to="/dashboard" className="flex min-w-0 items-center gap-2.5" aria-label="PulseDesk dashboard">
            <span className="logo-mark h-9 w-9 shrink-0 rounded-[11px]">
              <Activity size={18} strokeWidth={2.4} />
            </span>
            {!isCollapsed ? (
              <span className="min-w-0">
                <span className="block font-display text-[15px] font-bold leading-tight tracking-tight">PulseDesk</span>
                <span className="mt-0.5 block text-[10px] font-semibold uppercase tracking-[0.16em] text-muted">
                  Service operations
                </span>
              </span>
            ) : null}
          </Link>
        </div>

        {/* Workspace context */}
        {!isCollapsed ? (
          <div className="px-3 pt-3">
            <div className="flex items-center gap-2.5 rounded-xl border border-line/60 bg-surface2/50 px-3 py-2">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent">
                <Globe size={14} />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12px] font-semibold leading-tight">{isDemo ? "Demo workspace" : "Production workspace"}</p>
                <p className="truncate text-[10.5px] text-muted">{roleLabel || "Service desk"}</p>
              </div>
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${isDemo ? "bg-amber-400" : "bg-emerald-400"} shadow-[0_0_0_3px_rgb(52_211_153/0.15)]`}
                title={isDemo ? "Demo data" : "Live workspace"}
              />
            </div>
          </div>
        ) : (
          <div className="mx-auto mt-3 h-7 w-7 rounded-lg border border-line/60 bg-surface2/50" aria-hidden="true" />
        )}

        {/* Primary navigation */}
        <nav
          className={`no-scrollbar flex-1 overflow-y-auto py-3 ${isCollapsed ? "space-y-1 px-2" : "space-y-4 px-3"}`}
          aria-label="Primary"
        >
          {sections.map((navSection, sectionIndex) => (
            <div key={navSection.title}>
              {isCollapsed ? (
                sectionIndex > 0 ? <div className="mx-auto mb-2 h-px w-8 bg-line/70" /> : null
              ) : (
                <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted/80">
                  {navSection.title}
                </p>
              )}
              <div className={isCollapsed ? "space-y-1" : "space-y-0.5"}>
                {navSection.items.map((item) => {
                  if (item.external) {
                    return (
                      <a
                        key={item.to}
                        href={item.to}
                        target="_blank"
                        rel="noreferrer"
                        title={isCollapsed ? item.label : undefined}
                        className={itemBase}
                      >
                        <item.icon size={17} className="shrink-0" />
                        {!isCollapsed ? (
                          <>
                            <span className="truncate">{item.label}</span>
                            <ArrowUpRight size={13} className="ml-auto text-muted/70" />
                          </>
                        ) : null}
                      </a>
                    );
                  }
                  return (
                    <NavLink
                      key={item.to}
                      to={item.to}
                      end={item.end}
                      title={isCollapsed ? item.label : undefined}
                      className={({ isActive }) => `${itemBase} ${isActive ? itemActive : ""}`}
                    >
                      {({ isActive }) => (
                        <>
                          <item.icon size={17} className={`shrink-0 ${isActive ? "text-accent" : ""}`} />
                          {!isCollapsed ? <span className="truncate">{item.label}</span> : null}
                          {isActive && !isCollapsed ? (
                            <span className="ml-auto h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
                          ) : null}
                        </>
                      )}
                    </NavLink>
                  );
                })}

                {/* Create ticket action */}
                {navSection.title === "Service desk" && canCreateTicket ? (
                  <button
                    type="button"
                    onClick={goCreateTicket}
                    title={isCollapsed ? "Create ticket" : undefined}
                    className={
                      isCollapsed
                        ? "mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-accent/10 text-accent ring-1 ring-inset ring-accent/30 transition-all hover:bg-accent/20"
                        : "group flex w-full items-center gap-3 rounded-xl border border-dashed border-accent/30 bg-accent/[0.06] px-3 py-2 text-left text-[13px] font-medium text-accent transition-all hover:border-accent/60 hover:bg-accent/10"
                    }
                  >
                    <Plus size={17} className="shrink-0" />
                    {!isCollapsed ? (
                      <>
                        <span className="truncate">Create ticket</span>
                        <span className="ml-auto rounded-md border border-accent/20 px-1.5 py-0.5 text-[10px] font-semibold text-accent/80">
                          C
                        </span>
                      </>
                    ) : null}
                  </button>
                ) : null}
              </div>
            </div>
          ))}

          {/* Account */}
          <div>
            {isCollapsed ? (
              <div className="mx-auto mb-2 h-px w-8 bg-line/70" />
            ) : (
              <p className="mb-1.5 px-3 text-[10px] font-semibold uppercase tracking-[0.14em] text-muted/80">Account</p>
            )}
            <div className={isCollapsed ? "space-y-1" : "space-y-0.5"}>
              {ACCOUNT_NAV.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  title={isCollapsed ? item.label : undefined}
                  className={({ isActive }) => `${itemBase} ${isActive ? itemActive : ""}`}
                >
                  {({ isActive }) => (
                    <>
                      <item.icon size={17} className={`shrink-0 ${isActive ? "text-accent" : ""}`} />
                      {!isCollapsed ? <span className="truncate">{item.label}</span> : null}
                      {item.to === "/notifications" && unreadCount > 0 ? (
                        isCollapsed ? (
                          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9px] font-bold text-white">
                            {unreadCount > 9 ? "9+" : unreadCount}
                          </span>
                        ) : (
                          <span className="ml-auto rounded-full bg-accent/15 px-2 py-0.5 text-[10.5px] font-semibold tabular-nums text-accent">
                            {unreadCount > 99 ? "99+" : unreadCount}
                          </span>
                        )
                      ) : null}
                    </>
                  )}
                </NavLink>
              ))}
            </div>
          </div>
        </nav>

        {/* Footer: status + user */}
        <div className={`shrink-0 border-t border-line/60 ${isCollapsed ? "px-2 py-3" : "px-3 py-3"}`}>
          {!isCollapsed ? (
            <Link
              to="/status"
              target="_blank"
              className="mb-2 flex items-center gap-2.5 rounded-xl px-3 py-2 text-[12px] font-medium text-muted transition-colors hover:bg-surface2 hover:text-ink"
            >
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-50" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-400" />
              </span>
              <span>System status</span>
              <ArrowUpRight size={13} className="ml-auto text-muted/70" />
            </Link>
          ) : null}

          {isCollapsed ? (
            <div className="flex flex-col items-center gap-1.5">
              <Link
                to="/profile"
                title={`${displayName} — ${roleLabel}`}
                className="rounded-full transition-transform hover:scale-105"
              >
                <Avatar name={displayName} size={34} />
              </Link>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                aria-label="Sign out"
                title="Sign out"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-red-500/10 hover:text-red-400"
              >
                <LogOut size={15} />
              </button>
            </div>
          ) : (
            <div className="rounded-xl border border-line/60 bg-surface2/50 p-2.5">
              <div className="flex items-center gap-2.5">
                <Avatar name={displayName} size={34} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12.5px] font-semibold leading-tight">{displayName}</p>
                  <p className="mt-0.5 truncate text-[11px] text-muted">{roleLabel || profile?.email || "Not signed in"}</p>
                </div>
                <Link
                  to="/profile"
                  aria-label="Profile and settings"
                  title="Profile & settings"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface hover:text-ink"
                >
                  <Settings size={15} />
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  aria-label="Sign out"
                  title="Sign out"
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-muted transition-colors hover:bg-red-500/10 hover:text-red-400"
                >
                  <LogOut size={15} />
                </button>
              </div>
            </div>
          )}
        </div>
      </>
    );
  };

  return (
    <div className="min-h-screen">
      {/* ---------------------------------------------------- desktop sidebar */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 hidden flex-col border-r border-line/60 bg-surface/70 backdrop-blur-2xl transition-[width] duration-200 ease-out md:flex ${
          collapsed ? "md:w-[78px]" : "md:w-[268px]"
        }`}
        aria-label="Sidebar"
      >
        {renderSidebar(collapsed)}
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute -right-3 top-[22px] hidden h-6 w-6 items-center justify-center rounded-full border border-line/80 bg-surface text-muted shadow-panel transition-colors hover:border-accent/50 hover:text-accent md:flex"
        >
          {collapsed ? <PanelLeftOpen size={13} /> : <PanelLeftClose size={13} />}
        </button>
      </aside>

      {/* ----------------------------------------------------- mobile drawer */}
      {drawerOpen ? (
        <div
          className="fixed inset-0 z-40 bg-slate-950/60 backdrop-blur-sm md:hidden"
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
        />
      ) : null}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-[280px] max-w-[86vw] flex-col border-r border-line/70 bg-surface shadow-lift transition-transform duration-300 ease-out md:hidden ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-hidden={!drawerOpen}
        aria-label="Mobile navigation"
      >
        <button
          type="button"
          className="absolute right-3 top-4 z-10 flex h-8 w-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface2 hover:text-ink"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close menu"
        >
          <X size={17} />
        </button>
        {renderSidebar(false)}
      </aside>

      {/* ------------------------------------------------------------ content */}
      <div className={`min-h-screen transition-[padding] duration-200 ease-out ${collapsed ? "md:pl-[78px]" : "md:pl-[268px]"}`}>
        <header className="sticky top-0 z-30 border-b border-line/60 bg-bg/75 backdrop-blur-2xl">
          <div className="flex h-16 items-center gap-2 px-4 sm:gap-3 md:px-8">
            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface hover:text-ink md:hidden"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
            >
              <Menu size={19} />
            </button>

            <div className="min-w-0 flex-1">
              <nav aria-label="Breadcrumb" className="hidden items-center gap-1.5 text-[11px] text-muted sm:flex">
                <Link to="/dashboard" className="transition-colors hover:text-ink">
                  PulseDesk
                </Link>
                <ChevronRight size={11} className="text-muted/60" aria-hidden="true" />
                <span>{section}</span>
                <ChevronRight size={11} className="text-muted/60" aria-hidden="true" />
                <span className="truncate font-medium text-ink/80">{title}</span>
              </nav>
              <div className="mt-0.5 flex items-center gap-2">
                <h1 className="truncate font-display text-[17px] font-semibold leading-tight tracking-tight">{title}</h1>
                {isDemo ? (
                  <span
                    className="hidden items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10.5px] font-medium text-amber-600 dark:text-amber-300 lg:inline-flex"
                    title="Demo workspace — data comes from the in-browser sample backend."
                  >
                    <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
                    Demo
                  </span>
                ) : null}
              </div>
            </div>

            {/* Command palette trigger */}
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="hidden h-9 w-48 items-center gap-2 rounded-xl border border-line/70 bg-surface/60 px-3 text-[12.5px] text-muted transition-colors hover:border-accent/40 hover:text-ink lg:flex xl:w-60"
              aria-label="Open quick navigation"
            >
              <Search size={15} />
              <span className="flex-1 text-left">Search or jump to…</span>
              <kbd className="rounded-md border border-line/80 bg-surface2/80 px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted">
                Ctrl K
              </kbd>
            </button>
            <button
              type="button"
              onClick={() => setCommandOpen(true)}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface hover:text-ink lg:hidden"
              aria-label="Open quick navigation"
            >
              <Search size={18} />
            </button>

            {/* Notification bell */}
            <div className="relative" ref={bellRef}>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  setBellOpen((open) => !open);
                }}
                aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
                aria-expanded={bellOpen}
                className={`relative flex h-9 w-9 items-center justify-center rounded-xl transition-colors ${
                  bellOpen ? "bg-surface text-ink" : "text-muted hover:bg-surface hover:text-ink"
                }`}
              >
                <Bell size={18} />
                {unreadCount > 0 ? (
                  <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[9.5px] font-bold leading-none text-white ring-2 ring-bg">
                    {unreadCount > 9 ? "9+" : unreadCount}
                  </span>
                ) : null}
              </button>

              {bellOpen ? (
                <div className="absolute right-0 top-12 z-50 w-[min(360px,calc(100vw-2rem))] overflow-hidden rounded-2xl border border-line/80 bg-surface shadow-lift animate-fade-in">
                  <div className="flex items-center justify-between gap-2 border-b border-line/70 px-4 py-3">
                    <div className="flex items-center gap-2">
                      <p className="font-display text-[13.5px] font-semibold tracking-tight">Notifications</p>
                      {unreadCount > 0 ? (
                        <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[10.5px] font-semibold text-accent">
                          {unreadCount} new
                        </span>
                      ) : null}
                    </div>
                    {unreadCount > 0 ? (
                      <button
                        type="button"
                        onClick={() => void markAllRead()}
                        disabled={markingAll}
                        className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[11.5px] font-medium text-accent transition-colors hover:bg-accent/10 disabled:opacity-50"
                      >
                        <CheckCheck size={13} /> Mark all read
                      </button>
                    ) : null}
                  </div>

                  {recent.loading && notifications.length === 0 ? (
                    <div className="space-y-3 p-4">
                      {Array.from({ length: 3 }, (_, i) => (
                        <div key={i} className="flex gap-3">
                          <div className="skeleton h-8 w-8 rounded-lg" />
                          <div className="flex-1 space-y-2">
                            <div className="skeleton h-3 w-3/4" />
                            <div className="skeleton h-2.5 w-1/2" />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : notifications.length === 0 ? (
                    <div className="flex flex-col items-center px-6 py-8 text-center">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-surface2 text-muted">
                        <Bell size={17} />
                      </span>
                      <p className="mt-3 text-[13px] font-medium">You're all caught up</p>
                      <p className="mt-1 text-[12px] text-muted">Ticket and alert updates will show up here.</p>
                    </div>
                  ) : (
                    <ul className="max-h-[340px] overflow-y-auto">
                      {notifications.map((n) => (
                        <li key={n.id} className="border-b border-line/40 last:border-0">
                          <button
                            type="button"
                            onClick={() => void openNotification(n)}
                            className={`flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface2/70 ${
                              n.is_read ? "" : "bg-accent/[0.05]"
                            }`}
                          >
                            <span
                              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                n.is_read ? "bg-surface2 text-muted" : "bg-accent/10 text-accent"
                              }`}
                            >
                              <Bell size={14} />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className={`block truncate text-[12.5px] leading-snug ${n.is_read ? "text-ink/85" : "font-semibold text-ink"}`}>
                                {n.title}
                              </span>
                              {n.body ? <span className="mt-0.5 line-clamp-2 block text-[11.5px] leading-relaxed text-muted">{n.body}</span> : null}
                              <span className="mt-1 block text-[10.5px] text-muted/80">{timeAgo(n.created_at)}</span>
                            </span>
                            {!n.is_read ? <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" aria-hidden="true" /> : null}
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}

                  <Link
                    to="/notifications"
                    onClick={() => setBellOpen(false)}
                    className="flex items-center justify-center gap-1.5 border-t border-line/70 px-4 py-2.5 text-[12px] font-semibold text-accent transition-colors hover:bg-accent/[0.06]"
                  >
                    View all notifications <ChevronRight size={13} />
                  </Link>
                </div>
              ) : null}
            </div>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggle}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              title={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className="flex h-9 w-9 items-center justify-center rounded-xl text-muted transition-colors hover:bg-surface hover:text-ink"
            >
              {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
            </button>

            <span className="mx-0.5 hidden h-6 w-px bg-line/70 sm:block" aria-hidden="true" />

            {/* Avatar menu */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => {
                  setBellOpen(false);
                  setMenuOpen((open) => !open);
                }}
                aria-label="Account menu"
                aria-expanded={menuOpen}
                className={`flex items-center gap-2 rounded-xl p-1 pr-1.5 transition-colors ${
                  menuOpen ? "bg-surface" : "hover:bg-surface"
                }`}
              >
                <Avatar name={displayName} size={32} />
                <span className="hidden min-w-0 text-left lg:block">
                  <span className="block max-w-[120px] truncate text-[12px] font-semibold leading-tight">{displayName}</span>
                  <span className="block max-w-[120px] truncate text-[10.5px] leading-tight text-muted">{roleLabel}</span>
                </span>
                <ChevronDown size={14} className={`text-muted transition-transform ${menuOpen ? "rotate-180" : ""}`} />
              </button>

              {menuOpen ? (
                <div className="absolute right-0 top-12 z-50 w-64 overflow-hidden rounded-2xl border border-line/80 bg-surface shadow-lift animate-fade-in">
                  <div className="flex items-center gap-3 border-b border-line/70 px-4 py-3">
                    <Avatar name={displayName} size={38} />
                    <div className="min-w-0">
                      <p className="truncate text-[13px] font-semibold leading-tight">{displayName}</p>
                      <p className="mt-0.5 truncate text-[11.5px] text-muted">{profile?.email ?? roleLabel}</p>
                    </div>
                  </div>
                  <div className="p-1.5">
                    <Link
                      to="/profile"
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-ink/90 transition-colors hover:bg-surface2"
                    >
                      <UserIcon size={15} className="text-muted" /> Profile & settings
                    </Link>
                    <Link
                      to="/notifications"
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] text-ink/90 transition-colors hover:bg-surface2"
                    >
                      <Bell size={15} className="text-muted" /> Notifications
                      {unreadCount > 0 ? (
                        <span className="ml-auto rounded-full bg-accent/15 px-2 py-0.5 text-[10.5px] font-semibold text-accent">
                          {unreadCount}
                        </span>
                      ) : null}
                    </Link>
                    <div className="my-1.5 h-px bg-line/70" />
                    <button
                      type="button"
                      onClick={() => void handleSignOut()}
                      className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] text-red-500 transition-colors hover:bg-red-500/10 dark:text-red-400"
                    >
                      <LogOut size={15} /> Sign out
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1480px] px-4 py-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>

      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} role={role} />
    </div>
  );
}
