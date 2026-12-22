import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Incident, Server, TicketPriority } from "@pulsedesk/shared/types";
import { INCIDENT_STATUSES, TICKET_PRIORITIES } from "@pulsedesk/shared/constants";
import { api, errorMessage } from "../../services/api";
import { useApi } from "../../hooks/useApi";
import { useRefreshBus } from "../../hooks/useSocket";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { PageHeader } from "../../components/common/PageHeader";
import { EmptyState } from "../../components/common/EmptyState";
import { ErrorState } from "../../components/common/ErrorState";
import { Modal } from "../../components/common/Modal";
import { Skeleton } from "../../components/common/Skeleton";
import { IncidentStatusBadge, PriorityBadge } from "../../components/common/Badge";
import { timeAgo } from "../../utils/format";
import { Plus, Siren, Ticket as TicketIcon } from "lucide-react";

interface EngineerRow {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

interface CreateForm {
  title: string;
  description: string;
  priority: string;
  server_id: string;
  assignee_id: string;
}

const EMPTY_FORM: CreateForm = { title: "", description: "", priority: "High", server_id: "", assignee_id: "" };

export default function Incidents() {
  const navigate = useNavigate();
  const { role } = useAuth();
  const toast = useToast();
  const canEdit = role === "ADMIN" || role === "ENGINEER";

  const [statusFilter, setStatusFilter] = useState("");
  const [priorityFilter, setPriorityFilter] = useState("");
  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<CreateForm>(EMPTY_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const incidentsState = useApi<Incident[]>(
    () =>
      api.get<Incident[]>("/api/incidents", {
        status: statusFilter || undefined,
        priority: priorityFilter || undefined,
      }),
    [statusFilter, priorityFilter],
  );
  const serversState = useApi<Server[]>(() => (createOpen ? api.get<Server[]>("/api/servers") : Promise.resolve([])), [createOpen]);
  const engineersState = useApi<EngineerRow[]>(
    () => (createOpen && canEdit ? api.get<EngineerRow[]>("/api/engineers") : Promise.resolve([])),
    [createOpen, canEdit],
  );
  useRefreshBus(() => incidentsState.reload());

  const create = async () => {
    if (form.title.trim().length < 3) {
      setFormError("Title must be at least 3 characters.");
      return;
    }
    setFormError(null);
    setSubmitting(true);
    try {
      const incident = await api.post<Incident>("/api/incidents", {
        title: form.title.trim(),
        description: form.description.trim() || null,
        priority: form.priority,
        server_id: form.server_id || null,
        assignee_id: form.assignee_id || null,
      });
      toast.success("Incident created");
      setCreateOpen(false);
      setForm(EMPTY_FORM);
      incidentsState.reload();
      navigate(`/incidents/${incident.id}`);
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  const incidents = incidentsState.data ?? [];
  const activeFilter = statusFilter !== "" || priorityFilter !== "";

  return (
    <div>
      <PageHeader
        title="Incidents"
        subtitle="Major outages and degraded-service events, with ownership and root cause."
        actions={
          canEdit ? (
            <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => setCreateOpen(true)}>
              <Plus size={15} /> Declare incident
            </button>
          ) : null
        }
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        <div>
          <label className="label" htmlFor="inc-status">
            Status
          </label>
          <select id="inc-status" className="input min-w-[150px]" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
            <option value="">All statuses</option>
            {INCIDENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="inc-priority">
            Priority
          </label>
          <select id="inc-priority" className="input min-w-[140px]" value={priorityFilter} onChange={(e) => setPriorityFilter(e.target.value)}>
            <option value="">All priorities</option>
            {TICKET_PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="btn-ghost"
          disabled={!activeFilter}
          onClick={() => {
            setStatusFilter("");
            setPriorityFilter("");
          }}
        >
          Clear
        </button>
      </div>

      {incidentsState.loading ? (
        <div className="space-y-3">
          {Array.from({ length: 3 }, (_, i) => (
            <div key={i} className="card space-y-2 p-4">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      ) : incidentsState.error ? (
        <ErrorState error={incidentsState.error} onRetry={incidentsState.reload} title="Couldn't load incidents" />
      ) : incidents.length === 0 ? (
        <EmptyState
          icon={Siren}
          title="No incidents"
          hint={activeFilter ? "No incidents match the current filters." : "Declare an incident when a major issue starts affecting customers."}
          action={
            activeFilter ? (
              <button
                type="button"
                className="btn-ghost"
                onClick={() => {
                  setStatusFilter("");
                  setPriorityFilter("");
                }}
              >
                Clear filters
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="card divide-y divide-line">
          {incidents.map((incident) => (
            <button
              key={incident.id}
              type="button"
              onClick={() => navigate(`/incidents/${incident.id}`)}
              className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3.5 text-left transition-colors hover:bg-bg/70"
            >
              <span className="min-w-[240px] flex-1">
                <span className="block truncate text-[14px] font-medium">{incident.title}</span>
                <span className="mt-0.5 block text-[11px] text-muted">
                  {incident.server?.name ? `${incident.server.name} · ` : ""}
                  started {timeAgo(incident.started_at)}
                  {incident.related_ticket ? ` · ticket #${incident.related_ticket.number}` : ""}
                </span>
              </span>
              <span className="flex items-center gap-2">
                <PriorityBadge priority={incident.priority} />
                <IncidentStatusBadge status={incident.status} />
              </span>
              <span className="w-32 truncate text-right text-[12px] text-muted">
                {incident.assignee?.full_name ?? "Unassigned"}
              </span>
            </button>
          ))}
        </div>
      )}

      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Declare incident"
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={() => setCreateOpen(false)} disabled={submitting}>
              Cancel
            </button>
            <button type="button" className="btn" onClick={() => void create()} disabled={submitting}>
              {submitting ? "Creating…" : "Create incident"}
            </button>
          </>
        }
      >
        <div className="space-y-4">
          {formError ? (
            <div role="alert" className="rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2.5 text-[13px] text-red-600 dark:text-red-400">
              {formError}
            </div>
          ) : null}
          <div>
            <label className="label" htmlFor="inc-title">
              Title <span className="normal-case tracking-normal text-red-500">(required)</span>
            </label>
            <input
              id="inc-title"
              className="input"
              autoFocus
              placeholder="e.g. Payment gateway latency spike"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="inc-create-priority">
                Priority
              </label>
              <select id="inc-create-priority" className="input" value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })}>
                {TICKET_PRIORITIES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="inc-server">
                Affected server
              </label>
              <select id="inc-server" className="input" value={form.server_id} onChange={(e) => setForm({ ...form, server_id: e.target.value })}>
                <option value="">Platform-wide</option>
                {(serversState.data ?? []).map((server) => (
                  <option key={server.id} value={server.id}>
                    {server.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div>
            <label className="label" htmlFor="inc-assignee">
              Incident lead
            </label>
            <select id="inc-assignee" className="input" value={form.assignee_id} onChange={(e) => setForm({ ...form, assignee_id: e.target.value })}>
              <option value="">Unassigned</option>
              {(engineersState.data ?? []).map((engineer) => (
                <option key={engineer.id} value={engineer.id}>
                  {engineer.full_name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="inc-description">
              Description <span className="normal-case tracking-normal text-muted">(optional)</span>
            </label>
            <textarea
              id="inc-description"
              className="input min-h-[90px] resize-y"
              placeholder="Impact, scope, first symptoms…"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <p className="flex items-center gap-2 text-[12px] text-muted">
            <TicketIcon size={13} /> Link related tickets from the incident detail page after creation.
          </p>
        </div>
      </Modal>
    </div>
  );
}
