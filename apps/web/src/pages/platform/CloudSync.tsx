import { useState } from "react";
import { ArrowRight, Cloud, CloudCog, Database, History, Link2, Plus, RefreshCw, Trash2, Unplug, Users, Webhook, Zap } from "lucide-react";
import type { CloudSyncConnection, CloudSyncOverview, CloudSyncRun } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Modal } from "../../components/common/Modal";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { formatDateTime, timeAgo } from "../../utils/format";
import { Loading, StatusPill, TableWrap, Td, Th, humanize, number, useAction } from "./ui";

const PROVIDER_LABEL: Record<CloudSyncConnection["provider"], string> = {
  microsoft365: "Microsoft 365",
  google_workspace: "Google Workspace",
};

export default function CloudSync() {
  const overview = useApi<CloudSyncOverview>(() => api.get("/api/cloud-sync"), []);
  const { busy, run } = useAction();
  const { role } = useAuth();
  const isAdmin = role === "ADMIN";
  const [connectOpen, setConnectOpen] = useState(false);

  const data = overview.data;
  const s = data?.stats;
  const connections = data?.connections ?? [];
  const runs = data?.runs ?? [];

  const syncNow = async (conn: CloudSyncConnection) => {
    const result = await run(
      `sync-${conn.id}`,
      () => api.post<CloudSyncRun>(`/api/cloud-sync/connections/${conn.id}/sync`),
      (run) => `${conn.name} synced — ${number(run.records_processed)} records, ${run.changes_detected} changes`,
    );
    if (result) overview.reload();
  };

  const disconnect = async (conn: CloudSyncConnection) => {
    if (!window.confirm(`Disconnect ${conn.name}? Delta sync and webhooks will stop until reconnected.`)) return;
    const ok = await run(`disc-${conn.id}`, () => api.post<CloudSyncConnection>(`/api/cloud-sync/connections/${conn.id}/disconnect`), `${conn.name} disconnected`);
    if (ok) overview.reload();
  };

  const remove = async (conn: CloudSyncConnection) => {
    if (!window.confirm(`Permanently delete the ${conn.name} connection? This cannot be undone.`)) return;
    const ok = await run(`del-${conn.id}`, () => api.del(`/api/cloud-sync/connections/${conn.id}`), `${conn.name} connection removed`);
    if (ok) overview.reload();
  };

  return (
    <div>
      <PageHeader
        title="Cloud Sync"
        subtitle="Two-way sync with Microsoft 365 and Google Workspace — users, devices, groups and licence data feed PulseDesk sensing, AIRE predictions and Copilot."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={overview.reload}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="btn" onClick={() => setConnectOpen(true)}>
              <Plus size={15} /> Connect cloud tenant
            </button>
          </>
        }
      />

      {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}
      {overview.loading && !data ? <Loading label="Loading cloud sync status…" /> : null}

      {data && s ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Connected clouds" value={s.connected_clouds} hint="Active directory tenants" icon={Cloud} tone="blue" />
            <StatCard label="Users synced" value={number(s.total_users)} hint="Across all directories" icon={Users} tone="indigo" />
            <StatCard label="Devices synced" value={number(s.total_devices)} hint="Managed endpoints" icon={CloudCog} tone="emerald" />
            <StatCard label="Last sync" value={s.last_sync_at ? timeAgo(s.last_sync_at) : "—"} hint="Most recent completed run" icon={History} tone="amber" />
            <StatCard label="Sync success rate" value={`${s.sync_success_rate}%`} hint="Last 24 hours" icon={Zap} tone={s.sync_success_rate >= 98 ? "emerald" : "amber"} />
            <StatCard label="Changes today" value={s.changes_today} hint="Detected since midnight" icon={RefreshCw} tone="blue" />
          </div>

          <Card>
            <SectionTitle action={<span className="text-[11px] text-muted">Delta sync pipeline</span>}>How data flows</SectionTitle>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-stretch">
              {data.pipeline.map((stage, index) => (
                <div key={stage.stage} className="flex flex-1 items-center gap-2">
                  <div className="flex-1 rounded-xl border border-line/70 bg-bg/40 p-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-[13px] font-semibold">{stage.stage}</p>
                      <StatusPill label={stage.status} tone={stage.status === "active" ? "emerald" : stage.status === "pending" ? "amber" : "gray"} />
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-muted">{stage.description}</p>
                  </div>
                  {index < data.pipeline.length - 1 ? <ArrowRight size={15} className="hidden shrink-0 text-muted sm:block" /> : null}
                </div>
              ))}
            </div>
          </Card>

          <div>
            <SectionTitle action={<span className="text-[11px] text-muted">{connections.length} connections</span>}>Cloud connections</SectionTitle>
            {connections.length === 0 ? (
              <Card>
                <EmptyState title="No cloud tenants connected" hint="Connect Microsoft 365 or Google Workspace to start syncing users and devices." icon={Cloud} action={<button type="button" className="btn" onClick={() => setConnectOpen(true)}>Connect cloud tenant</button>} />
              </Card>
            ) : (
              <div className="grid gap-4 lg:grid-cols-2">
                {connections.map((conn) => (
                  <Card key={conn.id} className={`flex flex-col gap-3 ${conn.status === "error" ? "border-red-500/40" : ""}`}>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-start gap-2.5">
                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/10 text-accent">
                          <Cloud size={19} />
                        </span>
                        <div>
                          <h3 className="text-[14px] font-semibold">{conn.name}</h3>
                          <p className="text-[11px] text-muted">
                            {PROVIDER_LABEL[conn.provider]} · {conn.tenant_domain}
                          </p>
                        </div>
                      </div>
                      <StatusPill label={conn.status} tone={conn.status === "connected" ? "emerald" : conn.status === "syncing" ? "blue" : conn.status === "error" ? "red" : "gray"} />
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-xl border border-line/70 bg-bg/40 p-2">
                        <p className="text-base font-bold">{number(conn.users_synced)}</p>
                        <p className="text-[10px] uppercase tracking-wide text-muted">Users</p>
                      </div>
                      <div className="rounded-xl border border-line/70 bg-bg/40 p-2">
                        <p className="text-base font-bold">{number(conn.devices_synced)}</p>
                        <p className="text-[10px] uppercase tracking-wide text-muted">Devices</p>
                      </div>
                      <div className="rounded-xl border border-line/70 bg-bg/40 p-2">
                        <p className="text-base font-bold">{number(conn.records_synced)}</p>
                        <p className="text-[10px] uppercase tracking-wide text-muted">Records</p>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      <Pill label={conn.features.delta_sync ? "Delta sync on" : "Delta sync off"} tone={conn.features.delta_sync ? "emerald" : "gray"} />
                      <Pill label={conn.features.webhooks ? `Webhooks ${conn.webhook_status}` : "Webhooks off"} tone={conn.webhook_status === "active" ? "emerald" : conn.webhook_status === "pending" ? "amber" : "gray"} />
                      <Pill label={conn.features.aire_predictive ? "AIRE predictive" : "AIRE basic"} tone={conn.features.aire_predictive ? "indigo" : "gray"} />
                    </div>

                    <p className="text-[11px] text-muted">
                      Every {conn.sync_frequency.replace(" minutes", " min").replace("15 min", "15 min")} · last sync {conn.last_sync_at ? timeAgo(conn.last_sync_at) : "never"}
                      {conn.next_sync_at && conn.status !== "disconnected" ? ` · next ${formatDateTime(conn.next_sync_at)}` : ""}
                    </p>

                    <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
                      <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                        <Webhook size={11} /> {conn.webhook_status === "active" ? "Change notifications active" : conn.webhook_status === "pending" ? "Webhook registration pending" : "No change notifications"}
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {conn.status !== "disconnected" ? (
                          <>
                            <button type="button" className="btn-soft px-2.5 py-1 text-[11px]" disabled={busy === `sync-${conn.id}`} onClick={() => syncNow(conn)}>
                              <RefreshCw size={12} /> {busy === `sync-${conn.id}` ? "Syncing…" : "Sync now"}
                            </button>
                            <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `disc-${conn.id}`} onClick={() => disconnect(conn)}>
                              <Unplug size={12} /> Disconnect
                            </button>
                          </>
                        ) : (
                          <button type="button" className="btn-soft px-2.5 py-1 text-[11px]" onClick={() => setConnectOpen(true)}>
                            <Link2 size={12} /> Reconnect
                          </button>
                        )}
                        {isAdmin ? (
                          <button type="button" className="btn-ghost px-2 py-1 text-[11px] text-red-500" aria-label={`Delete ${conn.name}`} disabled={busy === `del-${conn.id}`} onClick={() => remove(conn)}>
                            <Trash2 size={12} />
                          </button>
                        ) : null}
                      </div>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>

          <Card className="p-0">
            <div className="px-4 pt-4">
              <SectionTitle action={<span className="text-[11px] text-muted">Most recent first</span>}>Sync run history</SectionTitle>
            </div>
            {runs.length === 0 ? (
              <EmptyState title="No sync runs yet" hint="Trigger a manual sync to see run history." icon={Database} />
            ) : (
              <TableWrap>
                <thead>
                  <tr className="border-b border-line/70">
                    <Th>Run</Th>
                    <Th>Provider</Th>
                    <Th>Trigger</Th>
                    <Th>Status</Th>
                    <Th>Records processed</Th>
                    <Th>Changes</Th>
                    <Th>Duration</Th>
                    <Th>Started</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {runs.map((r) => (
                    <tr key={r.id}>
                      <Td>
                        <span className="font-mono text-[12px] text-muted">{r.id}</span>
                      </Td>
                      <Td>
                        <Pill label={PROVIDER_LABEL[r.provider]} tone="blue" />
                      </Td>
                      <Td>{humanize(r.trigger)}</Td>
                      <Td>
                        <StatusPill label={r.status} tone={r.status === "completed" ? "emerald" : r.status === "failed" ? "red" : "blue"} />
                      </Td>
                      <Td>{number(r.records_processed)}</Td>
                      <Td>{r.changes_detected}</Td>
                      <Td>{r.duration_seconds}s</Td>
                      <Td>
                        <span className="text-[12px] text-muted">{timeAgo(r.started_at)}</span>
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </TableWrap>
            )}
          </Card>
        </div>
      ) : null}

      <ConnectCloudModal open={connectOpen} onClose={() => setConnectOpen(false)} onSaved={overview.reload} />
    </div>
  );
}

function ConnectCloudModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { busy, run } = useAction();
  const [provider, setProvider] = useState<CloudSyncConnection["provider"]>("microsoft365");
  const [domain, setDomain] = useState("");

  const submit = async () => {
    const result = await run(
      "connect-cloud",
      () => api.post<CloudSyncConnection>("/api/cloud-sync/connections", { provider, tenant_domain: domain }),
      (conn) => `${conn.name} connected — initial sync completed with ${number(conn.records_synced)} records`,
    );
    if (result) {
      setDomain("");
      onSaved();
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Connect cloud tenant"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy === "connect-cloud" || domain.trim().length < 4} onClick={submit}>
            <Cloud size={14} /> {busy === "connect-cloud" ? "Connecting & syncing…" : "Connect tenant"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid grid-cols-2 gap-2">
          {(["microsoft365", "google_workspace"] as CloudSyncConnection["provider"][]).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setProvider(p)}
              className={`rounded-xl border p-3 text-left transition-colors ${provider === p ? "border-accent bg-accent/10" : "border-line/70 bg-bg/40 hover:border-accent/50"}`}
            >
              <p className="text-[13px] font-semibold">{PROVIDER_LABEL[p]}</p>
              <p className="mt-0.5 text-[11px] text-muted">{p === "microsoft365" ? "Entra ID, Intune, Exchange, Teams" : "Admin SDK, Directory, Gmail, Drive"}</p>
            </button>
          ))}
        </div>
        <div>
          <label className="label" htmlFor="cloud-domain">
            Tenant domain
          </label>
          <input
            id="cloud-domain"
            className="input"
            value={domain}
            onChange={(e) => setDomain(e.target.value)}
            placeholder={provider === "microsoft365" ? "contoso.onmicrosoft.com" : "company.com"}
          />
          <p className="mt-1 text-[11px] text-muted">
            {provider === "microsoft365"
              ? "Use the verified tenant domain from Microsoft 365 admin center (for example contoso.onmicrosoft.com)."
              : "Use your primary Google Workspace domain (for example company.com)."}
          </p>
        </div>
        <div className="rounded-xl border border-line/70 bg-bg/40 p-3 text-xs leading-relaxed text-muted">
          Connecting starts an initial full sync of users, devices, groups and licences, registers change-notification webhooks and enables delta sync every 15 minutes for AIRE predictive models.
        </div>
      </div>
    </Modal>
  );
}
