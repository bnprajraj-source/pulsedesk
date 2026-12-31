// PulseDesk shared domain types — used by web, mobile and server.
// These mirror the PostgreSQL schema in supabase/migrations.

export type UserRole = "ADMIN" | "ENGINEER" | "EMPLOYEE" | "VIEWER";
export type TicketStatus = "Open" | "In Progress" | "Pending" | "Resolved" | "Closed";
export type TicketPriority = "Low" | "Medium" | "High" | "Critical";
export type IncidentStatus = "Investigating" | "Identified" | "Monitoring" | "Resolved" | "Closed";
export type AlertStatus = "Open" | "Acknowledged" | "Resolved" | "Escalated";
export type AlertType =
  | "CPU_THRESHOLD"
  | "MEMORY_THRESHOLD"
  | "DISK_THRESHOLD"
  | "SERVER_DOWN"
  | "WEBSITE_DOWN"
  | "API_RESPONSE_TIME";
export type MetricSource = "agent" | "probe" | "demo";
export type TopologyNodeKind = "SERVER" | "APPLICATION" | "BUSINESS_SERVICE" | "DATABASE" | "NETWORK";
export type TopologyHealth = "HEALTHY" | "DOWN" | "IMPACTED" | "UNKNOWN" | "DISABLED";
export type ResourceCriticality = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
export type DependencyRelation = "DEPENDS_ON" | "HOSTED_ON" | "CONNECTS_TO" | "DATA_STORED_IN";

export interface Profile {
  id: string;
  full_name: string;
  email: string;
  role: UserRole;
  avatar_url: string | null;
  is_active: boolean;
  /** Tenant the profile belongs to (null for legacy / demo profiles). */
  organization_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface Ticket {
  id: string;
  number: number;
  title: string;
  description: string | null;
  category: string;
  priority: TicketPriority;
  status: TicketStatus;
  requester_id: string;
  assignee_id: string | null;
  sla_policy_id: string | null;
  due_at: string | null;
  resolved_at: string | null;
  archived_at: string | null;
  created_at: string;
  updated_at: string;
  requester?: Pick<Profile, "id" | "full_name" | "email"> | null;
  assignee?: Pick<Profile, "id" | "full_name" | "email"> | null;
  organization_id?: string;
  feedback?: TicketFeedback | null;
}

export interface TicketFeedback {
  id: string;
  ticket_id: string;
  requester_id: string;
  rating: number; // 1-5 scale
  title: string;
  comment: string | null;
  is_anonymous: boolean;
  created_at: string;
  updated_at: string;
  requester?: Pick<Profile, "id" | "full_name" | "email"> | null;
}

export interface TicketComment {
  id: string;
  ticket_id: string;
  author_id: string;
  body: string;
  created_at: string;
  author?: Pick<Profile, "id" | "full_name" | "avatar_url"> | null;
}

export interface TicketAttachment {
  id: string;
  ticket_id: string;
  uploader_id: string;
  file_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  created_at: string;
}

export interface Server {
  id: string;
  name: string;
  hostname: string;
  environment: string;
  cpu_threshold: number;
  memory_threshold: number;
  disk_threshold: number;
  response_time_threshold_ms: number;
  criticality: ResourceCriticality;
  health_check_url: string | null;
  is_active: boolean;
  status_page_enabled?: boolean;
  created_at: string;
  updated_at: string;
  latest_metric?: ServerMetric | null;
  latest_agent_metric?: ServerMetric | null;
  agent_connected?: boolean;
  agent_last_seen_at?: string | null;
  organization_id?: string;
}

export interface TopologyNode {
  id: string;
  resource_id: string;
  kind: TopologyNodeKind;
  name: string;
  description: string | null;
  criticality: ResourceCriticality;
  health: TopologyHealth;
  last_seen_at: string | null;
  simulated: boolean;
  single_point_of_failure_candidate: boolean;
}

export interface TopologyEdge {
  id: string;
  from_node_id: string;
  to_node_id: string;
  relation_type: DependencyRelation;
  created_at: string;
}

export interface TopologyResponse {
  nodes: TopologyNode[];
  edges: TopologyEdge[];
}

export interface ServerMetric {
  id: string;
  server_id: string;
  organization_id?: string;
  cpu_percent: number;
  memory_percent: number;
  disk_percent: number;
  network_rx_bytes: number;
  network_tx_bytes: number;
  uptime_seconds: number;
  api_response_time_ms: number | null;
  is_available: boolean;
  source: MetricSource;
  collected_at: string;
}

export interface Incident {
  id: string;
  title: string;
  description: string | null;
  priority: TicketPriority;
  status: IncidentStatus;
  root_cause: string | null;
  resolution_notes: string | null;
  server_id: string | null;
  organization_id?: string;
  assignee_id: string | null;
  related_ticket_id: string | null;
  is_public?: boolean;
  started_at: string;
  resolved_at: string | null;
  created_at: string;
  updated_at: string;
  server?: Pick<Server, "id" | "name" | "organization_id"> | null;
  assignee?: Pick<Profile, "id" | "full_name"> | null;
  related_ticket?: Pick<Ticket, "id" | "number" | "title"> | null;
  alerts?: Array<
    Pick<Alert, "id" | "server_id" | "alert_type" | "severity" | "message" | "status" | "opened_at" | "resolved_at"> & {
      server?: Pick<Server, "id" | "name" | "organization_id"> | null;
    }
  >;
}

export interface IncidentComment {
  id: string;
  incident_id: string;
  author_id: string;
  body: string;
  created_at: string;
  author?: Pick<Profile, "id" | "full_name" | "avatar_url"> | null;
}

export interface AlertAssignment {
  id: string;
  alert_id: string;
  user_id: string;
  role: UserRole;
  assigned_at: string;
  acknowledged_at: string | null;
  acknowledged: boolean;
  created_at: string;
}

export interface Alert {
  id: string;
  server_id: string | null;
  incident_id: string | null;
  organization_id?: string;
  alert_type: AlertType | string;
  severity: TicketPriority;
  message: string;
  status: AlertStatus;
  acknowledged_by: string | null;
  acknowledged_at: string | null;
  escalated_at: string | null;
  opened_at: string;
  resolved_at: string | null;
  assigned_to?: AlertAssignment | null;
  server?: Pick<Server, "id" | "name" | "organization_id"> | null;
  acknowledged_by_profile?: Pick<Profile, "id" | "full_name"> | null;
  source?: MetricSource;
}

export interface Notification {
  id: string;
  recipient_id: string;
  organization_id?: string;
  title: string;
  body: string | null;
  link: string | null;
  is_read: boolean;
  created_at: string;
}

export interface SlaPolicy {
  id: string;
  name: string;
  priority: TicketPriority;
  response_minutes: number;
  resolution_minutes: number;
  is_active: boolean;
  created_at: string;
  organization_id?: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  organization_id?: string;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  created_at: string;
  actor?: Pick<Profile, "id" | "full_name" | "email"> | null;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  size: number;
  total: number;
}

// ---------------------------------------------------------------------------
// Knowledge base · Assets · Change management · Portal · Status page
// ---------------------------------------------------------------------------

export type AssetType =
  | "Laptop"
  | "Desktop"
  | "Server"
  | "Monitor"
  | "Printer"
  | "Network"
  | "Mobile"
  | "Software License"
  | "Other";
export type AssetStatus = "In Stock" | "In Use" | "Under Repair" | "Retired" | "Lost";
export type ChangeType = "Standard" | "Normal" | "Emergency";
export type ChangeRisk = "Low" | "Medium" | "High";
export type ChangeStatus =
  | "Draft"
  | "Pending Approval"
  | "Approved"
  | "Rejected"
  | "Scheduled"
  | "Implementing"
  | "Completed"
  | "Failed"
  | "Backed Out"
  | "Cancelled";
export type PortalRequestStatus = "Submitted" | "In Review" | "In Progress" | "Resolved" | "Closed";
export type PublicComponentStatus = "operational" | "degraded" | "outage" | "maintenance";

export interface KbArticle {
  id: string;
  title: string;
  category: string;
  body: string;
  tags: string[];
  author_id: string | null;
  is_published: boolean;
  view_count: number;
  helpful_count: number;
  not_helpful_count: number;
  created_at: string;
  updated_at: string;
  organization_id?: string;
  author?: Pick<Profile, "id" | "full_name"> | null;
}

export interface Asset {
  id: string;
  asset_tag: string;
  name: string;
  type: AssetType;
  status: AssetStatus;
  manufacturer: string | null;
  model: string | null;
  serial_number: string | null;
  location: string | null;
  assigned_to: string | null;
  purchase_date: string | null;
  warranty_expiry: string | null;
  cost: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  organization_id?: string;
  assignee?: Pick<Profile, "id" | "full_name" | "email"> | null;
}

export interface ChangeRequest {
  id: string;
  title: string;
  description: string | null;
  affected_service: string | null;
  change_type: ChangeType;
  risk_level: ChangeRisk;
  status: ChangeStatus;
  implementation_plan: string | null;
  rollback_plan: string | null;
  requested_by: string | null;
  assignee_id: string | null;
  approver_id: string | null;
  decision_notes: string | null;
  approved_at: string | null;
  scheduled_start: string | null;
  scheduled_end: string | null;
  implemented_at: string | null;
  created_at: string;
  updated_at: string;
  organization_id?: string;
  requester?: Pick<Profile, "id" | "full_name" | "email"> | null;
  approver?: Pick<Profile, "id" | "full_name"> | null;
  assignee?: Pick<Profile, "id" | "full_name"> | null;
}

export interface MaintenanceWindow {
  id: string;
  title: string;
  description: string | null;
  server_id: string | null;
  organization_id?: string;
  starts_at: string;
  ends_at: string;
  is_public: boolean;
  created_by: string | null;
  created_at: string;
}

export interface PortalRequest {
  id: string;
  reference: string;
  name: string;
  email: string;
  subject: string;
  description: string;
  category: string;
  priority: TicketPriority;
  status: PortalRequestStatus;
  linked_ticket_id: string | null;
  created_at: string;
  updated_at: string;
  organization_id?: string;
  linked_ticket?: Pick<Ticket, "id" | "number" | "title" | "status"> | null;
}

export interface PublicStatusComponent {
  id: string;
  name: string;
  environment: string;
  status: PublicComponentStatus;
  organization_id?: string;
}

export interface PublicStatus {
  overall: "operational" | "degraded" | "outage";
  generated_at: string;
  components: PublicStatusComponent[];
  active_incidents: Array<{
    id: string;
    title: string;
    status: IncidentStatus;
    priority: TicketPriority;
    started_at: string;
    resolved_at: string | null;
    organization_id?: string;
  }>;
  upcoming_maintenance: Array<{
    id: string;
    title: string;
    description: string | null;
    starts_at: string;
    ends_at: string;
    organization_id?: string;
  }>;
}

export interface TicketStats {
  total: number;
  open: number;
  in_progress: number;
  pending: number;
  resolved: number;
  closed: number;
  by_priority: Record<TicketPriority, number>;
  by_category: Array<{ category: string; count: number }>;
  organization_id?: string;
}

export interface AnalyticsOverview {
  tickets: TicketStats;
  incidents: { total: number; active: number; resolved: number; mttr_hours: number | null };
  alerts: { total: number; open: number; critical: number };
  uptime_percent: number | null;
  sla: { compliance_percent: number | null; breached: number; within_sla: number };
  organization_id?: string;
}

export interface EngineerPerformanceRow {
  engineer_id: string;
  full_name: string;
  assigned: number;
  resolved: number;
  avg_resolution_hours: number | null;
  open_critical: number;
  organization_id?: string;
}

export interface TrendPoint {
  bucket: string;
  count: number;
  organization_id?: string;
}

/** Server → client Socket.IO event map. Single real-time transport for operational events. */
export interface ServerToClientEvents {
  "notification": (payload: Notification) => void;
  "alert:new": (payload: Alert) => void;
  "alert:updated": (payload: Alert) => void;
  "ticket:created": (payload: Ticket) => void;
  "ticket:updated": (payload: Ticket) => void;
  "incident:created": (payload: Incident) => void;
  "incident:updated": (payload: Incident) => void;
  "metric:new": (payload: ServerMetric) => void;
  "topology:updated": () => void;
}

export interface ClientToServerEvents {
  "join:dashboard": () => void;
}

// AI-native platform modules (AIDEO / AIRE / security / compliance / MSP …)
export * from "./platform";
