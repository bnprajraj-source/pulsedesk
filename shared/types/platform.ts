// PulseDesk AI-native platform domain types — AIDEO / AIRE modules.
// These mirror the tables added in supabase/migrations/202612300001_ai_native_platform.sql.

export type RiskLevel = "Low" | "Medium" | "High" | "Critical";

// ---------------------------------------------------------------------------
// Devices (Intune-style endpoint management)
// ---------------------------------------------------------------------------

export type DeviceType = "Laptop" | "Desktop" | "Server" | "Mobile" | "VM";
export type DeviceComplianceState = "Compliant" | "Non-compliant" | "Unknown";
export type DeviceStatus = "Online" | "Offline" | "At risk" | "Isolated";
export type DeviceSource = "intune" | "agent" | "manual" | "demo";

export interface Device {
  id: string;
  name: string;
  hostname: string;
  os: string;
  os_version: string;
  device_type: DeviceType;
  owner_name: string | null;
  owner_email: string | null;
  department: string | null;
  tenant_id?: string | null;
  tenant_name?: string | null;
  compliance_state: DeviceComplianceState;
  management_state: "Managed" | "Unmanaged";
  health_score: number;
  risk_score: number;
  cpu_percent: number;
  memory_percent: number;
  disk_percent: number;
  encryption_enabled: boolean;
  firewall_enabled: boolean;
  antivirus_enabled: boolean;
  patch_compliance_percent: number;
  last_check_in: string;
  last_sync_at: string | null;
  predicted_failure_risk: number;
  source: DeviceSource;
  status: DeviceStatus;
  created_at: string;
  updated_at: string;
}

export interface DeviceStats {
  total: number;
  online: number;
  offline: number;
  at_risk: number;
  isolated: number;
  compliant: number;
  unmanaged: number;
  avg_health: number;
  avg_risk: number;
}

// ---------------------------------------------------------------------------
// Security operations · assessment
// ---------------------------------------------------------------------------

export type SecurityEventStatus = "New" | "Investigating" | "Contained" | "Resolved" | "False Positive";
export type SecurityEventCategory =
  | "Malware"
  | "Phishing"
  | "Brute Force"
  | "Lateral Movement"
  | "Data Exfiltration"
  | "Privilege Escalation"
  | "Anomaly"
  | "Policy Violation";

export interface SecurityEventAction {
  action: string;
  at: string;
  by: string;
  detail?: string;
}

export interface SecurityEvent {
  id: string;
  title: string;
  description: string;
  severity: RiskLevel;
  status: SecurityEventStatus;
  category: SecurityEventCategory;
  device_id: string | null;
  device_name?: string | null;
  user_email: string | null;
  source_ip: string | null;
  mitre_technique: string | null;
  detected_at: string;
  resolved_at: string | null;
  confidence: number;
  response_time_seconds: number | null;
  actions_taken: SecurityEventAction[];
  created_at: string;
  updated_at: string;
}

export interface ThreatIndicator {
  id: string;
  indicator: string;
  type: "ip" | "domain" | "hash" | "url";
  threat_type: string;
  severity: RiskLevel;
  confidence: number;
  last_seen: string;
  source: string;
}

export interface ZeroTrustPillar {
  id: string;
  name: string;
  score: number;
  max_score: number;
  status: "Pass" | "Warning" | "Fail";
  detail: string;
  checks: Array<{ name: string; passed: boolean; detail?: string }>;
}

export interface SecurityOverview {
  posture_score: number;
  zero_trust_score: number;
  open_events: number;
  critical_events: number;
  contained_today: number;
  avg_response_seconds: number;
  detection_rate: number;
  pillars: ZeroTrustPillar[];
  events: SecurityEvent[];
  indicators: ThreatIndicator[];
  mitre_coverage: Array<{ tactic: string; coverage: number; detections: number }>;
}

export interface Vulnerability {
  id: string;
  cve_id: string;
  title: string;
  description: string;
  severity: RiskLevel;
  cvss: number;
  affected_assets: number;
  status: "Open" | "Patched" | "Mitigated";
  published_at: string;
}

export interface SecurityAssessment {
  score: number;
  grade: string;
  assessed_at: string;
  categories: Array<{ name: string; score: number; max_score: number; findings: number; summary: string }>;
  vulnerabilities: Vulnerability[];
  pen_test_summary: {
    last_test: string;
    critical: number;
    high: number;
    medium: number;
    low: number;
    scope: string;
    summary: string;
  };
  recommendations: Array<{
    id: string;
    title: string;
    description: string;
    impact: "High" | "Medium" | "Low";
    effort: "Low" | "Medium" | "High";
    priority: number;
    category: string;
  }>;
}

// ---------------------------------------------------------------------------
// Compliance · risk · governance
// ---------------------------------------------------------------------------

export type ControlStatus = "Compliant" | "Partial" | "Non-compliant" | "Not assessed";

export interface ComplianceControl {
  id: string;
  framework: string;
  control_ref: string;
  title: string;
  description: string;
  category: string;
  status: ControlStatus;
  owner: string | null;
  evidence: string | null;
  remediation_plan: string | null;
  last_checked_at: string | null;
  updated_at: string;
}

export interface ComplianceFramework {
  id: string;
  name: string;
  full_name: string;
  description: string;
  score: number;
  compliant: number;
  partial: number;
  non_compliant: number;
  total_controls: number;
  last_assessed: string | null;
}

export interface ComplianceOverview {
  overall_score: number;
  frameworks: ComplianceFramework[];
  controls: ComplianceControl[];
  remediated_this_month: number;
  last_audit: string | null;
}

export type RiskCategory = "Operational" | "Security" | "Compliance" | "Vendor" | "Strategic" | "Financial";
export type RiskStatus = "Open" | "Mitigating" | "Accepted" | "Closed";

export interface RiskItem {
  id: string;
  title: string;
  description: string;
  category: RiskCategory;
  likelihood: number;
  impact: number;
  score: number;
  level: RiskLevel;
  status: RiskStatus;
  owner: string | null;
  mitigation_plan: string | null;
  due_date: string | null;
  created_at: string;
  updated_at: string;
}

export interface GovernancePolicy {
  id: string;
  name: string;
  category: string;
  description: string;
  status: "Enforced" | "Draft" | "Review";
  compliance_rate: number;
  owner: string | null;
  last_reviewed_at: string | null;
  updated_at: string;
}

export interface RiskOverview {
  risks: RiskItem[];
  policies: GovernancePolicy[];
  total_risks: number;
  high_risks: number;
  avg_score: number;
  mitigated: number;
  heat_map: Array<{ likelihood: number; impact: number; count: number; risk_ids: string[] }>;
}

// ---------------------------------------------------------------------------
// Patch management
// ---------------------------------------------------------------------------

export type PatchOs = "Windows" | "macOS" | "Linux" | "Application";

export interface PatchItem {
  id: string;
  title: string;
  vendor: string;
  os: PatchOs;
  kb_id: string | null;
  cve_id: string | null;
  cvss: number;
  severity: RiskLevel;
  release_date: string;
  size_mb: number;
  requires_reboot: boolean;
  status: "Pending" | "Approved" | "Deployed" | "Failed" | "Rolled back";
  affected_devices: number;
  patched_devices: number;
  created_at: string;
}

export type PatchRing = "Canary" | "Pilot" | "Broad";
export type PatchDeploymentStatus = "Scheduled" | "In progress" | "Completed" | "Rolled back" | "Failed";

export interface PatchDeployment {
  id: string;
  name: string;
  patch_ids: string[];
  patch_titles?: string[];
  ring: PatchRing;
  status: PatchDeploymentStatus;
  scheduled_at: string;
  started_at: string | null;
  completed_at: string | null;
  success_count: number;
  failure_count: number;
  total_devices: number;
  rollback_on_failure: boolean;
  created_by: string | null;
  created_at: string;
}

export interface PatchingOverview {
  patches: PatchItem[];
  deployments: PatchDeployment[];
  stats: {
    total_patches: number;
    pending: number;
    deployed: number;
    failed: number;
    compliance_percent: number;
    devices_patched: number;
    devices_total: number;
    avg_cycle_hours: number;
    apps_supported: number;
  };
  os_coverage: Array<{ os: string; devices: number; compliance_percent: number; third_party_apps: number }>;
  trend: Array<{ bucket: string; compliant_percent: number }>;
}

// ---------------------------------------------------------------------------
// Copilot
// ---------------------------------------------------------------------------

export interface CopilotFact {
  label: string;
  value: string;
  source: string;
}

export interface CopilotAction {
  label: string;
  type: "link" | "create_ticket" | "run_playbook" | "view";
  target: string;
}

export interface CopilotReply {
  id: string;
  role: "assistant";
  content: string;
  intent: string;
  confidence: number;
  facts: CopilotFact[];
  suggestions: string[];
  actions: CopilotAction[];
  created_ticket?: { id: string; number: number; title: string } | null;
  generated_by: "rules" | "openai" | "anthropic";
  created_at: string;
}

export interface CopilotMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  reply?: CopilotReply;
  created_at: string;
}

export interface CopilotStatus {
  available: boolean;
  mode: "rules" | "llm";
  provider: string;
  model: string | null;
  message: string;
  capabilities: string[];
  example_prompts: string[];
}

// ---------------------------------------------------------------------------
// AIRE — Autonomous IT Reasoning Engine
// ---------------------------------------------------------------------------

export type AireAutonomyMode = "full" | "supervised" | "advisory";

export interface AireEvent {
  id: string;
  kind: "self_heal" | "prediction" | "escalation" | "playbook" | "ticket_triage";
  title: string;
  description: string;
  status: "auto_resolved" | "pending_approval" | "approved" | "rejected" | "observing";
  confidence: number;
  autonomy_level: "autonomous" | "supervised" | "advisory";
  source: string;
  entity_type: string | null;
  entity_id: string | null;
  created_at: string;
  resolved_at: string | null;
}

export interface Prediction {
  id: string;
  title: string;
  description: string;
  target_name: string;
  target_type: "server" | "device" | "service" | "tenant";
  metric: string;
  current_value: number;
  threshold: number;
  trend: string;
  risk_score: number;
  confidence: number;
  predicted_failure_at: string;
  horizon_hours: number;
  recommended_action: string;
  playbook_id: string | null;
  status: "active" | "acknowledged" | "resolved" | "dismissed";
  factors: string[];
  created_at: string;
}

export interface AireOverview {
  self_heals_today: number;
  autonomous_resolutions: number;
  pending_approvals: number;
  avg_confidence: number;
  hours_saved: number;
  automation_rate: number;
  autonomy_mode: AireAutonomyMode;
  events: AireEvent[];
  confidence_series: Array<{ bucket: string; confidence: number; resolutions: number; autonomous: number }>;
  recent_resolutions: Array<{ id: string; title: string; confidence: number; playbook: string; duration_seconds: number; resolved_at: string }>;
}

export interface AireLearningOverview {
  model: {
    name: string;
    version: string;
    accuracy: number;
    precision: number;
    recall: number;
    f1: number;
    last_trained_at: string;
    training_samples: number;
  };
  accuracy_series: Array<{ bucket: string; accuracy: number; precision: number; recall: number }>;
  feedback: { helpful: number; not_helpful: number; total: number; helpful_rate: number };
  knowledge: { articles: number; playbooks: number; resolved_incidents: number; learned_patterns: number; growth_30d: number };
  top_learned_patterns: Array<{ pattern: string; occurrences: number; confidence: number; last_seen: string }>;
  recent_feedback: Array<{ id: string; source: string; rating: "helpful" | "not_helpful"; comment: string; created_at: string }>;
}

export interface PlaybookStep {
  id: string;
  name: string;
  action: string;
  description: string;
  type: "check" | "script" | "approval" | "notification" | "remediation";
  timeout_seconds: number;
  continue_on_error: boolean;
  rollback_action?: string;
}

export interface Playbook {
  id: string;
  name: string;
  description: string;
  category: string;
  trigger: string;
  steps: PlaybookStep[];
  is_active: boolean;
  requires_approval: boolean;
  auto_execute: boolean;
  execution_count: number;
  success_rate: number;
  avg_duration_seconds: number;
  tags: string[];
  created_at: string;
  updated_at: string;
}

export interface PlaybookExecutionLog {
  step: string;
  status: "ok" | "failed" | "skipped" | "running";
  at: string;
  detail: string;
}

export type PlaybookExecutionStatus =
  | "pending_approval"
  | "queued"
  | "running"
  | "completed"
  | "failed"
  | "rolled_back"
  | "cancelled";

export interface PlaybookExecution {
  id: string;
  playbook_id: string;
  playbook_name?: string;
  triggered_by: string | null;
  target: string;
  incident_id: string | null;
  status: PlaybookExecutionStatus;
  current_step: number;
  total_steps: number;
  logs: PlaybookExecutionLog[];
  started_at: string | null;
  completed_at: string | null;
  duration_seconds: number | null;
  created_at: string;
}

export type RunbookOperationId =
  | "check-service-health"
  | "check-disk-space"
  | "verify-network-connectivity"
  | "restart-approved-service";

export interface RunbookOperationInfo {
  id: RunbookOperationId;
  name: string;
  description: string;
  destructive: boolean;
  allowed_roles: string[];
  timeout_seconds: number;
  parameters: Array<{ name: string; label: string; type: "string" | "number" | "select"; required: boolean; options?: string[]; placeholder?: string }>;
  rollback_plan: string | null;
}

export interface RunbookRequestView {
  id: string;
  operation: RunbookOperationId;
  operation_name?: string;
  server_id: string | null;
  parameters: Record<string, unknown>;
  requested_by: string | null;
  requester_name?: string | null;
  approved_by: string | null;
  status: "pending" | "approved" | "running" | "completed" | "failed" | "rolled_back";
  started_at: string | null;
  completed_at: string | null;
  execution_time_ms: number | null;
  error_message: string | null;
  rollback_plan: string | null;
  approval_note: string | null;
  created_at: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Maturity assessment (Gartner-style benchmark)
// ---------------------------------------------------------------------------

export interface MaturityQuestion {
  id: string;
  dimension: string;
  question: string;
  options: Array<{ label: string; score: number }>;
}

export interface MaturityDimension {
  id: string;
  name: string;
  description: string;
  score: number;
  max_score: number;
  level: string;
  peer_average: number;
  leader_score: number;
  gap: number;
  recommendations: string[];
}

export interface MaturityResult {
  overall_score: number;
  maturity_level: string;
  assessed_at: string;
  dimensions: MaturityDimension[];
  peer_comparison: Array<{ dimension: string; you: number; peer_average: number; leader: number }>;
  roadmap: Array<{ phase: string; title: string; months: string; items: string[] }>;
  answers?: Record<string, number>;
}

export interface MaturityOverview {
  latest: MaturityResult | null;
  history: Array<{ id: string; overall_score: number; maturity_level: string; created_at: string }>;
  questions: MaturityQuestion[];
  dimensions: Array<{ id: string; name: string; description: string }>;
}

// ---------------------------------------------------------------------------
// MSP dashboard · billing · branding
// ---------------------------------------------------------------------------

export type TenantPlan = "Starter" | "Professional" | "Enterprise";

export interface Tenant {
  id: string;
  name: string;
  slug: string;
  industry: string;
  plan: TenantPlan;
  endpoints: number;
  users: number;
  health_score: number;
  security_score: number;
  compliance_score: number;
  patch_compliance: number;
  open_tickets: number;
  open_alerts: number;
  mrr: number;
  status: "Active" | "Trial" | "Suspended";
  primary_contact: string;
  primary_email: string;
  region: string;
  renewal_date: string;
  created_at: string;
}

export interface TenantInvoice {
  id: string;
  tenant_id: string;
  tenant_name?: string;
  number: string;
  period: string;
  amount: number;
  status: "Paid" | "Due" | "Overdue" | "Draft";
  issued_at: string;
  due_at: string;
  paid_at: string | null;
  line_items: Array<{ description: string; quantity: number; unit_price: number; amount: number }>;
}

export interface MspOverview {
  tenants: Tenant[];
  invoices: TenantInvoice[];
  stats: {
    active_tenants: number;
    trial_tenants: number;
    total_endpoints: number;
    total_users: number;
    open_tickets: number;
    avg_health_score: number;
    patch_compliance: number;
    monthly_revenue: number;
    revenue_growth_percent: number;
    overdue_invoices: number;
  };
  revenue_series: Array<{ bucket: string; revenue: number; costs: number }>;
  plan_distribution: Array<{ plan: string; count: number }>;
}

export interface BrandingSettings {
  brand_name: string;
  logo_text: string;
  primary_color: string;
  secondary_color: string;
  custom_domain: string | null;
  support_email: string;
  support_url: string | null;
  footer_text: string;
  portal_headline: string;
  updated_at: string;
}

// ---------------------------------------------------------------------------
// Integrations marketplace
// ---------------------------------------------------------------------------

export type IntegrationCategory =
  | "ITSM & Ticketing"
  | "RMM & Monitoring"
  | "Microsoft Ecosystem"
  | "Cloud Platforms"
  | "Security & Compliance"
  | "Communication"
  | "Identity & Access"
  | "Productivity"
  | "Developer Tools";

export interface IntegrationDefinition {
  id: string;
  name: string;
  category: IntegrationCategory;
  description: string;
  capabilities: string[];
  initials: string;
  color: string;
  popular: boolean;
  setup_minutes: number;
  auth_type: "oauth" | "api_key" | "webhook" | "smtp";
}

export interface IntegrationConnection {
  id: string;
  integration_id: string;
  status: "connected" | "error" | "disconnected";
  account_label: string | null;
  connected_by: string | null;
  connected_at: string | null;
  last_sync_at: string | null;
  sync_frequency: string;
  records_synced: number;
}

export interface MarketplaceOverview {
  catalog: IntegrationDefinition[];
  connections: IntegrationConnection[];
  categories: Array<{ name: string; count: number }>;
  stats: { total: number; connected: number; available: number; categories: number; avg_setup_minutes: number };
}

// ---------------------------------------------------------------------------
// Cost optimization · benchmarking · cloud sync
// ---------------------------------------------------------------------------

export interface CostFinding {
  id: string;
  category: "Licensing" | "Compute" | "Storage" | "SaaS" | "Cloud" | "Network";
  title: string;
  description: string;
  resource: string;
  tenant_id: string | null;
  tenant_name?: string | null;
  current_monthly_cost: number;
  projected_monthly_savings: number;
  projected_annual_savings: number;
  effort: "Low" | "Medium" | "High";
  risk: RiskLevel;
  status: "open" | "in_progress" | "applied" | "dismissed";
  recommendation: string;
  created_at: string;
}

export interface CostOverview {
  findings: CostFinding[];
  stats: {
    total_monthly_spend: number;
    total_identified_savings: number;
    total_annual_savings: number;
    applied_savings: number;
    open_findings: number;
    applied_findings: number;
    avg_savings_percent: number;
  };
  spend_breakdown: Array<{ category: string; spend: number; potential_savings: number }>;
  trend: Array<{ bucket: string; spend: number; savings: number }>;
}

export interface BenchmarkEntry {
  id: string;
  name: string;
  is_you: boolean;
  industry: string;
  health_score: number;
  security_score: number;
  compliance_score: number;
  patch_compliance: number;
  mttr_hours: number;
  automation_rate: number;
  user_sentiment: number;
  overall_score: number;
}

export interface BenchmarkOverview {
  cohort: string;
  generated_at: string;
  entries: BenchmarkEntry[];
  industry_averages: {
    health_score: number;
    security_score: number;
    compliance_score: number;
    patch_compliance: number;
    mttr_hours: number;
    automation_rate: number;
    user_sentiment: number;
    overall_score: number;
  };
  leaders: BenchmarkOverview["industry_averages"];
  you: BenchmarkEntry | null;
  percentiles: Array<{
    metric: string;
    label: string;
    value: number;
    industry_avg: number;
    leader: number;
    percentile: number;
    unit: string;
    higher_is_better: boolean;
  }>;
  improvement_plan: Array<{ area: string; gap: string; priority: "High" | "Medium" | "Low"; actions: string[]; expected_impact: string }>;
}

export interface CloudSyncConnection {
  id: string;
  provider: "microsoft365" | "google_workspace";
  name: string;
  status: "connected" | "disconnected" | "syncing" | "error";
  tenant_domain: string;
  last_sync_at: string | null;
  next_sync_at: string | null;
  sync_frequency: string;
  webhook_status: "active" | "pending" | "inactive";
  records_synced: number;
  users_synced: number;
  devices_synced: number;
  features: { delta_sync: boolean; webhooks: boolean; aire_predictive: boolean };
}

export interface CloudSyncRun {
  id: string;
  provider: "microsoft365" | "google_workspace";
  started_at: string;
  completed_at: string | null;
  status: "completed" | "running" | "failed";
  records_processed: number;
  changes_detected: number;
  duration_seconds: number;
  trigger: "scheduled" | "manual" | "webhook";
}

export interface CloudSyncOverview {
  connections: CloudSyncConnection[];
  runs: CloudSyncRun[];
  stats: {
    total_users: number;
    total_devices: number;
    connected_clouds: number;
    last_sync_at: string | null;
    sync_success_rate: number;
    changes_today: number;
  };
  pipeline: Array<{ stage: string; description: string; status: "active" | "idle" | "pending" }>;
}

// ---------------------------------------------------------------------------
// Command center · Mythos defense · simulations
// ---------------------------------------------------------------------------

export interface DefenseLayer {
  id: string;
  layer: number;
  name: string;
  description: string;
  score: number;
  status: "operational" | "degraded" | "at_risk";
  signals: number;
  blocked: number;
}

export interface CommandCenterOverview {
  generated_at: string;
  organization_name: string;
  infrastructure_score: number;
  device_health_score: number;
  security_score: number;
  compliance_score: number;
  automation_rate: number;
  mri_score: number;
  mri_label: string;
  defense_layers: DefenseLayer[];
  stats: {
    devices: number;
    devices_online: number;
    devices_at_risk: number;
    active_alerts: number;
    critical_alerts: number;
    open_tickets: number;
    sla_breached: number;
    open_incidents: number;
    self_heals_today: number;
    pending_approvals: number;
    active_predictions: number;
    patch_compliance: number;
    connected_integrations: number;
  };
  alerts: Array<{ id: string; title: string; severity: RiskLevel; status: string; source: string; at: string }>;
  ticket_queue: Array<{ id: string; number: number; title: string; priority: string; status: string; due_at: string | null; overdue: boolean }>;
  health_series: Array<{ bucket: string; health: number; security: number; compliance: number }>;
  priorities: Array<{ id: string; title: string; severity: RiskLevel; module: string; reason: string; action_label: string; link: string }>;
  simulations: {
    attack: Array<{ id: string; name: string; description: string; severity: RiskLevel; mitre: string }>;
    stress: Array<{ id: string; name: string; description: string; intensity: string }>;
  };
}

export interface SimulationResult {
  id: string;
  simulation_id: string;
  name: string;
  kind: "attack" | "stress";
  status: "completed";
  summary: string;
  timeline: Array<{ at_offset_seconds: number; label: string; status: "completed" | "blocked" | "detected" | "mitigated"; detail: string }>;
  metrics: Record<string, string | number>;
  created_event_id?: string | null;
  created_prediction_id?: string | null;
  created_at: string;
}

export interface SetupGuideStep {
  id: string;
  title: string;
  description: string;
  category: string;
  estimated_minutes: number;
  done: boolean;
  link: string;
}

export interface ConnectorStatus {
  id: string;
  name: string;
  category: string;
  status: "connected" | "available" | "attention";
  last_sync_at: string | null;
  description: string;
}
