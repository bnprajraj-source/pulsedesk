import { describe, it, expect } from "vitest";
import {
  adminProfileUpdateSchema,
  agentMetricSchema,
  attachmentCreateSchema,
  commentCreateSchema,
  serverCreateSchema,
  slaPolicyUpsertSchema,
  ticketCreateSchema,
  ticketQuerySchema,
  ticketUpdateSchema,
} from "../shared/validation";
import { MAX_ATTACHMENT_BYTES } from "../shared/constants";

/** Payload that satisfies every required field of agentMetricSchema. */
const validAgentMetric = {
  server_name: "web-01",
  cpu_percent: 42,
  memory_percent: 55,
  disk_percent: 60,
  network_rx_bytes: 1024,
  network_tx_bytes: 2048,
  uptime_seconds: 3600,
  is_available: true,
};

describe("shared validation schemas", () => {
  // -------------------------------------------------------------------------
  // ticketCreateSchema
  // -------------------------------------------------------------------------
  describe("ticketCreateSchema", () => {
    it("accepts a valid ticket and applies category/priority defaults", () => {
      const parsed = ticketCreateSchema.parse({ title: "Printer is jammed" });
      expect(parsed.category).toBe("General");
      expect(parsed.priority).toBe("Medium");
      expect(parsed.title).toBe("Printer is jammed");
    });

    it("rejects a title shorter than 3 characters", () => {
      expect(ticketCreateSchema.safeParse({ title: "ab" }).success).toBe(false);
    });

    it("rejects an unknown priority", () => {
      const result = ticketCreateSchema.safeParse({ title: "Valid title", priority: "Urgent" });
      expect(result.success).toBe(false);
    });

    it("rejects a title longer than 200 characters", () => {
      const result = ticketCreateSchema.safeParse({ title: "x".repeat(201) });
      expect(result.success).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // ticketQuerySchema
  // -------------------------------------------------------------------------
  describe("ticketQuerySchema", () => {
    it("coerces string page/size values to numbers", () => {
      const parsed = ticketQuerySchema.parse({ page: "3", size: "50" });
      expect(parsed.page).toBe(3);
      expect(parsed.size).toBe(50);
    });

    it("rejects size above the 100 maximum", () => {
      expect(ticketQuerySchema.safeParse({ size: 500 }).success).toBe(false);
    });

    it("defaults page=1 and size=20", () => {
      const parsed = ticketQuerySchema.parse({});
      expect(parsed.page).toBe(1);
      expect(parsed.size).toBe(20);
      expect(parsed.sort).toBe("created_at");
      expect(parsed.order).toBe("desc");
    });
  });

  // -------------------------------------------------------------------------
  // ticketUpdateSchema
  // -------------------------------------------------------------------------
  describe("ticketUpdateSchema", () => {
    it("accepts a partial patch", () => {
      const parsed = ticketUpdateSchema.parse({ description: "Updated details" });
      expect(parsed.description).toBe("Updated details");
    });

    it("rejects an invalid status", () => {
      expect(ticketUpdateSchema.safeParse({ status: "Bogus" }).success).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // agentMetricSchema
  // -------------------------------------------------------------------------
  describe("agentMetricSchema", () => {
    it("accepts cpu_percent at the 0 and 100 bounds", () => {
      expect(agentMetricSchema.safeParse({ ...validAgentMetric, cpu_percent: 0 }).success).toBe(true);
      expect(agentMetricSchema.safeParse({ ...validAgentMetric, cpu_percent: 100 }).success).toBe(true);
    });

    it("rejects cpu_percent outside the 0-100 bounds", () => {
      expect(agentMetricSchema.safeParse({ ...validAgentMetric, cpu_percent: -1 }).success).toBe(false);
      expect(agentMetricSchema.safeParse({ ...validAgentMetric, cpu_percent: 101 }).success).toBe(false);
    });

    it("defaults source to 'agent'", () => {
      const parsed = agentMetricSchema.parse(validAgentMetric);
      expect(parsed.source).toBe("agent");
    });

    it("rejects non-numeric strings after coercion", () => {
      const result = agentMetricSchema.safeParse({ ...validAgentMetric, cpu_percent: "abc" });
      expect(result.success).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // serverCreateSchema
  // -------------------------------------------------------------------------
  describe("serverCreateSchema", () => {
    const base = { name: "web-01.local", hostname: "web-01.local" };

    it("rejects a name with characters outside [a-zA-Z0-9._-]", () => {
      expect(serverCreateSchema.safeParse({ ...base, name: "bad name!" }).success).toBe(false);
    });

    it("accepts names like web-01.local", () => {
      expect(serverCreateSchema.safeParse(base).success).toBe(true);
    });

    it("defaults thresholds to 85 / 90 / 90 / 1500ms", () => {
      const parsed = serverCreateSchema.parse(base);
      expect(parsed.cpu_threshold).toBe(85);
      expect(parsed.memory_threshold).toBe(90);
      expect(parsed.disk_threshold).toBe(90);
      expect(parsed.response_time_threshold_ms).toBe(1500);
    });

    it("requires health_check_url to be a URL or null", () => {
      expect(serverCreateSchema.safeParse({ ...base, health_check_url: null }).success).toBe(true);
      expect(serverCreateSchema.safeParse({ ...base, health_check_url: "https://web-01.local/health" }).success).toBe(
        true,
      );
      expect(serverCreateSchema.safeParse({ ...base, health_check_url: "not-a-url" }).success).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // attachmentCreateSchema
  // -------------------------------------------------------------------------
  describe("attachmentCreateSchema", () => {
    const base = {
      file_name: "notes.txt",
      mime_type: "text/plain",
      content_base64: "aGVsbG8=",
      size_bytes: 5,
    };

    it("accepts a valid attachment", () => {
      expect(attachmentCreateSchema.safeParse(base).success).toBe(true);
    });

    it(`rejects size_bytes above ${MAX_ATTACHMENT_BYTES} bytes (10 MB)`, () => {
      const result = attachmentCreateSchema.safeParse({ ...base, size_bytes: MAX_ATTACHMENT_BYTES + 1 });
      expect(result.success).toBe(false);
    });

    it("rejects a missing content_base64", () => {
      const { content_base64: _omitted, ...withoutContent } = base;
      expect(attachmentCreateSchema.safeParse(withoutContent).success).toBe(false);
    });
  });

  // -------------------------------------------------------------------------
  // commentCreateSchema
  // -------------------------------------------------------------------------
  describe("commentCreateSchema", () => {
    it("rejects a whitespace-only body", () => {
      expect(commentCreateSchema.safeParse({ body: "   \n\t " }).success).toBe(false);
    });

    it("rejects a body longer than 5000 characters", () => {
      expect(commentCreateSchema.safeParse({ body: "x".repeat(5001) }).success).toBe(false);
      expect(commentCreateSchema.safeParse({ body: "x".repeat(5000) }).success).toBe(true);
    });

    it("accepts a normal comment", () => {
      expect(commentCreateSchema.safeParse({ body: "Any update on this?" }).success).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // slaPolicyUpsertSchema
  // -------------------------------------------------------------------------
  describe("slaPolicyUpsertSchema", () => {
    const base = {
      name: "Fast track",
      priority: "High",
      response_minutes: 60,
      resolution_minutes: 30,
    };

    it("allows resolution_minutes below response_minutes (no cross-field comparison)", () => {
      expect(slaPolicyUpsertSchema.safeParse(base).success).toBe(true);
    });

    it("rejects negative minutes", () => {
      expect(slaPolicyUpsertSchema.safeParse({ ...base, response_minutes: -5 }).success).toBe(false);
      expect(slaPolicyUpsertSchema.safeParse({ ...base, resolution_minutes: -5 }).success).toBe(false);
    });

    it("defaults is_active to true", () => {
      expect(slaPolicyUpsertSchema.parse(base).is_active).toBe(true);
    });
  });

  // -------------------------------------------------------------------------
  // adminProfileUpdateSchema
  // -------------------------------------------------------------------------
  describe("adminProfileUpdateSchema", () => {
    it("accepts a valid patch", () => {
      const parsed = adminProfileUpdateSchema.parse({ role: "ENGINEER", is_active: true });
      expect(parsed.role).toBe("ENGINEER");
      expect(parsed.is_active).toBe(true);
    });

    it("rejects an unknown role", () => {
      expect(adminProfileUpdateSchema.safeParse({ role: "BOSS" }).success).toBe(false);
    });

    it("rejects a non-boolean is_active", () => {
      expect(adminProfileUpdateSchema.safeParse({ is_active: "yes" }).success).toBe(false);
    });
  });
});
