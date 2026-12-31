import { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Plug, RefreshCw, Search, Settings2, Unplug, Zap } from "lucide-react";
import type { IntegrationConnection, IntegrationDefinition, MarketplaceOverview } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Modal } from "../../components/common/Modal";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { timeAgo } from "../../utils/format";
import { Loading, TableWrap, Td, Th, humanize, number, useAction } from "./ui";

const AUTH_LABEL: Record<IntegrationDefinition["auth_type"], string> = {
  oauth: "OAuth",
  api_key: "API key",
  webhook: "Webhook",
  smtp: "SMTP",
};

export default function Integrations() {
  const overview = useApi<MarketplaceOverview>(() => api.get("/api/integrations"), []);
  const { busy, run } = useAction();
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [connectedOnly, setConnectedOnly] = useState(false);
  const [tab, setTab] = useState<"catalog" | "connections">("catalog");
  const [connectFor, setConnectFor] = useState<IntegrationDefinition | null>(null);
  const [accountLabel, setAccountLabel] = useState("");

  const data = overview.data;
  const catalog = data?.catalog ?? [];
  const connections = data?.connections ?? [];

  const connectionMap = useMemo(() => {
    const map = new Map<string, IntegrationConnection>();
    for (const c of connections) {
      const existing = map.get(c.integration_id);
      if (!existing || c.status === "connected" || (existing.status !== "connected" && c.status === "error")) map.set(c.integration_id, c);
    }
    return map;
  }, [connections]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return catalog.filter((item) => {
      if (category !== "all" && item.category !== category) return false;
      const conn = connectionMap.get(item.id);
      if (connectedOnly && (!conn || conn.status === "disconnected")) return false;
      if (term && ![item.name, item.category, item.description, ...item.capabilities].some((v) => v.toLowerCase().includes(term))) return false;
      return true;
    });
  }, [catalog, category, connectedOnly, search, connectionMap]);

  const doAction = async (item: IntegrationDefinition, action: "connect" | "disconnect" | "sync", label?: string) => {
    if (action === "disconnect" && !window.confirm(`Disconnect ${item.name}? Data will stop syncing.`)) return;
    const ok = await run(
      `${item.id}-${action}`,
      () =>
        api.post<IntegrationConnection>(`/api/integrations/${item.id}/${action}`, action === "connect" ? { account_label: label } : {}),
      action === "connect" ? `${item.name} connected` : action === "disconnect" ? `${item.name} disconnected` : `${item.name} synced`,
    );
    if (ok) {
      overview.reload();
      setConnectFor(null);
      setAccountLabel("");
    }
  };

  const s = data?.stats;

  return (
    <div>
      <PageHeader
        title="Integrations Marketplace"
        subtitle="Connect PulseDesk to your ITSM, RMM, Microsoft, cloud, security, identity and communication stack — 60+ certified integrations with real-time sync."
        actions={
          <button type="button" className="btn-ghost" onClick={overview.reload}>
            <RefreshCw size={15} /> Refresh
          </button>
        }
      />

      {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}
      {overview.loading && !data ? <Loading label="Loading marketplace…" /> : null}

      {data && s ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
            <StatCard label="Integrations available" value={s.total} hint={`${s.categories} categories`} icon={Plug} tone="blue" />
            <StatCard label="Connected" value={s.connected} hint={`${s.available} ready to connect`} icon={CheckCircle2} tone="emerald" />
            <StatCard label="Available to add" value={s.available} hint="Not yet connected" icon={Zap} tone="indigo" />
            <StatCard label="Avg setup time" value={`${s.avg_setup_minutes} min`} hint="From connect to first sync" icon={Clock} tone="amber" />
            <StatCard label="Needs attention" value={connections.filter((c) => c.status === "error").length} hint="Connections in error" icon={AlertTriangle} tone={connections.some((c) => c.status === "error") ? "red" : "emerald"} />
          </div>

          <Card className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={`chip ${tab === "catalog" ? "border-accent text-accent" : ""}`} onClick={() => setTab("catalog")}>
                Catalog ({catalog.length})
              </button>
              <button type="button" className={`chip ${tab === "connections" ? "border-accent text-accent" : ""}`} onClick={() => setTab("connections")}>
                Connected &amp; configured ({connections.length})
              </button>
              <div className="relative ml-auto min-w-[200px] flex-1 sm:max-w-xs">
                <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input className="input pl-9" placeholder="Search integrations or capabilities…" value={search} onChange={(e) => setSearch(e.target.value)} />
              </div>
            </div>
            {tab === "catalog" ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <button type="button" className={`chip ${category === "all" ? "border-accent text-accent" : ""}`} onClick={() => setCategory("all")}>
                  All
                </button>
                {data.categories.map((c) => (
                  <button key={c.name} type="button" className={`chip ${category === c.name ? "border-accent text-accent" : ""}`} onClick={() => setCategory(c.name)}>
                    {c.name} <span className="opacity-60">{c.count}</span>
                  </button>
                ))}
                <label className="ml-auto inline-flex cursor-pointer items-center gap-1.5 text-xs text-muted">
                  <input type="checkbox" checked={connectedOnly} onChange={(e) => setConnectedOnly(e.target.checked)} /> Connected only
                </label>
              </div>
            ) : null}
          </Card>

          {tab === "catalog" ? (
            filtered.length === 0 ? (
              <Card>
                <EmptyState title="No integrations match" hint="Try a different category or search term." icon={Plug} />
              </Card>
            ) : (
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {filtered.map((item) => {
                  const conn = connectionMap.get(item.id);
                  const state = conn?.status ?? "disconnected";
                  return (
                    <Card key={item.id} hoverLift className="flex flex-col gap-3">
                      <div className="flex items-start gap-3">
                        <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl font-display text-[13px] font-bold text-white" style={{ backgroundColor: item.color }}>
                          {item.initials}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h3 className="text-[14px] font-semibold">{item.name}</h3>
                            {item.popular ? <Pill label="Popular" tone="amber" /> : null}
                          </div>
                          <p className="text-[11px] text-muted">{item.category}</p>
                        </div>
                        {state === "connected" ? <Pill label="Connected" tone="emerald" /> : state === "error" ? <Pill label="Error" tone="red" /> : null}
                      </div>
                      <p className="text-xs leading-relaxed text-muted">{item.description}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {item.capabilities.map((cap) => (
                          <Pill key={cap} label={cap} tone="gray" />
                        ))}
                      </div>
                      <p className="text-[11px] text-muted">
                        {AUTH_LABEL[item.auth_type]} · {item.setup_minutes} min setup
                        {conn?.account_label && state !== "disconnected" ? ` · ${conn.account_label}` : ""}
                      </p>
                      <div className="mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-2.5">
                        <span className="text-[11px] text-muted">
                          {conn?.last_sync_at && state !== "disconnected" ? `Synced ${timeAgo(conn.last_sync_at)} · ${number(conn.records_synced)} records` : "Not connected"}
                        </span>
                        <div className="flex flex-wrap gap-1.5">
                          {state === "connected" || state === "error" ? (
                            <>
                              <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `${item.id}-sync`} onClick={() => doAction(item, "sync")}>
                                <RefreshCw size={12} /> {busy === `${item.id}-sync` ? "Syncing…" : "Sync"}
                              </button>
                              {state === "error" ? (
                                <button
                                  type="button"
                                  className="btn-soft px-2.5 py-1 text-[11px]"
                                  onClick={() => {
                                    setAccountLabel(conn?.account_label ?? "");
                                    setConnectFor(item);
                                  }}
                                >
                                  <Settings2 size={12} /> Reconnect
                                </button>
                              ) : null}
                              <button type="button" className="btn-ghost px-2.5 py-1 text-[11px] text-red-500" disabled={busy === `${item.id}-disconnect`} onClick={() => doAction(item, "disconnect")}>
                                <Unplug size={12} /> Disconnect
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              className="btn-soft px-2.5 py-1 text-[11px]"
                              onClick={() => {
                                setAccountLabel(conn?.account_label ?? "");
                                setConnectFor(item);
                              }}
                            >
                              <Plug size={12} /> Connect
                            </button>
                          )}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )
          ) : (
            <Card className="p-0">
              {connections.length === 0 ? (
                <EmptyState title="No connections yet" hint="Connect an integration from the catalog to see it here." icon={Plug} />
              ) : (
                <TableWrap>
                  <thead>
                    <tr className="border-b border-line/70">
                      <Th>Integration</Th>
                      <Th>Status</Th>
                      <Th>Account</Th>
                      <Th>Sync frequency</Th>
                      <Th>Records</Th>
                      <Th>Last sync</Th>
                      <Th />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {connections.map((conn) => {
                      const def = catalog.find((c) => c.id === conn.integration_id);
                      if (!def) return null;
                      return (
                        <tr key={conn.id}>
                          <Td>
                            <div className="flex items-center gap-2.5">
                              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg font-display text-[11px] font-bold text-white" style={{ backgroundColor: def.color }}>
                                {def.initials}
                              </span>
                              <div>
                                <p className="font-medium">{def.name}</p>
                                <p className="text-[11px] text-muted">{def.category}</p>
                              </div>
                            </div>
                          </Td>
                          <Td>
                            <Pill label={conn.status === "connected" ? "Connected" : conn.status === "error" ? "Error" : "Disconnected"} tone={conn.status === "connected" ? "emerald" : conn.status === "error" ? "red" : "gray"} />
                          </Td>
                          <Td>
                            <p>{conn.account_label ?? "—"}</p>
                            <p className="text-[11px] text-muted">
                              {conn.connected_by ?? "—"} · {conn.connected_at ? timeAgo(conn.connected_at) : "—"}
                            </p>
                          </Td>
                          <Td>{conn.sync_frequency}</Td>
                          <Td>{number(conn.records_synced)}</Td>
                          <Td>
                            <span className="text-[12px] text-muted">{conn.last_sync_at ? timeAgo(conn.last_sync_at) : "Never"}</span>
                          </Td>
                          <Td>
                            <div className="flex flex-wrap gap-1.5">
                              {conn.status !== "disconnected" ? (
                                <>
                                  <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `${def.id}-sync`} onClick={() => doAction(def, "sync")}>
                                    <RefreshCw size={12} /> Sync
                                  </button>
                                  <button type="button" className="btn-ghost px-2.5 py-1 text-[11px] text-red-500" disabled={busy === `${def.id}-disconnect`} onClick={() => doAction(def, "disconnect")}>
                                    <Unplug size={12} /> Disconnect
                                  </button>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="btn-soft px-2.5 py-1 text-[11px]"
                                  onClick={() => {
                                    setAccountLabel(conn.account_label ?? "");
                                    setConnectFor(def);
                                  }}
                                >
                                  <Plug size={12} /> Connect
                                </button>
                              )}
                            </div>
                          </Td>
                        </tr>
                      );
                    })}
                  </tbody>
                </TableWrap>
              )}
            </Card>
          )}
        </div>
      ) : null}

      <Modal
        open={Boolean(connectFor)}
        onClose={() => setConnectFor(null)}
        title={connectFor ? `Connect ${connectFor.name}` : "Connect integration"}
        footer={
          <div className="flex justify-end gap-2">
            <button type="button" className="btn-ghost" onClick={() => setConnectFor(null)}>
              Cancel
            </button>
            <button type="button" className="btn" disabled={busy === `${connectFor?.id}-connect`} onClick={() => connectFor && doAction(connectFor, "connect", accountLabel)}>
              <Plug size={14} /> {busy === `${connectFor?.id}-connect` ? "Connecting…" : "Connect"}
            </button>
          </div>
        }
      >
        {connectFor ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl font-display text-[13px] font-bold text-white" style={{ backgroundColor: connectFor.color }}>
                {connectFor.initials}
              </span>
              <div>
                <p className="text-[14px] font-semibold">{connectFor.name}</p>
                <p className="text-[11px] text-muted">
                  {connectFor.category} · {AUTH_LABEL[connectFor.auth_type]} · about {connectFor.setup_minutes} min
                </p>
              </div>
            </div>
            <p className="text-[13px] leading-relaxed text-muted">{connectFor.description}</p>
            <div>
              <label className="label" htmlFor="integration-account">
                Account / workspace label
              </label>
              <input id="integration-account" className="input" value={accountLabel} onChange={(e) => setAccountLabel(e.target.value)} placeholder={`e.g. ${connectFor.name} production`} />
              <p className="mt-1 text-[11px] text-muted">Optional — helps operators tell multiple workspaces apart. The first sync runs immediately after connecting.</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {connectFor.capabilities.map((cap) => (
                <Pill key={cap} label={cap} tone="blue" />
              ))}
            </div>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

void humanize;
