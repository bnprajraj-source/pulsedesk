import { useEffect, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import type { AuditLog, Paginated, Profile, Server, SlaPolicy, UserRole } from "@pulsedesk/shared/types";
import { ROLE_LABELS, TICKET_PRIORITIES, USER_ROLES } from "@pulsedesk/shared/constants";
import {
  Pencil,
  Plus,
  RefreshCw,
  Save,
  ScrollText,
  Server as ServerIcon,
  ShieldCheck,
  Timer,
  Trash2,
  UserCheck,
  Users,
  Wrench,
} from "lucide-react";
import { api, errorMessage } from "../../services/api";
import { useApi } from "../../hooks/useApi";
import { useRefreshBus } from "../../hooks/useSocket";
import { useToast } from "../../context/ToastContext";
import { useAuth } from "../../context/AuthContext";
import { PageHeader } from "../../components/common/PageHeader";
import { Tabs, type TabItem } from "../../components/common/Tabs";
import { StatCard } from "../../components/common/StatCard";
import { SkeletonTable } from "../../components/common/Skeleton";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { Pagination } from "../../components/common/Pagination";
import { Modal } from "../../components/common/Modal";
import { ConfirmDialog } from "../../components/common/ConfirmDialog";
import { PriorityBadge } from "../../components/common/Badge";
import { formatDate, formatDateTime, initials } from "../../utils/format";

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function useDebounced<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

function Avatar({ name }: { name: string }) {
  return (
    <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/15 text-[12px] font-semibold text-accent">
      {initials(name)}
    </span>
  );
}

function Switch({
  checked,
  disabled = false,
  label,
  onToggle,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={onToggle}
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${
          checked ? "bg-emerald-500" : "bg-muted/40"
        }`}
      >
        <span
          className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
            checked ? "translate-x-[18px]" : "translate-x-0.5"
          }`}
        />
      </button>
      <span className={`text-[12px] ${checked ? "text-emerald-600 dark:text-emerald-400" : "text-muted"}`}>
        {checked ? "Active" : "Inactive"}
      </span>
    </div>
  );
}

function ActionButtons({ children }: { children: ReactNode }) {
  return <div className="flex items-center justify-end gap-1">{children}</div>;
}

function IconButton({
  label,
  onClick,
  danger = false,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`rounded-md p-1.5 transition-colors hover:bg-bg ${
        danger ? "text-muted hover:text-red-500" : "text-muted hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function RefreshButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      className="btn-ghost inline-flex items-center gap-1.5"
      onClick={onClick}
      aria-label="Refresh data"
    >
      <RefreshCw size={14} /> Refresh
    </button>
  );
}

// ---------------------------------------------------------------------------
// Users tab
// ---------------------------------------------------------------------------

const USER_PAGE_SIZE = 10;

interface AdminStats {
  total: number;
  active: number;
  by_role: Record<UserRole, number>;
}

function UsersTab() {
  const toast = useToast();
  const { profile: me } = useAuth();

  const [roleFilter, setRoleFilter] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const search = useDebounced(searchInput);
  const [page, setPage] = useState(1);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<Profile | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [roleFilter, search]);

  const stats = useApi<AdminStats>(() => api.get<AdminStats>("/api/admin/stats"), []);
  const state = useApi<Paginated<Profile>>(
    () =>
      api.get<Paginated<Profile>>("/api/admin/profiles", {
        page,
        size: USER_PAGE_SIZE,
        role: roleFilter || undefined,
        search: search || undefined,
      }),
    [page, roleFilter, search],
  );
  useRefreshBus(() => state.reload());

  const update = async (id: string, patch: { role?: UserRole; is_active?: boolean }): Promise<void> => {
    setSavingId(id);
    try {
      await api.patch(`/api/admin/profiles/${id}`, patch);
      toast.success("Account updated");
      state.reload();
      stats.reload();
    } catch (error) {
      // Server-side guards (e.g. "At least one active administrator must
      // remain") are surfaced verbatim, then the list re-syncs.
      toast.error(errorMessage(error, "Could not update this account"));
      state.reload();
    } finally {
      setSavingId(null);
    }
  };

  const confirmDeactivate = async () => {
    if (!confirmTarget) return;
    setConfirming(true);
    await update(confirmTarget.id, { is_active: false });
    setConfirming(false);
    setConfirmTarget(null);
  };

  const result = state.data;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total accounts" value={stats.data?.total ?? "—"} icon={Users} tone="indigo" />
        <StatCard label="Active" value={stats.data?.active ?? "—"} icon={UserCheck} tone="emerald" />
        <StatCard label="Administrators" value={stats.data?.by_role.ADMIN ?? "—"} icon={ShieldCheck} tone="blue" />
        <StatCard label="Engineers" value={stats.data?.by_role.ENGINEER ?? "—"} icon={Wrench} tone="amber" />
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <label className="label" htmlFor="admin-user-search">
            Search users
          </label>
          <input
            id="admin-user-search"
            type="search"
            className="input"
            placeholder="Name or email…"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </div>
        <div className="w-48">
          <label className="label" htmlFor="admin-role-filter">
            Role
          </label>
          <select
            id="admin-role-filter"
            className="input"
            value={roleFilter}
            onChange={(event) => setRoleFilter(event.target.value)}
          >
            <option value="">All roles</option>
            {USER_ROLES.map((role) => (
              <option key={role} value={role}>
                {ROLE_LABELS[role] ?? role}
              </option>
            ))}
          </select>
        </div>
        <RefreshButton onClick={state.reload} />
      </div>

      {state.loading && !result ? <SkeletonTable rows={6} cols={4} /> : null}
      {state.error ? <ErrorState error={state.error} onRetry={state.reload} /> : null}

      {result && !state.error ? (
        result.items.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No accounts found"
            hint="No users match the current search or role filter."
          />
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
                  <th className="px-4 py-3 font-medium">User</th>
                  <th className="px-4 py-3 font-medium">Role</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Created</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((account) => (
                  <tr key={account.id} className="border-b border-line transition-colors last:border-0 hover:bg-bg/70">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2.5">
                        <Avatar name={account.full_name} />
                        <div className="min-w-0">
                          <p className="flex items-center gap-1.5 truncate font-medium">
                            <span className="truncate">{account.full_name}</span>
                            {me?.id === account.id ? (
                              <span className="shrink-0 rounded-full bg-accent/10 px-1.5 py-0.5 text-[10px] font-medium text-accent">
                                You
                              </span>
                            ) : null}
                          </p>
                          <p className="truncate text-[11px] text-muted">{account.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="input w-40"
                        aria-label={`Role for ${account.full_name}`}
                        value={account.role}
                        disabled={savingId === account.id}
                        onChange={(event) => void update(account.id, { role: event.target.value as UserRole })}
                      >
                        {USER_ROLES.map((role) => (
                          <option key={role} value={role}>
                            {ROLE_LABELS[role] ?? role}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <Switch
                        checked={account.is_active}
                        disabled={savingId === account.id}
                        label={`${account.is_active ? "Deactivate" : "Activate"} ${account.full_name}`}
                        onToggle={() =>
                          account.is_active ? setConfirmTarget(account) : void update(account.id, { is_active: true })
                        }
                      />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right text-muted">{formatDate(account.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {result && !state.error ? (
        <Pagination page={result.page} size={result.size} total={result.total} onPage={setPage} />
      ) : null}

      <ConfirmDialog
        open={confirmTarget !== null}
        title="Deactivate account"
        message={
          confirmTarget
            ? `${confirmTarget.full_name} (${confirmTarget.email}) will no longer be able to sign in. Tickets, comments and audit entries are kept.`
            : ""
        }
        confirmLabel="Deactivate"
        danger
        loading={confirming}
        onConfirm={() => void confirmDeactivate()}
        onClose={() => setConfirmTarget(null)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Servers tab
// ---------------------------------------------------------------------------

interface ServerFormValues {
  name: string;
  hostname: string;
  environment: string;
  health_check_url: string;
  cpu_threshold: string;
  memory_threshold: string;
  disk_threshold: string;
  response_time_threshold_ms: string;
  is_active: boolean;
}

const EMPTY_SERVER_FORM: ServerFormValues = {
  name: "",
  hostname: "",
  environment: "production",
  health_check_url: "",
  cpu_threshold: "85",
  memory_threshold: "90",
  disk_threshold: "90",
  response_time_threshold_ms: "1500",
  is_active: true,
};

const ENVIRONMENTS = ["production", "staging", "development", "testing"] as const;

function validateServer(values: ServerFormValues, isEdit: boolean): string | null {
  if (!isEdit) {
    const name = values.name.trim();
    if (name.length < 2) return "Server name is required (at least 2 characters).";
    if (!/^[a-zA-Z0-9._-]+$/.test(name)) return "Use letters, numbers, dot, dash or underscore in the server name.";
  }
  if (values.hostname.trim().length < 1) return "Hostname is required.";
  const url = values.health_check_url.trim();
  if (url) {
    try {
      new URL(url);
    } catch {
      return "Health check URL must be a valid URL (https://…).";
    }
  }
  const checks: Array<[string, number, number, number]> = [
    ["CPU threshold", Number(values.cpu_threshold), 1, 100],
    ["Memory threshold", Number(values.memory_threshold), 1, 100],
    ["Disk threshold", Number(values.disk_threshold), 1, 100],
    ["Response time threshold", Number(values.response_time_threshold_ms), 50, 60000],
  ];
  for (const [label, value, min, max] of checks) {
    if (!Number.isFinite(value) || value < min || value > max) {
      return `${label} must be between ${min} and ${max}.`;
    }
  }
  return null;
}

function ServerFormModal({
  open,
  server,
  onClose,
  onSaved,
}: {
  open: boolean;
  server: Server | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const isEdit = server !== null;
  const [values, setValues] = useState<ServerFormValues>(EMPTY_SERVER_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setSaving(false);
    setValues(
      server
        ? {
            name: server.name,
            hostname: server.hostname,
            environment: server.environment,
            health_check_url: server.health_check_url ?? "",
            cpu_threshold: String(server.cpu_threshold),
            memory_threshold: String(server.memory_threshold),
            disk_threshold: String(server.disk_threshold),
            response_time_threshold_ms: String(server.response_time_threshold_ms),
            is_active: server.is_active,
          }
        : EMPTY_SERVER_FORM,
    );
  }, [open, server]);

  const set = <K extends keyof ServerFormValues>(key: K, value: ServerFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const validationError = validateServer(values, isEdit);
    if (validationError) {
      setFormError(validationError);
      return;
    }
    setFormError(null);
    setSaving(true);
    const payload = {
      hostname: values.hostname.trim(),
      environment: values.environment.trim() || "production",
      health_check_url: values.health_check_url.trim() || null,
      cpu_threshold: Number(values.cpu_threshold),
      memory_threshold: Number(values.memory_threshold),
      disk_threshold: Number(values.disk_threshold),
      response_time_threshold_ms: Number(values.response_time_threshold_ms),
    };
    try {
      if (server) {
        await api.patch(`/api/servers/${server.id}`, { ...payload, is_active: values.is_active });
        toast.success(`Server “${server.name}” updated`);
      } else {
        await api.post("/api/servers", { ...payload, name: values.name.trim() });
        toast.success(`Server “${values.name.trim()}” added`);
      }
      onSaved();
      onClose();
    } catch (error) {
      setFormError(errorMessage(error, "Could not save the server"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? `Edit ${server?.name}` : "Add server"} width="max-w-2xl">
      <form onSubmit={(event) => void submit(event)} className="space-y-4">
        {formError ? (
          <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-600 dark:text-red-400">
            {formError}
          </div>
        ) : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="srv-name">
              Server name
            </label>
            <input
              id="srv-name"
              className="input"
              value={values.name}
              disabled={isEdit}
              placeholder="web-01"
              onChange={(event) => set("name", event.target.value)}
            />
            {isEdit ? <p className="mt-1 text-[11px] text-muted">Names are immutable after creation.</p> : null}
          </div>
          <div>
            <label className="label" htmlFor="srv-hostname">
              Hostname
            </label>
            <input
              id="srv-hostname"
              className="input"
              value={values.hostname}
              placeholder="web-01.internal"
              onChange={(event) => set("hostname", event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="srv-env">
              Environment
            </label>
            <select
              id="srv-env"
              className="input"
              value={values.environment}
              onChange={(event) => set("environment", event.target.value)}
            >
              {ENVIRONMENTS.map((env) => (
                <option key={env} value={env}>
                  {env}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="srv-url">
              Health check URL
            </label>
            <input
              id="srv-url"
              className="input"
              value={values.health_check_url}
              placeholder="https://web-01.internal/healthz"
              onChange={(event) => set("health_check_url", event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="srv-cpu">
              CPU threshold (%)
            </label>
            <input
              id="srv-cpu"
              type="number"
              min={1}
              max={100}
              className="input"
              value={values.cpu_threshold}
              onChange={(event) => set("cpu_threshold", event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="srv-mem">
              Memory threshold (%)
            </label>
            <input
              id="srv-mem"
              type="number"
              min={1}
              max={100}
              className="input"
              value={values.memory_threshold}
              onChange={(event) => set("memory_threshold", event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="srv-disk">
              Disk threshold (%)
            </label>
            <input
              id="srv-disk"
              type="number"
              min={1}
              max={100}
              className="input"
              value={values.disk_threshold}
              onChange={(event) => set("disk_threshold", event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="srv-resp">
              Response time threshold (ms)
            </label>
            <input
              id="srv-resp"
              type="number"
              min={50}
              max={60000}
              className="input"
              value={values.response_time_threshold_ms}
              onChange={(event) => set("response_time_threshold_ms", event.target.value)}
            />
          </div>
        </div>

        {isEdit ? (
          <label className="flex cursor-pointer items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              className="h-4 w-4 rounded border-line"
              checked={values.is_active}
              onChange={(event) => set("is_active", event.target.checked)}
            />
            Server is active and collecting metrics
          </label>
        ) : null}

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn inline-flex items-center gap-1.5" disabled={saving}>
            <Save size={14} /> {saving ? "Saving…" : isEdit ? "Save changes" : "Add server"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ServersTab() {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Server | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Server | null>(null);
  const [deleting, setDeleting] = useState(false);

  const state = useApi<Server[]>(() => api.get<Server[]>("/api/servers"), []);
  useRefreshBus(() => state.reload());

  const openCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };
  const openEdit = (server: Server) => {
    setEditing(server);
    setModalOpen(true);
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.del(`/api/servers/${deleteTarget.id}`);
      toast.success(`Server “${deleteTarget.name}” removed`);
      setDeleteTarget(null);
      state.reload();
    } catch (error) {
      toast.error(errorMessage(error, "Could not remove the server"));
    } finally {
      setDeleting(false);
    }
  };

  const servers = state.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          {state.data ? `${servers.length} monitored server${servers.length === 1 ? "" : "s"}` : "Monitored fleet"}
        </p>
        <div className="flex items-center gap-2">
          <RefreshButton onClick={state.reload} />
          <button type="button" className="btn inline-flex items-center gap-1.5" onClick={openCreate}>
            <Plus size={15} /> Add server
          </button>
        </div>
      </div>

      {state.loading && !state.data ? <SkeletonTable rows={4} cols={5} /> : null}
      {state.error ? <ErrorState error={state.error} onRetry={state.reload} /> : null}

      {state.data && !state.error ? (
        servers.length === 0 ? (
          <EmptyState
            icon={ServerIcon}
            title="No servers registered"
            hint="Add your first server to start collecting CPU, memory, disk and response-time metrics."
            action={
              <button type="button" className="btn inline-flex items-center gap-1.5" onClick={openCreate}>
                <Plus size={15} /> Add server
              </button>
            }
          />
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
                  <th className="px-4 py-3 font-medium">Server</th>
                  <th className="px-4 py-3 font-medium">Environment</th>
                  <th className="px-4 py-3 font-medium">Thresholds</th>
                  <th className="px-4 py-3 font-medium">Latest reading</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {servers.map((server) => {
                  const metric = server.latest_metric;
                  return (
                    <tr key={server.id} className="border-b border-line transition-colors last:border-0 hover:bg-bg/70">
                      <td className="px-4 py-3">
                        <p className="font-medium">{server.name}</p>
                        <p className="text-[11px] text-muted">{server.hostname}</p>
                      </td>
                      <td className="px-4 py-3">
                        <span className="rounded-full border border-line bg-bg px-2 py-0.5 text-[11px] text-muted">
                          {server.environment}
                        </span>
                        {!server.is_active ? (
                          <span className="ml-1.5 rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">
                            Paused
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-3 text-[12px] text-muted">
                        <span className="block">
                          CPU {server.cpu_threshold}% · MEM {server.memory_threshold}% · DISK {server.disk_threshold}%
                        </span>
                        <span className="block">Response ≤ {server.response_time_threshold_ms} ms</span>
                      </td>
                      <td className="px-4 py-3">
                        {metric ? (
                          <div>
                            <span
                              className={`inline-flex items-center gap-1.5 text-[12px] font-medium ${
                                metric.is_available ? "text-emerald-600 dark:text-emerald-400" : "text-red-500"
                              }`}
                            >
                              <span
                                className={`h-1.5 w-1.5 rounded-full ${metric.is_available ? "bg-emerald-500" : "bg-red-500"}`}
                              />
                              {metric.is_available ? "Reporting" : "Unreachable"}
                            </span>
                            <p className="text-[11px] text-muted">
                              CPU {Math.round(metric.cpu_percent)}% · MEM {Math.round(metric.memory_percent)}%
                            </p>
                          </div>
                        ) : (
                          <span className="text-[12px] text-muted">No data yet</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <ActionButtons>
                          <IconButton label={`Edit ${server.name}`} onClick={() => openEdit(server)}>
                            <Pencil size={15} />
                          </IconButton>
                          <IconButton label={`Delete ${server.name}`} danger onClick={() => setDeleteTarget(server)}>
                            <Trash2 size={15} />
                          </IconButton>
                        </ActionButtons>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      <ServerFormModal
        open={modalOpen}
        server={editing}
        onClose={() => setModalOpen(false)}
        onSaved={() => state.reload()}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Remove server"
        message={
          deleteTarget
            ? `Delete “${deleteTarget.name}” (${deleteTarget.hostname})? Metric collection stops immediately and historical metrics become orphaned.`
            : ""
        }
        confirmLabel="Delete server"
        danger
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// SLA tab
// ---------------------------------------------------------------------------

interface SlaFormValues {
  name: string;
  priority: string;
  response_minutes: string;
  resolution_minutes: string;
  is_active: boolean;
}

const EMPTY_SLA_FORM: SlaFormValues = {
  name: "",
  priority: "Medium",
  response_minutes: "120",
  resolution_minutes: "1440",
  is_active: true,
};

function formatMinutes(minutes: number): string {
  if (!Number.isFinite(minutes) || minutes <= 0) return "—";
  if (minutes < 60) return `${Math.round(minutes)} min`;
  if (minutes < 1440) {
    const hours = minutes / 60;
    return `${Number.isInteger(hours) ? hours : hours.toFixed(1)} h`;
  }
  const days = minutes / 1440;
  return `${Number.isInteger(days) ? days : days.toFixed(1)} d`;
}

function SlaFormModal({
  open,
  policy,
  onClose,
  onSaved,
}: {
  open: boolean;
  policy: SlaPolicy | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const toast = useToast();
  const isEdit = policy !== null;
  const [values, setValues] = useState<SlaFormValues>(EMPTY_SLA_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setFormError(null);
    setSaving(false);
    setValues(
      policy
        ? {
            name: policy.name,
            priority: policy.priority,
            response_minutes: String(policy.response_minutes),
            resolution_minutes: String(policy.resolution_minutes),
            is_active: policy.is_active,
          }
        : EMPTY_SLA_FORM,
    );
  }, [open, policy]);

  const set = <K extends keyof SlaFormValues>(key: K, value: SlaFormValues[K]) =>
    setValues((prev) => ({ ...prev, [key]: value }));

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const name = values.name.trim();
    const response = Number(values.response_minutes);
    const resolution = Number(values.resolution_minutes);
    if (name.length < 2) {
      setFormError("Policy name is required (at least 2 characters).");
      return;
    }
    if (!Number.isInteger(response) || response < 1 || response > 10080) {
      setFormError("First response must be between 1 and 10080 minutes.");
      return;
    }
    if (!Number.isInteger(resolution) || resolution < 1 || resolution > 43200) {
      setFormError("Resolution must be between 1 and 43200 minutes.");
      return;
    }
    if (resolution < response) {
      setFormError("Resolution time cannot be shorter than the first response time.");
      return;
    }
    setFormError(null);
    setSaving(true);
    const payload = {
      name,
      priority: values.priority,
      response_minutes: response,
      resolution_minutes: resolution,
      is_active: values.is_active,
    };
    try {
      if (policy) {
        await api.patch(`/api/admin/sla-policies/${policy.id}`, payload);
        toast.success("SLA policy updated");
      } else {
        await api.post("/api/admin/sla-policies", payload);
        toast.success("SLA policy created");
      }
      onSaved();
      onClose();
    } catch (error) {
      setFormError(errorMessage(error, "Could not save the SLA policy"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title={isEdit ? `Edit ${policy?.name}` : "New SLA policy"} width="max-w-xl">
      <form onSubmit={(event) => void submit(event)} className="space-y-4">
        {formError ? (
          <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-600 dark:text-red-400">
            {formError}
          </div>
        ) : null}

        <div>
          <label className="label" htmlFor="sla-name">
            Policy name
          </label>
          <input
            id="sla-name"
            className="input"
            value={values.name}
            placeholder="Critical — P1 response"
            onChange={(event) => set("name", event.target.value)}
          />
        </div>
        <div>
          <label className="label" htmlFor="sla-priority">
            Priority
          </label>
          <select
            id="sla-priority"
            className="input"
            value={values.priority}
            onChange={(event) => set("priority", event.target.value)}
          >
            {TICKET_PRIORITIES.map((priority) => (
              <option key={priority} value={priority}>
                {priority}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="sla-response">
              First response (minutes)
            </label>
            <input
              id="sla-response"
              type="number"
              min={1}
              max={10080}
              className="input"
              value={values.response_minutes}
              onChange={(event) => set("response_minutes", event.target.value)}
            />
          </div>
          <div>
            <label className="label" htmlFor="sla-resolution">
              Resolution (minutes)
            </label>
            <input
              id="sla-resolution"
              type="number"
              min={1}
              max={43200}
              className="input"
              value={values.resolution_minutes}
              onChange={(event) => set("resolution_minutes", event.target.value)}
            />
          </div>
        </div>
        <label className="flex cursor-pointer items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            className="h-4 w-4 rounded border-line"
            checked={values.is_active}
            onChange={(event) => set("is_active", event.target.checked)}
          />
          Policy is active (applied to newly created tickets)
        </label>

        <div className="flex justify-end gap-2 border-t border-line pt-4">
          <button type="button" className="btn-ghost" onClick={onClose} disabled={saving}>
            Cancel
          </button>
          <button type="submit" className="btn inline-flex items-center gap-1.5" disabled={saving}>
            <Save size={14} /> {saving ? "Saving…" : isEdit ? "Save changes" : "Create policy"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function SlaTab() {
  const toast = useToast();
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<SlaPolicy | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<SlaPolicy | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const state = useApi<SlaPolicy[]>(() => api.get<SlaPolicy[]>("/api/admin/sla-policies"), []);
  useRefreshBus(() => state.reload());

  const toggleActive = async (policy: SlaPolicy) => {
    setTogglingId(policy.id);
    try {
      await api.patch(`/api/admin/sla-policies/${policy.id}`, { is_active: !policy.is_active });
      toast.success(`“${policy.name}” ${policy.is_active ? "deactivated" : "activated"}`);
      state.reload();
    } catch (error) {
      toast.error(errorMessage(error, "Could not update the SLA policy"));
    } finally {
      setTogglingId(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.del(`/api/admin/sla-policies/${deleteTarget.id}`);
      toast.success("SLA policy deleted");
      setDeleteTarget(null);
      state.reload();
    } catch (error) {
      toast.error(errorMessage(error, "Could not delete the SLA policy"));
    } finally {
      setDeleting(false);
    }
  };

  const policies = state.data ?? [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-[13px] text-muted">
          {state.data
            ? `${policies.length} polic${policies.length === 1 ? "y" : "ies"} — applied when tickets are created`
            : "Response and resolution targets"}
        </p>
        <div className="flex items-center gap-2">
          <RefreshButton onClick={state.reload} />
          <button
            type="button"
            className="btn inline-flex items-center gap-1.5"
            onClick={() => {
              setEditing(null);
              setModalOpen(true);
            }}
          >
            <Plus size={15} /> New policy
          </button>
        </div>
      </div>

      {state.loading && !state.data ? <SkeletonTable rows={4} cols={6} /> : null}
      {state.error ? <ErrorState error={state.error} onRetry={state.reload} /> : null}

      {state.data && !state.error ? (
        policies.length === 0 ? (
          <EmptyState
            icon={Timer}
            title="No SLA policies"
            hint="Create a policy to track first-response and resolution targets per priority."
            action={
              <button
                type="button"
                className="btn inline-flex items-center gap-1.5"
                onClick={() => {
                  setEditing(null);
                  setModalOpen(true);
                }}
              >
                <Plus size={15} /> New policy
              </button>
            }
          />
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
                  <th className="px-4 py-3 font-medium">Policy</th>
                  <th className="px-4 py-3 font-medium">Priority</th>
                  <th className="px-4 py-3 font-medium">First response</th>
                  <th className="px-4 py-3 font-medium">Resolution</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {policies.map((policy) => (
                  <tr key={policy.id} className="border-b border-line transition-colors last:border-0 hover:bg-bg/70">
                    <td className="px-4 py-3">
                      <p className="font-medium">{policy.name}</p>
                      <p className="text-[11px] text-muted">Created {formatDate(policy.created_at)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <PriorityBadge priority={policy.priority} />
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{formatMinutes(policy.response_minutes)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{formatMinutes(policy.resolution_minutes)}</td>
                    <td className="px-4 py-3">
                      <Switch
                        checked={policy.is_active}
                        disabled={togglingId === policy.id}
                        label={`${policy.is_active ? "Deactivate" : "Activate"} ${policy.name}`}
                        onToggle={() => void toggleActive(policy)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <ActionButtons>
                        <IconButton
                          label={`Edit ${policy.name}`}
                          onClick={() => {
                            setEditing(policy);
                            setModalOpen(true);
                          }}
                        >
                          <Pencil size={15} />
                        </IconButton>
                        <IconButton label={`Delete ${policy.name}`} danger onClick={() => setDeleteTarget(policy)}>
                          <Trash2 size={15} />
                        </IconButton>
                      </ActionButtons>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      <SlaFormModal
        open={modalOpen}
        policy={editing}
        onClose={() => setModalOpen(false)}
        onSaved={() => state.reload()}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete SLA policy"
        message={
          deleteTarget
            ? `Delete “${deleteTarget.name}”? Existing tickets keep their current due dates, but new tickets will no longer match this policy.`
            : ""
        }
        confirmLabel="Delete policy"
        danger
        loading={deleting}
        onConfirm={() => void confirmDelete()}
        onClose={() => setDeleteTarget(null)}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Audit tab
// ---------------------------------------------------------------------------

const AUDIT_PAGE_SIZE = 20;
const ENTITY_TYPES = ["ticket", "incident", "alert", "server", "profile", "sla_policy", "notification"] as const;

function AuditTab() {
  const [page, setPage] = useState(1);
  const [actionInput, setActionInput] = useState("");
  const action = useDebounced(actionInput);
  const [entityType, setEntityType] = useState("");
  const [entry, setEntry] = useState<AuditLog | null>(null);

  useEffect(() => {
    setPage(1);
  }, [action, entityType]);

  const state = useApi<Paginated<AuditLog>>(
    () =>
      api.get<Paginated<AuditLog>>("/api/admin/audit-logs", {
        page,
        size: AUDIT_PAGE_SIZE,
        action: action || undefined,
        entity_type: entityType || undefined,
      }),
    [page, action, entityType],
  );
  useRefreshBus(() => state.reload());

  const result = state.data;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="min-w-[220px] flex-1">
          <label className="label" htmlFor="audit-action">
            Action contains
          </label>
          <input
            id="audit-action"
            type="search"
            className="input"
            placeholder="e.g. ticket.update"
            value={actionInput}
            onChange={(event) => setActionInput(event.target.value)}
          />
        </div>
        <div className="w-56">
          <label className="label" htmlFor="audit-entity">
            Entity type
          </label>
          <select
            id="audit-entity"
            className="input"
            value={entityType}
            onChange={(event) => setEntityType(event.target.value)}
          >
            <option value="">All entity types</option>
            {ENTITY_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </select>
        </div>
        <RefreshButton onClick={state.reload} />
      </div>

      {state.loading && !result ? <SkeletonTable rows={8} cols={6} /> : null}
      {state.error ? <ErrorState error={state.error} onRetry={state.reload} /> : null}

      {result && !state.error ? (
        result.items.length === 0 ? (
          <EmptyState icon={ScrollText} title="No audit entries" hint="Nothing matches the current filters." />
        ) : (
          <div className="card overflow-x-auto">
            <table className="w-full min-w-[880px] text-left text-[13px]">
              <thead>
                <tr className="border-b border-line text-[11px] uppercase tracking-wider text-muted">
                  <th className="px-4 py-3 font-medium">When</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Entity</th>
                  <th className="px-4 py-3 font-medium">IP address</th>
                  <th className="px-4 py-3 text-right font-medium">Details</th>
                </tr>
              </thead>
              <tbody>
                {result.items.map((log) => (
                  <tr key={log.id} className="border-b border-line transition-colors last:border-0 hover:bg-bg/70">
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{formatDateTime(log.created_at)}</td>
                    <td className="max-w-[200px] px-4 py-3">
                      <p className="truncate font-medium">{log.actor?.full_name ?? "System"}</p>
                      <p className="truncate text-[11px] text-muted">{log.actor?.email ?? "—"}</p>
                    </td>
                    <td className="px-4 py-3">
                      <code className="rounded bg-bg px-1.5 py-0.5 text-[12px] text-ink">{log.action}</code>
                    </td>
                    <td className="max-w-[220px] px-4 py-3">
                      <p className="truncate text-muted">{log.entity_type}</p>
                      <p className="truncate text-[11px] text-muted">{log.entity_id ?? "—"}</p>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-muted">{log.ip_address ?? "—"}</td>
                    <td className="px-4 py-3">
                      <ActionButtons>
                        <button type="button" className="btn-ghost px-2 py-1 text-[12px]" onClick={() => setEntry(log)}>
                          View metadata
                        </button>
                      </ActionButtons>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : null}

      {result && !state.error ? (
        <Pagination page={result.page} size={result.size} total={result.total} onPage={setPage} />
      ) : null}

      <Modal open={entry !== null} onClose={() => setEntry(null)} title="Audit entry" width="max-w-xl">
        {entry ? (
          <div className="space-y-4">
            <dl className="grid gap-3 sm:grid-cols-2">
              <div>
                <dt className="caps">Action</dt>
                <dd className="mt-1 text-[13px]">{entry.action}</dd>
              </div>
              <div>
                <dt className="caps">Entity</dt>
                <dd className="mt-1 text-[13px]">
                  {entry.entity_type}
                  {entry.entity_id ? ` · ${entry.entity_id}` : ""}
                </dd>
              </div>
              <div>
                <dt className="caps">Actor</dt>
                <dd className="mt-1 text-[13px]">{entry.actor?.full_name ?? "System"}</dd>
              </div>
              <div>
                <dt className="caps">Recorded</dt>
                <dd className="mt-1 text-[13px]">{formatDateTime(entry.created_at)}</dd>
              </div>
            </dl>
            <div>
              <p className="caps mb-1.5">Metadata</p>
              <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-bg p-3 text-[12px] leading-relaxed text-ink">
                {JSON.stringify(entry.metadata ?? {}, null, 2)}
              </pre>
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------

const ADMIN_TABS: TabItem[] = [
  { id: "users", label: "Users", icon: Users },
  { id: "servers", label: "Servers", icon: ServerIcon },
  { id: "sla", label: "SLA policies", icon: Timer },
  { id: "audit", label: "Audit trail", icon: ScrollText },
];

export default function Admin() {
  const [tab, setTab] = useState("users");

  return (
    <div>
      <PageHeader
        title="Admin console"
        subtitle="Manage user accounts, monitored servers, SLA policies and the system audit trail."
      />
      <Tabs tabs={ADMIN_TABS} active={tab} onChange={setTab} className="mb-4" />
      {tab === "users" ? <UsersTab /> : null}
      {tab === "servers" ? <ServersTab /> : null}
      {tab === "sla" ? <SlaTab /> : null}
      {tab === "audit" ? <AuditTab /> : null}
    </div>
  );
}
