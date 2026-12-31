import { useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Cpu,
  HardDrive,
  Laptop,
  Lock,
  MonitorSmartphone,
  RefreshCw,
  RotateCcw,
  ScanLine,
  Search,
  ShieldCheck,
  ShieldOff,
  Wrench,
} from "lucide-react";
import type { Device, DeviceStats } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Modal } from "../../components/common/Modal";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { useApi } from "../../hooks/useApi";
import { api, errorMessage } from "../../services/api";
import { timeAgo } from "../../utils/format";
import { Loading, Meter, StatusPill, TableWrap, Td, Th, humanize, riskTone, useAction } from "./ui";

const STATUS_OPTIONS = ["all", "Online", "At risk", "Offline", "Isolated"];
const COMPLIANCE_OPTIONS = ["all", "Compliant", "Non-compliant", "Unknown"];

interface DeviceActionDef {
  action: string;
  label: string;
  icon: typeof Activity;
  tone: "default" | "danger";
  visible: (d: Device) => boolean;
  confirm?: string;
}

const DEVICE_ACTIONS: DeviceActionDef[] = [
  { action: "sync", label: "Sync now", icon: RefreshCw, tone: "default", visible: () => true },
  { action: "scan", label: "Run security scan", icon: ScanLine, tone: "default", visible: () => true },
  { action: "remediate", label: "Apply compliance fixes", icon: Wrench, tone: "default", visible: (d) => d.compliance_state !== "Compliant" || d.risk_score >= 50 },
  { action: "restart", label: "Restart device", icon: RotateCcw, tone: "default", visible: (d) => d.status !== "Offline" && d.status !== "Isolated", confirm: "Restart this device? Unsaved work on the device may be interrupted." },
  { action: "isolate", label: "Isolate from network", icon: ShieldOff, tone: "danger", visible: (d) => d.status !== "Isolated", confirm: "Isolate this device? It will lose network access except for the management channel." },
  { action: "release", label: "Release from isolation", icon: ShieldCheck, tone: "default", visible: (d) => d.status === "Isolated" },
];

export default function Devices() {
  const devices = useApi<Device[]>(() => api.get("/api/devices"), []);
  const stats = useApi<DeviceStats>(() => api.get("/api/devices/stats"), []);
  const { busy, run } = useAction();

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [compliance, setCompliance] = useState("all");
  const [os, setOs] = useState("all");
  const [selected, setSelected] = useState<Device | null>(null);

  const all = devices.data ?? [];
  const osOptions = useMemo(() => ["all", ...Array.from(new Set(all.map((d) => d.os)))], [all]);
  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    return all.filter((d) => {
      if (status !== "all" && d.status !== status) return false;
      if (compliance !== "all" && d.compliance_state !== compliance) return false;
      if (os !== "all" && d.os !== os) return false;
      if (term && ![d.name, d.hostname, d.owner_name ?? "", d.owner_email ?? "", d.department ?? "", d.os].some((v) => v.toLowerCase().includes(term))) return false;
      return true;
    });
  }, [all, search, status, compliance, os]);

  const s = stats.data;
  const selectedLive = selected ? all.find((d) => d.id === selected.id) ?? selected : null;

  const reloadAll = () => {
    devices.reload();
    stats.reload();
  };

  const syncAll = async () => {
    const result = await run(
      "sync-all",
      () => api.post<{ synced: number; message: string; changes: string[] }>("/api/devices/sync"),
      (res) => res.message,
    );
    if (result) reloadAll();
  };

  const doAction = async (device: Device, action: string, label: string, confirm?: string) => {
    if (confirm && !window.confirm(confirm)) return;
    const updated = await run(
      `${device.id}-${action}`,
      () => api.post<Device>(`/api/devices/${device.id}/action`, { action }),
      `${label} — ${device.name}`,
    );
    if (updated) {
      reloadAll();
      setSelected((prev) => (prev && prev.id === updated.id ? updated : prev));
    }
  };

  return (
    <div>
      <PageHeader
        title="Device Management"
        subtitle="Intune-style endpoint inventory with live health, compliance, risk scoring and one-click remote actions."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={reloadAll}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="btn" disabled={busy === "sync-all"} onClick={syncAll}>
              <RefreshCw size={15} /> {busy === "sync-all" ? "Syncing…" : "Sync from Intune"}
            </button>
          </>
        }
      />

      {stats.error ? <ErrorState error={stats.error} onRetry={stats.reload} compact /> : null}
      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard label="Total devices" value={s?.total ?? "—"} hint={`${s?.unmanaged ?? 0} unmanaged`} icon={MonitorSmartphone} tone="blue" />
        <StatCard label="Online" value={s?.online ?? "—"} hint={`${s?.offline ?? 0} offline`} icon={Activity} tone="emerald" />
        <StatCard label="At risk" value={s?.at_risk ?? "—"} hint={`${s?.isolated ?? 0} isolated`} icon={AlertTriangle} tone={(s?.at_risk ?? 0) > 0 ? "red" : "emerald"} />
        <StatCard label="Compliant" value={s?.compliant ?? "—"} hint={s ? `${Math.round((s.compliant / Math.max(1, s.total)) * 100)}% of fleet` : ""} icon={ShieldCheck} tone="indigo" />
        <StatCard label="Avg health" value={s ? `${s.avg_health}` : "—"} hint="0–100 score" icon={Cpu} tone="default" />
        <StatCard label="Avg risk" value={s ? `${s.avg_risk}` : "—"} hint="Lower is better" icon={Lock} tone={(s?.avg_risk ?? 0) >= 45 ? "amber" : "emerald"} />
      </div>

      <Card className="mb-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[220px] flex-1">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              className="input pl-9"
              placeholder="Search name, hostname, owner, department…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
            {STATUS_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o === "all" ? "All statuses" : o}
              </option>
            ))}
          </select>
          <select className="input w-auto" value={compliance} onChange={(e) => setCompliance(e.target.value)} aria-label="Filter by compliance">
            {COMPLIANCE_OPTIONS.map((o) => (
              <option key={o} value={o}>
                {o === "all" ? "All compliance" : o}
              </option>
            ))}
          </select>
          <select className="input w-auto" value={os} onChange={(e) => setOs(e.target.value)} aria-label="Filter by OS">
            {osOptions.map((o) => (
              <option key={o} value={o}>
                {o === "all" ? "All operating systems" : o}
              </option>
            ))}
          </select>
        </div>
      </Card>

      {devices.loading && !devices.data ? <Loading label="Loading device inventory…" /> : null}
      {devices.error ? <ErrorState error={devices.error} onRetry={devices.reload} /> : null}

      {devices.data ? (
        <Card className="p-0">
          {filtered.length === 0 ? (
            <EmptyState title="No devices match these filters" hint="Try clearing the search or choosing a different status." icon={Laptop} />
          ) : (
            <TableWrap>
              <thead>
                <tr className="border-b border-line/70">
                  <Th>Device</Th>
                  <Th>Owner</Th>
                  <Th>Status</Th>
                  <Th>Compliance</Th>
                  <Th>Health</Th>
                  <Th>Risk</Th>
                  <Th>Resources</Th>
                  <Th>Last check-in</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line/50">
                {filtered.map((d) => (
                  <tr key={d.id} className="cursor-pointer transition-colors hover:bg-bg/50" onClick={() => setSelected(d)}>
                    <Td>
                      <p className="font-medium">{d.name}</p>
                      <p className="text-[11px] text-muted">
                        {d.hostname} · {d.os} {d.os_version}
                      </p>
                    </Td>
                    <Td>
                      <p>{d.owner_name ?? "Unassigned"}</p>
                      <p className="text-[11px] text-muted">{d.department ?? "—"}</p>
                    </Td>
                    <Td>
                      <StatusPill label={d.status} tone={d.status === "Online" ? "emerald" : d.status === "At risk" ? "red" : d.status === "Isolated" ? "indigo" : "gray"} />
                    </Td>
                    <Td>
                      <StatusPill label={d.compliance_state} tone={d.compliance_state === "Compliant" ? "emerald" : d.compliance_state === "Non-compliant" ? "red" : "gray"} />
                    </Td>
                    <Td>
                      <div className="w-20">
                        <div className="mb-1 flex justify-between text-[11px]">
                          <span className="font-semibold">{d.health_score}</span>
                        </div>
                        <Meter value={d.health_score} />
                      </div>
                    </Td>
                    <Td>
                      <Pill label={String(d.risk_score)} tone={d.risk_score >= 60 ? "red" : d.risk_score >= 35 ? "amber" : "emerald"} />
                    </Td>
                    <Td>
                      <div className="space-y-1 text-[11px] text-muted">
                        <div className="flex items-center gap-1.5">
                          <Cpu size={11} /> {d.cpu_percent}%
                        </div>
                        <div className="flex items-center gap-1.5">
                          <HardDrive size={11} /> {d.memory_percent}% / {d.disk_percent}%
                        </div>
                      </div>
                    </Td>
                    <Td>
                      <span className="text-[12px] text-muted">{timeAgo(d.last_check_in)}</span>
                    </Td>
                  </tr>
                ))}
              </tbody>
            </TableWrap>
          )}
          <div className="border-t border-line/60 px-4 py-2.5 text-[11px] text-muted">
            Showing {filtered.length} of {all.length} devices · click a row for controls and security posture
          </div>
        </Card>
      ) : null}

      <Modal
        open={Boolean(selectedLive)}
        onClose={() => setSelected(null)}
        title={selectedLive ? selectedLive.name : "Device"}
        width="max-w-2xl"
        footer={
          selectedLive ? (
            <div className="flex flex-wrap justify-end gap-2">
              {DEVICE_ACTIONS.filter((a) => a.visible(selectedLive)).map((a) => {
                const Icon = a.icon;
                return (
                  <button
                    key={a.action}
                    type="button"
                    className={a.tone === "danger" ? "btn bg-red-500/90 text-white hover:bg-red-500" : "btn-ghost"}
                    disabled={busy === `${selectedLive.id}-${a.action}`}
                    onClick={() => doAction(selectedLive, a.action, a.label, a.confirm)}
                  >
                    <Icon size={14} /> {busy === `${selectedLive.id}-${a.action}` ? "Working…" : a.label}
                  </button>
                );
              })}
            </div>
          ) : null
        }
      >
        {selectedLive ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill label={selectedLive.status} tone={selectedLive.status === "Online" ? "emerald" : selectedLive.status === "At risk" ? "red" : selectedLive.status === "Isolated" ? "indigo" : "gray"} />
              <StatusPill label={selectedLive.compliance_state} tone={selectedLive.compliance_state === "Compliant" ? "emerald" : selectedLive.compliance_state === "Non-compliant" ? "red" : "gray"} />
              <Pill label={selectedLive.device_type} tone="blue" />
              <Pill label={`Source: ${humanize(selectedLive.source)}`} tone="gray" />
              {selectedLive.tenant_name ? <Pill label={selectedLive.tenant_name} tone="indigo" /> : null}
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line/70 bg-bg/40 p-3">
                <p className="caps">Health score</p>
                <p className="mt-1 text-xl font-bold">{selectedLive.health_score}</p>
                <Meter value={selectedLive.health_score} className="mt-2" />
              </div>
              <div className="rounded-xl border border-line/70 bg-bg/40 p-3">
                <p className="caps">Risk score</p>
                <p className="mt-1 text-xl font-bold">{selectedLive.risk_score}</p>
                <Meter value={selectedLive.risk_score} className="mt-2" />
              </div>
              <div className="rounded-xl border border-line/70 bg-bg/40 p-3">
                <p className="caps">Predicted failure risk</p>
                <p className="mt-1 text-xl font-bold">{selectedLive.predicted_failure_risk}%</p>
                <Meter value={selectedLive.predicted_failure_risk} className="mt-2" />
              </div>
            </div>

            <div className="grid gap-x-6 gap-y-2 text-[13px] sm:grid-cols-2">
              <InfoRow label="Hostname" value={selectedLive.hostname} />
              <InfoRow label="Operating system" value={`${selectedLive.os} ${selectedLive.os_version}`} />
              <InfoRow label="Owner" value={selectedLive.owner_name ?? "Unassigned"} />
              <InfoRow label="Owner email" value={selectedLive.owner_email ?? "—"} />
              <InfoRow label="Department" value={selectedLive.department ?? "—"} />
              <InfoRow label="Management" value={selectedLive.management_state} />
              <InfoRow label="Last check-in" value={timeAgo(selectedLive.last_check_in)} />
              <InfoRow label="Last sync" value={selectedLive.last_sync_at ? timeAgo(selectedLive.last_sync_at) : "Never"} />
            </div>

            <div>
              <p className="caps mb-2">Security posture</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <PostureCell label="Encryption" ok={selectedLive.encryption_enabled} />
                <PostureCell label="Firewall" ok={selectedLive.firewall_enabled} />
                <PostureCell label="Antivirus" ok={selectedLive.antivirus_enabled} />
                <PostureCell label="Patch compliance" ok={selectedLive.patch_compliance_percent >= 90} detail={`${selectedLive.patch_compliance_percent}%`} />
              </div>
            </div>

            <div>
              <p className="caps mb-2">Live resources</p>
              <div className="grid grid-cols-3 gap-3">
                <ResourceMeter label="CPU" value={selectedLive.cpu_percent} />
                <ResourceMeter label="Memory" value={selectedLive.memory_percent} />
                <ResourceMeter label="Disk" value={selectedLive.disk_percent} />
              </div>
            </div>
            <p className="text-[11px] text-muted">Updated {timeAgo(selectedLive.updated_at)} · last action failures are surfaced as toasts.</p>
          </div>
        ) : null}
      </Modal>
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line/50 py-1.5">
      <span className="text-xs text-muted">{label}</span>
      <span className="text-right font-medium">{value}</span>
    </div>
  );
}

function PostureCell({ label, ok, detail }: { label: string; ok: boolean; detail?: string }) {
  return (
    <div className={`rounded-xl border p-2.5 text-center ${ok ? "border-emerald-500/40 bg-emerald-500/5" : "border-red-500/40 bg-red-500/5"}`}>
      <p className="text-[11px] font-medium text-muted">{label}</p>
      <p className={`mt-0.5 text-[13px] font-semibold ${ok ? "text-emerald-500" : "text-red-500"}`}>{detail ?? (ok ? "Enabled" : "Disabled")}</p>
    </div>
  );
}

function ResourceMeter({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line/70 bg-bg/40 p-2.5">
      <div className="flex items-baseline justify-between text-[11px]">
        <span className="text-muted">{label}</span>
        <span className="font-semibold">{value}%</span>
      </div>
      <Meter value={value} className="mt-1.5" />
    </div>
  );
}

void errorMessage;
void riskTone;
