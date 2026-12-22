import type { Server as HttpServer } from "node:http";
import { Server, Socket } from "socket.io";
import type { UserRole } from "@pulsedesk/shared/types";
import { env } from "../config/env";
import { getUserFromToken, requireAdmin } from "../lib/supabase";

let io: Server | null = null;

/**
 * Single real-time transport for the whole application.
 * Clients authenticate the handshake with their Supabase access token and are
 * automatically joined to `user:<id>` and `role:<role>` rooms.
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
        .select("role")
        .eq("id", user.id)
        .maybeSingle();
      if (!profile) return next(new Error("Profile not found"));

      socket.data.user = user;
      socket.data.role = profile.role as UserRole;
      next();
    } catch (err) {
      next(err instanceof Error ? err : new Error("Socket handshake failed"));
    }
  });

  io.on("connection", (socket: Socket) => {
    const userId = socket.data.user?.id as string | undefined;
    const role = socket.data.role as UserRole | undefined;
    if (userId) socket.join(`user:${userId}`);
    if (role) socket.join(`role:${role}`);
    if (role === "ADMIN" || role === "ENGINEER") socket.join("staff");
  });

  return io;
}

export function getIO(): Server | null {
  return io;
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

/** Emit an operational event to all monitoring-capable clients. */
export function emitToStaff(event: string, payload: unknown): void {
  emitToRoles(["ADMIN", "ENGINEER", "VIEWER"], event, payload);
}
