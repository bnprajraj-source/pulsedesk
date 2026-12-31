// In-memory state machine for the AI-native platform modules. The Express API
// and the offline demo backend share this store so behaviour is identical.
import type {
  AireAutonomyMode,
  AireEvent,
  AireLearningOverview,
  AireOverview,
  BenchmarkOverview,
  BrandingSettings,
  CloudSyncConnection,
  CloudSyncOverview,
  CloudSyncRun,
  CommandCenterOverview,
  ComplianceControl,
  ComplianceOverview,
  CopilotReply,
  CopilotStatus,
  CostFinding,
  CostOverview,
  Device,
  DeviceStats,
  GovernancePolicy,
  IntegrationConnection,
  MarketplaceOverview,
  MaturityOverview,
  MaturityResult,
  MspOverview,
  PatchDeployment,
  PatchItem,
  PatchingOverview,
  Playbook,
  PlaybookExecution,
  PlaybookStep,
  Prediction,
  RiskItem,
  RiskLevel,
  RiskOverview,
  RunbookOperationId,
  RunbookOperationInfo,
  RunbookRequestView,
  SecurityAssessment,
  SecurityEvent,
  SecurityOverview,
  SimulationResult,
  Tenant,
  TenantInvoice,
} from "../types/platform";
import { INTEGRATION_CATALOG, MATURITY_QUESTIONS, SETUP_GUIDE_STEPS } from "../constants/platform";
import type { PlatformChangeListener, PlatformContext, PlatformState } from "./model";
import { PlatformError } from "./model";
import { DAY_MS, HOUR_MS, avg, clamp, riskLevelFromScore, round, seeded, severityFromCvss } from "./utils";
import {
  buildAireOverview,
  buildBenchmarkOverview,
  buildCloudSyncOverview,
  buildComplianceOverview,
  buildCostOverview,
  buildDeviceStats,
  buildLearningOverview,
  buildMarketplaceOverview,
  buildMaturityOverview,
  buildMspOverview,
  buildPatchingOverview,
  buildRiskOverview,
  buildSecurityAssessment,
  buildSecurityOverview,
  evaluateMaturity,
  resolutionFromEvent,
  tenantInvoiceNumber,
} from "./overviews";
import { buildCommandCenterOverview, attackSimulationResult, stressSimulationResult, stressPredictionTitle } from "./commandCenter";
import { createSeedState } from "./seed";
import { generateCopilotReply, getCopilotStatus } from "./copilot";
import type { AireFeedbackRow } from "./model";

export interface PlatformActor {
  id: string;
  name: string;
  email: string;
  role: string;
}

export interface PlatformStoreOptions {
  state?: PlatformState;
  now?: () => number;
  onChange?: PlatformChangeListener;
}

const RUNBOOK_OPERATIONS: RunbookOperationInfo[] = [
  {
    id: "check-service-health", name: "Check service health", description: "Query the health endpoint and recent service status for an allow-listed service.", destructive: false, allowed_roles: ["ADMIN", "ENGINEER", "VIEWER"], timeout_seconds: 30,
    parameters: [{ name: "service", label: "Service name", type: "select", required: true, options: ["pulsedesk-api", "pulsedesk-web", "postgresql", "nginx", "redis"] }], rollback_plan: null,
  },
  {
    id: "check-disk-space", name: "Check disk space", description: "Report filesystem usage and the largest directories on a server.", destructive: false, allowed_roles: ["ADMIN", "ENGINEER", "VIEWER"], timeout_seconds: 45,
    parameters: [{ name: "mount", label: "Mount point", type: "string", required: false, placeholder: "/var" }], rollback_plan: null,
  },
  {
    id: "verify-network-connectivity", name: "Verify network connectivity", description: "Run DNS resolution and TCP reachability checks from the server to a target host and port.", destructive: false, allowed_roles: ["ADMIN", "ENGINEER", "VIEWER"], timeout_seconds: 30,
    parameters: [{ name: "target", label: "Target host", type: "string", required: true, placeholder: "db.internal" }, { name: "port", label: "Port", type: "number", required: true, placeholder: "5432" }], rollback_plan: null,
  },
  {
    id: "restart-approved-service", name: "Restart approved service", description: "Gracefully restart an allow-listed service. Requires administrator approval before execution.", destructive: true, allowed_roles: ["ADMIN"], timeout_seconds: 120,
    parameters: [{ name: "service", label: "Service name", type: "select", required: true, options: ["pulsedesk-api", "nginx", "redis"] }, { name: "reason", label: "Change reason", type: "string", required: true, placeholder: "INC-1042 mitigation" }], rollback_plan: "Restore the previous unit state and restart the service if the health check does not pass within 60 seconds." },
];

const EXTRA_COST_TEMPLATES: Array<Omit<CostFinding, "id" | "created_at">> = [
  { category: "Compute", title: "Oversized production database instance", description: "Peak database CPU is 22% and memory 41% on the primary instance.", resource: "Azure SQL Managed Instance", tenant_id: "ten-1", tenant_name: "Contoso Manufacturing", current_monthly_cost: 5400, projected_monthly_savings: 2100, projected_annual_savings: 25200, effort: "Medium", risk: "Medium", status: "open", recommendation: "Scale down one tier or move to reserved capacity for the baseline workload." },
  { category: "Licensing", title: "Duplicate security agents on servers", description: "14 Linux servers run two endpoint agents with overlapping coverage.", resource: "Server EDR licences", tenant_id: "ten-4", tenant_name: "Globex Financial", current_monthly_cost: 1260, projected_monthly_savings: 630, projected_annual_savings: 7560, effort: "Low", risk: "Low", status: "open", recommendation: "Standardise on the agent with the better detection rate and remove the duplicate." },
  { category: "Storage", title: "Cold telemetry stored in hot tier", description: "6 TB of metrics older than 30 days remain in hot storage.", resource: "Metrics storage", tenant_id: "ten-2", tenant_name: "Northwind Retail", current_monthly_cost: 1480, projected_monthly_savings: 980, projected_annual_savings: 11760, effort: "Low", risk: "Low", status: "open", recommendation: "Apply a lifecycle policy moving telemetry older than 30 days to cool storage." },
];

export class PlatformStore {
  state: PlatformState;
  private nowFn: () => number;
  onChange?: PlatformChangeListener;

  constructor(options: PlatformStoreOptions = {}) {
    this.nowFn = options.now ?? (() => Date.now());
    this.state = options.state ?? createSeedState(this.nowFn());
    this.onChange = options.onChange;
  }

  now(): number {
    return this.nowFn();
  }

  private iso(msAgo = 0): string {
    return new Date(this.now() - msAgo).toISOString();
  }

  private touch(collection: keyof PlatformState): void {
    if (this.onChange) this.onChange(collection);
  }

  private nextId(prefix: string, existing: string[]): string {
    let n = Math.max(this.state.counters[prefix] ?? 0, existing.length);
    let id = "";
    do {
      n += 1;
      id = `${prefix}-${n}`;
    } while (existing.includes(id));
    this.state.counters[prefix] = n;
    return id;
  }

  private requireAdmin(actor: PlatformActor, message = "Only administrators can perform this action"): void {
    if (actor.role !== "ADMIN") throw new PlatformError(403, message);
  }

  // ------------------------------------------------------------------ devices
  deviceStats(): DeviceStats {
    return buildDeviceStats(this.state.devices);
  }

  listDevices(params: URLSearchParams): Device[] {
    const search = (params.get("search") ?? "").toLowerCase();
    const status = params.get("status");
    const compliance = params.get("compliance");
    const os = params.get("os");
    const source = params.get("source");
    return this.state.devices.filter((d) => {
      if (search && ![d.name, d.hostname, d.owner_name ?? "", d.owner_email ?? "", d.department ?? "", d.os, d.tenant_name ?? ""].some((v) => v.toLowerCase().includes(search))) return false;
      if (status && status !== "all" && d.status !== status) return false;
      if (compliance && compliance !== "all" && d.compliance_state !== compliance) return false;
      if (os && os !== "all" && d.os !== os) return false;
      if (source && source !== "all" && d.source !== source) return false;
      return true;
    });
  }

  private device(id: string): Device {
    const found = this.state.devices.find((d) => d.id === id);
    if (!found) throw new PlatformError(404, "Device not found");
    return found;
  }

  syncDevices(actor: PlatformActor): { synced: number; synced_at: string; message: string; changes: string[] } {
    const now = this.now();
    this.state.devices.forEach((d, i) => {
      d.last_sync_at = new Date(now - (i % 3) * 1000).toISOString();
      if (d.status === "Online") d.last_check_in = new Date(now - (i % 4) * 1000).toISOString();
    });
    this.touch("devices");
    return {
      synced: this.state.devices.length,
      synced_at: new Date(now).toISOString(),
      message: `Synced ${this.state.devices.length} devices from Microsoft Intune and ChromeOS (${actor.name}).`,
      changes: ["Refreshed compliance state for all managed devices", "Updated last check-in timestamps for online devices", "Re-evaluated predicted failure risk"],
    };
  }

  deviceAction(id: string, action: string, actor: PlatformActor): Device {
    const d = this.device(id);
    switch (action) {
      case "sync":
        d.last_sync_at = this.iso();
        if (d.status === "Online" || d.status === "At risk") d.last_check_in = this.iso();
        break;
      case "isolate":
        d.status = "Isolated";
        d.risk_score = Math.max(d.risk_score, 75);
        d.health_score = Math.max(20, d.health_score - 8);
        break;
      case "release":
        d.status = "Online";
        d.health_score = Math.min(100, d.health_score + 8);
        d.risk_score = Math.max(10, d.risk_score - 15);
        break;
      case "restart":
        d.cpu_percent = Math.max(5, Math.round(d.cpu_percent * 0.4));
        d.memory_percent = Math.max(10, Math.round(d.memory_percent * 0.55));
        d.health_score = Math.min(100, d.health_score + 10);
        d.last_check_in = this.iso();
        break;
      case "scan":
        d.risk_score = Math.max(5, d.risk_score - 18);
        d.predicted_failure_risk = Math.max(5, d.predicted_failure_risk - 15);
        d.health_score = Math.min(100, d.health_score + 6);
        break;
      case "remediate":
        d.compliance_state = "Compliant";
        d.patch_compliance_percent = Math.min(100, Math.max(90, d.patch_compliance_percent + 20));
        d.encryption_enabled = true;
        d.firewall_enabled = true;
        d.antivirus_enabled = true;
        d.health_score = Math.min(100, d.health_score + 14);
        d.risk_score = Math.max(8, d.risk_score - 22);
        if (d.status === "At risk") d.status = "Online";
        break;
      default:
        throw new PlatformError(400, `Unknown device action: ${action}`);
    }
    d.updated_at = this.iso();
    this.touch("devices");
    void actor;
    return d;
  }

  // ----------------------------------------------------------------- security
  securityOverview(ctx: PlatformContext): SecurityOverview {
    return buildSecurityOverview(this.state, ctx, this.now());
  }

  securityAssessment(): SecurityAssessment {
    return buildSecurityAssessment(this.state, this.now());
  }

  securityEventAction(id: string, action: string, actor: PlatformActor, detail?: string): SecurityEvent {
    const ev = this.state.securityEvents.find((e) => e.id === id);
    if (!ev) throw new PlatformError(404, "Security event not found");
    const labels: Record<string, string> = {
      investigate: "Investigation started by analyst.",
      isolate_device: "Device isolated from the network; management channel retained.",
      release_device: "Device released from isolation after validation.",
      rotate_credentials: "Sessions revoked and credentials rotated.",
      collect_forensics: "Forensic evidence package captured and stored.",
      block_ip: `Source IP ${ev.source_ip ?? "(unknown)"} blocked at the edge firewall.`,
      resolve: "Event resolved by analyst.",
      false_positive: "Event marked as a false positive.",
      contain: "Threat contained.",
    };
    if (!(action in labels)) throw new PlatformError(400, `Unknown security action: ${action}`);
    const at = this.iso();
    if (action === "isolate_device" || action === "release_device") {
      const device = this.state.devices.find((d) => d.id === ev.device_id) ?? this.state.devices.find((d) => d.name === ev.device_name);
      if (!device) throw new PlatformError(400, "This event is not linked to a managed device");
      device.status = action === "isolate_device" ? "Isolated" : "Online";
      device.updated_at = at;
      this.touch("devices");
    }
    if (action === "block_ip") {
      const ip = ev.source_ip ?? "";
      if (ip && !this.state.indicators.some((i) => i.indicator === ip)) {
        this.state.indicators.unshift({ id: this.nextId("ioc", this.state.indicators.map((i) => i.id)), indicator: ip, type: "ip", threat_type: ev.category, severity: ev.severity, confidence: ev.confidence, last_seen: at, source: "PulseDesk Incident Response" });
        this.touch("indicators");
      }
    }
    if (action === "resolve" || action === "false_positive") {
      ev.status = action === "resolve" ? "Resolved" : "False Positive";
      ev.resolved_at = at;
    } else if (action === "contain") {
      ev.status = "Contained";
    } else if (ev.status === "New") {
      ev.status = "Investigating";
    }
    if (ev.response_time_seconds === null && action !== "investigate") {
      ev.response_time_seconds = Math.max(5, Math.round((this.now() - new Date(ev.detected_at).getTime()) / 1000));
    }
    ev.actions_taken.push({ action, at, by: actor.name, detail: detail || labels[action] });
    ev.updated_at = at;
    this.touch("securityEvents");
    return ev;
  }

  // ---------------------------------------------------------------- compliance
  complianceOverview(): ComplianceOverview {
    return buildComplianceOverview(this.state, this.now());
  }

  updateControl(id: string, patch: { status?: string; remediation_plan?: string | null; owner?: string | null }, actor: PlatformActor): ComplianceControl {
    const c = this.state.controls.find((x) => x.id === id);
    if (!c) throw new PlatformError(404, "Control not found");
    const allowedStatus = ["Compliant", "Partial", "Non-compliant", "Not assessed"];
    if (patch.status !== undefined) {
      if (!allowedStatus.includes(patch.status)) throw new PlatformError(400, "Invalid control status");
      c.status = patch.status as ComplianceControl["status"];
      if (c.status === "Compliant") {
        c.evidence = c.evidence ?? `Evidence reviewed and accepted by ${actor.name} on ${new Date(this.now()).toLocaleDateString()}.`;
        c.remediation_plan = null;
      }
      c.last_checked_at = this.iso();
    }
    if (patch.remediation_plan !== undefined) c.remediation_plan = patch.remediation_plan;
    if (patch.owner !== undefined) c.owner = patch.owner;
    c.updated_at = this.iso();
    this.touch("controls");
    return c;
  }

  remediateControl(id: string, actor: PlatformActor, plan?: string): ComplianceControl {
    const c = this.state.controls.find((x) => x.id === id);
    if (!c) throw new PlatformError(404, "Control not found");
    c.status = "Compliant";
    c.evidence = `Remediated by ${actor.name} on ${new Date(this.now()).toLocaleDateString()}${plan ? ` — ${plan}` : " — automated evidence attached from connected systems."}`;
    c.remediation_plan = null;
    c.last_checked_at = this.iso();
    c.updated_at = this.iso();
    this.touch("controls");
    return c;
  }

  riskOverview(): RiskOverview {
    return buildRiskOverview(this.state);
  }

  createRisk(input: Record<string, unknown>, actor: PlatformActor): RiskItem {
    const title = String(input.title ?? "").trim();
    if (title.length < 3) throw new PlatformError(400, "Risk title must be at least 3 characters");
    const likelihood = clamp(Math.round(Number(input.likelihood ?? 3)), 1, 5);
    const impact = clamp(Math.round(Number(input.impact ?? 3)), 1, 5);
    const categories = ["Operational", "Security", "Compliance", "Vendor", "Strategic", "Financial"];
    const category = categories.includes(String(input.category)) ? String(input.category) : "Operational";
    const score = likelihood * impact;
    const nowIso = new Date(this.now()).toISOString();
    const risk: RiskItem = {
      id: this.nextId("risk", this.state.risks.map((r) => r.id)),
      title,
      description: String(input.description ?? "").trim() || "Describe the risk drivers, affected assets and potential business impact.",
      category: category as RiskItem["category"],
      likelihood,
      impact,
      score,
      level: riskLevelFromScore(score),
      status: "Open",
      owner: String(input.owner ?? actor.name).trim() || actor.name,
      mitigation_plan: String(input.mitigation_plan ?? "").trim() || null,
      due_date: typeof input.due_date === "string" && input.due_date ? input.due_date : new Date(this.now() + 30 * DAY_MS).toISOString(),
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.state.risks.unshift(risk);
    this.touch("risks");
    return risk;
  }

  updateRisk(id: string, patch: Record<string, unknown>): RiskItem {
    const risk = this.state.risks.find((r) => r.id === id);
    if (!risk) throw new PlatformError(404, "Risk not found");
    if (typeof patch.title === "string" && patch.title.trim().length >= 3) risk.title = patch.title.trim();
    if (typeof patch.description === "string") risk.description = patch.description;
    if (typeof patch.owner === "string") risk.owner = patch.owner;
    if (typeof patch.mitigation_plan === "string") risk.mitigation_plan = patch.mitigation_plan || null;
    if (typeof patch.due_date === "string") risk.due_date = patch.due_date || null;
    if (typeof patch.category === "string" && ["Operational", "Security", "Compliance", "Vendor", "Strategic", "Financial"].includes(patch.category)) risk.category = patch.category as RiskItem["category"];
    if (typeof patch.status === "string" && ["Open", "Mitigating", "Accepted", "Closed"].includes(patch.status)) risk.status = patch.status as RiskItem["status"];
    if (patch.likelihood !== undefined) risk.likelihood = clamp(Math.round(Number(patch.likelihood)), 1, 5);
    if (patch.impact !== undefined) risk.impact = clamp(Math.round(Number(patch.impact)), 1, 5);
    risk.score = risk.likelihood * risk.impact;
    risk.level = riskLevelFromScore(risk.score);
    risk.updated_at = this.iso();
    this.touch("risks");
    return risk;
  }

  deleteRisk(id: string): null {
    const idx = this.state.risks.findIndex((r) => r.id === id);
    if (idx === -1) throw new PlatformError(404, "Risk not found");
    this.state.risks.splice(idx, 1);
    this.touch("risks");
    return null;
  }

  reviewPolicy(id: string, actor: PlatformActor): GovernancePolicy {
    const policy = this.state.policies.find((p) => p.id === id);
    if (!policy) throw new PlatformError(404, "Policy not found");
    policy.status = "Enforced";
    policy.last_reviewed_at = this.iso();
    policy.updated_at = this.iso();
    policy.compliance_rate = Math.max(policy.compliance_rate, 90);
    policy.owner = policy.owner ?? actor.name;
    this.touch("policies");
    return policy;
  }

  // ----------------------------------------------------------------- patching
  patchingOverview(ctx: PlatformContext): PatchingOverview {
    return buildPatchingOverview(this.state, ctx, this.now());
  }

  createPatch(input: Record<string, unknown>): PatchItem {
    const title = String(input.title ?? "").trim();
    if (title.length < 4) throw new PlatformError(400, "Patch title must be at least 4 characters");
    const cvss = clamp(Number(input.cvss ?? 5), 0, 10);
    const osList = ["Windows", "macOS", "Linux", "Application"];
    const os = osList.includes(String(input.os)) ? (String(input.os) as PatchItem["os"]) : "Application";
    const nowIso = new Date(this.now()).toISOString();
    const affected = os === "Application" ? this.state.devices.length : Math.max(1, this.state.devices.filter((d) => (os === "Windows" ? d.os.startsWith("Windows") : os === "macOS" ? d.os === "macOS" || d.os === "iOS" : d.os === "Linux")).length);
    const patch: PatchItem = {
      id: this.nextId("pat", this.state.patches.map((p) => p.id)),
      title,
      vendor: String(input.vendor ?? "Independent").trim() || "Independent",
      os,
      kb_id: input.kb_id ? String(input.kb_id) : null,
      cve_id: input.cve_id ? String(input.cve_id) : null,
      cvss: round(cvss, 1),
      severity: severityFromCvss(cvss),
      release_date: nowIso,
      size_mb: Math.max(1, Math.round(Number(input.size_mb ?? 64))),
      requires_reboot: Boolean(input.requires_reboot),
      status: "Pending",
      affected_devices: affected,
      patched_devices: 0,
      created_at: nowIso,
    };
    this.state.patches.unshift(patch);
    this.touch("patches");
    return patch;
  }

  approvePatch(id: string): PatchItem {
    const patch = this.state.patches.find((p) => p.id === id);
    if (!patch) throw new PlatformError(404, "Patch not found");
    if (patch.status !== "Pending") throw new PlatformError(400, `Only pending patches can be approved (current status: ${patch.status})`);
    patch.status = "Approved";
    this.touch("patches");
    return patch;
  }

  createDeployment(input: Record<string, unknown>, actor: PlatformActor): PatchDeployment {
    const ring = ["Canary", "Pilot", "Broad"].includes(String(input.ring)) ? (String(input.ring) as PatchDeployment["ring"]) : "Canary";
    const ids = Array.isArray(input.patch_ids) ? input.patch_ids.map(String) : [];
    const patches = ids.map((id) => this.state.patches.find((p) => p.id === id)).filter((p): p is PatchItem => Boolean(p));
    if (patches.length === 0) throw new PlatformError(400, "Select at least one patch to deploy");
    if (patches.some((p) => p.status === "Pending")) throw new PlatformError(400, "Approve every selected patch before scheduling a deployment");
    if (patches.some((p) => p.status === "Rolled back" || p.status === "Failed")) throw new PlatformError(400, "Rolled back or failed patches must be re-approved in a new patch entry first");
    const totalByRing = ring === "Canary" ? 2 : ring === "Pilot" ? 5 : Math.max(6, this.state.devices.filter((d) => d.status !== "Isolated").length);
    const nowIso = new Date(this.now()).toISOString();
    const scheduled = typeof input.scheduled_at === "string" && input.scheduled_at ? input.scheduled_at : nowIso;
    const deployment: PatchDeployment = {
      id: this.nextId("dep", this.state.deployments.map((d) => d.id)),
      name: String(input.name ?? "").trim() || `${patches[0].title} — ${ring} ring`,
      patch_ids: patches.map((p) => p.id),
      patch_titles: patches.map((p) => p.title),
      ring,
      status: "Scheduled",
      scheduled_at: scheduled,
      started_at: null,
      completed_at: null,
      success_count: 0,
      failure_count: 0,
      total_devices: totalByRing,
      rollback_on_failure: input.rollback_on_failure === undefined ? true : Boolean(input.rollback_on_failure),
      created_by: actor.name,
      created_at: nowIso,
    };
    this.state.deployments.unshift(deployment);
    this.touch("deployments");
    return deployment;
  }

  startDeployment(id: string): PatchDeployment {
    const dep = this.state.deployments.find((d) => d.id === id);
    if (!dep) throw new PlatformError(404, "Deployment not found");
    if (dep.status !== "Scheduled") throw new PlatformError(400, `Deployment is ${dep.status.toLowerCase()} and cannot be started`);
    const patches = dep.patch_ids.map((pid) => this.state.patches.find((p) => p.id === pid)).filter((p): p is PatchItem => Boolean(p));
    const nowIso = new Date(this.now()).toISOString();
    const flaky = patches.some((p) => p.status === "Failed");
    const failures = flaky ? Math.min(2, Math.max(1, Math.floor(dep.total_devices / 3))) : 0;
    dep.started_at = nowIso;
    dep.failure_count = failures;
    dep.success_count = dep.total_devices - failures;
    dep.completed_at = nowIso;
    if (failures > 0 && dep.rollback_on_failure) {
      dep.status = "Rolled back";
    } else {
      dep.status = "Completed";
      for (const patch of patches) {
        if (dep.ring === "Broad" && failures === 0) {
          patch.patched_devices = patch.affected_devices;
          patch.status = "Deployed";
        } else {
          patch.patched_devices = Math.min(patch.affected_devices, patch.patched_devices + dep.success_count);
          if (patch.patched_devices >= patch.affected_devices) patch.status = "Deployed";
        }
        if (failures > 0) patch.status = "Failed";
      }
      this.touch("patches");
    }
    this.touch("deployments");
    return dep;
  }

  rollbackDeployment(id: string, actor: PlatformActor): PatchDeployment {
    const dep = this.state.deployments.find((d) => d.id === id);
    if (!dep) throw new PlatformError(404, "Deployment not found");
    if (dep.status !== "Completed" && dep.status !== "In progress") throw new PlatformError(400, `Only completed or in-progress deployments can be rolled back (current: ${dep.status})`);
    for (const pid of dep.patch_ids) {
      const patch = this.state.patches.find((p) => p.id === pid);
      if (!patch) continue;
      patch.patched_devices = Math.max(0, patch.patched_devices - dep.success_count);
      if (patch.status === "Deployed" || patch.status === "Failed") patch.status = "Approved";
    }
    dep.status = "Rolled back";
    dep.completed_at = this.iso();
    this.touch("patches");
    this.touch("deployments");
    void actor;
    return dep;
  }

  // ------------------------------------------------------------------ copilot
  copilotStatus(): CopilotStatus {
    return getCopilotStatus();
  }

  async copilotChat(message: string, ctx: PlatformContext): Promise<CopilotReply> {
    const text = String(message ?? "").trim();
    if (text.length < 2) throw new PlatformError(400, "Message must be at least 2 characters");
    if (text.length > 2000) throw new PlatformError(400, "Message is too long (2000 characters max)");
    return generateCopilotReply(this, text, ctx);
  }

  // --------------------------------------------------------------------- AIRE
  aireOverview(): AireOverview {
    return buildAireOverview(this.state, this.now());
  }

  setAutonomy(mode: string, actor: PlatformActor): { autonomy_mode: AireAutonomyMode } {
    this.requireAdmin(actor, "Only administrators can change the AIRE autonomy mode");
    if (mode !== "full" && mode !== "supervised" && mode !== "advisory") throw new PlatformError(400, "Autonomy mode must be full, supervised or advisory");
    this.state.autonomyMode = mode;
    this.touch("autonomyMode");
    return { autonomy_mode: mode };
  }

  aireEventAction(id: string, action: string, actor: PlatformActor): AireEvent {
    const ev = this.state.aireEvents.find((e) => e.id === id);
    if (!ev) throw new PlatformError(404, "AIRE event not found");
    if (action !== "approve" && action !== "reject") throw new PlatformError(400, "Action must be approve or reject");
    if (ev.status !== "pending_approval") throw new PlatformError(400, "Only events awaiting approval can be approved or rejected");
    const now = this.now();
    if (action === "approve") {
      ev.status = "approved";
      ev.resolved_at = new Date(now).toISOString();
      if (!this.state.aireResolutions.some((r) => r.id === `res-${ev.id}`)) {
        this.state.aireResolutions.unshift(resolutionFromEvent(ev, now));
        this.touch("aireResolutions");
      }
      const linked = ev.kind === "prediction" ? this.state.predictions.find((p) => p.target_name === ev.entity_id || p.title === ev.title) : undefined;
      if (linked && linked.status === "active") {
        linked.status = "resolved";
        this.touch("predictions");
      }
    } else {
      ev.status = "rejected";
      ev.resolved_at = new Date(now).toISOString();
    }
    ev.autonomy_level = ev.autonomy_level === "advisory" ? "supervised" : ev.autonomy_level;
    this.touch("aireEvents");
    void actor;
    return ev;
  }

  listPredictions(params: URLSearchParams): Prediction[] {
    const status = params.get("status");
    const targetType = params.get("target_type");
    return this.state.predictions
      .filter((p) => (!status || status === "all" ? true : p.status === status))
      .filter((p) => (!targetType || targetType === "all" ? true : p.target_type === targetType))
      .sort((a, b) => b.risk_score - a.risk_score);
  }

  predictionAction(id: string, action: string, actor: PlatformActor): Prediction {
    const pred = this.state.predictions.find((p) => p.id === id);
    if (!pred) throw new PlatformError(404, "Prediction not found");
    if (action === "acknowledge") pred.status = "acknowledged";
    else if (action === "dismiss") pred.status = "dismissed";
    else if (action === "resolve") pred.status = "resolved";
    else if (action === "run_playbook") {
      const playbook = this.state.playbooks.find((p) => p.id === pred.playbook_id && p.is_active) ?? this.state.playbooks.find((p) => p.is_active && p.category === "Capacity") ?? this.state.playbooks.find((p) => p.is_active);
      if (!playbook) throw new PlatformError(400, "No active playbook is available for this prediction");
      this.executePlaybook(playbook.id, { target: pred.target_name, incident_id: null }, actor);
      pred.status = "resolved";
    } else {
      throw new PlatformError(400, `Unknown prediction action: ${action}`);
    }
    this.touch("predictions");
    return pred;
  }

  listPlaybooks(): Playbook[] {
    return [...this.state.playbooks];
  }

  createPlaybook(input: Record<string, unknown>, actor: PlatformActor): Playbook {
    const name = String(input.name ?? "").trim();
    if (name.length < 3) throw new PlatformError(400, "Playbook name must be at least 3 characters");
    const nowIso = new Date(this.now()).toISOString();
    const rawSteps = Array.isArray(input.steps) ? (input.steps as Array<Record<string, unknown>>) : [];
    const steps: PlaybookStep[] = (rawSteps.length > 0 ? rawSteps : [{ name: "Diagnose", description: "Gather diagnostics and confirm the trigger condition.", type: "check" }, { name: "Remediate", description: "Apply the approved remediation action for this playbook.", type: "remediation" }, { name: "Verify & notify", description: "Verify recovery and notify the relevant channel.", type: "notification" }]).map((s, i) => ({
      id: `s${i + 1}`,
      name: String(s.name ?? `Step ${i + 1}`).trim() || `Step ${i + 1}`,
      action: String(s.action ?? "custom_action"),
      description: String(s.description ?? "").trim() || "Custom playbook step.",
      type: (["check", "script", "approval", "notification", "remediation"].includes(String(s.type)) ? String(s.type) : "check") as PlaybookStep["type"],
      timeout_seconds: Math.max(5, Math.round(Number(s.timeout_seconds ?? 60))),
      continue_on_error: Boolean(s.continue_on_error),
    }));
    const tags = Array.isArray(input.tags) ? (input.tags as unknown[]).map((t) => String(t).trim()).filter(Boolean) : String(input.tags ?? "").split(",").map((t) => t.trim()).filter(Boolean);
    const playbook: Playbook = {
      id: this.nextId("pb", this.state.playbooks.map((p) => p.id)),
      name,
      description: String(input.description ?? "").trim() || "Custom remediation playbook created in PulseDesk.",
      category: String(input.category ?? "Custom").trim() || "Custom",
      trigger: String(input.trigger ?? "").trim() || "Manual execution",
      steps,
      is_active: input.is_active === undefined ? true : Boolean(input.is_active),
      requires_approval: input.requires_approval === undefined ? true : Boolean(input.requires_approval),
      auto_execute: Boolean(input.auto_execute),
      execution_count: 0,
      success_rate: 100,
      avg_duration_seconds: 0,
      tags,
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.state.playbooks.unshift(playbook);
    this.touch("playbooks");
    void actor;
    return playbook;
  }

  updatePlaybook(id: string, patch: Record<string, unknown>): Playbook {
    const pb = this.state.playbooks.find((p) => p.id === id);
    if (!pb) throw new PlatformError(404, "Playbook not found");
    if (typeof patch.name === "string" && patch.name.trim().length >= 3) pb.name = patch.name.trim();
    if (typeof patch.description === "string") pb.description = patch.description;
    if (typeof patch.category === "string" && patch.category.trim()) pb.category = patch.category.trim();
    if (typeof patch.trigger === "string") pb.trigger = patch.trigger;
    for (const key of ["is_active", "requires_approval", "auto_execute"] as const) {
      if (key in patch) pb[key] = Boolean(patch[key]);
    }
    if (Array.isArray(patch.tags)) pb.tags = (patch.tags as unknown[]).map((t) => String(t).trim()).filter(Boolean);
    pb.updated_at = this.iso();
    this.touch("playbooks");
    return pb;
  }

  deletePlaybook(id: string): null {
    const idx = this.state.playbooks.findIndex((p) => p.id === id);
    if (idx === -1) throw new PlatformError(404, "Playbook not found");
    this.state.playbooks.splice(idx, 1);
    this.touch("playbooks");
    return null;
  }

  listExecutions(): PlaybookExecution[] {
    return [...this.state.executions].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  private completeExecution(exec: PlaybookExecution, pb: Playbook | undefined, actorName: string): void {
    const now = this.now();
    const steps = pb?.steps ?? [];
    const iso = new Date(now).toISOString();
    exec.status = "completed";
    exec.total_steps = Math.max(1, steps.length);
    exec.current_step = exec.total_steps;
    exec.logs = steps.map((s, i) => ({
      step: s.name,
      status: "ok",
      at: new Date(now - (steps.length - 1 - i) * 1500).toISOString(),
      detail: s.description,
    }));
    exec.started_at = iso;
    exec.completed_at = iso;
    exec.duration_seconds = pb && pb.avg_duration_seconds > 0 ? pb.avg_duration_seconds : Math.max(12, steps.length * 14);
    if (pb) {
      pb.execution_count += 1;
      pb.avg_duration_seconds = Math.round((pb.avg_duration_seconds * (pb.execution_count - 1) + exec.duration_seconds) / pb.execution_count);
      this.touch("playbooks");
    }
    this.state.aireResolutions.unshift({
      id: `res-${exec.id}`,
      title: `${pb?.name ?? "Playbook"} on ${exec.target}`,
      confidence: 90,
      playbook: pb?.name ?? "Playbook",
      duration_seconds: exec.duration_seconds,
      resolved_at: iso,
    });
    this.touch("aireResolutions");
    void actorName;
  }

  executePlaybook(id: string, input: { target?: string; incident_id?: string | null }, actor: PlatformActor): PlaybookExecution {
    const pb = this.state.playbooks.find((p) => p.id === id);
    if (!pb) throw new PlatformError(404, "Playbook not found");
    if (!pb.is_active) throw new PlatformError(400, "Playbook is paused — activate it before executing");
    const nowIso = new Date(this.now()).toISOString();
    const target = String(input.target ?? "").trim() || "srv-1";
    const exec: PlaybookExecution = {
      id: this.nextId("exec", this.state.executions.map((e) => e.id)),
      playbook_id: pb.id,
      playbook_name: pb.name,
      triggered_by: actor.name,
      target,
      incident_id: input.incident_id ?? null,
      status: pb.requires_approval ? "pending_approval" : "completed",
      current_step: 0,
      total_steps: pb.steps.length,
      logs: [],
      started_at: null,
      completed_at: null,
      duration_seconds: null,
      created_at: nowIso,
    };
    if (pb.requires_approval) {
      exec.logs = [{ step: "Awaiting approval", status: "running", at: nowIso, detail: `Approval required before executing ${pb.steps.length} step(s) on ${target}.` }];
    } else {
      this.completeExecution(exec, pb, actor.name);
    }
    this.state.executions.unshift(exec);
    this.touch("executions");
    return exec;
  }

  approveExecution(id: string, actor: PlatformActor): PlaybookExecution {
    const exec = this.state.executions.find((e) => e.id === id);
    if (!exec) throw new PlatformError(404, "Playbook execution not found");
    if (exec.status !== "pending_approval") throw new PlatformError(400, "Only executions awaiting approval can be approved");
    const pb = this.state.playbooks.find((p) => p.id === exec.playbook_id);
    exec.logs = [];
    this.completeExecution(exec, pb, actor.name);
    this.touch("executions");
    return exec;
  }

  learningOverview(): AireLearningOverview {
    return buildLearningOverview(this.state, this.now());
  }

  submitFeedback(input: Record<string, unknown>, actor: PlatformActor): AireLearningOverview {
    const rating = input.rating === "not_helpful" ? "not_helpful" : input.rating === "helpful" ? "helpful" : null;
    if (!rating) throw new PlatformError(400, "Rating must be helpful or not_helpful");
    const row: AireFeedbackRow = {
      id: this.nextId("fb", this.state.feedback.map((f) => f.id)),
      source: String(input.source ?? "Copilot").trim() || "Copilot",
      rating,
      comment: String(input.comment ?? "").trim() || (rating === "helpful" ? "Marked helpful." : "Marked not helpful."),
      target_id: input.target_id ? String(input.target_id) : null,
      created_at: this.iso(),
    };
    this.state.feedback.unshift(row);
    this.touch("feedback");
    void actor;
    return this.learningOverview();
  }

  // ----------------------------------------------------------------- maturity
  maturityOverview(): MaturityOverview {
    return buildMaturityOverview(this.state, this.now());
  }

  submitMaturity(input: Record<string, unknown>): MaturityResult {
    const raw = (input.answers ?? {}) as Record<string, unknown>;
    const answers: Record<string, number> = {};
    for (const q of MATURITY_QUESTIONS) {
      const value = Number(raw[q.id]);
      if (!Number.isFinite(value)) throw new PlatformError(400, `Answer missing for question: ${q.question}`);
      answers[q.id] = clamp(Math.round(value), 1, 4);
    }
    const row = { id: this.nextId("mat", this.state.maturityAssessments.map((m) => m.id)), created_at: this.iso(), answers };
    this.state.maturityAssessments.unshift(row);
    this.touch("maturityAssessments");
    return evaluateMaturity(answers, this.now());
  }

  // ---------------------------------------------------------------------- MSP
  mspOverview(): MspOverview {
    return buildMspOverview(this.state, this.now());
  }

  createTenant(input: Record<string, unknown>): Tenant {
    const name = String(input.name ?? "").trim();
    if (name.length < 2) throw new PlatformError(400, "Tenant name must be at least 2 characters");
    const plan = ["Starter", "Professional", "Enterprise"].includes(String(input.plan)) ? (String(input.plan) as Tenant["plan"]) : "Starter";
    const baseSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "tenant";
    let slug = baseSlug;
    let suffix = 2;
    while (this.state.tenants.some((t) => t.slug === slug)) slug = `${baseSlug}-${suffix++}`;
    const endpoints = clamp(Math.round(Number(input.endpoints ?? 50)), 1, 100000);
    const users = clamp(Math.round(Number(input.users ?? Math.round(endpoints * 1.2))), 1, 200000);
    const email = String(input.primary_email ?? "").trim();
    const contact = String(input.primary_contact ?? "").trim() || "IT Manager";
    const baseMrr = plan === "Enterprise" ? 6400 : plan === "Professional" ? 3200 : 1500;
    const tenant: Tenant = {
      id: this.nextId("ten", this.state.tenants.map((t) => t.id)),
      name,
      slug,
      industry: String(input.industry ?? "Technology").trim() || "Technology",
      plan,
      endpoints,
      users,
      health_score: 78,
      security_score: 76,
      compliance_score: 70,
      patch_compliance: 80,
      open_tickets: 0,
      open_alerts: 0,
      mrr: Number.isFinite(Number(input.mrr)) && Number(input.mrr) > 0 ? Math.round(Number(input.mrr)) : baseMrr + endpoints * 6,
      status: "Trial",
      primary_contact: contact,
      primary_email: email || `it@${slug}.example`,
      region: String(input.region ?? "US-East").trim() || "US-East",
      renewal_date: new Date(this.now() + 30 * DAY_MS).toISOString(),
      created_at: this.iso(),
    };
    this.state.tenants.push(tenant);
    this.touch("tenants");
    return tenant;
  }

  updateTenant(id: string, patch: Record<string, unknown>): Tenant {
    const tenant = this.state.tenants.find((t) => t.id === id);
    if (!tenant) throw new PlatformError(404, "Tenant not found");
    if (typeof patch.name === "string" && patch.name.trim().length >= 2) tenant.name = patch.name.trim();
    if (typeof patch.industry === "string" && patch.industry.trim()) tenant.industry = patch.industry.trim();
    if (typeof patch.plan === "string" && ["Starter", "Professional", "Enterprise"].includes(patch.plan)) tenant.plan = patch.plan as Tenant["plan"];
    if (typeof patch.status === "string" && ["Active", "Trial", "Suspended"].includes(patch.status)) tenant.status = patch.status as Tenant["status"];
    if (typeof patch.primary_contact === "string") tenant.primary_contact = patch.primary_contact;
    if (typeof patch.primary_email === "string") tenant.primary_email = patch.primary_email;
    if (typeof patch.region === "string") tenant.region = patch.region;
    if (patch.mrr !== undefined) tenant.mrr = Math.max(0, Math.round(Number(patch.mrr)));
    if (patch.endpoints !== undefined) tenant.endpoints = clamp(Math.round(Number(patch.endpoints)), 1, 100000);
    if (patch.users !== undefined) tenant.users = clamp(Math.round(Number(patch.users)), 1, 200000);
    this.touch("tenants");
    return tenant;
  }

  branding(): BrandingSettings {
    return this.state.branding;
  }

  updateBranding(patch: Record<string, unknown>): BrandingSettings {
    const b = this.state.branding;
    const keys: Array<keyof Omit<BrandingSettings, "updated_at">> = ["brand_name", "logo_text", "primary_color", "secondary_color", "support_email", "footer_text", "portal_headline"];
    for (const key of keys) {
      if (typeof patch[key] === "string" && String(patch[key]).trim()) b[key] = String(patch[key]).trim();
    }
    if (patch.custom_domain !== undefined) b.custom_domain = patch.custom_domain ? String(patch.custom_domain).trim() : null;
    if (patch.support_url !== undefined) b.support_url = patch.support_url ? String(patch.support_url).trim() : null;
    b.updated_at = this.iso();
    this.touch("branding");
    return b;
  }

  createInvoice(input: Record<string, unknown>): TenantInvoice {
    const tenant = this.state.tenants.find((t) => t.id === String(input.tenant_id ?? ""));
    if (!tenant) throw new PlatformError(404, "Tenant not found");
    const now = this.now();
    const amount = Math.max(0, Math.round(Number(input.amount ?? tenant.mrr)));
    const period = typeof input.period === "string" && /^\d{4}-\d{2}$/.test(input.period) ? input.period : new Date(now).toISOString().slice(0, 7);
    const invoice: TenantInvoice = {
      id: this.nextId("inv", this.state.invoices.map((i) => i.id)),
      tenant_id: tenant.id,
      tenant_name: tenant.name,
      number: tenantInvoiceNumber(this.state),
      period,
      amount,
      status: "Due",
      issued_at: new Date(now).toISOString(),
      due_at: new Date(now + 14 * DAY_MS).toISOString(),
      paid_at: null,
      line_items: [
        { description: `${tenant.plan} plan — ${tenant.name}`, quantity: 1, unit_price: Math.round(amount * 0.7), amount: Math.round(amount * 0.7) },
        { description: `Managed endpoints (${tenant.endpoints}) and AIRE add-on`, quantity: 1, unit_price: amount - Math.round(amount * 0.7), amount: amount - Math.round(amount * 0.7) },
      ],
    };
    this.state.invoices.unshift(invoice);
    this.touch("invoices");
    return invoice;
  }

  payInvoice(id: string): TenantInvoice {
    const invoice = this.state.invoices.find((i) => i.id === id);
    if (!invoice) throw new PlatformError(404, "Invoice not found");
    if (invoice.status === "Paid") throw new PlatformError(400, "Invoice is already paid");
    invoice.status = "Paid";
    invoice.paid_at = this.iso();
    this.touch("invoices");
    return invoice;
  }

  // ------------------------------------------------------------- integrations
  marketplaceOverview(): MarketplaceOverview {
    return buildMarketplaceOverview(this.state);
  }

  connectIntegration(id: string, input: Record<string, unknown>, actor: PlatformActor): IntegrationConnection {
    const def = INTEGRATION_CATALOG.find((c) => c.id === id);
    if (!def) throw new PlatformError(404, "Integration not found in the marketplace");
    const nowIso = new Date(this.now()).toISOString();
    const label = String(input.account_label ?? "").trim() || `${def.name} workspace`;
    const frequency = def.auth_type === "webhook" ? "Real-time" : def.capabilities.some((c) => /real-time|channel alerts/i.test(c)) ? "Real-time" : "15 minutes";
    let conn = this.state.connections.find((c) => c.integration_id === id);
    if (conn) {
      conn.status = "connected";
      conn.account_label = label;
      conn.connected_by = actor.name;
      conn.connected_at = conn.connected_at ?? nowIso;
      conn.last_sync_at = nowIso;
      conn.sync_frequency = frequency;
      if (conn.records_synced === 0) conn.records_synced = 800 + id.length * 53;
    } else {
      conn = {
        id: this.nextId("conn", this.state.connections.map((c) => c.id)),
        integration_id: id,
        status: "connected",
        account_label: label,
        connected_by: actor.name,
        connected_at: nowIso,
        last_sync_at: nowIso,
        sync_frequency: frequency,
        records_synced: 800 + id.length * 53,
      };
      this.state.connections.push(conn);
    }
    this.touch("connections");
    return conn;
  }

  disconnectIntegration(id: string): IntegrationConnection {
    const conn = this.state.connections.find((c) => c.integration_id === id);
    if (!conn) throw new PlatformError(404, "Integration is not connected");
    conn.status = "disconnected";
    this.touch("connections");
    return conn;
  }

  syncIntegration(id: string): IntegrationConnection {
    const conn = this.state.connections.find((c) => c.integration_id === id);
    if (!conn) throw new PlatformError(404, "Connect the integration before syncing");
    if (conn.status === "disconnected") throw new PlatformError(400, "Integration is disconnected");
    conn.status = "connected";
    conn.last_sync_at = this.iso();
    conn.records_synced += 60 + id.length * 17;
    this.touch("connections");
    return conn;
  }

  // --------------------------------------------------------------------- cost
  costOverview(): CostOverview {
    return buildCostOverview(this.state, this.now());
  }

  costAction(id: string, action: string): CostFinding {
    const finding = this.state.costFindings.find((f) => f.id === id);
    if (!finding) throw new PlatformError(404, "Cost finding not found");
    const map: Record<string, CostFinding["status"]> = { apply: "applied", dismiss: "dismissed", reopen: "open", progress: "in_progress" };
    if (!(action in map)) throw new PlatformError(400, `Unknown cost action: ${action}`);
    finding.status = map[action];
    this.touch("costFindings");
    return finding;
  }

  analyzeCost(): CostOverview {
    const template = EXTRA_COST_TEMPLATES.find((t) => !this.state.costFindings.some((f) => f.title === t.title));
    if (!template) throw new PlatformError(400, "Analysis complete — every cost opportunity in the current catalogue has already been identified");
    const finding: CostFinding = { ...template, id: this.nextId("cost", this.state.costFindings.map((f) => f.id)), created_at: this.iso() };
    this.state.costFindings.unshift(finding);
    this.touch("costFindings");
    return this.costOverview();
  }

  // -------------------------------------------------------------- benchmarking
  benchmarkOverview(ctx: PlatformContext): BenchmarkOverview {
    return buildBenchmarkOverview(this.state, ctx, this.now());
  }

  // ---------------------------------------------------------------- cloud sync
  cloudSyncOverview(): CloudSyncOverview {
    return buildCloudSyncOverview(this.state, this.now());
  }

  connectCloud(input: Record<string, unknown>, actor: PlatformActor): CloudSyncConnection {
    const provider = String(input.provider ?? "");
    if (provider !== "microsoft365" && provider !== "google_workspace") throw new PlatformError(400, "Provider must be microsoft365 or google_workspace");
    const domain = String(input.tenant_domain ?? "").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9.-]*\.[a-z]{2,}$/.test(domain)) throw new PlatformError(400, "Enter a valid tenant domain, for example contoso.onmicrosoft.com");
    if (this.state.cloudConnections.some((c) => c.provider === provider && c.tenant_domain === domain && c.status !== "disconnected")) {
      throw new PlatformError(409, "This tenant domain is already connected");
    }
    const now = this.now();
    const label = provider === "microsoft365" ? "Microsoft 365" : "Google Workspace";
    const rootName = domain.split(".")[0].replace(/[-_]/g, " ").replace(/\b\w/g, (m) => m.toUpperCase());
    const users = 40 + (domain.length * 7) % 220;
    const devices = 18 + (domain.length * 5) % 140;
    const processed = 900 + domain.length * 137;
    const conn: CloudSyncConnection = {
      id: this.nextId("cloud", this.state.cloudConnections.map((c) => c.id)),
      provider,
      name: `${label} — ${rootName}`,
      status: "connected",
      tenant_domain: domain,
      last_sync_at: new Date(now).toISOString(),
      next_sync_at: new Date(now + 15 * 60_000).toISOString(),
      sync_frequency: "15 minutes",
      webhook_status: "active",
      records_synced: processed,
      users_synced: users,
      devices_synced: devices,
      features: { delta_sync: true, webhooks: true, aire_predictive: true },
    };
    this.state.cloudConnections.push(conn);
    this.state.cloudRuns.unshift({
      id: this.nextId("run", this.state.cloudRuns.map((r) => r.id)),
      provider,
      started_at: new Date(now - 22_000).toISOString(),
      completed_at: new Date(now).toISOString(),
      status: "completed",
      records_processed: processed,
      changes_detected: 4 + (domain.length % 9),
      duration_seconds: 22,
      trigger: "manual",
    });
    this.touch("cloudConnections");
    this.touch("cloudRuns");
    void actor;
    return conn;
  }

  syncCloud(id: string, actor: PlatformActor): CloudSyncRun {
    const conn = this.state.cloudConnections.find((c) => c.id === id);
    if (!conn) throw new PlatformError(404, "Cloud connection not found");
    if (conn.status === "disconnected") throw new PlatformError(400, "Reconnect this cloud before syncing");
    const now = this.now();
    const processed = 140 + Math.round(seeded(now % 1000 + conn.tenant_domain.length) * 420);
    const changes = 1 + (processed % 11);
    const run: CloudSyncRun = {
      id: this.nextId("run", this.state.cloudRuns.map((r) => r.id)),
      provider: conn.provider,
      started_at: new Date(now - 12_000).toISOString(),
      completed_at: new Date(now).toISOString(),
      status: "completed",
      records_processed: processed,
      changes_detected: changes,
      duration_seconds: 12,
      trigger: "manual",
    };
    conn.status = "connected";
    conn.last_sync_at = new Date(now).toISOString();
    conn.next_sync_at = new Date(now + 15 * 60_000).toISOString();
    conn.webhook_status = "active";
    conn.records_synced += processed;
    this.state.cloudRuns.unshift(run);
    this.touch("cloudConnections");
    this.touch("cloudRuns");
    void actor;
    return run;
  }

  disconnectCloud(id: string): CloudSyncConnection {
    const conn = this.state.cloudConnections.find((c) => c.id === id);
    if (!conn) throw new PlatformError(404, "Cloud connection not found");
    conn.status = "disconnected";
    conn.webhook_status = "inactive";
    conn.next_sync_at = null;
    this.touch("cloudConnections");
    return conn;
  }

  deleteCloud(id: string): null {
    const idx = this.state.cloudConnections.findIndex((c) => c.id === id);
    if (idx === -1) throw new PlatformError(404, "Cloud connection not found");
    this.state.cloudConnections.splice(idx, 1);
    this.touch("cloudConnections");
    return null;
  }

  // ------------------------------------------------------------------ runbooks
  runbookOperations(): RunbookOperationInfo[] {
    return RUNBOOK_OPERATIONS;
  }

  listRunbookRequests(): RunbookRequestView[] {
    return [...this.state.runbooks].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }

  submitRunbook(input: Record<string, unknown>, actor: PlatformActor): RunbookRequestView {
    const operation = String(input.operation ?? "") as RunbookOperationId;
    const op = RUNBOOK_OPERATIONS.find((o) => o.id === operation);
    if (!op) throw new PlatformError(400, "Unknown runbook operation");
    if (!op.allowed_roles.includes(actor.role)) throw new PlatformError(403, `Your role cannot request ${op.name}`);
    const serverId = String(input.server_id ?? "").trim();
    if (!serverId) throw new PlatformError(400, "Select a target server");
    const params = (input.parameters ?? {}) as Record<string, unknown>;
    for (const p of op.parameters) {
      if (p.required && (params[p.name] === undefined || params[p.name] === null || String(params[p.name]).trim() === "")) {
        throw new PlatformError(400, `Parameter "${p.label}" is required`);
      }
      if (p.type === "select" && params[p.name] !== undefined && p.options && !p.options.includes(String(params[p.name]))) {
        throw new PlatformError(400, `Parameter "${p.label}" must be one of: ${p.options.join(", ")}`);
      }
    }
    const nowIso = this.iso();
    const request: RunbookRequestView = {
      id: this.nextId("rb", this.state.runbooks.map((r) => r.id)),
      operation,
      operation_name: op.name,
      server_id: serverId,
      parameters: params,
      requested_by: actor.id,
      requester_name: actor.name,
      approved_by: null,
      status: "pending",
      started_at: null,
      completed_at: null,
      execution_time_ms: null,
      error_message: null,
      rollback_plan: op.rollback_plan,
      approval_note: null,
      created_at: nowIso,
      updated_at: nowIso,
    };
    this.state.runbooks.unshift(request);
    this.touch("runbooks");
    return request;
  }

  approveRunbook(id: string, actor: PlatformActor): RunbookRequestView {
    this.requireAdmin(actor, "Only administrators can approve runbook requests");
    const req = this.state.runbooks.find((r) => r.id === id);
    if (!req) throw new PlatformError(404, "Runbook request not found");
    if (req.status !== "pending") throw new PlatformError(400, "Only pending runbook requests can be approved");
    req.status = "approved";
    req.approved_by = actor.id;
    req.approval_note = `Approved by ${actor.name}`;
    req.updated_at = this.iso();
    this.touch("runbooks");
    return req;
  }

  executeRunbook(id: string, actor: PlatformActor): RunbookRequestView {
    if (actor.role !== "ADMIN" && actor.role !== "ENGINEER") throw new PlatformError(403, "Only administrators and engineers can execute runbooks");
    const req = this.state.runbooks.find((r) => r.id === id);
    if (!req) throw new PlatformError(404, "Runbook request not found");
    if (req.status !== "approved") throw new PlatformError(400, req.status === "pending" ? "Runbook request must be approved before execution" : "Runbook request has already been executed");
    const now = this.now();
    req.status = "completed";
    req.started_at = new Date(now).toISOString();
    req.completed_at = new Date(now + 1400).toISOString();
    req.execution_time_ms = 900 + req.operation.length * 41;
    req.updated_at = req.completed_at;
    this.touch("runbooks");
    return req;
  }

  // ------------------------------------------------------------------ command center
  commandCenterOverview(ctx: PlatformContext): CommandCenterOverview {
    return buildCommandCenterOverview(this.state, ctx, this.now());
  }

  setupGuide(): Array<{ id: string; title: string; description: string; category: string; estimated_minutes: number; done: boolean; link: string }> {
    return SETUP_GUIDE_STEPS.map((s) => ({ ...s, done: this.state.completedSetupSteps.includes(s.id) }));
  }

  toggleSetupStep(id: string, done: boolean): { id: string; done: boolean } {
    const step = SETUP_GUIDE_STEPS.find((s) => s.id === id);
    if (!step) throw new PlatformError(404, "Setup step not found");
    const has = this.state.completedSetupSteps.includes(id);
    if (done && !has) this.state.completedSetupSteps.push(id);
    if (!done && has) this.state.completedSetupSteps = this.state.completedSetupSteps.filter((s) => s !== id);
    this.touch("completedSetupSteps");
    return { id, done };
  }

  connectors(): Array<{ id: string; name: string; category: string; status: "connected" | "available" | "attention"; last_sync_at: string | null; description: string }> {
    const connByIntegration = new Map(this.state.connections.map((c) => [c.integration_id, c]));
    const featured = ["microsoft-365", "microsoft-intune", "microsoft-defender", "microsoft-teams", "google-workspace", "slack", "datadog", "jira-service-management", "crowdstrike", "aws", "servicenow", "okta"];
    const cloudByProvider = new Map(this.state.cloudConnections.map((c) => [c.provider, c]));
    return featured
      .map((id) => INTEGRATION_CATALOG.find((c) => c.id === id))
      .filter((d): d is NonNullable<typeof d> => Boolean(d))
      .map((def) => {
        const internal = connByIntegration.get(def.id);
        let status: "connected" | "available" | "attention" = "available";
        let lastSync: string | null = null;
        let lastSyncAt: string | null = null;
        if (internal) {
          status = internal.status === "connected" ? "connected" : internal.status === "error" ? "attention" : "available";
          lastSyncAt = internal.last_sync_at;
        }
        if (def.id === "microsoft-365" || def.id === "google-workspace") {
          const cloud = cloudByProvider.get(def.id === "microsoft-365" ? "microsoft365" : "google_workspace");
          if (cloud && cloud.status === "connected") {
            status = "connected";
            lastSyncAt = cloud.last_sync_at;
          }
        }
        return { id: def.id, name: def.name, category: def.category, status, last_sync_at: lastSyncAt, description: def.description };
      });
  }

  runSimulation(kind: "attack" | "stress", simulationId: string, ctx: PlatformContext, actor: PlatformActor): SimulationResult {
    const now = this.now();
    const id = this.nextId("sim", this.state.simulations.map((s) => s.id));
    const result = kind === "attack" ? attackSimulationResult(id, simulationId, now) : stressSimulationResult(id, simulationId, now);
    if (kind === "attack") {
      const names: Record<string, string> = { ransomware: "Ransomware (simulation)", phishing: "Credential phishing (simulation)", lateral: "Pass-the-hash lateral movement (simulation)", exfil: "DNS tunnelling exfiltration (simulation)" };
      const categories: Record<string, SecurityEvent["category"]> = { ransomware: "Malware", phishing: "Phishing", lateral: "Lateral Movement", exfil: "Data Exfiltration" };
      const mitre: Record<string, string> = { ransomware: "T1486", phishing: "T1566", lateral: "T1550", exfil: "T1048" };
      const severities: Record<string, RiskLevel> = { ransomware: "Critical", phishing: "High", lateral: "Critical", exfil: "High" };
      const simId = ["ransomware", "phishing", "lateral", "exfil"].includes(simulationId) ? simulationId : "ransomware";
      const eventId = this.nextId("sec", this.state.securityEvents.map((e) => e.id));
      const event: SecurityEvent = {
        id: eventId,
        title: names[simId],
        description: `Controlled attack simulation executed by ${actor.name} from the Command Center. ${result.summary}`,
        severity: severities[simId],
        status: "Contained",
        category: categories[simId],
        device_id: null,
        device_name: "LAB-SIM-01",
        user_email: null,
        source_ip: null,
        mitre_technique: mitre[simId],
        detected_at: result.created_at,
        resolved_at: null,
        confidence: 100,
        response_time_seconds: 9,
        actions_taken: [{ action: "simulation", at: result.created_at, by: actor.name, detail: "Attack simulation executed; defense layers responded as expected." }],
        created_at: result.created_at,
        updated_at: result.created_at,
      };
      this.state.securityEvents.unshift(event);
      result.created_event_id = eventId;
      this.touch("securityEvents");
    } else {
      const simId = ["cpu-surge", "memory-leak", "disk-fill", "network-latency"].includes(simulationId) ? simulationId : "cpu-surge";
      const predId = this.nextId("pred", this.state.predictions.map((p) => p.id));
      const targets: Record<string, { name: string; type: Prediction["target_type"]; metric: string; current: number; threshold: number; playbook: string | null; action: string }> = {
        "cpu-surge": { name: "srv-app-01", type: "server", metric: "cpu_percent", current: 95, threshold: 92, playbook: this.state.playbooks.find((p) => p.name.startsWith("High CPU"))?.id ?? null, action: "Review the High CPU remediation playbook and approve execution." },
        "memory-leak": { name: "srv-web-02", type: "server", metric: "memory_percent", current: 93, threshold: 95, playbook: null, action: "Restart the leaking worker and schedule an application update." },
        "disk-fill": { name: "srv-db-01", type: "server", metric: "disk_percent", current: 94, threshold: 98, playbook: this.state.playbooks.find((p) => p.name.startsWith("Disk space"))?.id ?? null, action: "Run the Disk space recovery playbook and archive WAL segments." },
        "network-latency": { name: "api-gateway", type: "service", metric: "latency_ms", current: 610, threshold: 500, playbook: this.state.playbooks.find((p) => p.name.startsWith("VPN"))?.id ?? null, action: "Inspect the database tier transit gateway and reroute traffic." },
      };
      const t = targets[simId];
      const prediction: Prediction = {
        id: predId,
        title: stressPredictionTitle(simId),
        description: `Raised by the Command Center stress test run by ${actor.name}. ${result.summary}`,
        target_name: t.name,
        target_type: t.type,
        metric: t.metric,
        current_value: t.current,
        threshold: t.threshold,
        trend: simId === "disk-fill" ? "+2.4%/hr" : simId === "memory-leak" ? "+7.2%/hr" : simId === "network-latency" ? "+45ms/15min" : "+6%/15min",
        risk_score: 86,
        confidence: 85,
        predicted_failure_at: new Date(now + (simId === "disk-fill" ? 6 : 3) * HOUR_MS).toISOString(),
        horizon_hours: simId === "disk-fill" ? 6 : 3,
        recommended_action: t.action,
        playbook_id: t.playbook,
        status: "active",
        factors: ["Generated by stress simulation", ...result.timeline.slice(1, 3).map((x) => x.label)],
        created_at: new Date(now).toISOString(),
      };
      this.state.predictions.unshift(prediction);
      result.created_prediction_id = predId;
      this.touch("predictions");
    }
    this.state.simulations.unshift(result);
    this.touch("simulations");
    void ctx;
    return result;
  }

  updateBrandingNoop(): void {
    /* placeholder kept for symmetry with older callers */
  }
}

export { RUNBOOK_OPERATIONS, clamp };
export { round as roundValue };
export type { PlatformActor as PlatformStoreActor };
export { avg as average };
