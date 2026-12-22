import { createClient, SupabaseClient, User } from "@supabase/supabase-js";
import { env } from "../config/env";

/**
 * Service-role client. Only ever constructed inside the server process.
 * It bypasses RLS — every route must perform its own role checks.
 */
export const admin: SupabaseClient | null = env.isDatabaseConfigured
  ? createClient(env.supabaseUrl!, env.serviceRoleKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    })
  : null;

/** Require the admin client (throws a 503-shaped error for routes that need it). */
export function requireAdmin(): SupabaseClient {
  if (!admin) {
    const error = new Error("Database is not configured");
    (error as Error & { status: number }).status = 503;
    throw error;
  }
  return admin;
}

/** User-scoped client bound to a request's bearer token (respects RLS). */
export function userClient(token: string): SupabaseClient {
  if (!env.supabaseUrl || !env.supabaseAnonKey) {
    throw Object.assign(new Error("Authentication is not configured"), { status: 503 });
  }
  return createClient(env.supabaseUrl, env.supabaseAnonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Validate a bearer token against Supabase Auth and return the user. */
export async function getUserFromToken(token: string): Promise<User | null> {
  try {
    const { data, error } = await userClient(token).auth.getUser();
    if (error || !data.user) return null;
    return data.user;
  } catch {
    return null;
  }
}
