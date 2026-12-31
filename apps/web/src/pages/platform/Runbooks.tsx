import { useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, FileCode2, Play, Plus, RefreshCw, ShieldCheck, Terminal, Timer } from "lucide-react";
import type { RunbookOperationInfo, RunbookRequestView } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Modal } from "../../components/common/Modal";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { formatDateTime, timeAgo } from "../../utils/format";
import { Loading, StatusPill, TableWrap, Td, Th, humanize, useAction } from "./ui";

interface ServerLite {
  id: string;
  name: string;
  environment?: string | null;
}

export default function Runbooks() {
  const operations = useApi<RunbookOperationInfo[]>(() => api.get("/api/runbooks/operations"), []);
  const requests = useApi<RunbookRequestView[]>(() => api.get("/api/runbooks/requests"), []);
  const servers = useApi<ServerLite[]>(() => api.get("/api/servers"), []);
  const { busy, run } = useAction();
  const { role: authRole } = useAuth();
  const role = authRole ?? "";
  const isAdmin = role === "ADMIN";
  const canExecute = role === "ADMIN" || role === "ENGINEER";

  const [requestFor, setRequestFor] = useState<RunbookOperationInfo | null>(null);
  const [serverId, setServerId] = useState("");
  const [params, setParams] = useState<Record<string, string>>({});

  const ops = operations.data ?? [];
  const reqs = requests.data ?? [];
  const serverList = servers.data ?? [];

  const openRequest = (op: RunbookOperationInfo) => {
    setRequestFor(op);
    setServerId(serverList[0]?.id ?? "");
    setParams({});
  };

  const submitRequest = async () => {
    if (!requestFor) return;
    const cleaned: Record<string, unknown> = {};
    for (const p of requestFor.parameters) {
      const raw = params[p.name];
      if (raw === undefined || String(raw).trim() === "") continue;
      cleaned[p.name] = p.type === "number" ? Number(raw) : raw;
    }
    const result = await run(
      "submit-runbook",
      () => api.post<RunbookRequestView>("/api/runbooks/requests", { operation: requestFor.id, server_id: serverId, parameters: cleaned }),
      (req) => `${req.operation_name ?? "Runbook"} requested — ${req.status === "pending" ? "awaiting admin approval" : "queued"}`,
    );
    if (result) {
      setRequestFor(null);
      requests.reload();
    }
  };

  const approve = async (req: RunbookRequestView) => {
    const ok = await run(`rb-${req.id}-approve`, () => api.post<RunbookRequestView>(`/api/runbooks/requests/${req.id}/approve`), `Approved: ${req.operation_name ?? req.operation}`);
    if (ok) requests.reload();
  };

  const execute = async (req: RunbookRequestView) => {
    if (!window.confirm(`Execute "${req.operation_name ?? req.operation}" on server ${serverLabel(req.server_id)}?`)) return;
    const ok = await run(`rb-${req.id}-exec`, () => api.post<RunbookRequestView>(`/api/runbooks/requests/${req.id}/execute`), (res) => `Completed in ${res.execution_time_ms ?? 0} ms`);
    if (ok) requests.reload();
  };

  const serverLabel = (id: string | null) => {
    if (!id) return "—";
    const found = serverList.find((s) => s.id === id);
    return found ? found.name : id;
  };

  const pendingCount = reqs.filter((r) => r.status === "pending").length;
  const approvedCount = reqs.filter((r) => r.status === "approved").length;

  return (
    <div>
      <PageHeader
        title="Runbooks"
        subtitle="Allow-listed operations your team can request against production servers — with role gates, administrator approval, timeouts and documented rollback plans."
        actions={
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              operations.reload();
              requests.reload();
              servers.reload();
            }}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      {(operations.error || requests.error) ? <ErrorState error={(operations.error ?? requests.error) as Error} onRetry={() => { operations.reload(); requests.reload(); }} /> : null}
      {operations.loading && !operations.data ? <Loading label="Loading runbook operations…" /> : null}

      {operations.data ? (
        <div className="space-y-5">
          <div>
            <SectionTitle action={<span className="text-[11px] text-muted">{ops.length} approved operations</span>}>Allowed operations</SectionTitle>
            <div className="grid gap-3 md:grid-cols-2">
              {ops.map((op) => {
                const allowed = op.allowed_roles.includes(role);
                return (
                  <Card key={op.id} className={`flex flex-col gap-2.5 ${op.destructive ? "border-amber-500/40" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <span className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${op.destructive ? "bg-amber-500/10 text-amber-500" : "bg-accent/10 text-accent"}`}>
                          <Terminal size={17} />
                        </span>
                        <div>
                          <h3 className="text-[14px] font-semibold">{op.name}</h3>
                          <p className="mt-0.5 text-[11px] text-muted">
                            <span className="font-mono">{op.id}</span>
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-col items-end gap-1">
                        {op.destructive ? <Pill label="Destructive · approval" tone="amber" /> : <Pill label="Read-only" tone="emerald" />}
                        <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                          <Timer size={11} /> {op.timeout_seconds}s timeout
                        </span>
                      </div>
                    </div>
                    <p className="text-xs leading-relaxed text-muted">{op.description}</p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] text-muted">Roles:</span>
                      {op.allowed_roles.map((r) => (
                        <Pill key={r} label={r} tone="gray" />
                      ))}
                    </div>
                    <div>
                      <p className="caps mb-1">Parameters</p>
                      {op.parameters.length === 0 ? (
                        <p className="text-[12px] text-muted">No parameters required.</p>
                      ) : (
                        <ul className="space-y-1">
                          {op.parameters.map((p) => (
                            <li key={p.name} className="flex items-baseline justify-between gap-2 text-[12px]">
                              <span className="font-medium">
                                {p.label}
                                {p.required ? <span className="ml-0.5 text-red-500">*</span> : null}
                              </span>
                              <span className="text-[11px] text-muted">
                                {p.type}
                                {p.options ? `: ${p.options.join(", ")}` : ""}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    {op.rollback_plan ? (
                      <div className="rounded-xl border border-line/70 bg-bg/40 p-2.5 text-[11px] leading-relaxed text-muted">
                        <span className="font-semibold text-ink">Rollback plan: </span>
                        {op.rollback_plan}
                      </div>
                    ) : null}
                    <div className="mt-auto flex items-center justify-between gap-2 border-t border-line/60 pt-3">
                      <span className="text-[11px] text-muted">{allowed ? "You can request this operation" : `Requires ${op.allowed_roles.join(" or ")}`}</span>
                      <button type="button" className="btn-soft px-3 py-1.5 text-[12px]" disabled={!allowed || serverList.length === 0} onClick={() => openRequest(op)}>
                        <Plus size={13} /> Request execution
                      </button>
                    </div>
                  </Card>
                );
              })}
            </div>
            {serverList.length === 0 && servers.data ? <p className="mt-2 text-[11px] text-muted">No monitored servers are registered yet — add a server from the Monitoring page before requesting runbooks.</p> : null}
          </div>

          <Card className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 p-4">
              <SectionTitle className="mb-0">Runbook requests</SectionTitle>
              <div className="flex flex-wrap items-center gap-1.5">
                <Pill label={`${pendingCount} pending approval`} tone={pendingCount > 0 ? "amber" : "gray"} />
                <Pill label={`${approvedCount} ready to run`} tone={approvedCount > 0 ? "blue" : "gray"} />
              </div>
            </div>
            {requests.error ? (
              <ErrorState error={requests.error} onRetry={requests.reload} compact />
            ) : requests.loading && !requests.data ? (
              <Loading label="Loading runbook requests…" />
            ) : reqs.length === 0 ? (
              <EmptyState title="No runbook requests yet" hint="Request an allowed operation above. Destructive operations wait for administrator approval." icon={FileCode2} />
            ) : (
              <TableWrap>
                <thead>
                  <tr className="border-b border-line/70">
                    <Th>Operation</Th>
                    <Th>Target</Th>
                    <Th>Parameters</Th>
                    <Th>Requested by</Th>
                    <Th>Status</Th>
                    <Th>Result</Th>
                    <Th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {reqs.map((r) => (
                    <tr key={r.id}>
                      <Td>
                        <p className="font-medium">{r.operation_name ?? r.operation}</p>
                        <p className="font-mono text-[11px] text-muted">{r.id}</p>
                      </Td>
                      <Td>
                        <p>{serverLabel(r.server_id)}</p>
                        <p className="font-mono text-[11px] text-muted">{r.server_id ?? "—"}</p>
                      </Td>
                      <Td>
                        {Object.keys(r.parameters ?? {}).length === 0 ? (
                          <span className="text-[12px] text-muted">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {Object.entries(r.parameters).map(([k, v]) => (
                              <Pill key={k} label={`${k}=${String(v)}`} tone="gray" />
                            ))}
                          </div>
                        )}
                      </Td>
                      <Td>
                        <p>{r.requester_name ?? "—"}</p>
                        <p className="text-[11px] text-muted">{timeAgo(r.created_at)}</p>
                      </Td>
                      <Td>
                        <StatusPill label={humanize(r.status)} tone={r.status === "completed" ? "emerald" : r.status === "pending" ? "amber" : r.status === "approved" ? "blue" : r.status === "failed" ? "red" : "gray"} />
                        {r.approval_note ? <p className="mt-1 text-[11px] text-muted">{r.approval_note}</p> : null}
                      </Td>
                      <Td>
                        {r.status === "completed" ? (
                          <div>
                            <p className="inline-flex items-center gap-1 text-[12px] font-medium text-emerald-500">
                              <CheckCircle2 size={12} /> {r.execution_time_ms ?? 0} ms
                            </p>
                            <p className="text-[11px] text-muted">{r.completed_at ? formatDateTime(r.completed_at) : ""}</p>
                          </div>
                        ) : r.status === "failed" ? (
                          <p className="inline-flex items-start gap-1 text-[12px] text-red-500">
                            <AlertTriangle size={12} className="mt-0.5 shrink-0" /> {r.error_message ?? "Execution failed"}
                          </p>
                        ) : r.rollback_plan && r.status === "pending" ? (
                          <p className="line-clamp-2 max-w-[220px] text-[11px] text-muted" title={r.rollback_plan}>
                            Rollback: {r.rollback_plan}
                          </p>
                        ) : (
                          <span className="text-[12px] text-muted">—</span>
                        )}
                      </Td>
                      <Td>
                        <div className="flex flex-wrap gap-1.5">
                          {r.status === "pending" ? (
                            isAdmin ? (
                              <button type="button" className="btn-soft px-2.5 py-1 text-[11px]" disabled={busy === `rb-${r.id}-approve`} onClick={() => approve(r)}>
                                <ShieldCheck size={12} /> {busy === `rb-${r.id}-approve` ? "Approving…" : "Approve"}
                              </button>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                                <Clock size={11} /> Awaiting admin
                              </span>
                            )
                          ) : null}
                          {r.status === "approved" && canExecute ? (
                            <button type="button" className="btn px-2.5 py-1 text-[11px]" disabled={busy === `rb-${r.id}-exec`} onClick={() => execute(r)}>
                              <Play size={12} /> {busy === `rb-${r.id}-exec` ? "Executing…" : "Execute"}
                            </button>
                          ) : null}
                          {r.status === "approved" && !canExecute ? <span className="text-[11px] text-muted">Admin/Engineer executes</span> : null}
                        </div>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>
        </div>
      ) : null}

      <Modal
        open={Boolean(requestFor)}
        onClose={() => setRequestFor(null)}
        title={requestFor ? `Request: ${requestFor.name}` : "Request runbook"}
        width="max-w-xl"
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setRequestFor(null)}>
              Cancel
            </button>
            <button type="button" className="btn" disabled={busy === "submit-runbook" || !serverId} onClick={submitRequest}>
              {busy === "submit-runbook" ? "Submitting…" : "Submit request"}
            </button>
          </div>
        }
      >
        {requestFor ? (
          <div className="space-y-3">
            <p className="text-[13px] leading-relaxed text-muted">{requestFor.description}</p>
            {requestFor.destructive ? (
              <div className="flex items-start gap-2 rounded-xl border border-amber-500/40 bg-amber-500/5 p-3 text-xs leading-relaxed text-amber-600 dark:text-amber-400">
                <AlertTriangle size={14} className="mt-0.5 shrink-0" />
                <span>
                  This is a destructive operation. It will be queued as <strong>Pending</strong> and only an administrator can approve it before an administrator or engineer executes it.
                </span>
              </div>
            ) : null}
            <div>
              <label className="label" htmlFor="rb-server">
                Target server
              </label>
              <select id="rb-server" className="input" value={serverId} onChange={(e) => setServerId(e.target.value)}>
                <option value="">Select a server…</option>
                {serverList.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                    {s.environment ? ` — ${s.environment}` : ""}
                  </option>
                ))}
              </select>
            </div>
            {requestFor.parameters.map((p) => {
              const id = `rb-param-${p.name}`;
              return (
                <div key={p.name}>
                  <label className="label" htmlFor={id}>
                    {p.label}
                    {p.required ? <span className="ml-0.5 text-red-500">*</span> : <span className="ml-1 font-normal text-muted">(optional)</span>}
                  </label>
                  {p.type === "select" ? (
                    <select id={id} className="input" value={params[p.name] ?? ""} onChange={(e) => setParams((prev) => ({ ...prev, [p.name]: e.target.value }))}>
                      <option value="">Choose…</option>
                      {(p.options ?? []).map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      id={id}
                      className="input"
                      type={p.type === "number" ? "number" : "text"}
                      value={params[p.name] ?? ""}
                      placeholder={p.placeholder}
                      onChange={(e) => setParams((prev) => ({ ...prev, [p.name]: e.target.value }))}
                    />
                  )}
                </div>
              );
            })}
            {requestFor.rollback_plan ? (
              <div className="rounded-xl border border-line/70 bg-bg/40 p-3 text-xs leading-relaxed text-muted">
                <span className="font-semibold text-ink">Rollback plan: </span>
                {requestFor.rollback_plan}
              </div>
            ) : null}
            <p className="text-[11px] text-muted">Operation timeout is {requestFor.timeout_seconds}s. Every request, approval and execution is recorded.</p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}
