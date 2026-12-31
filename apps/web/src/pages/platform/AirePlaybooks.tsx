import { useState } from "react";
import { Link } from "react-router-dom";
import {
  BadgeCheck,
  CheckCircle2,
  Clock,
  ListChecks,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Settings2,
  Sparkles,
  Trash2,
  Workflow,
  XCircle,
} from "lucide-react";
import type { Playbook, PlaybookExecution } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Tabs } from "../../components/common/Tabs";
import { Modal } from "../../components/common/Modal";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { timeAgo } from "../../utils/format";
import { Loading, Meter, StatusPill, humanize, useAction } from "./ui";

type TabId = "playbooks" | "executions";

const TABS: Array<{ id: TabId; label: string; icon: typeof Workflow }> = [
  { id: "playbooks", label: "Playbooks", icon: Workflow },
  { id: "executions", label: "Executions", icon: ListChecks },
];

export default function AirePlaybooks() {
  const playbooks = useApi<Playbook[]>(() => api.get("/api/aire/playbooks"), []);
  const executions = useApi<PlaybookExecution[]>(() => api.get("/api/aire/executions"), []);
  const { busy, run } = useAction();
  const [tab, setTab] = useState<TabId>("playbooks");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Playbook | null>(null);
  const [executeFor, setExecuteFor] = useState<Playbook | null>(null);
  const [target, setTarget] = useState("srv-1");

  const list = playbooks.data ?? [];
  const execs = executions.data ?? [];
  const pendingCount = execs.filter((e) => e.status === "pending_approval").length;

  const reloadAll = () => {
    playbooks.reload();
    executions.reload();
  };

  const toggleActive = async (pb: Playbook) => {
    const ok = await run(`pb-${pb.id}-toggle`, () => api.patch<Playbook>(`/api/aire/playbooks/${pb.id}`, { is_active: !pb.is_active }), pb.is_active ? `"${pb.name}" paused` : `"${pb.name}" activated`);
    if (ok) playbooks.reload();
  };

  const remove = async (pb: Playbook) => {
    if (!window.confirm(`Delete playbook "${pb.name}"? This cannot be undone.`)) return;
    const ok = await run(`pb-${pb.id}-del`, () => api.del(`/api/aire/playbooks/${pb.id}`), `"${pb.name}" deleted`);
    if (ok) playbooks.reload();
  };

  const execute = async () => {
    if (!executeFor) return;
    const result = await run(
      "execute",
      () => api.post<PlaybookExecution>(`/api/aire/playbooks/${executeFor.id}/execute`, { target }),
      (res) => (res.status === "pending_approval" ? `"${executeFor.name}" queued — awaiting approval` : `"${executeFor.name}" executed on ${res.target}`),
    );
    if (result) {
      setExecuteFor(null);
      reloadAll();
    }
  };

  const approveExec = async (exec: PlaybookExecution) => {
    const ok = await run(`exec-${exec.id}`, () => api.post<PlaybookExecution>(`/api/aire/executions/${exec.id}/approve`), `"${exec.playbook_name ?? "Playbook"}" approved and completed`);
    if (ok) reloadAll();
  };

  return (
    <div>
      <PageHeader
        title="Remediation Playbooks"
        subtitle="Reusable, approval-aware automations that let AIRE resolve incidents consistently — with step-by-step logs and rollback hints for every execution."
        actions={
          <>
            <Link to="/aire" className="btn-ghost">
              <Sparkles size={15} /> AIRE dashboard
            </Link>
            <button type="button" className="btn-ghost" onClick={reloadAll}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setEditing(null);
                setFormOpen(true);
              }}
            >
              <Plus size={15} /> New playbook
            </button>
          </>
        }
      />

      <Tabs
        tabs={TABS.map((t) => ({ id: t.id, label: t.label, icon: t.icon, count: t.id === "playbooks" ? (playbooks.data?.length ?? undefined) : (executions.data?.length ?? undefined) }))}
        active={tab}
        onChange={(id) => setTab(id as TabId)}
        className="mb-5"
      />

      {tab === "playbooks" ? (
        <div className="space-y-4">
          {playbooks.error ? <ErrorState error={playbooks.error} onRetry={playbooks.reload} /> : null}
          {playbooks.loading && !playbooks.data ? <Loading label="Loading playbooks…" /> : null}
          {playbooks.data && list.length === 0 ? (
            <Card>
              <EmptyState title="No playbooks yet" hint="Create a playbook to automate remediation for recurring issues." icon={Workflow} action={<button type="button" className="btn" onClick={() => setFormOpen(true)}>New playbook</button>} />
            </Card>
          ) : null}
          <div className="grid gap-4 lg:grid-cols-2">
            {list.map((pb) => (
              <Card key={pb.id} className={`flex flex-col gap-3 ${!pb.is_active ? "opacity-70" : ""}`}>
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Pill label={pb.category} tone="blue" />
                      <Pill label={pb.requires_approval ? "Needs approval" : "Auto-runs"} tone={pb.requires_approval ? "amber" : "emerald"} />
                      {pb.auto_execute ? <Pill label="Auto-execute" tone="indigo" /> : null}
                    </div>
                    <h3 className="mt-1.5 text-[15px] font-semibold">{pb.name}</h3>
                    <p className="mt-1 text-xs leading-relaxed text-muted">{pb.description}</p>
                  </div>
                  <StatusPill label={pb.is_active ? "Active" : "Paused"} tone={pb.is_active ? "emerald" : "gray"} />
                </div>

                <p className="text-[11px] text-muted">
                  <span className="font-medium text-ink">Trigger:</span> {pb.trigger}
                </p>

                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-xl border border-line/70 bg-bg/40 p-2">
                    <p className="text-base font-bold">{pb.steps.length}</p>
                    <p className="text-[10px] uppercase tracking-wide text-muted">Steps</p>
                  </div>
                  <div className="rounded-xl border border-line/70 bg-bg/40 p-2">
                    <p className="text-base font-bold">{pb.success_rate}%</p>
                    <p className="text-[10px] uppercase tracking-wide text-muted">Success</p>
                  </div>
                  <div className="rounded-xl border border-line/70 bg-bg/40 p-2">
                    <p className="text-base font-bold">{pb.execution_count}</p>
                    <p className="text-[10px] uppercase tracking-wide text-muted">Runs</p>
                  </div>
                </div>

                <div>
                  <p className="caps mb-1.5">Steps</p>
                  <ol className="space-y-1.5">
                    {pb.steps.map((step, i) => (
                      <li key={step.id} className="flex items-start gap-2 rounded-lg border border-line/60 bg-bg/30 px-2.5 py-2">
                        <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-accent/10 text-[10px] font-bold text-accent">{i + 1}</span>
                        <div className="min-w-0 flex-1">
                          <p className="text-[12px] font-semibold">
                            {step.name} <span className="ml-1 font-normal text-muted">· {humanize(step.type)}</span>
                          </p>
                          <p className="text-[11px] leading-relaxed text-muted">{step.description}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>

                {pb.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5">
                    {pb.tags.map((tag) => (
                      <Pill key={tag} label={`#${tag}`} tone="gray" />
                    ))}
                  </div>
                ) : null}

                <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                    <Clock size={11} /> avg {pb.avg_duration_seconds}s · updated {timeAgo(pb.updated_at)}
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `pb-${pb.id}-toggle`} onClick={() => toggleActive(pb)}>
                      {pb.is_active ? <Pause size={12} /> : <Play size={12} />} {pb.is_active ? "Pause" : "Activate"}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost px-2.5 py-1 text-[11px]"
                      onClick={() => {
                        setEditing(pb);
                        setFormOpen(true);
                      }}
                    >
                      <Settings2 size={12} /> Edit
                    </button>
                    <button type="button" className="btn-ghost px-2.5 py-1 text-[11px] text-red-500" disabled={busy === `pb-${pb.id}-del`} onClick={() => remove(pb)}>
                      <Trash2 size={12} /> Delete
                    </button>
                    <button
                      type="button"
                      className="btn px-2.5 py-1 text-[11px]"
                      disabled={!pb.is_active}
                      title={!pb.is_active ? "Activate the playbook before executing" : undefined}
                      onClick={() => {
                        setTarget("srv-1");
                        setExecuteFor(pb);
                      }}
                    >
                      <Play size={12} /> Execute
                    </button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      ) : null}

      {tab === "executions" ? (
        <div className="space-y-4">
          {executions.error ? <ErrorState error={executions.error} onRetry={executions.reload} /> : null}
          {executions.loading && !executions.data ? <Loading label="Loading executions…" /> : null}
          {executions.data && execs.length === 0 ? (
            <Card>
              <EmptyState title="No executions yet" hint="Execute a playbook from the Playbooks tab to see its run history here." icon={ListChecks} />
            </Card>
          ) : null}
          {pendingCount > 0 ? (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/5 px-4 py-2.5 text-[13px] text-amber-600 dark:text-amber-400">
              {pendingCount} execution{pendingCount === 1 ? "" : "s"} awaiting approval.
            </div>
          ) : null}
          <div className="space-y-3">
            {execs.map((exec) => (
              <Card key={exec.id} className="space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <StatusPill label={humanize(exec.status)} tone={exec.status === "completed" ? "emerald" : exec.status === "pending_approval" ? "amber" : exec.status === "failed" || exec.status === "rolled_back" ? "red" : exec.status === "running" || exec.status === "queued" ? "blue" : "gray"} />
                      <Pill label={`Target: ${exec.target}`} tone="blue" />
                      {exec.incident_id ? <Pill label={`Incident ${exec.incident_id}`} tone="indigo" /> : null}
                    </div>
                    <h3 className="mt-1.5 text-[14px] font-semibold">{exec.playbook_name ?? "Playbook execution"}</h3>
                    <p className="mt-0.5 text-[11px] text-muted">
                      Triggered by {exec.triggered_by ?? "system"} · {timeAgo(exec.created_at)}
                      {exec.duration_seconds !== null ? ` · took ${exec.duration_seconds}s` : ""}
                    </p>
                  </div>
                  {exec.status === "pending_approval" ? (
                    <button type="button" className="btn" disabled={busy === `exec-${exec.id}`} onClick={() => approveExec(exec)}>
                      <BadgeCheck size={14} /> {busy === `exec-${exec.id}` ? "Approving…" : "Approve & run"}
                    </button>
                  ) : null}
                </div>
                <div className="flex items-center gap-2">
                  <Meter value={exec.total_steps ? (exec.current_step / exec.total_steps) * 100 : 0} className="flex-1" />
                  <span className="text-[11px] text-muted">
                    {exec.current_step}/{exec.total_steps} steps
                  </span>
                </div>
                {exec.logs.length > 0 ? (
                  <details className="rounded-xl border border-line/70 bg-bg/40 p-3" open={exec.status === "pending_approval"}>
                    <summary className="cursor-pointer text-xs font-semibold">Execution log ({exec.logs.length})</summary>
                    <ul className="mt-2 space-y-1.5">
                      {exec.logs.map((log, i) => (
                        <li key={`${exec.id}-log-${i}`} className="flex items-start gap-2 text-[12px]">
                          {log.status === "ok" ? <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-emerald-500" /> : log.status === "failed" ? <XCircle size={13} className="mt-0.5 shrink-0 text-red-500" /> : <Clock size={13} className="mt-0.5 shrink-0 text-amber-500" />}
                          <span className="min-w-0 flex-1">
                            <span className="font-medium">{log.step}</span>
                            <span className="text-muted"> — {log.detail}</span>
                            <span className="ml-1.5 text-[11px] text-muted">{log.at ? timeAgo(log.at) : ""}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </Card>
            ))}
          </div>
        </div>
      ) : null}

      <PlaybookFormModal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        playbook={editing}
        onSaved={() => {
          playbooks.reload();
        }}
      />

      <Modal
        open={Boolean(executeFor)}
        onClose={() => setExecuteFor(null)}
        title={executeFor ? `Execute: ${executeFor.name}` : "Execute playbook"}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setExecuteFor(null)}>
              Cancel
            </button>
            <button type="button" className="btn" disabled={busy === "execute" || target.trim().length === 0} onClick={execute}>
              <Play size={14} /> {busy === "execute" ? "Submitting…" : executeFor?.requires_approval ? "Submit for approval" : "Run now"}
            </button>
          </div>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="label" htmlFor="exec-target">
              Target (server, device or service name)
            </label>
            <input id="exec-target" className="input" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="e.g. srv-1 or web-01" />
          </div>
          {executeFor?.requires_approval ? (
            <p className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-600 dark:text-amber-400">
              This playbook requires human approval. The execution will be queued and appear in the Executions tab for an administrator or engineer to approve.
            </p>
          ) : (
            <p className="text-xs leading-relaxed text-muted">This playbook is configured to run immediately. Steps execute in order and are logged against the target.</p>
          )}
        </div>
      </Modal>
    </div>
  );
}

function PlaybookFormModal({ open, onClose, playbook, onSaved }: { open: boolean; onClose: () => void; playbook: Playbook | null; onSaved: () => void }) {
  const { busy, run } = useAction();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("Custom");
  const [trigger, setTrigger] = useState("");
  const [tags, setTags] = useState("");
  const [requiresApproval, setRequiresApproval] = useState(true);
  const [autoExecute, setAutoExecute] = useState(false);
  const [isActive, setIsActive] = useState(true);
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);

  const key = open ? (playbook ? playbook.id : "new") : null;
  if (key !== hydratedFor) {
    setHydratedFor(key);
    if (open) {
      setName(playbook?.name ?? "");
      setDescription(playbook?.description ?? "");
      setCategory(playbook?.category ?? "Custom");
      setTrigger(playbook?.trigger ?? "");
      setTags((playbook?.tags ?? []).join(", "));
      setRequiresApproval(playbook?.requires_approval ?? true);
      setAutoExecute(playbook?.auto_execute ?? false);
      setIsActive(playbook?.is_active ?? true);
    }
  }

  const submit = async () => {
    const payload = {
      name,
      description,
      category,
      trigger,
      tags: tags.split(",").map((t) => t.trim()).filter(Boolean),
      requires_approval: requiresApproval,
      auto_execute: autoExecute,
      is_active: isActive,
    };
    const result = await run(
      "save-pb",
      () => (playbook ? api.patch<Playbook>(`/api/aire/playbooks/${playbook.id}`, payload) : api.post<Playbook>("/api/aire/playbooks", payload)),
      playbook ? "Playbook updated" : `Playbook "${name}" created`,
    );
    if (result) {
      onSaved();
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={playbook ? "Edit playbook" : "New playbook"}
      width="max-w-xl"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy === "save-pb" || name.trim().length < 3} onClick={submit}>
            {busy === "save-pb" ? "Saving…" : playbook ? "Save changes" : "Create playbook"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="pb-name">
            Name
          </label>
          <input id="pb-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Restart stuck print spooler" />
        </div>
        <div>
          <label className="label" htmlFor="pb-desc">
            Description
          </label>
          <textarea id="pb-desc" className="input min-h-[70px]" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What problem does this playbook solve and what does it change?" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="pb-category">
              Category
            </label>
            <input id="pb-category" className="input" value={category} onChange={(e) => setCategory(e.target.value)} placeholder="Capacity, Security, Identity…" />
          </div>
          <div>
            <label className="label" htmlFor="pb-trigger">
              Trigger
            </label>
            <input id="pb-trigger" className="input" value={trigger} onChange={(e) => setTrigger(e.target.value)} placeholder="e.g. Alert: disk > 90%" />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="pb-tags">
            Tags (comma separated)
          </label>
          <input id="pb-tags" className="input" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="capacity, disk, self-heal" />
        </div>
        <div className="space-y-2 rounded-xl border border-line/70 bg-bg/40 p-3">
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={requiresApproval} onChange={(e) => setRequiresApproval(e.target.checked)} /> Requires human approval before running
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={autoExecute} onChange={(e) => setAutoExecute(e.target.checked)} /> Eligible for automatic execution by AIRE
          </label>
          <label className="flex items-center gap-2 text-[13px]">
            <input type="checkbox" checked={isActive} onChange={(e) => setIsActive(e.target.checked)} /> Active (available for execution)
          </label>
        </div>
        {!playbook ? (
          <p className="text-[11px] leading-relaxed text-muted">New playbooks start with a three-step Diagnose → Remediate → Verify &amp; notify template so they are safe to run immediately.</p>
        ) : null}
      </div>
    </Modal>
  );
}
