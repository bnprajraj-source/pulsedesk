// Shared runtime model for the AI-native platform modules. Imported by both the
// Express API (real mode) and the in-browser demo backend so every feature has
// one implementation of its business logic.
import type {
  AireAutonomyMode,
  AireEvent,
  BrandingSettings,
  CloudSyncConnection,
  CloudSyncRun,
  ComplianceControl,
  CostFinding,
  Device,
  GovernancePolicy,
  IntegrationConnection,
  PatchDeployment,
  PatchItem,
  Playbook,
  PlaybookExecution,
  Prediction,
  RiskItem,
  RunbookRequestView,
  SecurityEvent,
  SimulationResult,
  Tenant,
  TenantInvoice,
  ThreatIndicator,
  Vulnerability,
} from "../types/platform";
import type { UserRole } from "../types/index";

export interface AireFeedbackRow {
  id: string;
  source: string;
  rating: "helpful" | "not_helpful";
  comment: string;
  target_id?: string | null;
  created_at: string;
}

export interface AireResolution {
  id: string;
  title: string;
  confidence: number;
  playbook: string;
  duration_seconds: number;
  resolved_at: string;
}

export interface MaturityAssessmentRow {
  id: string;
  created_at: string;
  answers: Record<string, number>;
}

export interface PlatformState {
  devices: Device[];
  securityEvents: SecurityEvent[];
  indicators: ThreatIndicator[];
  vulnerabilities: Vulnerability[];
  controls: ComplianceControl[];
  risks: RiskItem[];
  policies: GovernancePolicy[];
  patches: PatchItem[];
  deployments: PatchDeployment[];
  playbooks: Playbook[];
  executions: PlaybookExecution[];
  predictions: Prediction[];
  aireEvents: AireEvent[];
  aireResolutions: AireResolution[];
  feedback: AireFeedbackRow[];
  tenants: Tenant[];
  invoices: TenantInvoice[];
  costFindings: CostFinding[];
  connections: IntegrationConnection[];
  cloudConnections: CloudSyncConnection[];
  cloudRuns: CloudSyncRun[];
  branding: BrandingSettings;
  maturityAssessments: MaturityAssessmentRow[];
  simulations: SimulationResult[];
  completedSetupSteps: string[];
  autonomyMode: AireAutonomyMode;
  runbooks: RunbookRequestView[];
  counters: Record<string, number>;
}

/** Live operational context supplied by the host (demo backend or Express). */
export interface PlatformContext {
  organizationName: string;
  servers: Array<{
    id: string;
    name: string;
    environment?: string;
    status?: string;
    cpu_percent?: number;
    memory_percent?: number;
    disk_percent?: number;
  }>;
  alerts: Array<{
    id: string;
    message: string;
    severity: string;
    status: string;
    source?: string;
    at: string;
    server_id?: string | null;
  }>;
  tickets: Array<{
    id: string;
    number: number;
    title: string;
    priority: string;
    status: string;
    due_at?: string | null;
    created_at?: string;
    description?: string | null;
    category?: string;
    requester_name?: string | null;
    assignee_name?: string | null;
    assignee_id?: string | null;
  }>;
  incidents: Array<{
    id: string;
    title: string;
    status: string;
    severity?: string;
    created_at?: string;
    description?: string | null;
    root_cause?: string | null;
    server_id?: string | null;
  }>;
  user: { id: string; name: string; email: string; role: UserRole | string };
  /** Optional live ticket creator used by Copilot's conversational ticketing. */
  createTicket?: (input: {
    title: string;
    description: string;
    priority: "Low" | "Medium" | "High" | "Critical";
    category: string;
  }) => Promise<{ id: string; number: number; title: string }> | { id: string; number: number; title: string };
}

export interface PlatformRequest {
  method: string;
  /** Full API path, e.g. `/api/devices/dev-1/action`. */
  path: string;
  params: URLSearchParams;
  body: Record<string, unknown>;
  user: { id: string; name: string; email: string; role: string };
}

export class PlatformError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
    this.name = "PlatformError";
  }
}

export type CollectionKey = Exclude<keyof PlatformState, "branding" | "autonomyMode" | "counters" | "completedSetupSteps">;

export type PlatformChangeListener = (collection: keyof PlatformState) => void;
