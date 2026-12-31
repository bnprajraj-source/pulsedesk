import axios from "axios";
import type { AxiosError, AxiosResponse, InternalAxiosRequestConfig } from "axios";
import { DEMO_MODE_ENABLED, supabase } from "./supabase";
import * as demoBackend from "./demoBackend";

export type QueryParams = Record<string, string | number | boolean | null | undefined>;

/**
 * PulseDesk HTTP client.
 *
 * - Supabase mode: every request carries `Authorization: Bearer <access_token>`
 *   and errors are normalised to `Error` with an attached `status`.
 * - Demo mode (no `VITE_SUPABASE_URL`): the request adapter is swapped for the
 *   in-memory `demoBackend`, so pages talk to the exact same API surface
 *   offline.
 * - Real-time events use Socket.IO only (see `hooks/useSocket.ts`); this
 *   module is strictly request/response.
 */
export const API_BASE_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

export const DEMO_MODE = !supabase && DEMO_MODE_ENABLED;

interface NormalizedError extends Error {
  status?: number;
}

function appendParams(url: string, params?: QueryParams): string {
  if (!params) return url;
  const usp = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === "") continue;
    usp.set(key, String(value));
  }
  const qs = usp.toString();
  if (!qs) return url;
  return `${url}${url.includes("?") ? "&" : "?"}${qs}`;
}

const http = axios.create({ baseURL: API_BASE_URL });

http.interceptors.request.use(async (config) => {
  if (DEMO_MODE) {
    // Short-circuit: no network in demo mode — the in-memory backend answers.
    config.adapter = async (cfg: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
      const method = (cfg.method ?? "get").toUpperCase();
      let body: unknown;
      if (typeof cfg.data === "string" && cfg.data.length > 0) {
        try {
          body = JSON.parse(cfg.data);
        } catch {
          body = cfg.data;
        }
      } else if (cfg.data) {
        body = cfg.data;
      }
      const data = await demoBackend.handle(method, appendParams(cfg.url ?? "", cfg.params), body);
      return { data, status: 200, statusText: "OK", headers: {}, config: cfg };
    };
    return config;
  }

  const session = (await supabase?.auth.getSession())?.data.session;
  if (session?.access_token) config.headers.Authorization = `Bearer ${session.access_token}`;
  return config;
});

http.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    const err = error as AxiosError<unknown> & { status?: number };
    const status = err.response?.status ?? err.status;
    const body = err.response?.data;
    let message = err.message || "Request failed";
    if (body && typeof body === "object") {
      const payload = body as { error?: unknown; details?: unknown };
      if (typeof payload.error === "string") message = payload.error;
      if (typeof payload.details === "string" && payload.details) message = `${message}: ${payload.details}`;
    } else if (typeof body === "string" && body.length > 0 && body !== err.message) {
      message = body;
    }

    // Session expired in live mode → bounce to login (guard against loops).
    if (status === 401 && !DEMO_MODE && typeof window !== "undefined") {
      const here = window.location.pathname;
      if (here !== "/login" && here !== "/reset-password") {
        void supabase?.auth.signOut();
        window.location.assign("/login");
      }
    }

    const normalized = new Error(message) as NormalizedError;
    normalized.status = status;
    return Promise.reject(normalized);
  },
);

async function request<T>(method: "GET" | "POST" | "PATCH" | "DELETE", url: string, data?: unknown, params?: QueryParams): Promise<T> {
  try {
    const response = await http.request<T>({ method, url, data, params });
    return response.data;
  } catch (error) {
    throw error;
  }
}

export const api = {
  get: <T>(url: string, params?: QueryParams): Promise<T> => request<T>("GET", url, undefined, params),
  post: <T>(url: string, data?: unknown): Promise<T> => request<T>("POST", url, data),
  patch: <T>(url: string, data?: unknown): Promise<T> => request<T>("PATCH", url, data),
  del: <T>(url: string): Promise<T> => request<T>("DELETE", url),
};

/** Get the organization ID from environment or demo context. */
export function getOrganizationId(): string | undefined {
  // In real mode, read from env var set by the backend config
  // In demo mode, return undefined (no organization filtering)
  if (typeof window !== "undefined") {
    return undefined; // Organization filtering handled server-side
  }
  return undefined;
}

/** Normalise any thrown value into a user-facing message. */
export function errorMessage(error: unknown, fallback = "Something went wrong"): string {
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

