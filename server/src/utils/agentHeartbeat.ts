export const DEFAULT_AGENT_HEARTBEAT_TIMEOUT_SECONDS = 120;

export function isAgentConnected(
  lastSeenAt: string | null | undefined,
  now = Date.now(),
  timeoutSeconds = DEFAULT_AGENT_HEARTBEAT_TIMEOUT_SECONDS,
): boolean {
  if (!lastSeenAt) return false;
  const lastSeen = Date.parse(lastSeenAt);
  const age = now - lastSeen;
  return Number.isFinite(lastSeen) && age >= 0 && age <= timeoutSeconds * 1000;
}
