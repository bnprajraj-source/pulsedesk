/**
 * Runtime environment for the mobile app.
 * `EXPO_PUBLIC_*` variables are inlined by Metro at build time, so they are
 * safe to read directly from `process.env` on the client.
 */

export const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? "";
export const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? "";

/** PulseDesk REST API base URL (defaults to the local dev server). */
export const API_URL = process.env.EXPO_PUBLIC_API_URL || "http://localhost:4000";

/** False when Supabase env vars are missing — auth screens show a notice instead of the form. */
export const isSupabaseConfigured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
