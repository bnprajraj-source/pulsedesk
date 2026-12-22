import type { NextFunction, Request, Response } from "express";
import type { User } from "@supabase/supabase-js";
import type { UserRole } from "@pulsedesk/shared/types";
import { getUserFromToken, requireAdmin } from "../lib/supabase";
import { ApiError } from "./error";

export interface AuthedRequest extends Request {
  user: User;
  role: UserRole;
  token: string;
}

/** Verifies the Supabase bearer token and attaches the authenticated user. */
export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    if (!token) throw new ApiError(401, "Authentication required");

    const user = await getUserFromToken(token);
    if (!user) throw new ApiError(401, "Invalid or expired session");

    const db = requireAdmin();
    const { data: profile, error } = await db
      .from("profiles")
      .select("role, is_active")
      .eq("id", user.id)
      .maybeSingle();

    if (error) throw new ApiError(500, "Profile lookup failed");
    if (!profile) throw new ApiError(403, "Profile not found — contact your administrator");
    if (!profile.is_active) throw new ApiError(403, "Account is deactivated");

    const authed = req as AuthedRequest;
    authed.user = user;
    authed.role = profile.role as UserRole;
    authed.token = token;
    next();
  } catch (err) {
    next(err);
  }
}

/** Role gate — runs after `authenticate`. */
export function requireRole(...roles: UserRole[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const role = (req as AuthedRequest).role;
    if (!role || !roles.includes(role)) {
      next(new ApiError(403, "Insufficient permissions"));
      return;
    }
    next();
  };
}
