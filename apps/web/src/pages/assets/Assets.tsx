import { useState } from "react";
import { Boxes, Plus, Search, Pencil, Trash2, ShieldAlert, Wrench, Wallet } from "lucide-react";
import type { Asset, Paginated } from "@pulsedesk/shared/types";
import { ASSET_STATUSES, ASSET_TYPES } from "@pulsedesk/shared/constants";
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
import { StatCard } from "../../components/common/StatCard";
import { formatDate } from "../../utils/format";

interface AssetStats {
  total: number;
  by_status: Record<string, number>;
  by_type: Record<string, number>;
  total_cost: number;
  warranty_expiring_soon: number;
}

interface Assignee {
  id: string;
  full_name: string;
  email: string;
  role: string;
}

interface AssetForm {
  asset_tag: string;
  name: string;
  type: string;
  status: string;
  manufacturer: string;
  model: string;
  serial_number: string;
  location: string;
  assigned_to: string;
  purchase_date: string;
  warranty_expiry: string;
  cost: string;
  notes: string;
}

const EMPTY_FORM: AssetForm = {
  asset_tag: "",
  name: "",
  type: "Laptop",
  status: "In Stock",
  manufacturer: "",
  model: "",
  serial_number: "",
  location: "",
  assigned_to: "",
  purchase_date: "",
  warranty_expiry: "",
  cost: "",
  notes: "",
};

const STATUS_TONES: Record<string, PillTone> = {
  "In Stock": "emerald",
  "In Use": "blue",
  "Under Repair": "amber",
  Retired: "gray",
  Lost: "red",
};

function toForm(asset: Asset): AssetForm {
  return {
    asset_tag: asset.asset_tag,
    name: asset.name,
    type: asset.type,
    status: asset.status,
    manufacturer: asset.manufacturer ?? "",
    model: asset.model ?? "",
    serial_number: asset.serial_number ?? "",
    location: asset.location ?? "",
    assigned_to: asset.assigned_to ?? "",
    purchase_date: asset.purchase_date ?? "",
    warranty_expiry: asset.warranty_expiry ?? "",
    cost: asset.cost === null || asset.cost === undefined ? "" : String(asset.cost),
    notes: asset.notes ?? "",
  };
}

function nullable(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

export default function Assets() {
  const { role } = useAuth();
  const toast = useToast();
  const canEdit = role === "ADMIN" || role === "ENGINEER";
  const canDelete = role === "ADMIN";

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Asset | null>(null);
  const [form, setForm] = useState<AssetForm>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const state = useApi<Paginated<Asset>>(
    () =>
      api.get<Paginated<Asset>>("/api/assets", {
        search: search.trim() || undefined,
        type: typeFilter || undefined,
        status: statusFilter || undefined,
        page,
        size: 10,
      }),
    [search, typeFilter, statusFilter, page],
  );
  const statsState = useApi<AssetStats>(() => api.get<AssetStats>("/api/assets/stats"), []);
  const assigneesState = useApi<Assignee[]>(
    () => (canEdit && modalOpen ? api.get<Assignee[]>("/api/assets/assignees") : Promise.resolve([])),
    [canEdit, modalOpen],
  );

  const assets = state.data?.items ?? [];
  const total = state.data?.total ?? 0;
  const stats = statsState.data;

  const openModal = (asset: Asset | null) => {
    setEditing(asset);
    setForm(asset ? toForm(asset) : EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const reloadAll = () => {
    state.reload();
    statsState.reload();
  };

  const save = async () => {
    if (form.asset_tag.trim().length < 2) {
      setFormError("Asset tag must be at least 2 characters.");
      return;
    }
    if (form.name.trim().length < 2) {
      setFormError("Name must be at least 2 characters.");
      return;
    }
    if (form.cost.trim() !== "" && (Number.isNaN(Number(form.cost)) || Number(form.cost) < 0)) {
      setFormError("Cost must be a positive number.");
      return;
    }
    setSaving(true);
    setFormError(null);
    const payload = {
      asset_tag: form.asset_tag.trim(),
      name: form.name.trim(),
      type: form.type,
      status: form.status,
      manufacturer: nullable(form.manufacturer),
      model: nullable(form.model),
      serial_number: nullable(form.serial_number),
      location: nullable(form.location),
      assigned_to: form.assigned_to || null,
      purchase_date: form.purchase_date || null,
      warranty_expiry: form.warranty_expiry || null,
      cost: form.cost.trim() === "" ? null : Number(form.cost),
      notes: nullable(form.notes),
    };
    try {
      if (editing) {
        await api.patch(`/api/assets/${editing.id}`, payload);
        toast.success("Asset updated");
      } else {
        await api.post("/api/assets", payload);
        toast.success("Asset added to inventory");
      }
      setModalOpen(false);
      reloadAll();
    } catch (error) {
      setFormError(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (asset: Asset) => {
    if (!window.confirm(`Delete asset "${asset.name}" (${asset.asset_tag})?`)) return;
    try {
      await api.del(`/api/assets/${asset.id}`);
      toast.success("Asset deleted");
      reloadAll();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  const resetPage = (fn: () => void) => {
    fn();
    setPage(1);
  };

  const activeFilter = search !== "" || typeFilter !== "" || statusFilter !== "";

  return (
    <div>
      <PageHeader
        title="Asset inventory"
        subtitle="Track hardware, software licences, ownership and warranty expiry."
        actions={
          canEdit ? (
            <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => openModal(null)}>
              <Plus size={15} /> Add asset
            </button>
          ) : null
        }
      />

      <div className="mb-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Total assets" value={stats?.total ?? "—"} icon={Boxes} tone="blue" />
        <StatCard label="In use" value={stats?.by_status["In Use"] ?? 0} icon={Boxes} tone="emerald" />
        <StatCard label="Under repair" value={stats?.by_status["Under Repair"] ?? 0} icon={Wrench} tone="amber" />
        <StatCard
          label="Warranty expiring ≤ 30d"
          value={stats?.warranty_expiring_soon ?? 0}
          hint={stats ? `Inventory value ${stats.total_cost.toLocaleString()}` : undefined}
          icon={ShieldAlert}
          tone={stats && stats.warranty_expiring_soon > 0 ? "red" : "default"}
        />
      </div>

      <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
        <div className="min-w-[220px] flex-1">
          <label className="label" htmlFor="asset-search">
            Search
          </label>
          <div className="relative">
            <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
            <input
              id="asset-search"
              className="input pl-9"
              placeholder="Tag, name, serial, model, location…"
              value={search}
              onChange={(e) => resetPage(() => setSearch(e.target.value))}
            />
          </div>
        </div>
        <div>
          <label className="label" htmlFor="asset-type-filter">
            Type
          </label>
          <select
            id="asset-type-filter"
            className="input min-w-[150px]"
            value={typeFilter}
            onChange={(e) => resetPage(() => setTypeFilter(e.target.value))}
          >
            <option value="">All types</option>
            {ASSET_TYPES.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className="label" htmlFor="asset-status-filter">
            Status
          </label>
          <select
            id="asset-status-filter"
            className="input min-w-[150px]"
            value={statusFilter}
            onChange={(e) => resetPage(() => setStatusFilter(e.target.value))}
          >
            <option value="">All statuses</option>
            {ASSET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s}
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
              setTypeFilter("");
              setStatusFilter("");
            })
          }
        >
          Clear
        </button>
      </div>

      {state.loading ? (
        <div className="card space-y-3 p-4">
          {Array.from({ length: 5 }, (_, i) => (
            <Skeleton key={i} className="h-9 w-full" />
          ))}
        </div>
      ) : state.error ? (
        <ErrorState error={state.error} onRetry={state.reload} title="Couldn't load assets" />
      ) : assets.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title="No assets found"
          hint={activeFilter ? "No assets match the current filters." : "Register laptops, servers, licences and more to start tracking them."}
          action={
            canEdit && !activeFilter ? (
              <button type="button" className="btn inline-flex items-center gap-1.5" onClick={() => openModal(null)}>
                <Plus size={15} /> Add asset
              </button>
            ) : undefined
          }
        />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[13px]">
            <thead>
              <tr className="border-b border-line text-[11px] uppercase tracking-wide text-muted">
                <th className="px-4 py-3 font-semibold">Asset</th>
                <th className="px-4 py-3 font-semibold">Type</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Assigned to</th>
                <th className="px-4 py-3 font-semibold">Location</th>
                <th className="px-4 py-3 font-semibold">Warranty</th>
                {canEdit ? <th className="px-4 py-3 text-right font-semibold">Actions</th> : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {assets.map((asset) => {
                const warrantySoon =
                  asset.warranty_expiry !== null &&
                  asset.status !== "Retired" &&
                  asset.status !== "Lost" &&
                  new Date(`${asset.warranty_expiry}T00:00:00Z`).getTime() >= Date.now() &&
                  new Date(`${asset.warranty_expiry}T00:00:00Z`).getTime() <= Date.now() + 30 * 86_400_000;
                return (
                  <tr key={asset.id} className="transition-colors hover:bg-bg/60">
                    <td className="px-4 py-3">
                      <p className="font-medium text-ink">{asset.name}</p>
                      <p className="text-[11px] text-muted">
                        {asset.asset_tag}
                        {asset.serial_number ? ` · S/N ${asset.serial_number}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-muted">{asset.type}</td>
                    <td className="px-4 py-3">
                      <Pill label={asset.status} tone={STATUS_TONES[asset.status] ?? "gray"} />
                    </td>
                    <td className="px-4 py-3 text-muted">{asset.assignee?.full_name ?? "—"}</td>
                    <td className="px-4 py-3 text-muted">{asset.location ?? "—"}</td>
                    <td className="px-4 py-3">
                      <span className={warrantySoon ? "font-medium text-amber-500" : "text-muted"}>
                        {formatDate(asset.warranty_expiry)}
                      </span>
                    </td>
                    {canEdit ? (
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          <button
                            type="button"
                            className="rounded-md p-1.5 text-muted transition-colors hover:bg-bg hover:text-ink"
                            onClick={() => openModal(asset)}
                            aria-label={`Edit ${asset.name}`}
                          >
                            <Pencil size={14} />
                          </button>
                          {canDelete ? (
                            <button
                              type="button"
                              className="rounded-md p-1.5 text-muted transition-colors hover:bg-bg hover:text-red-500"
                              onClick={() => void remove(asset)}
                              aria-label={`Delete ${asset.name}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          ) : null}
                        </div>
                      </td>
                    ) : null}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 ? <Pagination page={page} size={10} total={total} onPage={setPage} /> : null}

      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit asset" : "Add asset"}
        width="max-w-2xl"
        footer={
          <>
            <button type="button" className="btn-ghost" onClick={() => setModalOpen(false)}>
              Cancel
            </button>
            <button type="button" className="btn" disabled={saving} onClick={() => void save()}>
              {saving ? "Saving…" : editing ? "Save changes" : "Add asset"}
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
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="label" htmlFor="asset-tag">
                Asset tag *
              </label>
              <input
                id="asset-tag"
                className="input"
                placeholder="AST-0042"
                value={form.asset_tag}
                onChange={(e) => setForm({ ...form, asset_tag: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="asset-name">
                Name *
              </label>
              <input
                id="asset-name"
                className="input"
                placeholder="Dell Latitude 5540"
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="asset-form-type">
                Type
              </label>
              <select
                id="asset-form-type"
                className="input"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                {ASSET_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="asset-form-status">
                Status
              </label>
              <select
                id="asset-form-status"
                className="input"
                value={form.status}
                onChange={(e) => setForm({ ...form, status: e.target.value })}
              >
                {ASSET_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="asset-manufacturer">
                Manufacturer
              </label>
              <input
                id="asset-manufacturer"
                className="input"
                value={form.manufacturer}
                onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="asset-model">
                Model
              </label>
              <input
                id="asset-model"
                className="input"
                value={form.model}
                onChange={(e) => setForm({ ...form, model: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="asset-serial">
                Serial number
              </label>
              <input
                id="asset-serial"
                className="input"
                value={form.serial_number}
                onChange={(e) => setForm({ ...form, serial_number: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="asset-location">
                Location
              </label>
              <input
                id="asset-location"
                className="input"
                placeholder="HQ · Floor 2"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="asset-assignee">
                Assigned to
              </label>
              <select
                id="asset-assignee"
                className="input"
                value={form.assigned_to}
                onChange={(e) => setForm({ ...form, assigned_to: e.target.value })}
              >
                <option value="">Unassigned</option>
                {(assigneesState.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.full_name} ({p.email})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="label" htmlFor="asset-cost">
                Purchase cost
              </label>
              <div className="relative">
                <Wallet size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
                <input
                  id="asset-cost"
                  type="number"
                  min="0"
                  step="0.01"
                  className="input pl-9"
                  placeholder="0.00"
                  value={form.cost}
                  onChange={(e) => setForm({ ...form, cost: e.target.value })}
                />
              </div>
            </div>
            <div>
              <label className="label" htmlFor="asset-purchase">
                Purchase date
              </label>
              <input
                id="asset-purchase"
                type="date"
                className="input"
                value={form.purchase_date}
                onChange={(e) => setForm({ ...form, purchase_date: e.target.value })}
              />
            </div>
            <div>
              <label className="label" htmlFor="asset-warranty">
                Warranty expiry
              </label>
              <input
                id="asset-warranty"
                type="date"
                className="input"
                value={form.warranty_expiry}
                onChange={(e) => setForm({ ...form, warranty_expiry: e.target.value })}
              />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="asset-notes">
              Notes
            </label>
            <textarea
              id="asset-notes"
              className="input min-h-[80px] resize-y"
              value={form.notes}
              onChange={(e) => setForm({ ...form, notes: e.target.value })}
            />
          </div>
        </div>
      </Modal>
    </div>
  );
}
