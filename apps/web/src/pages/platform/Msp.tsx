import { useState } from "react";
import {
  BadgeDollarSign,
  Building2,
  CheckCircle2,
  CreditCard,
  FileText,
  Layers,
  Palette,
  Plus,
  Receipt,
  RefreshCw,
  Save,
  TrendingUp,
  Users,
} from "lucide-react";
import type { BrandingSettings, MspOverview, Tenant, TenantInvoice, TenantPlan } from "@pulsedesk/shared/types";
import { PageHeader } from "../../components/common/PageHeader";
import { StatCard } from "../../components/common/StatCard";
import { Card, SectionTitle } from "../../components/common/Card";
import { Pill } from "../../components/common/Badge";
import { Tabs } from "../../components/common/Tabs";
import { Modal } from "../../components/common/Modal";
import { ErrorState } from "../../components/common/ErrorState";
import { EmptyState } from "../../components/common/EmptyState";
import { TrendLine, CHART_COLORS } from "../../components/charts/Charts";
import { useApi } from "../../hooks/useApi";
import { api } from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { formatDate, timeAgo } from "../../utils/format";
import { Loading, Meter, StatusPill, TableWrap, Td, Th, humanize, money, number, useAction } from "./ui";

type TabId = "tenants" | "invoices" | "branding";

const TABS: Array<{ id: TabId; label: string; icon: typeof Building2 }> = [
  { id: "tenants", label: "Tenants", icon: Building2 },
  { id: "invoices", label: "Billing & Invoices", icon: Receipt },
  { id: "branding", label: "White-label Branding", icon: Palette },
];

const PLANS: TenantPlan[] = ["Starter", "Professional", "Enterprise"];
const TENANT_STATUSES: Tenant["status"][] = ["Active", "Trial", "Suspended"];

export default function Msp() {
  const overview = useApi<MspOverview>(() => api.get("/api/msp/overview"), []);
  const branding = useApi<BrandingSettings>(() => api.get("/api/msp/branding"), []);
  const { busy, run } = useAction();
  const { role } = useAuth();
  const isAdmin = role === "ADMIN";
  const [tab, setTab] = useState<TabId>("tenants");
  const [tenantModalOpen, setTenantModalOpen] = useState(false);
  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);
  const [invoiceModalOpen, setInvoiceModalOpen] = useState(false);

  const data = overview.data;
  const s = data?.stats;
  const tenants = data?.tenants ?? [];
  const invoices = data?.invoices ?? [];

  const reloadAll = () => {
    overview.reload();
    branding.reload();
  };

  const payInvoice = async (inv: TenantInvoice) => {
    if (!window.confirm(`Mark invoice ${inv.number} (${money(inv.amount)}) as paid?`)) return;
    const ok = await run(`inv-${inv.id}`, () => api.post<TenantInvoice>(`/api/msp/invoices/${inv.id}/pay`), `Invoice ${inv.number} marked paid`);
    if (ok) overview.reload();
  };

  const quickInvoice = async (tenant: Tenant) => {
    const ok = await run(
      `inv-new-${tenant.id}`,
      () => api.post<TenantInvoice>("/api/msp/invoices", { tenant_id: tenant.id, amount: tenant.mrr }),
      (inv) => `Invoice ${inv.number} created for ${tenant.name}`,
    );
    if (ok) {
      overview.reload();
      setTab("invoices");
    }
  };

  return (
    <div>
      <PageHeader
        hero
        title="MSP Dashboard"
        subtitle="Multi-tenant command centre for managed service providers — per-client health, security and compliance, recurring billing and white-label branding."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={reloadAll}>
              <RefreshCw size={15} /> Refresh
            </button>
            <button type="button" className="btn-ghost" onClick={() => setInvoiceModalOpen(true)} disabled={tenants.length === 0}>
              <Receipt size={15} /> New invoice
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setEditingTenant(null);
                setTenantModalOpen(true);
              }}
            >
              <Plus size={15} /> Add tenant
            </button>
          </>
        }
      />

      {overview.error ? <ErrorState error={overview.error} onRetry={overview.reload} /> : null}
      {overview.loading && !data ? <Loading label="Loading MSP portfolio…" /> : null}

      {data && s ? (
        <div className="space-y-5">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
            <StatCard label="Active tenants" value={s.active_tenants} hint={`${s.trial_tenants} on trial`} icon={Building2} tone="blue" />
            <StatCard label="Monthly revenue" value={money(s.monthly_revenue)} hint={`${s.revenue_growth_percent >= 0 ? "+" : ""}${s.revenue_growth_percent}% MoM`} icon={BadgeDollarSign} tone="emerald" />
            <StatCard label="Managed endpoints" value={number(s.total_endpoints)} hint={`${number(s.total_users)} users`} icon={Layers} tone="indigo" />
            <StatCard label="Avg health score" value={s.avg_health_score} hint="Across all tenants" icon={TrendingUp} tone={s.avg_health_score >= 80 ? "emerald" : "amber"} />
            <StatCard label="Patch compliance" value={`${s.patch_compliance}%`} hint="Portfolio average" icon={CheckCircle2} tone={s.patch_compliance >= 90 ? "emerald" : "amber"} />
            <StatCard label="Overdue invoices" value={s.overdue_invoices} hint={`${s.open_tickets} open tickets`} icon={CreditCard} tone={s.overdue_invoices > 0 ? "red" : "emerald"} />
          </div>

          <Card>
            <SectionTitle action={<span className="text-[11px] text-muted">Revenue vs delivery cost · last 6 months</span>}>Portfolio revenue</SectionTitle>
            <TrendLine
              data={data.revenue_series}
              xKey="bucket"
              height={220}
              area
              series={[
                { key: "revenue", name: "Revenue", color: CHART_COLORS[0] },
                { key: "costs", name: "Costs", color: CHART_COLORS[3] ?? CHART_COLORS[1] },
              ]}
            />
          </Card>

          <Tabs
            tabs={TABS.map((t) => ({ id: t.id, label: t.label, icon: t.icon, count: t.id === "tenants" ? tenants.length : t.id === "invoices" ? invoices.length : undefined }))}
            active={tab}
            onChange={(id) => setTab(id as TabId)}
          />

          {tab === "tenants" ? (
            <Card className="p-0">
              {tenants.length === 0 ? (
                <EmptyState title="No tenants yet" hint="Add your first client tenant to start managing it from this console." icon={Building2} />
              ) : (
                <TableWrap>
                  <thead>
                    <tr className="border-b border-line/70">
                      <Th>Tenant</Th>
                      <Th>Plan / status</Th>
                      <Th>Health</Th>
                      <Th>Security</Th>
                      <Th>Compliance</Th>
                      <Th>Patch</Th>
                      <Th>Endpoints</Th>
                      <Th>MRR</Th>
                      <Th>Renewal</Th>
                      <Th />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {tenants.map((t) => (
                      <tr key={t.id}>
                        <Td>
                          <p className="font-medium">{t.name}</p>
                          <p className="text-[11px] text-muted">
                            {t.industry} · {t.region} · {t.primary_contact}
                          </p>
                        </Td>
                        <Td>
                          <div className="flex flex-col items-start gap-1">
                            <Pill label={t.plan} tone={t.plan === "Enterprise" ? "indigo" : t.plan === "Professional" ? "blue" : "gray"} />
                            <StatusPill label={t.status} tone={t.status === "Active" ? "emerald" : t.status === "Trial" ? "amber" : "red"} />
                          </div>
                        </Td>
                        <Td>
                          <ScoreCell value={t.health_score} />
                        </Td>
                        <Td>
                          <ScoreCell value={t.security_score} />
                        </Td>
                        <Td>
                          <ScoreCell value={t.compliance_score} />
                        </Td>
                        <Td>
                          <ScoreCell value={t.patch_compliance} />
                        </Td>
                        <Td>
                          <p className="font-medium">{number(t.endpoints)}</p>
                          <p className="text-[11px] text-muted">{number(t.users)} users</p>
                        </Td>
                        <Td>
                          <p className="font-semibold">{money(t.mrr)}</p>
                          <p className="text-[11px] text-muted">
                            {t.open_tickets} tickets · {t.open_alerts} alerts
                          </p>
                        </Td>
                        <Td>
                          <span className="text-[12px] text-muted">{formatDate(t.renewal_date)}</span>
                        </Td>
                        <Td>
                          <div className="flex flex-wrap gap-1.5">
                            <button
                              type="button"
                              className="btn-ghost px-2 py-1 text-[11px]"
                              onClick={() => {
                                setEditingTenant(t);
                                setTenantModalOpen(true);
                              }}
                            >
                              Edit
                            </button>
                            <button type="button" className="btn-soft px-2 py-1 text-[11px]" disabled={busy === `inv-new-${t.id}`} onClick={() => quickInvoice(t)}>
                              <FileText size={12} /> Invoice
                            </button>
                          </div>
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
            </Card>
          ) : null}

          {tab === "invoices" ? (
            <Card className="p-0">
              {invoices.length === 0 ? (
                <EmptyState title="No invoices yet" hint="Generate an invoice from a tenant to start tracking billing." icon={Receipt} />
              ) : (
                <TableWrap>
                  <thead>
                    <tr className="border-b border-line/70">
                      <Th>Invoice</Th>
                      <Th>Tenant</Th>
                      <Th>Period</Th>
                      <Th>Amount</Th>
                      <Th>Status</Th>
                      <Th>Issued / due</Th>
                      <Th />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line/50">
                    {invoices.map((inv) => (
                      <tr key={inv.id}>
                        <Td>
                          <span className="font-mono text-[12px] font-semibold">{inv.number}</span>
                        </Td>
                        <Td>
                          <span className="font-medium">{inv.tenant_name ?? tenants.find((t) => t.id === inv.tenant_id)?.name ?? inv.tenant_id}</span>
                        </Td>
                        <Td>{inv.period}</Td>
                        <Td>
                          <span className="font-semibold">{money(inv.amount)}</span>
                        </Td>
                        <Td>
                          <StatusPill label={inv.status} tone={inv.status === "Paid" ? "emerald" : inv.status === "Overdue" ? "red" : inv.status === "Due" ? "amber" : "gray"} />
                        </Td>
                        <Td>
                          <p className="text-[12px]">{formatDate(inv.issued_at)}</p>
                          <p className="text-[11px] text-muted">{inv.status === "Paid" && inv.paid_at ? `paid ${formatDate(inv.paid_at)}` : `due ${formatDate(inv.due_at)}`}</p>
                        </Td>
                        <Td>
                          {inv.status !== "Paid" && inv.status !== "Draft" ? (
                            <button type="button" className="btn-soft px-2.5 py-1 text-[11px]" disabled={busy === `inv-${inv.id}`} onClick={() => payInvoice(inv)}>
                              <CreditCard size={12} /> Mark paid
                            </button>
                          ) : null}
                        </Td>
                      </tr>
                    ))}
                  </tbody>
                </TableWrap>
              )}
            </Card>
          ) : null}

          {tab === "branding" ? (
            <BrandingPanel
              data={branding.data}
              loading={branding.loading}
              error={branding.error}
              isAdmin={isAdmin}
              busy={busy === "save-branding"}
              onSave={async (patch) => {
                const ok = await run("save-branding", () => api.patch<BrandingSettings>("/api/msp/branding", patch), "Branding saved");
                if (ok) branding.reload();
              }}
            />
          ) : null}
        </div>
      ) : null}

      <TenantModal
        open={tenantModalOpen}
        onClose={() => setTenantModalOpen(false)}
        tenant={editingTenant}
        onSaved={() => {
          overview.reload();
        }}
      />

      <InvoiceModal open={invoiceModalOpen} onClose={() => setInvoiceModalOpen(false)} tenants={tenants} onSaved={overview.reload} />
    </div>
  );
}

function ScoreCell({ value }: { value: number }) {
  return (
    <div className="w-20">
      <p className="mb-1 text-[12px] font-semibold">{value}</p>
      <Meter value={value} />
    </div>
  );
}

function BrandingPanel({
  data,
  loading,
  error,
  isAdmin,
  busy,
  onSave,
}: {
  data: BrandingSettings | null;
  loading: boolean;
  error: Error | null;
  isAdmin: boolean;
  busy: boolean;
  onSave: (patch: Partial<BrandingSettings>) => void;
}) {
  const [form, setForm] = useState<BrandingSettings | null>(null);
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);
  const key = data ? data.updated_at : null;
  if (key !== hydratedFor) {
    setHydratedFor(key);
    if (data) setForm({ ...data });
  }

  if (error) return <ErrorState error={error} onRetry={() => window.location.reload()} />;
  if (loading && !data) return <Loading label="Loading branding settings…" />;
  if (!form) return null;

  const set = <K extends keyof BrandingSettings>(field: K, value: BrandingSettings[K]) => setForm((prev) => (prev ? { ...prev, [field]: value } : prev));

  return (
    <div className="grid gap-4 xl:grid-cols-[3fr_2fr]">
      <Card className="space-y-3">
        <SectionTitle action={!isAdmin ? <span className="text-[11px] text-muted">Admin only</span> : undefined}>Brand settings</SectionTitle>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="brand-name">
              Brand name
            </label>
            <input id="brand-name" className="input" value={form.brand_name} onChange={(e) => set("brand_name", e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="brand-logo">
              Logo text / mark
            </label>
            <input id="brand-logo" className="input" value={form.logo_text} onChange={(e) => set("logo_text", e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="brand-primary">
              Primary colour
            </label>
            <div className="flex items-center gap-2">
              <input id="brand-primary" type="color" className="h-9 w-12 cursor-pointer rounded-lg border border-line bg-transparent" value={form.primary_color} onChange={(e) => set("primary_color", e.target.value)} />
              <input className="input" value={form.primary_color} onChange={(e) => set("primary_color", e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="brand-secondary">
              Secondary colour
            </label>
            <div className="flex items-center gap-2">
              <input id="brand-secondary" type="color" className="h-9 w-12 cursor-pointer rounded-lg border border-line bg-transparent" value={form.secondary_color} onChange={(e) => set("secondary_color", e.target.value)} />
              <input className="input" value={form.secondary_color} onChange={(e) => set("secondary_color", e.target.value)} />
            </div>
          </div>
          <div>
            <label className="label" htmlFor="brand-domain">
              Custom domain
            </label>
            <input id="brand-domain" className="input" value={form.custom_domain ?? ""} onChange={(e) => set("custom_domain", e.target.value || null)} placeholder="support.yourmsp.com" />
          </div>
          <div>
            <label className="label" htmlFor="brand-support-email">
              Support email
            </label>
            <input id="brand-support-email" type="email" className="input" value={form.support_email} onChange={(e) => set("support_email", e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="brand-support-url">
              Support portal URL
            </label>
            <input id="brand-support-url" className="input" value={form.support_url ?? ""} onChange={(e) => set("support_url", e.target.value || null)} placeholder="https://support.yourmsp.com" />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="brand-headline">
              Portal headline
            </label>
            <input id="brand-headline" className="input" value={form.portal_headline} onChange={(e) => set("portal_headline", e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className="label" htmlFor="brand-footer">
              Footer text
            </label>
            <input id="brand-footer" className="input" value={form.footer_text} onChange={(e) => set("footer_text", e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line/60 pt-3">
          <span className="text-[11px] text-muted">Last updated {timeAgo(form.updated_at)}</span>
          <button type="button" className="btn" disabled={!isAdmin || busy} onClick={() => onSave(form)}>
            <Save size={15} /> {busy ? "Saving…" : "Save branding"}
          </button>
        </div>
      </Card>

      <div className="space-y-4">
        <Card className="overflow-hidden p-0">
          <div className="px-4 pt-4">
            <SectionTitle>Customer portal preview</SectionTitle>
          </div>
          <div className="px-4 pb-4">
            <div className="overflow-hidden rounded-2xl border border-line/70 bg-bg/40">
              <div className="px-4 py-3 text-white" style={{ background: `linear-gradient(135deg, ${form.primary_color}, ${form.secondary_color})` }}>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-display text-[15px] font-bold">{form.logo_text || form.brand_name}</span>
                  <span className="rounded-full bg-white/20 px-2 py-0.5 text-[10px] font-medium">Help Center</span>
                </div>
                <p className="mt-2 text-[13px] font-medium">{form.brand_name}</p>
              </div>
              <div className="space-y-3 p-4">
                <h3 className="font-display text-base font-bold">{form.portal_headline}</h3>
                <p className="text-xs leading-relaxed text-muted">Submit a ticket, track progress and chat with the {form.brand_name} service desk.</p>
                <div className="flex flex-wrap gap-2">
                  <span className="rounded-lg px-3 py-1.5 text-xs font-semibold text-white" style={{ backgroundColor: form.primary_color }}>
                    New ticket
                  </span>
                  <span className="rounded-lg border px-3 py-1.5 text-xs font-semibold" style={{ borderColor: form.secondary_color, color: form.secondary_color }}>
                    My tickets
                  </span>
                </div>
                <p className="border-t border-line/60 pt-2 text-[10px] text-muted">{form.footer_text}</p>
              </div>
            </div>
          </div>
        </Card>
        <Card>
          <p className="caps mb-2">Channels</p>
          <div className="space-y-1.5 text-[13px]">
            <p>
              <span className="text-muted">Domain:</span> <span className="font-medium">{form.custom_domain ?? "Not configured"}</span>
            </p>
            <p>
              <span className="text-muted">Support email:</span> <span className="font-medium">{form.support_email}</span>
            </p>
            <p>
              <span className="text-muted">Support URL:</span> <span className="break-all font-medium">{form.support_url ?? "—"}</span>
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}

function TenantModal({ open, onClose, tenant, onSaved }: { open: boolean; onClose: () => void; tenant: Tenant | null; onSaved: () => void }) {
  const { busy, run } = useAction();
  const [name, setName] = useState("");
  const [industry, setIndustry] = useState("");
  const [plan, setPlan] = useState<TenantPlan>("Professional");
  const [status, setStatus] = useState<Tenant["status"]>("Active");
  const [endpoints, setEndpoints] = useState(50);
  const [users, setUsers] = useState(60);
  const [mrr, setMrr] = useState(0);
  const [contact, setContact] = useState("");
  const [email, setEmail] = useState("");
  const [region, setRegion] = useState("US-East");
  const [hydratedFor, setHydratedFor] = useState<string | null>(null);

  const key = open ? (tenant ? tenant.id : "new") : null;
  if (key !== hydratedFor) {
    setHydratedFor(key);
    if (open) {
      setName(tenant?.name ?? "");
      setIndustry(tenant?.industry ?? "Technology");
      setPlan(tenant?.plan ?? "Professional");
      setStatus(tenant?.status ?? "Trial");
      setEndpoints(tenant?.endpoints ?? 50);
      setUsers(tenant?.users ?? 60);
      setMrr(tenant?.mrr ?? 0);
      setContact(tenant?.primary_contact ?? "");
      setEmail(tenant?.primary_email ?? "");
      setRegion(tenant?.region ?? "US-East");
    }
  }

  const submit = async () => {
    const payload: Record<string, unknown> = { name, industry, plan, endpoints, users, primary_contact: contact, primary_email: email, region };
    if (tenant) {
      payload.status = status;
      payload.mrr = mrr;
    }
    const result = await run(
      "save-tenant",
      () => (tenant ? api.patch<Tenant>(`/api/msp/tenants/${tenant.id}`, payload) : api.post<Tenant>("/api/msp/tenants", payload)),
      tenant ? `${name} updated` : `Tenant "${name}" created on trial`,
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
      title={tenant ? `Edit tenant: ${tenant.name}` : "Add tenant"}
      width="max-w-xl"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy === "save-tenant" || name.trim().length < 2} onClick={submit}>
            {busy === "save-tenant" ? "Saving…" : tenant ? "Save changes" : "Create tenant"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="tenant-name">
              Organisation name
            </label>
            <input id="tenant-name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Northwind Traders" />
          </div>
          <div>
            <label className="label" htmlFor="tenant-industry">
              Industry
            </label>
            <input id="tenant-industry" className="input" value={industry} onChange={(e) => setIndustry(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="tenant-plan">
              Plan
            </label>
            <select id="tenant-plan" className="input" value={plan} onChange={(e) => setPlan(e.target.value as TenantPlan)}>
              {PLANS.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          </div>
          {tenant ? (
            <div>
              <label className="label" htmlFor="tenant-status">
                Status
              </label>
              <select id="tenant-status" className="input" value={status} onChange={(e) => setStatus(e.target.value as Tenant["status"])}>
                {TENANT_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
          <div>
            <label className="label" htmlFor="tenant-endpoints">
              Endpoints
            </label>
            <input id="tenant-endpoints" type="number" min={1} className="input" value={endpoints} onChange={(e) => setEndpoints(Number(e.target.value))} />
          </div>
          <div>
            <label className="label" htmlFor="tenant-users">
              Users
            </label>
            <input id="tenant-users" type="number" min={1} className="input" value={users} onChange={(e) => setUsers(Number(e.target.value))} />
          </div>
          {tenant ? (
            <div>
              <label className="label" htmlFor="tenant-mrr">
                Monthly recurring revenue (USD)
              </label>
              <input id="tenant-mrr" type="number" min={0} className="input" value={mrr} onChange={(e) => setMrr(Number(e.target.value))} />
            </div>
          ) : null}
          <div>
            <label className="label" htmlFor="tenant-region">
              Region
            </label>
            <input id="tenant-region" className="input" value={region} onChange={(e) => setRegion(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="tenant-contact">
              Primary contact
            </label>
            <input id="tenant-contact" className="input" value={contact} onChange={(e) => setContact(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="tenant-email">
              Contact email
            </label>
            <input id="tenant-email" type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
        </div>
        {!tenant ? <p className="text-[11px] text-muted">New tenants start on a Trial status with starter health scores until their first sync and assessment.</p> : null}
      </div>
    </Modal>
  );
}

function InvoiceModal({ open, onClose, tenants, onSaved }: { open: boolean; onClose: () => void; tenants: Tenant[]; onSaved: () => void }) {
  const { busy, run } = useAction();
  const [tenantId, setTenantId] = useState("");
  const [amount, setAmount] = useState(0);
  const [period, setPeriod] = useState(new Date().toISOString().slice(0, 7));

  const selected = tenants.find((t) => t.id === tenantId);

  const submit = async () => {
    const result = await run(
      "create-invoice",
      () => api.post<TenantInvoice>("/api/msp/invoices", { tenant_id: tenantId, amount: amount || selected?.mrr, period }),
      (inv) => `Invoice ${inv.number} issued for ${money(inv.amount)}`,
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
      title="Generate invoice"
      footer={
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn" disabled={busy === "create-invoice" || !tenantId} onClick={submit}>
            {busy === "create-invoice" ? "Issuing…" : "Issue invoice"}
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div>
          <label className="label" htmlFor="invoice-tenant">
            Tenant
          </label>
          <select
            id="invoice-tenant"
            className="input"
            value={tenantId}
            onChange={(e) => {
              setTenantId(e.target.value);
              const t = tenants.find((x) => x.id === e.target.value);
              if (t) setAmount(t.mrr);
            }}
          >
            <option value="">Select a tenant…</option>
            {tenants.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name} — {t.plan} ({money(t.mrr)}/mo)
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="invoice-amount">
              Amount (USD)
            </label>
            <input id="invoice-amount" type="number" min={0} className="input" value={amount} onChange={(e) => setAmount(Number(e.target.value))} />
          </div>
          <div>
            <label className="label" htmlFor="invoice-period">
              Billing period
            </label>
            <input id="invoice-period" type="month" className="input" value={period} onChange={(e) => setPeriod(e.target.value)} />
          </div>
        </div>
        <p className="text-[11px] text-muted">Invoices are issued immediately with a 14-day due date. Defaults to the tenant's monthly recurring revenue.</p>
      </div>
    </Modal>
  );
}

void Users;
void humanize;
