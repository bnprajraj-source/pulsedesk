import { useMemo, useState } from "react";
import {
  AlertTriangle,
  BadgeCheck,
  CalendarClock,
  CheckCircle2,
  CircleSlash,
  DownloadCloud,
  History,
  Layers,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Timer,
} from "lucide-react";
import type { PatchDeployment, PatchItem, PatchingOverview } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Modal } from "../../components/common/Modal";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { TrendLine, CHART_COLORS } from "../../components/charts/Charts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { formatDateTime, timeAgo } from "../../utils/format";
import { Loading, Meter, ScoreRing, StatusPill, TableWrap, Td, Th, humanize, riskTone, useAction } from "./ui";

const RINGS: PatchDeployment["ring"][] = ["Canary", "Pilot", "Broad"];
const OS_OPTIONS: PatchItem["os"][] = ["Windows", "macOS", "Linux", "Application"];

export default function Patching() {
  const overview = useApi<PatchingOverview>(() => api.get("/api/patching/overview"), []);
  const { busy, run } = useAction();
  const [patchModalOpen, setPatchModalOpen] = useState(false);
  const [deployModalOpen, setDeployModalOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const data = overview.data;
  const patches = data?.patches ?? [];
  const deployments = data?.deployments ?? [];

  const filteredPatches = useMemo(() => (statusFilter === "all" ? patches : patches.filter((p) => p.status === statusFilter)), [patches, statusFilter]);
  const approvedPatches = useMemo(() => patches.filter((p) => p.status === "Approved"), [patches]);

  const approve = async (patch: PatchItem) => {
    const ok = await run(`pat-${patch.id}`, () => api.post<PatchItem>(`/api/patching/patches/${patch.id}/approve`), `"${patch.title}" approved for deployment`);
    if (ok) overview.reload();
  };

  const startDeployment = async (dep: PatchDeployment) => {
    if (!window.confirm(`Start deployment "${dep.name}" on ${dep.total_devices} ${dep.ring.toLowerCase()} devices?`)) return;
    const result = await run(`dep-${dep.id}-start`, () => api.post<PatchDeployment>(`/api/patching/deployments/${dep.id}/start`), (res) => `${res.name} finished — ${res.success_count} succeeded, ${res.failure_count} failed`);
    if (result) overview.reload();
  };

  const rollbackDeployment = async (dep: PatchDeployment) => {
    if (!window.confirm(`Roll back deployment "${dep.name}"? Patches will return to Approved for a new deployment.`)) return;
    const ok = await run(`dep-${dep.id}-rb`, () => api.post<PatchDeployment>(`/api/patching/deployments/${dep.id}/rollback`), `"${dep.name}" rolled back`);
    if (ok) overview.reload();
  };

  const toggleSelected = (id: string) => setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  const openDeployModal = (prefill?: string) => {
    setSelectedIds(prefill ? [prefill] : []);
    setDeployModalOpen(true);
  };

  const s = data?.stats;

  return (
    <div>
      <PageHeader
        title="Patch Management"
        subtitle="Unified OS and third-party application patching with approval gates, canary → pilot → broad rings and rollback-aware deployments."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={overview.reload}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="btn-ghost" onClick={() => setPatchModalOpen(true)}>
              <Plus size={15} /> Add patch
            </button>
            <button type="button" className="btn" onClick={() => openDeployModal()} disabled={approvedPatches.length === 0} title={approvedPatches.length === 0 ? "Approve at least one patch first" : undefined}>
              <DownloadCloud size={15} /> New deployment
            </button>
          </>
        }
      />

      {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}
      {overview.loading && !data ? <Loading label="Loading patch posture…" /> : null}

      {data && s ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Patch compliance" value={`${s.compliance_percent}%`} hint={`${s.devices_patched}/${s.devices_total} devices`} icon={ShieldCheck} tone={s.compliance_percent >= 90 ? "emerald" : s.compliance_percent >= 75 ? "amber" : "red"} />
            <StatCard label="Pending approval" value={s.pending} hint={`${s.total_patches} tracked patches`} icon={CalendarClock} tone={s.pending > 0 ? "amber" : "emerald"} />
            <StatCard label="Deployed" value={s.deployed} hint="Fully patched" icon={CheckCircle2} tone="emerald" />
            <StatCard label="Failed" value={s.failed} hint="Needs investigation" icon={AlertTriangle} tone={s.failed > 0 ? "red" : "emerald"} />
            <StatCard label="Avg cycle time" value={`${s.avg_cycle_hours}h`} hint="Release → fully deployed" icon={Timer} tone="blue" />
            <StatCard label="Apps supported" value={s.apps_supported} hint="Third-party catalog" icon={Layers} tone="indigo" />
          </div>

          <div className="grid gap-4 xl:grid-cols-[2fr_3fr]">
            <Card className="flex flex-col items-center justify-center gap-4 py-6">
              <ScoreRing value={s.compliance_percent} size={156} stroke={12} sublabel="Patch compliance" />
              <p className="max-w-sm text-center text-xs leading-relaxed text-muted">
                {s.devices_total - s.devices_patched} of {s.devices_total} managed devices still need at least one approved patch. Target is 95%.
              </p>
            </Card>
            <div className="grid gap-4">
              <Card>
                <SectionTitle action={<span className="text-[11px] text-muted">Last 14 days</span>}>Compliance trend</SectionTitle>
                <TrendLine data={data.trend} xKey="bucket" height={190} area series={[{ key: "compliant_percent", name: "Patched %", color: CHART_COLORS[0] }]} />
              </Card>
              <Card>
                <SectionTitle>Operating system coverage</SectionTitle>
                <div className="grid gap-3 sm:grid-cols-2">
                  {data.os_coverage.map((os) => (
                    <div key={os.os} className="rounded-xl border border-line/70 bg-bg/40 p-3">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-[13px] font-semibold">{os.os}</p>
                        <p className="text-[12px] font-semibold">{os.compliance_percent}% patched</p>
                      </div>
                      <Meter value={os.compliance_percent} className="mt-1.5" />
                      <p className="mt-1.5 text-[11px] text-muted">
                        {os.devices} devices · {os.third_party_apps} third-party apps covered
                      </p>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>

          <div>
            <SectionTitle action={<span className="text-[11px] text-muted">{deployments.length} deployments</span>}>Deployments &amp; rings</SectionTitle>
            {deployments.length === 0 ? (
              <Card>
                <EmptyState title="No deployments yet" hint="Approve a patch then schedule a canary ring to get started." icon={Layers} action={<button type="button" className="btn" onClick={() => openDeployModal()}>New deployment</button>} />
              </Card>
            ) : (
              <div className="grid gap-3 lg:grid-cols-2">
                {deployments.map((dep) => {
                  const canStart = dep.status === "Scheduled";
                  const canRollback = dep.status === "Completed" || dep.status === "In progress";
                  return (
                    <Card key={dep.id} className="flex flex-col gap-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[14px] font-semibold">{dep.name}</p>
                          <p className="mt-0.5 text-[11px] text-muted">
                            {dep.ring} ring · created by {dep.created_by ?? "system"} · {timeAgo(dep.created_at)}
                          </p>
                        </div>
                        <StatusPill label={dep.status} tone={dep.status === "Completed" ? "emerald" : dep.status === "Failed" || dep.status === "Rolled back" ? "red" : dep.status === "In progress" ? "blue" : "amber"} />
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(dep.patch_titles ?? dep.patch_ids).map((title, i) => (
                          <Pill key={`${dep.id}-${i}`} label={title} tone="gray" />
                        ))}
                      </div>
                      <div className="grid grid-cols-3 gap-2 text-center">
                        <div className="rounded-lg border border-line/70 bg-bg/40 p-2">
                          <p className="text-base font-bold">{dep.total_devices}</p>
                          <p className="text-[10px] uppercase tracking-wide text-muted">Devices</p>
                        </div>
                        <div className="rounded-lg border border-line/70 bg-bg/40 p-2">
                          <p className="text-base font-bold text-emerald-500">{dep.success_count}</p>
                          <p className="text-[10px] uppercase tracking-wide text-muted">Success</p>
                        </div>
                        <div className="rounded-lg border border-line/70 bg-bg/40 p-2">
                          <p className={`text-base font-bold ${dep.failure_count > 0 ? "text-red-500" : ""}`}>{dep.failure_count}</p>
                          <p className="text-[10px] uppercase tracking-wide text-muted">Failed</p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px] text-muted">
                        <span>
                          Scheduled {formatDateTime(dep.scheduled_at)} · {dep.rollback_on_failure ? "auto-rollback on" : "auto-rollback off"}
                        </span>
                        <div className="flex gap-1.5">
                          {canStart ? (
                            <button type="button" className="btn-soft px-2.5 py-1 text-[11px]" disabled={busy === `dep-${dep.id}-start`} onClick={() => startDeployment(dep)}>
                              <Play size={12} /> {busy === `dep-${dep.id}-start` ? "Running…" : "Start now"}
                            </button>
                          ) : null}
                          {canRollback ? (
                            <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" disabled={busy === `dep-${dep.id}-rb`} onClick={() => rollbackDeployment(dep)}>
                              <RotateCcw size={12} /> Roll back
                            </button>
                          ) : null}
                          {dep.completed_at ? (
                            <span className="inline-flex items-center gap-1">
                              <History size={11} /> completed {timeAgo(dep.completed_at)}
                            </span>
                          ) : null}
                        </div>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          <Card className="p-0">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line/60 p-4">
              <SectionTitle className="mb-0">Patch catalog</SectionTitle>
              <div className="flex items-center gap-2">
                <select className="input w-auto py-1.5 text-[12px]" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter patches by status">
                  <option value="all">All statuses</option>
                  {["Pending", "Approved", "Deployed", "Failed", "Rolled back"].map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            {filteredPatches.length === 0 ? (
              <EmptyState title="No patches in this view" hint="Add a patch or adjust the status filter." icon={ShieldCheck} />
            ) : (
              <TableWrap>
                <thead>
                  <tr className="border-b border-line/70">
                    <Th>Patch</Th>
                    <Th>OS</Th>
                    <Th>Severity</Th>
                    <Th>Status</Th>
                    <Th>Coverage</Th>
                    <Th>Released</Th>
                    <Th>Actions</Th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line/50">
                  {filteredPatches.map((p) => (
                    <tr key={p.id}>
                      <Td className="max-w-[300px]">
                        <p className="font-medium">{p.title}</p>
                        <p className="text-[11px] text-muted">
                          {p.vendor}
                          {p.kb_id ? ` · ${p.kb_id}` : ""}
                          {p.cve_id ? ` · ${p.cve_id}` : ""} · {p.size_mb} MB{p.requires_reboot ? " · reboot" : ""}
                        </p>
                      </Td>
                      <Td>
                        <Pill label={p.os} tone="blue" />
                      </Td>
                      <Td>
                        <div className="flex items-center gap-1.5">
                          <Pill label={p.severity} tone={riskTone(p.severity)} />
                          <span className="text-[11px] text-muted">CVSS {p.cvss}</span>
                        </div>
                      </Td>
                      <Td>
                        <StatusPill label={p.status} tone={p.status === "Deployed" ? "emerald" : p.status === "Approved" ? "blue" : p.status === "Pending" ? "amber" : "red"} />
                      </Td>
                      <Td>
                        <div className="w-28">
                          <div className="mb-1 flex justify-between text-[11px] text-muted">
                            <span>
                              {p.patched_devices}/{p.affected_devices}
                            </span>
                            <span>{Math.round((p.patched_devices / Math.max(1, p.affected_devices)) * 100)}%</span>
                          </div>
                          <Meter value={(p.patched_devices / Math.max(1, p.affected_devices)) * 100} />
                        </div>
                      </Td>
                      <Td>
                        <span className="text-[12px] text-muted">{timeAgo(p.release_date)}</span>
                      </Td>
                      <Td>
                        <div className="flex flex-wrap gap-1.5">
                          {p.status === "Pending" ? (
                            <button type="button" className="btn-soft px-2.5 py-1 text-[11px]" disabled={busy === `pat-${p.id}`} onClick={() => approve(p)}>
                              <BadgeCheck size={13} /> {busy === `pat-${p.id}` ? "Approving…" : "Approve"}
                            </button>
                          ) : null}
                          {p.status === "Approved" ? (
                            <button type="button" className="btn-ghost px-2.5 py-1 text-[11px]" onClick={() => openDeployModal(p.id)}>
                              <DownloadCloud size={13} /> Deploy
                            </button>
                          ) : null}
                          {p.status === "Pending" || p.status === "Approved" ? null : (
                            <span className="inline-flex items-center gap-1 text-[11px] text-muted">
                              {p.status === "Failed" ? <CircleSlash size={12} /> : <CheckCircle2 size={12} />}
                              {humanize(p.status)}
                            </span>
                          )}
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

      <AddPatchModal open={patchModalOpen} onClose={() => setPatchModalOpen(false)} onSaved={overview.reload} />
      <DeployModal open={deployModalOpen} onClose={() => setDeployModalOpen(false)} approvedPatches={approvedPatches} selectedIds={selectedIds} onToggle={toggleSelected} onSaved={overview.reload} />
    </div>
  );
}

function AddPatchModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const { busy, run } = useAction();
  const [title, setTitle] = useState("");
  const [vendor, setVendor] = useState("");
  const [os, setOs] = useState<PatchItem["os"]>("Application");
  const [kbId, setKbId] = useState("");
  const [cveId, setCveId] = useState("");
  const [cvss, setCvss] = useState(7.5);
  const [sizeMb, setSizeMb] = useState(80);
  const [requiresReboot, setRequiresReboot] = useState(false);

  const submit = async () => {
    const result = await run(
      "add-patch",
      () =>
        api.post<PatchItem>("/api/patching/patches", {
          title,
          vendor,
          os,
          kb_id: kbId || undefined,
          cve_id: cveId || undefined,
          cvss,
          size_mb: sizeMb,
          requires_reboot: requiresReboot,
        }),
      "Patch added to the catalog",
    );
    if (result) {
      setTitle("");
      setVendor("");
      setKbId("");
      setCveId("");
      onSaved();
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add patch"
      width="max-w-xl"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy === "add-patch" || title.trim().length < 4} onClick={submit}>
            {busy === "add-patch" ? "Adding…" : "Add patch"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="patch-title">
            Patch title
          </label>
          <input id="patch-title" className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Google Chrome 142.0.6 security update" />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="patch-vendor">
              Vendor
            </label>
            <input id="patch-vendor" className="input" value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="e.g. Google" />
          </div>
          <div>
            <label className="label" htmlFor="patch-os">
              Platform
            </label>
            <select id="patch-os" className="input" value={os} onChange={(e) => setOs(e.target.value as PatchItem["os"])}>
              {OS_OPTIONS.map((o) => (
                <option key={o} value={o}>
                  {o}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="patch-kb">
              KB / advisory ID
            </label>
            <input id="patch-kb" className="input" value={kbId} onChange={(e) => setKbId(e.target.value)} placeholder="Optional" />
          </div>
          <div>
            <label className="label" htmlFor="patch-cve">
              CVE
            </label>
            <input id="patch-cve" className="input" value={cveId} onChange={(e) => setCveId(e.target.value)} placeholder="Optional" />
          </div>
          <div>
            <label className="label" htmlFor="patch-cvss">
              CVSS score (0–10)
            </label>
            <input id="patch-cvss" type="number" min={0} max={10} step={0.1} className="input" value={cvss} onChange={(e) => setCvss(Number(e.target.value))} />
          </div>
          <div>
            <label className="label" htmlFor="patch-size">
              Size (MB)
            </label>
            <input id="patch-size" type="number" min={1} className="input" value={sizeMb} onChange={(e) => setSizeMb(Number(e.target.value))} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={requiresReboot} onChange={(e) => setRequiresReboot(e.target.checked)} /> Requires reboot after installation
        </label>
        <p className="text-[11px] text-muted">New patches start as Pending. Approve them before scheduling a deployment ring.</p>
      </div>
    </Modal>
  );
}

function DeployModal({
  open,
  onClose,
  approvedPatches,
  selectedIds,
  onToggle,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  approvedPatches: PatchItem[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onSaved: () => void;
}) {
  const { busy, run } = useAction();
  const [name, setName] = useState("");
  const [ring, setRing] = useState<PatchDeployment["ring"]>("Canary");
  const [autoRollback, setAutoRollback] = useState(true);

  const submit = async () => {
    const result = await run(
      "create-deployment",
      () =>
        api.post<PatchDeployment>("/api/patching/deployments", {
          name,
          ring,
          patch_ids: selectedIds,
          rollback_on_failure: autoRollback,
        }),
      (res) => `Deployment "${res.name}" scheduled for the ${res.ring} ring (${res.total_devices} devices)`,
    );
    if (result) {
      setName("");
      setRing("Canary");
      onSaved();
      onClose();
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="New patch deployment"
      width="max-w-xl"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy === "create-deployment" || selectedIds.length === 0} onClick={submit}>
            {busy === "create-deployment" ? "Scheduling…" : "Schedule deployment"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="dep-name">
            Deployment name
          </label>
          <input id="dep-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Leave blank to auto-name from the first patch and ring" />
        </div>
        <div>
          <label className="label" htmlFor="dep-ring">
            Ring
          </label>
          <select id="dep-ring" className="input" value={ring} onChange={(e) => setRing(e.target.value as PatchDeployment["ring"])}>
            <option value="Canary">Canary — 2 test devices</option>
            <option value="Pilot">Pilot — 5 devices</option>
            <option value="Broad">Broad — all non-isolated devices</option>
          </select>
        </div>
        <div>
          <p className="label">Approved patches</p>
          {approvedPatches.length === 0 ? (
            <p className="rounded-xl border border-line/70 bg-bg/40 p-3 text-xs text-muted">No approved patches available. Approve a pending patch first.</p>
          ) : (
            <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border border-line/70 bg-bg/40 p-2">
              {approvedPatches.map((p) => (
                <label key={p.id} className="flex cursor-pointer items-start gap-2 rounded-lg p-2 hover:bg-surface2/60">
                  <input type="checkbox" className="mt-0.5" checked={selectedIds.includes(p.id)} onChange={() => onToggle(p.id)} />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[13px] font-medium">{p.title}</span>
                    <span className="block text-[11px] text-muted">
                      {p.os} · {p.vendor} · CVSS {p.cvss} · {p.affected_devices} devices
                    </span>
                  </span>
                  <Pill label={p.severity} tone={riskTone(p.severity)} />
                </label>
              ))}
            </div>
          )}
        </div>
        <label className="flex items-center gap-2 text-[13px]">
          <input type="checkbox" checked={autoRollback} onChange={(e) => setAutoRollback(e.target.checked)} /> Automatically roll back if any device fails
        </label>
        <p className="text-[11px] text-muted">Deployments are scheduled immediately. Use “Start now” on the deployment card to run them.</p>
      </div>
    </Modal>
  );
}
