import { useState } from "react";
import { CalendarClock, Plus, Trash2, Globe, Lock } from "lucide-react";
import type { MaintenanceWindow, Server } from "@pulsedesk/shared/types";
import { api, errorMessage } from "../../services/api";
import { useApi } from "../../hooks/useApi";
import { useToast } from "../../context/ToastContext";
import { PageHeader } from "../../components/common/PageHeader";
import { EmptyState } from "../../components/common/EmptyState";
import { ErrorState } from "../../components/common/ErrorState";
import { Skeleton } from "../../components/common/Skeleton";
import { Modal } from "../../components/common/Modal";
import { Pill } from "../../components/common/Badge";
import { formatDateTime } from "../../utils/format";

interface WindowForm {
  title: string;
  description: string;
  server_id: string;
  starts_at: string;
  ends_at: string;
  is_public: boolean;
}

const EMPTY_FORM: WindowForm = {
  title: "",
  description: "",
  server_id: "",
  starts_at: "",
  ends_at: "",
  is_public: true,
};

export default function MaintenanceWindows() {
  const toast = useToast();
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<WindowForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const state = useApi<MaintenanceWindow[]>(() => api.get<MaintenanceWindow[]>("/api/maintenance-windows"), []);
  const serversState = useApi<Server[]>(() => (createOpen ? api.get<Server[]>("/api/servers") : Promise.resolve([])), [createOpen]);

  const windows = [...(state.data ?? [])].sort((a, b) => b.starts_at.localeCompare(a.starts_at));
  const serverName = new Map((serversState.data ?? []).map((s) => [s.id, s.name]));
  const now = Date.now();

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setFormError(null);
    setCreateOpen(true);
  };

  const create = async () => {
    if (form.title.trim().length < 3) {
      setFormError("Title must be at least 3 characters.");
      return;
    }
    if (!form.starts_at || !form.ends_at) {
      setFormError("Start and end times are required.");
      return;
    }
    if (new Date(form.ends_at) <= new Date(form.starts_at)) {
      setFormError("End time must be after the start time.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await api.post("/api/maintenance-windows", {
        title: form.title.trim(),
        description: form.description.trim() || null,
        server_id: form.server_id || null,
        starts_at: new Date(form.starts_at).toISOString(),
        ends_at: new Date(form.ends_at).toISOString(),
        is_public: form.is_public,
      });
      toast.success("Maintenance window scheduled");
      setCreateOpen(false);
      state.reload();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (entry: MaintenanceWindow) => {
    if (!window.confirm(`Delete maintenance window "${entry.title}"?`)) return;
    try {
      await api.del(`/api/maintenance-windows/${entry.id}`);
      toast.success("Maintenance window deleted");
      state.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div>
      <PageHeader
        title="Maintenance windows"
        subtitle="Planned maintenance shown on the public status page when marked public."
        actions={
          <button type="button" className="btn inline-flex items-center gap-1.5" onClick={openCreate}>
            <Plus size={15} /> Schedule window
          </button>
        }
      />

      {state.loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="card space-y-2 p-4">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} title="Couldn't load maintenance windows" />
      ) : windows.length === 0 ? (
        <EmptyState
          icon={CalendarClock}
          title="No maintenance windows"
          hint="Schedule planned downtime so the public status page can announce it."
          action={
            <button type="button" className="btn inline-flex items-center gap-1.5" onClick={openCreate}>
              <Plus size={15} /> Schedule window
            </button>
          }
        />
      ) : (
        <div className="card divide-y divide-line">
          {windows.map((window) => {
            const active = new Date(window.starts_at).getTime() <= now && new Date(window.ends_at).getTime() >= now;
            const past = new Date(window.ends_at).getTime() < now;
            return (
              <div key={window.id} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3.5">
                <div className="min-w-0">
                  <p className="text-[13.5px] font-medium text-ink">{window.title}</p>
                  <p className="mt-0.5 text-[12px] text-muted">
                    {formatDateTime(window.starts_at)} → {formatDateTime(window.ends_at)}
                    {window.server_id ? ` · ${serverName.get(window.server_id) ?? "Server"}` : " · All services"}
                  </p>
                  {window.description ? (
                    <p className="mt-1 max-w-2xl text-[12.5px] text-muted">{window.description}</p>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  {active ? <Pill label="In progress" tone="blue" /> : past ? <Pill label="Completed" tone="gray" /> : <Pill label="Scheduled" tone="amber" />}
                  <Pill label={window.is_public ? "Public" : "Internal"} tone={window.is_public ? "emerald" : "gray"} />
                  <button
                    type="button"
                    className="rounded-md p-1.5 text-muted transition-colors hover:bg-bg hover:text-red-500"
                    onClick={() => void remove(window)}
                    aria-label={`Delete ${window.title}`}
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Schedule maintenance window"
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn" disabled={saving} onClick={() => void create()}>
              {saving ? "Saving…" : "Schedule window"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {formError ? (
            <p className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-[13px] text-red-500" role="alert">
              {formError}
            </p>
          ) : null}
          <div>
            <label className="label" htmlFor="mw-title">
              Title *
            </label>
            <input
              id="mw-title"
              className="input"
              placeholder="Network switch firmware upgrade"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="mw-description">
              Description
            </label>
            <textarea
              id="mw-description"
              className="input min-h-[70px] resize-y"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="mw-server">
              Affected server
            </label>
            <select
              id="mw-server"
              className="input"
              value={form.server_id}
              onChange={(e) => setForm({ ...form, server_id: e.target.value })}
            >
              <option value="">All services / platform-wide</option>
              {(serversState.data ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} ({s.environment})
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="mw-start">
                Starts at *
              </label>
              <input
                id="mw-start"
                type="datetime-local"
                className="input"
                value={form.starts_at}
                onChange={(e) => setForm({ ...form, starts_at: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="mw-end">
                Ends at *
              </label>
              <input
                id="mw-end"
                type="datetime-local"
                className="input"
                value={form.ends_at}
                onChange={(e) => setForm({ ...form, ends_at: e.target.value })}
              />
            </div>
          </div>
          <label className="flex items-start gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={form.is_public}
              onChange={(e) => setForm({ ...form, is_public: e.target.checked })}
              className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]"
            />
            <span>
              <span className="inline-flex items-center gap-1.5 font-medium">
                {form.is_public ? <Globe size={13} /> : <Lock size={13} />}
                Publish on the public status page
              </span>
              <span className="mt-0.5 block text-[12px] text-muted">
                Internal windows are only visible to staff in the app.
              </span>
            </span>
          </label>
        </div>
      </Modal>
    </div>
  );
}
