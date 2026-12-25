import { useState } from "react";
import { ClipboardCheck, GitPullRequest, Plus, Search, XCircle, CheckCircle2, Trash2 } from "lucide-react";
import type { ChangeRequest, ChangeStatus, Paginated } from "@pulsedesk/shared/types";
import { CHANGE_RISKS, CHANGE_STATUSES, CHANGE_TYPES } from "@pulsedesk/shared/constants";
import { api, errorMessage } from "../../services/api";
import { useApi } from "../../hooks/useApi";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { PageHeader } from "../../components/common/PageHeader";
import { EmptyState } from "../../components/common/EmptyState";
import { ErrorState } from "../../components/common/ErrorState";
import { Skeleton } from "../../components/common/Skeleton";
import { Modal } from "../../components/common/Modal";
import { Pagination } from "../../components/common/Pagination";
import { Pill } from "../../components/common/Badge";
import type { PillTone } from "../../components/common/Badge";
import { formatDateTime, timeAgo } from "../../utils/format";

/** Mirrors the server's transition table (see server/src/routes/change.routes.ts). */
const TRANSITIONS: Record<ChangeStatus, ChangeStatus[]> = {
  Draft: ["Pending Approval", "Cancelled"],
  "Pending Approval": ["Cancelled"],
  Approved: ["Scheduled", "Implementing", "Cancelled"],
  Scheduled: ["Implementing", "Cancelled"],
  Implementing: ["Completed", "Failed", "Backed Out"],
  Failed: ["Backed Out", "Implementing"],
  Rejected: ["Draft"],
  Completed: [],
  "Backed Out": [],
  Cancelled: [],
};

const STATUS_TONES: Record<string, PillTone> = {
  Draft: "gray",
  "Pending Approval": "amber",
  Approved: "emerald",
  Rejected: "red",
  Scheduled: "blue",
  Implementing: "indigo",
  Completed: "emerald",
  Failed: "red",
  "Backed Out": "amber",
  Cancelled: "gray",
};

const RISK_TONES: Record<string, PillTone> = { Low: "emerald", Medium: "amber", High: "red" };

interface ChangeForm {
  title: string;
  description: string;
  affected_service: string;
  change_type: string;
  risk_level: string;
  implementation_plan: string;
  rollback_plan: string;
  scheduled_start: string;
  scheduled_end: string;
  submit: boolean;
}

const EMPTY_FORM: ChangeForm = {
  title: "",
  description: "",
  affected_service: "",
  change_type: "Normal",
  risk_level: "Low",
  implementation_plan: "",
  rollback_plan: "",
  scheduled_start: "",
  scheduled_end: "",
  submit: true,
};

export default function Changes() {
  const { role } = useAuth();
  const toast = useToast();
  const isAdmin = role === "ADMIN";
  const isStaff = isAdmin || role === "ENGINEER";
  const canCreate = isAdmin || role === "ENGINEER" || role === "EMPLOYEE";

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [riskFilter, setRiskFilter] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [page, setPage] = useState(1);

  const [createOpen, setCreateOpen] = useState(false);
  const [form, setForm] = useState<ChangeForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [selected, setSelected] = useState<ChangeRequest | null>(null);
  const [decisionNotes, setDecisionNotes] = useState("");
  const [busy, setBusy] = useState(false);

  const state = useApi<Paginated<ChangeRequest>>(
    () =>
      api.get<Paginated<ChangeRequest>>("/api/changes", {
        search: search.trim() || undefined,
        status: statusFilter || undefined,
        risk_level: riskFilter || undefined,
        change_type: typeFilter || undefined,
        page,
        size: 10,
      }),
    [search, statusFilter, riskFilter, typeFilter, page],
  );

  const items = state.data?.items ?? [];
  const total = state.data?.total ?? 0;
  const activeFilter = search !== "" || statusFilter !== "" || riskFilter !== "" || typeFilter !== "";

  const resetPage = (fn: () => void) => {
    fn();
    setPage(1);
  };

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
    if (form.submit && (form.implementation_plan.trim() === "" || form.rollback_plan.trim() === "")) {
      setFormError("Submitted changes need both an implementation plan and a rollback plan.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      await api.post("/api/changes", {
        title: form.title.trim(),
        description: form.description.trim() || null,
        affected_service: form.affected_service.trim() || null,
        change_type: form.change_type,
        risk_level: form.risk_level,
        implementation_plan: form.implementation_plan.trim() || null,
        rollback_plan: form.rollback_plan.trim() || null,
        scheduled_start: form.scheduled_start ? new Date(form.scheduled_start).toISOString() : null,
        scheduled_end: form.scheduled_end ? new Date(form.scheduled_end).toISOString() : null,
        submit: form.submit,
      });
      toast.success(form.submit ? "Change submitted for approval" : "Draft saved");
      setCreateOpen(false);
      state.reload();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const refreshSelected = (updated: ChangeRequest) => {
    setSelected(updated);
    state.reload();
  };

  const transition = async (change: ChangeRequest, status: ChangeStatus) => {
    setBusy(true);
    try {
      const updated = await api.patch<ChangeRequest>(`/api/changes/${change.id}`, { status });
      toast.success(`Change moved to ${status}`);
      refreshSelected(updated);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const decide = async (change: ChangeRequest, decision: "approve" | "reject") => {
    setBusy(true);
    try {
      const updated = await api.post<ChangeRequest>(`/api/changes/${change.id}/decision`, {
        decision,
        notes: decisionNotes.trim() || null,
      });
      toast.success(decision === "approve" ? "Change approved" : "Change rejected");
      setDecisionNotes("");
      refreshSelected(updated);
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (change: ChangeRequest) => {
    if (!window.confirm(`Delete change request "${change.title}"?`)) return;
    try {
      await api.del(`/api/changes/${change.id}`);
      toast.success("Change request deleted");
      setSelected(null);
      state.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const canDelete = (change: ChangeRequest) => isAdmin && ["Draft", "Rejected", "Cancelled"].includes(change.status);

  return (
    <div>
      <PageHeader
        title="Change management"
        subtitle="Plan, approve and track infrastructure and service changes with rollback plans."
        actions={
          canCreate ? (
            <button type="button" className="btn inline-flex items-center gap-1.5" onClick={openCreate}>
              <Plus size={15} /> New change request
            </button>
          ) : null
        }
      />

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[220px] flex-1">
          <label className="label" htmlFor="change-search">
            Search
          </label>
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              id="change-search"
              className="input pl-9"
              placeholder="Title, service or description…"
              value={search}
              onChange={(e) => resetPage(() => setSearch(e.target.value))}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="change-status">
            Status
          </label>
          <select
            id="change-status"
            className="input min-w-[160px]"
            value={statusFilter}
            onChange={(e) => resetPage(() => setStatusFilter(e.target.value))}
          >
            <option value="">All statuses</option>
            {CHANGE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="change-type">
            Type
          </label>
          <select
            id="change-type"
            className="input min-w-[140px]"
            value={typeFilter}
            onChange={(e) => resetPage(() => setTypeFilter(e.target.value))}
          >
            <option value="">All types</option>
            {CHANGE_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="change-risk">
            Risk
          </label>
          <select
            id="change-risk"
            className="input min-w-[130px]"
            value={riskFilter}
            onChange={(e) => resetPage(() => setRiskFilter(e.target.value))}
          >
            <option value="">All risks</option>
            {CHANGE_RISKS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          className="btn-ghost"
          disabled={!activeFilter}
          onClick={() =>
            resetPage(() => {
              setSearch("");
              setStatusFilter("");
              setRiskFilter("");
              setTypeFilter("");
            })
          }
        >
          Clear
        </button>
      </div>

      {state.loading ? (
        <div className="space-y-3">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="card space-y-2 p-4">
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </div>
          ))}
        </div>
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} title="Couldn't load change requests" />
      ) : items.length === 0 ? (
        <EmptyState
          icon={GitPullRequest}
          title="No change requests"
          hint={
            activeFilter
              ? "No change requests match the current filters."
              : "Raise a change request before making planned infrastructure or service changes."
          }
          action={
            canCreate && !activeFilter ? (
              <button type="button" className="btn inline-flex items-center gap-1.5" onClick={openCreate}>
                <Plus size={15} /> New change request
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="card divide-y divide-line">
          {items.map((change) => (
            <button
              key={change.id}
              type="button"
              onClick={() => {
                setSelected(change);
                setDecisionNotes("");
              }}
              className="flex w-full flex-wrap items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-bg/60"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium text-ink">{change.title}</p>
                <p className="mt-0.5 truncate text-[12px] text-muted">
                  {change.affected_service ? `${change.affected_service} · ` : ""}
                  {change.change_type} · requested by {change.requester?.full_name ?? "—"} · {timeAgo(change.created_at)}
                </p>
              </div>
              <Pill label={`${change.risk_level} risk`} tone={RISK_TONES[change.risk_level] ?? "gray"} />
              <Pill label={change.status} tone={STATUS_TONES[change.status] ?? "gray"} />
            </button>
          ))}
        </div>
      )}

      {total > 0 ? <Pagination page={page} size={10} total={total} onPage={setPage} /> : null}

      {/* Create */}
      <Modal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="New change request"
        width="max-w-2xl"
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={() => setCreateOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn" disabled={saving} onClick={() => void create()}>
              {saving ? "Saving…" : form.submit ? "Submit for approval" : "Save draft"}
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
            <label className="label" htmlFor="change-title">
              Title *
            </label>
            <input
              id="change-title"
              className="input"
              placeholder="Upgrade PostgreSQL 15 → 16 on prod-db-01"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label className="label" htmlFor="change-form-type">
                Change type
              </label>
              <select
                id="change-form-type"
                className="input"
                value={form.change_type}
                onChange={(e) => setForm({ ...form, change_type: e.target.value })}
              >
                {CHANGE_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="change-form-risk">
                Risk level
              </label>
              <select
                id="change-form-risk"
                className="input"
                value={form.risk_level}
                onChange={(e) => setForm({ ...form, risk_level: e.target.value })}
              >
                {CHANGE_RISKS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="change-service">
                Affected service
              </label>
              <input
                id="change-service"
                className="input"
                placeholder="payments-api"
                value={form.affected_service}
                onChange={(e) => setForm({ ...form, affected_service: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="change-description">
              Description
            </label>
            <textarea
              id="change-description"
              className="input min-h-[70px] resize-y"
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="change-start">
                Planned start
              </label>
              <input
                id="change-start"
                type="datetime-local"
                className="input"
                value={form.scheduled_start}
                onChange={(e) => setForm({ ...form, scheduled_start: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="change-end">
                Planned end
              </label>
              <input
                id="change-end"
                type="datetime-local"
                className="input"
                value={form.scheduled_end}
                onChange={(e) => setForm({ ...form, scheduled_end: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="change-impl">
              Implementation plan {form.submit ? "*" : ""}
            </label>
            <textarea
              id="change-impl"
              className="input min-h-[90px] resize-y"
              placeholder="Step-by-step execution plan…"
              value={form.implementation_plan}
              onChange={(e) => setForm({ ...form, implementation_plan: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="change-rollback">
              Rollback plan {form.submit ? "*" : ""}
            </label>
            <textarea
              id="change-rollback"
              className="input min-h-[90px] resize-y"
              placeholder="How to restore service if the change fails…"
              value={form.rollback_plan}
              onChange={(e) => setForm({ ...form, rollback_plan: e.target.value })}
            />
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 text-[13px]">
            <input
              type="checkbox"
              checked={form.submit}
              onChange={(e) => setForm({ ...form, submit: e.target.checked })}
            />
            Submit for approval now (uncheck to save as a draft)
          </label>
        </div>
      </Modal>

      {/* Detail & workflow */}
      <Modal
        open={selected !== null}
        onClose={() => setSelected(null)}
        title={selected?.title ?? "Change request"}
        width="max-w-2xl"
        footer={
          selected ? (
            <>
              {canDelete(selected) ? (
                <button
                  type="button"
                  className="btn-ghost mr-auto text-red-500"
                  disabled={busy}
                  onClick={() => void remove(selected)}
                >
                  <Trash2 size={14} /> Delete
                </button>
              ) : null}
              <button type="button" className="btn-ghost" onClick={() => setSelected(null)}>
                Close
              </button>
            </>
          ) : undefined
        }
      >
        {selected ? (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <Pill label={selected.status} tone={STATUS_TONES[selected.status] ?? "gray"} />
              <Pill label={`${selected.change_type} change`} tone="blue" />
              <Pill label={`${selected.risk_level} risk`} tone={RISK_TONES[selected.risk_level] ?? "gray"} />
              {selected.affected_service ? <Pill label={selected.affected_service} tone="gray" /> : null}
            </div>

            <dl className="grid gap-3 text-[13px] sm:grid-cols-2">
              <div>
                <dt className="caps">Requested by</dt>
                <dd className="mt-1">{selected.requester?.full_name ?? "—"}</dd>
              </div>
              <div>
                <dt className="caps">Created</dt>
                <dd className="mt-1">{formatDateTime(selected.created_at)}</dd>
              </div>
              <div>
                <dt className="caps">Planned window</dt>
                <dd className="mt-1">
                  {selected.scheduled_start || selected.scheduled_end
                    ? `${formatDateTime(selected.scheduled_start)} → ${formatDateTime(selected.scheduled_end)}`
                    : "Not scheduled"}
                </dd>
              </div>
              <div>
                <dt className="caps">Approver</dt>
                <dd className="mt-1">
                  {selected.approver?.full_name ?? "—"}
                  {selected.approved_at ? ` · ${formatDateTime(selected.approved_at)}` : ""}
                </dd>
              </div>
            </dl>

            {selected.description ? (
              <section>
                <h3 className="caps mb-1">Description</h3>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-muted">{selected.description}</p>
              </section>
            ) : null}
            {selected.implementation_plan ? (
              <section>
                <h3 className="caps mb-1">Implementation plan</h3>
                <p className="whitespace-pre-wrap rounded-lg border border-line bg-bg/50 p-3 text-[13px] leading-relaxed">
                  {selected.implementation_plan}
                </p>
              </section>
            ) : null}
            {selected.rollback_plan ? (
              <section>
                <h3 className="caps mb-1">Rollback plan</h3>
                <p className="whitespace-pre-wrap rounded-lg border border-line bg-bg/50 p-3 text-[13px] leading-relaxed">
                  {selected.rollback_plan}
                </p>
              </section>
            ) : null}
            {selected.decision_notes ? (
              <section>
                <h3 className="caps mb-1">Decision notes</h3>
                <p className="whitespace-pre-wrap text-[13px] leading-relaxed text-muted">{selected.decision_notes}</p>
              </section>
            ) : null}

            {/* CAB decision */}
            {isAdmin && selected.status === "Pending Approval" ? (
              <section className="rounded-lg border border-line bg-bg/40 p-4">
                <h3 className="mb-2 flex items-center gap-2 text-[13px] font-semibold">
                  <ClipboardCheck size={15} /> Change advisory decision
                </h3>
                <textarea
                  className="input min-h-[70px] resize-y"
                  placeholder="Decision notes (optional)…"
                  value={decisionNotes}
                  onChange={(e) => setDecisionNotes(e.target.value)}
                />
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn inline-flex items-center gap-1.5"
                    disabled={busy}
                    onClick={() => void decide(selected, "approve")}
                  >
                    <CheckCircle2 size={15} /> Approve
                  </button>
                  <button
                    type="button"
                    className="btn-ghost inline-flex items-center gap-1.5 text-red-500"
                    disabled={busy}
                    onClick={() => void decide(selected, "reject")}
                  >
                    <XCircle size={15} /> Reject
                  </button>
                </div>
              </section>
            ) : null}

            {/* Workflow transitions */}
            {isStaff && TRANSITIONS[selected.status].length > 0 ? (
              <section>
                <h3 className="caps mb-2">Move to</h3>
                <div className="flex flex-wrap gap-2">
                  {TRANSITIONS[selected.status].map((next) => (
                    <button
                      key={next}
                      type="button"
                      className="btn-ghost"
                      disabled={busy}
                      onClick={() => void transition(selected, next)}
                    >
                      {next}
                    </button>
                  ))}
                </div>
              </section>
            ) : null}
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
