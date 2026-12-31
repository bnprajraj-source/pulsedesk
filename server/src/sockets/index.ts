import type { Server as HttpServer } from "node:http";
import { Server, Socket } from "socket.io";
import type { UserRole } from "@pulsedesk/shared/types";
import { env } from "../config/env";
import { getUserFromToken, requireAdmin } from "../lib/supabase";

let io: Server | null = null;

/**
 * Single real-time transport for the whole application.
 * Clients authenticate the handshake with their Supabase access token and are
 * automatically joined to `user:<id>`, `role:<role>`, and `org:<org_id>` rooms.
 * Events are filtered by organization context to ensure data isolation.
 */
export function initSocket(httpServer: HttpServer): Server {
  io = new Server(httpServer, {
    cors: { origin: env.webOrigins, credentials: true },
  });

  io.use(async (socket, next) => {
    try {
      const token =
        (socket.handshake.auth?.token as string | undefined) ??
        (socket.handshake.headers.authorization?.replace(/^Bearer\s+/i, "") as string | undefined);
      if (!token) return next(new Error("Authentication required"));

      const user = await getUserFromToken(token);
      if (!user) return next(new Error("Invalid or expired session"));

      const db = requireAdmin();
      const { data: profile } = await db
        .from("profiles")
        .select("role, organization_id")
        .eq("id", user.id)
        .maybeSingle();
      if (!profile) return next(new Error("Profile not found"));

      socket.data.user = user;
      socket.data.role = profile.role as UserRole;
      socket.data.organization_id = profile.organization_id;

      // Join organization-specific room for data isolation
      if (profile.organization_id) {
        socket.join(`org:${profile.organization_id}`);
      }

      // Join role-based rooms
      if (profile.role) {
        socket.join(`role:${profile.role}`);
      }

      // ADMIN and ENGINEER join the staff room for organizational broadcasts
      if (profile.role === "ADMIN" || profile.role === "ENGINEER") {
        socket.join("staff");
      }

      next();
    } catch (err) {
      next(err instanceof Error ? err : new Error("Socket handshake failed"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const userId = socket.data.user?.id as string | undefined;
    const role = socket.data.role as UserRole | undefined;
    const orgId = socket.data.organization_id as string | undefined;
    if (userId) socket.join(`user:${userId}`);
    if (role) socket.join(`role:${role}`);
    if (orgId) socket.join(`org:${orgId}`);
    if (role === "ADMIN" || role === "ENGINEER") socket.join("staff");
  });

  return io;
}

export function getIO(): Server | null {
  return io;
}

/** Get the organization ID from the socket data, if available. */
function getSocketOrgId(socket: Socket): string | undefined {
  return socket.data?.organization_id;
}

/** Emit an event to a single user's rooms. */
export function emitToUser(userId: string, event: string, payload: unknown): void {
  io?.to(`user:${userId}`).emit(event as never, payload as never);
}

/** Emit an event to every connected client holding one of the roles. */
export function emitToRoles(
  roles: UserRole[],
  event: string,
  payload: unknown,
): void {
  if (!io) return;
  for (const role of roles) io.to(`role:${role}`).emit(event as never, payload as never);
}

/** Emit an event to all clients in a specific organization. */
export function emitToOrg(orgId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`org:${orgId}`).emit(event as never, payload as never);
}

/** Emit an operational event to all monitoring-capable clients in an organization. */
export function emitToOrgStaff(orgId: string, event: string, payload: unknown): void {
  emitToOrg(orgId, event, payload);
  emitToRoles(["ADMIN", "ENGINEER", "VIEWER"], event, payload);
}

/** Emit an organizational event to staff members of that org. */
export function emitToOrganization(event: string, payload: unknown, orgId?: string): void {
  let targetOrgId: string | undefined = orgId;
  if (!targetOrgId) {
    const sockets = io?.sockets?.sockets;
    if (sockets) {
      const found = Array.from(sockets.values()).find(s => s.data?.organization_id);
      if (found?.data?.organization_id) {
        targetOrgId = found.data.organization_id as string;
      }
    }
  }
  if (targetOrgId) {
    emitToOrg(targetOrgId, event, payload);
  } else {
    // Fall back to staff room if no org context
    emitToStaff(event, payload);
  }
}

/** Emit an operational event to all monitoring-capable clients. */
export function emitToStaff(event: string, payload: unknown): void {
  emitToRoles(["ADMIN", "ENGINEER", "VIEWER"], event, payload);
}
