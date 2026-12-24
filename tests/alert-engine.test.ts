import { describe, it, expect, vi } from "vitest";

// Keep the alert/analytics services off any live database.
vi.hoisted(() => {
  process.env.SUPABASE_URL = "";
  process.env.SUPABASE_ANON_KEY = "";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "";
});

import type { Server } from "../shared/types";
import { detectBreaches, type MetricSnapshot } from "../server/src/services/alert.service";
import { DEFAULT_RANGE_DAYS, defaultRange, parseRange } from "../server/src/services/analytics.service";
import { DEFAULT_AGENT_HEARTBEAT_TIMEOUT_SECONDS, isAgentConnected } from "../server/src/utils/agentHeartbeat";

/** Thresholds under test: cpu 85 / memory 90 / disk 90 / response 1500ms. */
const server = {
  id: "srv-0001",
  name: "web-01",
  hostname: "web-01.local",
  environment: "production",
  cpu_threshold: 85,
  memory_threshold: 90,
  disk_threshold: 90,
  response_time_threshold_ms: 1500,
  health_check_url: "https://web-01.local/health",
  is_active: true,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
} as Server;

/** Well below every threshold, available, fast — no breaches expected. */
const healthy: MetricSnapshot = {
  cpu_percent: 10,
  memory_percent: 20,
  disk_percent: 30,
  is_available: true,
  api_response_time_ms: 100,
  source: "agent",
};

describe("alert engine — detectBreaches", () => {
  it("returns no breaches when every metric is below its threshold", () => {
    expect(detectBreaches(server, healthy)).toEqual([]);
  });

  it("raises CPU_THRESHOLD (High) when cpu_percent reaches the threshold", () => {
    const breaches = detectBreaches(server, { ...healthy, cpu_percent: 91 });
    expect(breaches).toHaveLength(1);
    expect(breaches[0].type).toBe("CPU_THRESHOLD");
    expect(breaches[0].severity).toBe("High");
  });

  it("raises MEMORY_THRESHOLD when memory_percent exceeds the threshold", () => {
    const breaches = detectBreaches(server, { ...healthy, memory_percent: 95 });
    expect(breaches).toHaveLength(1);
    expect(breaches[0].type).toBe("MEMORY_THRESHOLD");
    expect(breaches[0].severity).toBe("High");
  });

  it("raises DISK_THRESHOLD (Critical) when disk_percent exceeds the threshold", () => {
    const breaches = detectBreaches(server, { ...healthy, disk_percent: 96 });
    expect(breaches).toHaveLength(1);
    expect(breaches[0].type).toBe("DISK_THRESHOLD");
    expect(breaches[0].severity).toBe("Critical");
  });

  it("treats disk exactly at the threshold as a breach (>= comparison)", () => {
    const atThreshold = detectBreaches(server, { ...healthy, disk_percent: 90 });
    expect(atThreshold.map((b) => b.type)).toContain("DISK_THRESHOLD");

    const justOver = detectBreaches(server, { ...healthy, disk_percent: 95 });
    expect(justOver.map((b) => b.type)).toContain("DISK_THRESHOLD");
  });

  it("raises SERVER_DOWN (Critical) for an agent-reported outage", () => {
    const breaches = detectBreaches(server, { ...healthy, is_available: false, source: "agent" });
    expect(breaches).toHaveLength(1);
    expect(breaches[0].type).toBe("SERVER_DOWN");
    expect(breaches[0].severity).toBe("Critical");
  });

  it("raises WEBSITE_DOWN (Critical) for a probe failure and names the health check URL", () => {
    const breaches = detectBreaches(server, { ...healthy, is_available: false, source: "probe" });
    expect(breaches).toHaveLength(1);
    expect(breaches[0].type).toBe("WEBSITE_DOWN");
    expect(breaches[0].severity).toBe("Critical");
    expect(breaches[0].message).toContain("https://web-01.local/health");
  });

  it("raises API_RESPONSE_TIME (Medium) when the response time meets the threshold", () => {
    const breaches = detectBreaches(server, { ...healthy, api_response_time_ms: 2000 });
    expect(breaches).toHaveLength(1);
    expect(breaches[0].type).toBe("API_RESPONSE_TIME");
    expect(breaches[0].severity).toBe("Medium");
  });

  it("ignores a response time just under the threshold", () => {
    expect(detectBreaches(server, { ...healthy, api_response_time_ms: 1499 })).toEqual([]);
  });

  it("returns every simultaneous breach", () => {
    const breaches = detectBreaches(server, {
      cpu_percent: 91,
      memory_percent: 95,
      disk_percent: 96,
      is_available: false,
      api_response_time_ms: 2000,
      source: "agent",
    });
    expect(breaches.map((b) => b.type).sort()).toEqual([
      "API_RESPONSE_TIME",
      "CPU_THRESHOLD",
      "DISK_THRESHOLD",
      "MEMORY_THRESHOLD",
      "SERVER_DOWN",
    ]);
  });
});

describe("analytics — parseRange / defaultRange", () => {
  it("honours valid ISO date strings", () => {
    const from = "2026-01-01T00:00:00.000Z";
    const to = "2026-01-31T23:59:59.000Z";
    const range = parseRange(from, to);
    expect(range.from.toISOString()).toBe(from);
    expect(range.to.toISOString()).toBe(to);
  });

  it("falls back to the default window when either date is invalid", () => {
    const now = Date.now();
    for (const args of [
      ["not-a-date", "2026-01-31T00:00:00.000Z"],
      ["2026-01-01T00:00:00.000Z", "garbage"],
      ["garbage", "also-garbage"],
      [undefined, undefined],
    ] as Array<[string | undefined, string | undefined]>) {
      const range = parseRange(args[0], args[1]);
      const expected = defaultRange();
      expect(Math.abs(range.from.getTime() - expected.from.getTime())).toBeLessThan(5000);
      expect(Math.abs(range.to.getTime() - expected.to.getTime())).toBeLessThan(5000);
      expect(Math.abs(range.to.getTime() - now)).toBeLessThan(5000);
    }
  });

  it("spans exactly 30 days by default", () => {
    const range = defaultRange();
    expect(range.to.getTime() - range.from.getTime()).toBe(DEFAULT_RANGE_DAYS * 86_400_000);
    expect(DEFAULT_RANGE_DAYS).toBe(30);
  });
});

describe("agent heartbeat freshness", () => {
  const now = Date.parse("2026-12-24T12:00:00.000Z");

  it("reports connected through the configured timeout boundary", () => {
    const lastSeen = new Date(now - DEFAULT_AGENT_HEARTBEAT_TIMEOUT_SECONDS * 1000).toISOString();
    expect(isAgentConnected(lastSeen, now)).toBe(true);
  });

  it("reports stale, missing, and invalid heartbeats as disconnected", () => {
    const stale = new Date(now - (DEFAULT_AGENT_HEARTBEAT_TIMEOUT_SECONDS + 1) * 1000).toISOString();
    expect(isAgentConnected(stale, now)).toBe(false);
    expect(isAgentConnected(null, now)).toBe(false);
    expect(isAgentConnected("not-a-date", now)).toBe(false);
  });

  it("does not accept future timestamps as a valid heartbeat", () => {
    expect(isAgentConnected(new Date(now + 1000).toISOString(), now)).toBe(false);
  });
});
