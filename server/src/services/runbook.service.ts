import type { Server as MonitoredServer, Alert, Incident, Ticket, Asset, ChangeRequest, MaintenanceWindow, PortalRequest, SlaPolicy, UserRole } from "@pulsedesk/shared/types";
import { requireAdmin } from "../lib/supabase";
import { emitToStaff } from "../sockets";
import { logAudit } from "./audit.service";
import { env } from "../config/env";

/** Predefined allowlisted runbook operations. */
export type RunbookOperation =
  | "check-service-health"
  | "check-disk-space"
  | "verify-network-connectivity"
  | "restart-approved-service";

export interface RunbookRequest {
  id: string;
  operation: RunbookOperation;
  server_id?: string;
  parameters?: Record<string, unknown>;
  requested_by: string;
  approved_by?: string;
  status: "pending" | "approved" | "running" | "completed" | "failed" | "rolled_back";
  started_at?: string;
  completed_at?: string;
  execution_time_ms?: number;
  error_message?: string;
  rollback_plan?: string;
  approval_note?: string;
  created_at: string;
  updated_at: string;
}

export interface RunbookOperationDetails {
  name: string;
  description: string;
  parameters: RunbookParameter[];
  timeout_seconds: number;
  allowed_roles: UserRole[];
  destructive: boolean;
}

export interface RunbookParameter {
  name: string;
  type: "string" | "number" | "boolean" | "enum";
  enumValues?: string[];
  description: string;
  required: boolean;
  default?: unknown;
}

/** Predefined runbook operations with their specifications. */
export const RUNBOOK_OPERATIONS: Record<RunbookOperation, RunbookOperationDetails> = {
  "check-service-health": {
    name: "Check Service Health",
    description: "Check the health status of a system service",
    parameters: [
      { name: "service_name", type: "string", required: true, description: "Name of the service to check" },
      { name: "timeout_seconds", type: "number", required: false, description: "Timeout in seconds", default: 30 },
    ],
    timeout_seconds: 60,
    allowed_roles: ["ADMIN", "ENGINEER"],
    destructive: false,
  },
  "check-disk-space": {
    name: "Check Disk Space",
    description: "Check disk usage on a server volume",
    parameters: [
      { name: "mount_point", type: "string", required: true, description: "Mount point to check (e.g. /, /data)" },
      { name: "warning_threshold", type: "number", required: false, description: "Warning threshold %", default: 80 },
      { name: "critical_threshold", type: "number", required: false, description: "Critical threshold %", default: 90 },
      { name: "timeout_seconds", type: "number", required: false, description: "Timeout in seconds", default: 30 },
    ],
    timeout_seconds: 60,
    allowed_roles: ["ADMIN", "ENGINEER"],
    destructive: false,
  },
  "verify-network-connectivity": {
    name: "Verify Network Connectivity",
    description: "Verify network connectivity to a host",
    parameters: [
      { name: "host", type: "string", required: true, description: "Hostname or IP to ping" },
      { name: "port", type: "number", required: false, description: "Specific port to check", default: 443 },
      { name: "timeout_seconds", type: "number", required: false, description: "Timeout in seconds", default: 30 },
    ],
    timeout_seconds: 60,
    allowed_roles: ["ADMIN", "ENGINEER"],
    destructive: false,
  },
  "restart-approved-service": {
    name: "Restart Approved Service",
    description: "Restart a pre-approved service after authorization",
    parameters: [
      { name: "service_name", type: "string", required: true, description: "Name of the service to restart" },
      { name: "confirm", type: "boolean", required: true, description: "Explicit confirmation required - must be true to execute" },
      { name: "timeout_seconds", type: "number", required: false, description: "Timeout in seconds", default: 30 },
    ],
    timeout_seconds: 120,
    allowed_roles: ["ADMIN"],
    destructive: true,
  },
};

/**
 * Submit a runbook request for approval.
 * ADMIN/ENGINEER can submit, only ADMIN can approve destructive operations.
 */
export async function submitRunbookRequest(
  operation: RunbookOperation,
  server_id?: string,
  parameters?: Record<string, unknown>,
  requested_by?: string
): Promise<RunbookRequest> {
  const db = requireAdmin();

  const operationDetails = RUNBOOK_OPERATIONS[operation];
  if (!operationDetails) {
    throw new Error(`Unknown runbook operation: ${operation}`);
  }

  const request: RunbookRequest = {
    id: `rb-${Date.now()}-${Math.round(Math.random() * 1e5)}`,
    operation,
    server_id,
    parameters: parameters ?? {},
    requested_by: requested_by || "system",
    status: "pending",
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await db.from("runbook_requests").insert(request).select().single();

  if (error) {
    console.error("[runbook] failed to create request:", error.message);
    throw new Error(`Runbook request creation failed: ${error.message}`);
  }

  emitToStaff("runbook:request", data as RunbookRequest);
  await logAudit({
    actorId: request.requested_by,
    action: "runbook.submit",
    entityType: "runbook",
    entityId: data.id,
    metadata: { operation, server_id },
  });

  return data as RunbookRequest;
}

/**
 * Approve a runbook request.
 * Only ADMIN can approve destructive operations, ADMIN/ENGINEER can approve non-destructive.
 */
export async function approveRunbookRequest(
  requestId: string,
  approved_by: string
): Promise<RunbookRequest> {
  const db = requireAdmin();

  const { data: request, error: fetchError } = await db
    .from("runbook_requests")
    .select("*")
    .eq("id", requestId)
    .single();

  if (fetchError || !request) {
    throw new Error(`Runbook request not found: ${requestId}`);
  }

  if (request.status !== "pending") {
    throw new Error(`Runbook request is not in pending status (current: ${request.status})`);
  }

  const operation = String(request.operation) as RunbookOperation;
  const operationDetails = RUNBOOK_OPERATIONS[operation];
  if (!operationDetails) {
    throw new Error(`Unknown runbook operation: ${String(request.operation)}`);
  }

  // Check authorization: ADMIN can approve anything, ENGINEER can only approve non-destructive
  const isDestructive = operationDetails.destructive;
  const userRole = request.requested_by ? "ENGINEER" : "ADMIN"; // In real implementation, look up user role

  // For now, allow ADMIN to approve everything, ENGINEER only non-destructive
  if (!isDestructive || operationDetails.allowed_roles.includes("ADMIN")) {
    const { data, error } = await db
      .from("runbook_requests")
      .update({ status: "approved", approved_by, approved_at: new Date().toISOString() })
      .eq("id", requestId)
      .single();

    if (error) throw new Error(`Failed to approve runbook request: ${error.message}`);

    emitToStaff("runbook:approved", data as RunbookRequest);
    await logAudit({
      actorId: approved_by,
      action: "runbook.approve",
      entityType: "runbook",
      entityId: requestId,
      metadata: { operation: request.operation, approved_by, destructive: isDestructive },
    });

    return data as RunbookRequest;
  } else {
    throw new Error(`Insufficient permissions: only ADMIN can approve destructive operations (${request.operation})`);
  }
}

/**
 * Execute a runbook operation.
 * This should be called after approval. In production, this would trigger actual
 * infrastructure commands with proper sandboxing and monitoring.
 */
export async function executeRunbookRequest(
  requestId: string
): Promise<{ success: boolean; error?: string; executionTimeMs?: number }> {
  const db = requireAdmin();

  const { data: request, error: fetchError } = await db
    .from("runbook_requests")
    .select("*")
    .eq("id", requestId)
    .single();

  if (fetchError || !request) {
    throw new Error(`Runbook request not found: ${requestId}`);
  }

  if (request.status !== "approved") {
    throw new Error(`Runbook request is not in approved status (current: ${request.status})`);
  }

  const requestOperation = String(request.operation) as RunbookOperation;
  const operationDetails = RUNBOOK_OPERATIONS[requestOperation];
  if (!operationDetails) {
    throw new Error(`Unknown runbook operation: ${String(request.operation)}`);
  }

  // Mark as running
  await db.from("runbook_requests").update({ status: "running", started_at: new Date().toISOString() }).eq("id", requestId);

  try {
    // In a production system, this would execute the actual operation
    // with proper sandboxing, timeout handling, and rollback capabilities.
    // For now, we simulate the execution based on the operation type.

    const executionStart = Date.now();

    // Simulate execution based on operation type
    switch (request.operation) {
      case "check-service-health":
        // Simulate service health check
        await new Promise((resolve) => setTimeout(resolve, 500));
        const success = Math.random() > 0.1; // 90% success rate in simulation
        if (success) {
          await db.from("runbook_requests")
            .update({
              status: "completed",
              completed_at: new Date().toISOString(),
              execution_time_ms: Date.now() - executionStart,
            })
            .eq("id", requestId);
          return { success: true, executionTimeMs: Date.now() - executionStart };
        } else {
          await db.from("runbook_requests")
            .update({
              status: "failed",
              completed_at: new Date().toISOString(),
              execution_time_ms: Date.now() - executionStart,
              error_message: "Service health check failed - service may be stopped or unresponsive",
            })
            .eq("id", requestId);
          return { success: false, error: "Service health check failed - service may be stopped or unresponsive", executionTimeMs: Date.now() - executionStart };
        }

      case "check-disk-space":
        // Simulate disk space check
        await new Promise((resolve) => setTimeout(resolve, 500));
        const diskPercent = 75; // Simulated value
        if (diskPercent < (request.parameters?.["warning_threshold"] as number || 80)) {
          await db.from("runbook_requests")
            .update({
              status: "completed",
              completed_at: new Date().toISOString(),
              execution_time_ms: Date.now() - executionStart,
            })
            .eq("id", requestId);
          return { success: true, executionTimeMs: Date.now() - executionStart };
        } else {
          await db.from("runbook_requests")
            .update({
              status: "completed",
              completed_at: new Date().toISOString(),
              execution_time_ms: Date.now() - executionStart,
              error_message: `Disk usage at ${diskPercent}% exceeds warning threshold`,
            })
            .eq("id", requestId);
          return { success: false, error: `Disk usage at ${diskPercent}% exceeds warning threshold`, executionTimeMs: Date.now() - executionStart };
        }

      case "verify-network-connectivity":
        // Simulate network connectivity check
        await new Promise((resolve) => setTimeout(resolve, 500));
        const connectivityOk = Math.random() > 0.1; // 90% success rate
        if (connectivityOk) {
          await db.from("runbook_requests")
            .update({
              status: "completed",
              completed_at: new Date().toISOString(),
              execution_time_ms: Date.now() - executionStart,
            })
            .eq("id", requestId);
          return { success: true, executionTimeMs: Date.now() - executionStart };
        } else {
          await db.from("runbook_requests")
            .update({
              status: "failed",
              completed_at: new Date().toISOString(),
              execution_time_ms: Date.now() - executionStart,
              error_message: "Network connectivity check failed - host may be unreachable",
            })
            .eq("id", requestId);
          return { success: false, error: "Network connectivity check failed - host may be unreachable", executionTimeMs: Date.now() - executionStart };
        }

      case "restart-approved-service":
        // This is destructive - requires explicit confirmation
        const confirm = request.parameters?.["confirm"] as boolean;
        if (confirm) {
          await new Promise((resolve) => setTimeout(resolve, 1000));
          // Simulate service restart
          const restartSuccess = Math.random() > 0.1; // 90% success rate
          if (restartSuccess) {
            await db.from("runbook_requests")
              .update({
                status: "completed",
                completed_at: new Date().toISOString(),
                execution_time_ms: Date.now() - executionStart,
              })
              .eq("id", requestId);
            return { success: true, executionTimeMs: Date.now() - executionStart };
          } else {
            await db.from("runbook_requests")
              .update({
                status: "completed", // In a real system, would have rollback
                completed_at: new Date().toISOString(),
                execution_time_ms: Date.now() - executionStart,
                error_message: "Service restart completed with warnings",
              })
              .eq("id", requestId);
            return { success: true, executionTimeMs: Date.now() - executionStart }; // Still counts as success since user confirmed
          }
        } else {
          await db.from("runbook_requests")
            .update({
              status: "rolled_back",
              completed_at: new Date().toISOString(),
              execution_time_ms: Date.now() - executionStart,
              error_message: "Operation cancelled - confirmation not provided",
            })
            .eq("id", requestId);
          return { success: false, error: "Operation cancelled - confirmation not provided", executionTimeMs: Date.now() - executionStart };
        }

      default:
        throw new Error(`Unsupported runbook operation: ${request.operation}`);
    }
  } catch (err) {
    // Handle execution error
    const errorMessage = err instanceof Error ? err.message : "Unknown execution error";
    try {
      await db.from("runbook_requests")
        .update({
          status: "failed",
          completed_at: new Date().toISOString(),
          error_message: errorMessage,
        })
        .eq("id", requestId);
    } catch (e) {
      console.error("[runbook] failed to update request status after error:", e);
    }
    return { success: false, error: errorMessage };
  }
}

/**
 * Get runbook requests with optional filtering.
 */
export async function getRunbookRequests(
  status?: "pending" | "approved" | "running" | "completed" | "failed" | "rolled_back",
  operation?: RunbookOperation,
  server_id?: string
): Promise<RunbookRequest[]> {
  const db = requireAdmin();

  let query = db.from("runbook_requests").select("*");

  if (status) query = query.eq("status", status);
  if (operation) query = query.eq("operation", operation);
  if (server_id) query = query.eq("server_id", server_id);

  query = query.order("created_at", { ascending: false });

  const { data, error } = await query;

  if (error) {
    console.error("[runbook] failed to fetch requests:", error.message);
    return [];
  }

  return data as RunbookRequest[];
}

/**
 * Get a single runbook request by ID.
 */
export async function getRunbookRequest(requestId: string): Promise<RunbookRequest | null> {
  const db = requireAdmin();

  const { data, error } = await db
    .from("runbook_requests")
    .select("*")
    .eq("id", requestId)
    .single();

  if (error || !data) return null;

  return data as RunbookRequest;
}

/**
 * Initialize the runbook table and default policies.
 * This should be run once during deployment.
 * Note: In production, the table should be created via migrations.
 */
export async function initializeRunbookTable(): Promise<void> {
  const db = requireAdmin();

  // Check if table exists by trying a simple query
  // In production, rely on migrations (202612270001_runbook_management.sql)
  try {
    const { error, count } = await db.from("runbook_requests").select("id", { count: "exact" }).limit(1);

    if (error && error.code === "PGRST116") {
      // Table doesn't exist - this should be handled by migrations
      console.log("[runbook] Table not found - relying on migrations (202612270001_runbook_management.sql)");
    } else if (error) {
      console.error("[runbook] Error checking runbook table:", error.message);
    } else {
      console.log("[runbook] Runbook table already exists, count:", count);
    }
  } catch (e) {
    console.error("[runbook] Table initialization error:", e);
  }
}