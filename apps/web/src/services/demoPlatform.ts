// In-browser bridge between the demo backend and the shared AI-native platform
// handler. The store lives for the lifetime of the browser tab so every action
// (device isolation, playbook execution, approvals, …) persists across pages.
import { PlatformStore } from "@pulsedesk/shared/platform/store";
import { handlePlatformRequest } from "@pulsedesk/shared/platform/router";
import { PlatformError } from "@pulsedesk/shared/platform/model";
import type { PlatformContext, PlatformRequest } from "@pulsedesk/shared/platform/model";

let store: PlatformStore | null = null;

export function getDemoPlatformStore(): PlatformStore {
  if (!store) store = new PlatformStore();
  return store;
}

export interface DemoPlatformResult {
  status: number;
  body: unknown;
}

export async function handleDemoPlatform(
  method: string,
  path: string,
  params: URLSearchParams,
  body: Record<string, unknown>,
  user: PlatformRequest["user"],
  context: Omit<PlatformContext, "user">,
): Promise<DemoPlatformResult | null> {
  const req: PlatformRequest = { method: method.toUpperCase(), path, params, body, user };
  try {
    return await handlePlatformRequest(getDemoPlatformStore(), req, { ...context, user });
  } catch (err) {
    if (err instanceof PlatformError) return { status: err.status, body: { error: err.message, platformError: true } };
    throw err;
  }
}

export { PlatformError };
