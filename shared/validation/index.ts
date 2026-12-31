// PulseDesk shared validation — Zod schemas used by the Express API and both clients.
import { z } from "zod";
import {
  ALERT_STATUSES,
  ALERT_TYPES,
  ASSET_STATUSES,
  ASSET_TYPES,
  CHANGE_RISKS,
  CHANGE_STATUSES,
  CHANGE_TYPES,
  INCIDENT_STATUSES,
  KB_CATEGORIES,
  PORTAL_REQUEST_STATUSES,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  USER_ROLES,
  MAX_ATTACHMENT_BYTES,
} from "../constants";

export const uuid = z.string().uuid();

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  size: z.coerce.number().int().min(1).max(100).default(20),
});

export const dateRangeSchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const profileUpdateSchema = z.object({
  full_name: z.string().trim().min(2).max(100),
  avatar_url: z.string().url().nullable().optional(),
});

export const ticketCreateSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().max(5000).optional().nullable(),
  category: z.enum(TICKET_CATEGORIES as unknown as [string, ...string[]]).default("General"),
  priority: z.enum(TICKET_PRIORITIES as unknown as [string, ...string[]]).default("Medium"),
  assignee_id: uuid.nullable().optional(),
});

export const ticketUpdateSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  category: z.enum(TICKET_CATEGORIES as unknown as [string, ...string[]]).optional(),
  priority: z.enum(TICKET_PRIORITIES as unknown as [string, ...string[]]).optional(),
  status: z.enum(TICKET_STATUSES as unknown as [string, ...string[]]).optional(),
  assignee_id: uuid.nullable().optional(),
});

export const ticketQuerySchema = paginationSchema.extend({
  status: z.enum(TICKET_STATUSES as unknown as [string, ...string[]]).optional(),
  priority: z.enum(TICKET_PRIORITIES as unknown as [string, ...string[]]).optional(),
  category: z.string().max(100).optional(),
  assignee_id: uuid.optional(),
  requester_id: uuid.optional(),
  search: z.string().max(200).optional(),
  sort: z.enum(["created_at", "updated_at", "priority", "status"]).default("created_at"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export const commentCreateSchema = z.object({
  body: z.string().trim().min(1).max(5000),
});

export const attachmentCreateSchema = z.object({
  file_name: z.string().trim().min(1).max(255),
  mime_type: z.string().min(3).max(150),
  content_base64: z.string().min(1),
  size_bytes: z.coerce.number().int().positive().max(MAX_ATTACHMENT_BYTES),
});

export const incidentCreateSchema = z.object({
  title: z.string().trim().min(3).max(200),
  description: z.string().max(5000).optional().nullable(),
  priority: z.enum(TICKET_PRIORITIES as unknown as [string, ...string[]]).default("High"),
  server_id: uuid.optional().nullable(),
  assignee_id: uuid.optional().nullable(),
  related_ticket_id: uuid.optional().nullable(),
});

export const incidentUpdateSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().max(5000).nullable().optional(),
  priority: z.enum(TICKET_PRIORITIES as unknown as [string, ...string[]]).optional(),
  status: z.enum(INCIDENT_STATUSES as unknown as [string, ...string[]]).optional(),
  assignee_id: uuid.nullable().optional(),
  related_ticket_id: uuid.nullable().optional(),
  root_cause: z.string().max(5000).nullable().optional(),
  resolution_notes: z.string().max(5000).nullable().optional(),
  is_public: z.boolean().optional(),
});

export const incidentQuerySchema = z.object({
  status: z.enum(INCIDENT_STATUSES as unknown as [string, ...string[]]).optional(),
  priority: z.enum(TICKET_PRIORITIES as unknown as [string, ...string[]]).optional(),
  server_id: uuid.optional(),
});

export const alertQuerySchema = z.object({
  status: z.enum(ALERT_STATUSES as unknown as [string, ...string[]]).optional(),
  severity: z.enum(TICKET_PRIORITIES as unknown as [string, ...string[]]).optional(),
  alert_type: z.enum(ALERT_TYPES as unknown as [string, ...string[]]).optional(),
  server_id: uuid.optional(),
  organization_id: uuid.optional(),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const serverCreateSchema = z.object({
  name: z.string().trim().min(2).max(80).regex(/^[a-zA-Z0-9._-]+$/, "Use letters, numbers, dot, dash or underscore"),
  hostname: z.string().trim().min(1).max(200),
  environment: z.string().trim().min(1).max(50).default("production"),
  health_check_url: z.string().url().nullable().optional(),
  cpu_threshold: z.coerce.number().min(1).max(100).default(85),
  memory_threshold: z.coerce.number().min(1).max(100).default(90),
  disk_threshold: z.coerce.number().min(1).max(100).default(90),
  response_time_threshold_ms: z.coerce.number().int().min(50).max(60000).default(1500),
  criticality: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  status_page_enabled: z.boolean().default(false),
});

export const serverUpdateSchema = serverCreateSchema.partial().omit({ name: true }).extend({
  is_active: z.boolean().optional(),
});

export const topologyServiceCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  kind: z.enum(["APPLICATION", "BUSINESS_SERVICE", "DATABASE", "NETWORK"]),
  description: z.string().trim().max(1000).nullable().optional(),
  criticality: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
});

const topologyNodeId = z.string().regex(
  /^(server|service):[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
  "Expected a registered server or service ID",
);

export const topologyDependencyCreateSchema = z.object({
  from_node_id: topologyNodeId,
  to_node_id: topologyNodeId,
  relation_type: z.enum(["DEPENDS_ON", "HOSTED_ON", "CONNECTS_TO", "DATA_STORED_IN"]),
}).refine((value) => value.from_node_id !== value.to_node_id, {
  message: "A resource cannot depend on itself",
  path: ["to_node_id"],
});

/** Payload posted by monitoring agents to POST /api/agents/metrics. */
export const agentMetricSchema = z.object({
  server_name: z.string().trim().min(2).max(80),
  hostname: z.string().trim().max(200).optional(),
  cpu_percent: z.coerce.number().min(0).max(100),
  memory_percent: z.coerce.number().min(0).max(100),
  disk_percent: z.coerce.number().min(0).max(100),
  network_rx_bytes: z.coerce.number().nonnegative(),
  network_tx_bytes: z.coerce.number().nonnegative(),
  uptime_seconds: z.coerce.number().nonnegative(),
  is_available: z.boolean(),
  api_response_time_ms: z.coerce.number().nonnegative().optional(),
  source: z.enum(["agent", "probe"]).default("agent"),
});

export const slaPolicyUpsertSchema = z.object({
  name: z.string().trim().min(2).max(100),
  priority: z.enum(TICKET_PRIORITIES as unknown as [string, ...string[]]),
  response_minutes: z.coerce.number().int().min(1).max(10080),
  resolution_minutes: z.coerce.number().int().min(1).max(43200),
  is_active: z.boolean().default(true),
});

export const adminProfileUpdateSchema = z.object({
  role: z.enum(USER_ROLES as unknown as [string, ...string[]]).optional(),
  is_active: z.boolean().optional(),
  full_name: z.string().trim().min(2).max(100).optional(),
});

export const adminProfileQuerySchema = paginationSchema.extend({
  role: z.enum(USER_ROLES as unknown as [string, ...string[]]).optional(),
  search: z.string().max(200).optional(),
});

export const auditLogQuerySchema = paginationSchema.extend({
  action: z.string().max(100).optional(),
  entity_type: z.string().max(100).optional(),
});

export const analyticsQuerySchema = dateRangeSchema.extend({
  category: z.string().max(100).optional(),
});

export const alertAssignmentSchema = z.object({
  user_id: z.string().uuid(),
  role: z.enum(USER_ROLES as unknown as [string, ...string[]]),
});

// ---------------------------------------------------------------------------
// Knowledge base
// ---------------------------------------------------------------------------

const kbCategoryEnum = z.enum(KB_CATEGORIES as unknown as [string, ...string[]]);

export const kbArticleCreateSchema = z.object({
  title: z.string().trim().min(3).max(200),
  category: kbCategoryEnum.default("General"),
  body: z.string().trim().min(10).max(50000),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  is_published: z.boolean().default(false),
});

export const kbArticleUpdateSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  category: kbCategoryEnum.optional(),
  body: z.string().trim().min(10).max(50000).optional(),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).optional(),
  is_published: z.boolean().optional(),
});

export const kbArticleQuerySchema = paginationSchema.extend({
  search: z.string().max(200).optional(),
  category: z.string().max(100).optional(),
  published: z.enum(["true", "false"]).optional(),
  sort: z.enum(["created_at", "updated_at", "view_count", "helpful_count", "title"]).default("updated_at"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

export const kbVoteSchema = z.object({
  helpful: z.boolean(),
});

// ---------------------------------------------------------------------------
// Asset inventory
// ---------------------------------------------------------------------------

const dateOnly = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD")
  .refine(
    (value) =>
      !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) &&
      new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value,
    "Use a valid calendar date",
  )
  .nullable()
  .optional();

const costSchema = z.preprocess(
  (value) => (typeof value === "string" && value.trim() === "" ? null : value),
  z.coerce.number().min(0).max(100000000).nullable().optional(),
);

export const assetCreateSchema = z.object({
  asset_tag: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(150),
  type: z.enum(ASSET_TYPES as unknown as [string, ...string[]]).default("Other"),
  status: z.enum(ASSET_STATUSES as unknown as [string, ...string[]]).default("In Stock"),
  manufacturer: z.string().trim().max(120).nullable().optional(),
  model: z.string().trim().max(120).nullable().optional(),
  serial_number: z.string().trim().max(120).nullable().optional(),
  location: z.string().trim().max(150).nullable().optional(),
  assigned_to: uuid.nullable().optional(),
  purchase_date: dateOnly,
  warranty_expiry: dateOnly,
  cost: costSchema,
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const assetUpdateSchema = assetCreateSchema.partial();

export const assetQuerySchema = paginationSchema.extend({
  search: z.string().max(200).optional(),
  type: z.enum(ASSET_TYPES as unknown as [string, ...string[]]).optional(),
  status: z.enum(ASSET_STATUSES as unknown as [string, ...string[]]).optional(),
  assigned_to: uuid.optional(),
  sort: z.enum(["created_at", "updated_at", "name", "asset_tag", "warranty_expiry", "cost"]).default("created_at"),
  order: z.enum(["asc", "desc"]).default("desc"),
});

// ---------------------------------------------------------------------------
// Change management
// ---------------------------------------------------------------------------

export const changeCreateSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().max(5000).nullable().optional(),
    affected_service: z.string().trim().max(200).nullable().optional(),
    change_type: z.enum(CHANGE_TYPES as unknown as [string, ...string[]]).default("Normal"),
    risk_level: z.enum(CHANGE_RISKS as unknown as [string, ...string[]]).default("Low"),
    implementation_plan: z.string().trim().max(10000).nullable().optional(),
    rollback_plan: z.string().trim().max(10000).nullable().optional(),
    assignee_id: uuid.nullable().optional(),
    scheduled_start: z.coerce.date().nullable().optional(),
    scheduled_end: z.coerce.date().nullable().optional(),
    submit: z.boolean().default(false),
  })
  .refine((v) => !v.scheduled_start || !v.scheduled_end || v.scheduled_end > v.scheduled_start, {
    message: "Scheduled end must be after the start",
    path: ["scheduled_end"],
  });

export const changeUpdateSchema = z
  .object({
    title: z.string().trim().min(3).max(200).optional(),
    description: z.string().trim().max(5000).nullable().optional(),
    affected_service: z.string().trim().max(200).nullable().optional(),
    change_type: z.enum(CHANGE_TYPES as unknown as [string, ...string[]]).optional(),
    risk_level: z.enum(CHANGE_RISKS as unknown as [string, ...string[]]).optional(),
    status: z.enum(CHANGE_STATUSES as unknown as [string, ...string[]]).optional(),
    implementation_plan: z.string().trim().max(10000).nullable().optional(),
    rollback_plan: z.string().trim().max(10000).nullable().optional(),
    assignee_id: uuid.nullable().optional(),
    scheduled_start: z.coerce.date().nullable().optional(),
    scheduled_end: z.coerce.date().nullable().optional(),
  })
  .refine((v) => !v.scheduled_start || !v.scheduled_end || v.scheduled_end > v.scheduled_start, {
    message: "Scheduled end must be after the start",
    path: ["scheduled_end"],
  });

export const changeDecisionSchema = z.object({
  decision: z.enum(["approve", "reject"]),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const changeQuerySchema = paginationSchema.extend({
  status: z.enum(CHANGE_STATUSES as unknown as [string, ...string[]]).optional(),
  change_type: z.enum(CHANGE_TYPES as unknown as [string, ...string[]]).optional(),
  risk_level: z.enum(CHANGE_RISKS as unknown as [string, ...string[]]).optional(),
  search: z.string().max(200).optional(),
});

// ---------------------------------------------------------------------------
// Maintenance windows & public status page
// ---------------------------------------------------------------------------

export const maintenanceWindowCreateSchema = z
  .object({
    title: z.string().trim().min(3).max(200),
    description: z.string().trim().max(2000).nullable().optional(),
    server_id: uuid.nullable().optional(),
    starts_at: z.coerce.date(),
    ends_at: z.coerce.date(),
    is_public: z.boolean().default(false),
  })
  .refine((v) => v.ends_at > v.starts_at, {
    message: "End time must be after the start time",
    path: ["ends_at"],
  });

export const maintenanceWindowUpdateSchema = z.object({
  title: z.string().trim().min(3).max(200).optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  server_id: uuid.nullable().optional(),
  starts_at: z.coerce.date().optional(),
  ends_at: z.coerce.date().optional(),
  is_public: z.boolean().optional(),
});

export const publicVisibilitySchema = z.object({
  is_public: z.boolean(),
});

// ---------------------------------------------------------------------------
// Customer portal
// ---------------------------------------------------------------------------

export const portalRequestCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(320),
  subject: z.string().trim().min(3).max(200),
  description: z.string().trim().min(10).max(5000),
  category: z.enum(TICKET_CATEGORIES as unknown as [string, ...string[]]).default("General"),
  priority: z.enum(TICKET_PRIORITIES as unknown as [string, ...string[]]).default("Medium"),
});

export const portalTrackQuerySchema = z.object({
  email: z.string().trim().email().max(320),
});

export const portalRequestUpdateSchema = z.object({
  status: z.enum(PORTAL_REQUEST_STATUSES as unknown as [string, ...string[]]).optional(),
  priority: z.enum(TICKET_PRIORITIES as unknown as [string, ...string[]]).optional(),
  linked_ticket_id: uuid.nullable().optional(),
});

export const portalRequestQuerySchema = paginationSchema.extend({
  status: z.enum(PORTAL_REQUEST_STATUSES as unknown as [string, ...string[]]).optional(),
  search: z.string().max(200).optional(),
});

export const ticketFeedbackCreateSchema = z.object({
  rating: z.coerce.number().int().min(1).max(5),
  title: z.string().trim().min(1).max(200),
  comment: z.string().trim().max(1000).optional().nullable(),
  is_anonymous: z.boolean().default(false),
});

export type TicketFeedbackCreateInput = z.infer<typeof ticketFeedbackCreateSchema>;

export type TicketCreateInput = z.infer<typeof ticketCreateSchema>;
export type TicketUpdateInput = z.infer<typeof ticketUpdateSchema>;
export type TicketQueryInput = z.infer<typeof ticketQuerySchema>;
export type IncidentCreateInput = z.infer<typeof incidentCreateSchema>;
export type IncidentUpdateInput = z.infer<typeof incidentUpdateSchema>;
export type AgentMetricInput = z.infer<typeof agentMetricSchema>;
export type ServerCreateInput = z.infer<typeof serverCreateSchema>;
export type AttachmentCreateInput = z.infer<typeof attachmentCreateSchema>;
export type AlertAssignmentInput = z.infer<typeof alertAssignmentSchema>;
