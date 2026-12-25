import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity,
  BarChart3,
  Bell,
  BookOpen,
  Boxes,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  Gauge,
  GitPullRequest,
  Globe,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  Menu,
  Network,
  Moon,
  Search,
  Siren,
  Sun,
  Ticket,
  User as UserIcon,
  Users,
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
import { connectSocket, disconnectSocket, invalidateRefresh, useSocketEvent } from "../hooks/useSocket";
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

const NAV_SECTIONS: Array<{ title: string; items: NavItem[] }> = [
  { title: "Overview", items: [{ to: "/dashboard", label: "Dashboard", icon: LayoutDashboard, end: true }] },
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
    ],
  },
  {
    title: "Resources",
    items: [{ to: "/assets", label: "Asset inventory", icon: Boxes, roles: ["ADMIN", "ENGINEER", "VIEWER"] }],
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
  { title: "Account", items: [
    { to: "/notifications", label: "Notifications", icon: ClipboardList },
    { to: "/profile", label: "Profile", icon: UserIcon },
  ] },
];

function visibleSections(role: UserRole | null) {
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
];

function pageTitle(pathname: string): string {
  for (const [pattern, title] of TITLES) if (pattern.test(pathname)) return title;
  return "PulseDesk";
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
      className={`inline-flex shrink-0 items-center justify-center rounded-full bg-accent/15 font-semibold text-accent ${className}`}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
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

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [bellOpen, setBellOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [commandOpen, setCommandOpen] = useState(false);

  const bellRef = useRef<HTMLDivElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  useOutsideClick(bellRef, () => setBellOpen(false));
  useOutsideClick(menuRef, () => setMenuOpen(false));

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

  // Close mobile drawer on navigation.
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

  const recent = useApi<Notification[]>(() => api.get<Notification[]>("/api/notifications", { limit: 5 }), []);

  useEffect(() => {
    void api
      .get<{ count: number }>("/api/notifications/unread-count")
      .then((res) => setUnreadCount(res.count))
      .catch(() => setUnreadCount(0));
  }, []);

  useSocketEvent("notification", (notification) => {
    setUnreadCount((count) => count + 1);
    setBellOpen(false);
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
        } catch {
          /* navigation still works if the mark-read call fails */
        }
      }
      if (notification.link) navigate(notification.link);
      else navigate("/notifications");
    },
    [navigate],
  );

  const handleSignOut = useCallback(async () => {
    await signOut();
    navigate("/login", { replace: true });
  }, [signOut, navigate]);

  const sections = useMemo(() => visibleSections(role), [role]);
  const title = pageTitle(location.pathname);

  const sidebarInner = (
    <>
      <Link to="/dashboard" className="flex items-center gap-2.5 px-4 py-4">
        <span className="logo-mark h-9 w-9 rounded-xl">
          <Activity size={19} />
        </span>
        <span className="font-display text-[15px] font-bold tracking-tight">PulseDesk</span>
      </Link>

      <nav className="flex-1 space-y-5 overflow-y-auto px-3 py-3" aria-label="Primary">
        {sections.map((section) => (
          <div key={section.title}>
            <p className="caps mb-1.5 px-2">{section.title}</p>
            <div className="space-y-0.5">
              {section.items.map((item) =>
                item.external ? (
                  <a
                    key={item.to}
                    href={item.to}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium text-muted transition-all hover:bg-accent/8 hover:text-ink"
                  >
                    <item.icon size={16} />
                    {item.label}
                  </a>
                ) : (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    end={item.end}
                    className={({ isActive }) =>
                      `flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13px] font-medium transition-all ${
                        isActive
                          ? "bg-accent/15 font-semibold text-accent shadow-[inset_0_0_0_1px_rgb(var(--accent)/0.3)]"
                          : "text-muted hover:bg-accent/8 hover:text-ink"
                      }`
                    }
                  >
                    <item.icon size={16} />
                    {item.label}
                  </NavLink>
                ),
              )}
            </div>
          </div>
        ))}
      </nav>

      <div className="border-t border-line p-3">
        <div className="flex items-center gap-2.5 rounded-lg p-2">
          <Avatar name={profile?.full_name ?? "?"} size={34} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-[13px] font-medium">{profile?.full_name ?? "Signed out"}</p>
            <p className="truncate text-[11px] text-muted">{role ? ROLE_LABELS[role] ?? role : ""}</p>
          </div>
          <button
            type="button"
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-bg hover:text-ink"
          >
            {theme === "dark" ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            aria-label="Sign out"
            className="rounded-md p-1.5 text-muted transition-colors hover:bg-bg hover:text-red-500"
          >
            <LogOut size={16} />
          </button>
        </div>
      </div>
    </>
  );

  const notifications = recent.data ?? [];

  return (
    <div className="min-h-screen">
      {/* ---------------------------------------------------- desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-60 flex-col border-r border-line/70 bg-surface/70 backdrop-blur-xl md:flex">
        {sidebarInner}
      </aside>

      {/* ----------------------------------------------------- mobile drawer */}
      {drawerOpen ? (
        <div className="fixed inset-0 z-40 bg-black/40 md:hidden" aria-hidden="true" onClick={() => setDrawerOpen(false)} />
      ) : null}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-60 flex-col border-r border-line/70 bg-surface/85 backdrop-blur-xl transition-transform duration-200 md:hidden ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
        aria-hidden={!drawerOpen}
      >
        <button
          type="button"
          className="absolute right-2 top-3 rounded-md p-1.5 text-muted hover:bg-bg"
          onClick={() => setDrawerOpen(false)}
          aria-label="Close menu"
        >
          <X size={17} />
        </button>
        {sidebarInner}
      </aside>

      {/* ------------------------------------------------------------ content */}
      <div className="md:pl-60">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line/70 bg-surface/75 px-4 backdrop-blur-xl">
          <button
            type="button"
            className="rounded-md p-2 text-muted transition-colors hover:bg-bg hover:text-ink md:hidden"
            onClick={() => setDrawerOpen(true)}
            aria-label="Open navigation menu"
          >
            <Menu size={18} />
          </button>

          <h1 className="truncate font-display text-[15px] font-bold tracking-tight">{title}</h1>

          {isDemo ? (
            <span
              className="hidden items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 sm:inline-flex"
              title="Supabase is not configured — all data below is simulated."
            >
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              Demo mode — sample data
            </span>
          ) : null}

          <div className="flex-1" />

          <button
            type="button"
            onClick={() => setCommandOpen(true)}
            className="hidden items-center gap-2 rounded-lg border border-line bg-bg/50 px-2.5 py-1.5 text-[12px] text-muted transition-colors hover:border-accent/40 hover:text-ink sm:flex"
            aria-label="Open quick navigation"
          >
            <Search size={14} />
            <span>Quick find</span>
            <kbd className="rounded border border-line bg-surface px-1.5 py-0.5 text-[10px]">Ctrl K</kbd>
          </button>

          {/* notification bell */}
          <div className="relative" ref={bellRef}>
            <button
              type="button"
              onClick={() => setBellOpen((open) => !open)}
              aria-label={`Notifications${unreadCount > 0 ? `, ${unreadCount} unread` : ""}`}
              aria-expanded={bellOpen}
              className="relative rounded-md p-2 text-muted transition-colors hover:bg-bg hover:text-ink"
            >
              <Bell size={17} />
              {unreadCount > 0 ? (
                <span className="absolute -right-0.5 -top-0.5 min-w-4 rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-4 text-white">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              ) : null}
            </button>
            {bellOpen ? (
              <div className="absolute right-0 top-11 w-[min(340px,calc(100vw-2rem))] overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
                <div className="flex items-center justify-between border-b border-line px-4 py-2.5">
                  <p className="caps">Notifications</p>
                  <Link to="/notifications" className="text-[12px] font-medium text-accent hover:underline">
                    View all
                  </Link>
                </div>
                {notifications.length === 0 ? (
                  <p className="px-4 py-6 text-center text-[13px] text-muted">You're all caught up.</p>
                ) : (
                  <ul className="max-h-80 overflow-y-auto">
                    {notifications.map((n) => (
                      <li key={n.id}>
                        <button
                          type="button"
                          onClick={() => void openNotification(n)}
                          className={`flex w-full flex-col items-start gap-0.5 px-4 py-3 text-left transition-colors hover:bg-bg ${
                            n.is_read ? "" : "bg-accent/5"
                          }`}
                        >
                          <span className={`text-[13px] leading-snug ${n.is_read ? "text-ink" : "font-semibold text-ink"}`}>
                            {n.is_read ? null : <span className="mr-1.5 inline-block h-1.5 w-1.5 -translate-y-0.5 rounded-full bg-accent" />}
                            {n.title}
                          </span>
                          <span className="truncate text-[12px] text-muted">{n.body ?? ""}</span>
                          <span className="text-[11px] text-muted">{timeAgo(n.created_at)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ) : null}
          </div>

          <button
            type="button"
            onClick={toggle}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="rounded-md p-2 text-muted transition-colors hover:bg-bg hover:text-ink"
          >
            {theme === "dark" ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          {/* avatar menu */}
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((open) => !open)}
              aria-label="Account menu"
              aria-expanded={menuOpen}
              className="flex items-center gap-1 rounded-md p-1 transition-colors hover:bg-bg"
            >
              <Avatar name={profile?.full_name ?? "?"} size={30} />
              <ChevronDown size={14} className="text-muted" />
            </button>
            {menuOpen ? (
              <div className="absolute right-0 top-12 w-52 overflow-hidden rounded-xl border border-line bg-surface shadow-xl">
                <div className="border-b border-line px-4 py-3">
                  <p className="truncate text-[13px] font-medium">{profile?.full_name}</p>
                  <p className="truncate text-[11px] text-muted">{profile?.email}</p>
                </div>
                <Link to="/profile" className="flex items-center gap-2 px-4 py-2.5 text-[13px] text-ink transition-colors hover:bg-bg">
                  <UserIcon size={15} /> Profile
                </Link>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="flex w-full items-center gap-2 px-4 py-2.5 text-left text-[13px] text-red-500 transition-colors hover:bg-bg"
                >
                  <LogOut size={15} /> Sign out
                </button>
              </div>
            ) : null}
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1400px] p-4 md:p-6">
          <Outlet />
        </main>
      </div>
      <CommandPalette open={commandOpen} onOpenChange={setCommandOpen} role={role} />
    </div>
  );
}
