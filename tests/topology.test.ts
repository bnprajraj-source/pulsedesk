import { describe, expect, it } from "vitest";
import {
  deriveDependencyHealth,
  findDependencyPaths,
  findImpactPaths,
  wouldCreateDependencyCycle,
} from "../shared/utils/topology";
import { topologyDependencyCreateSchema, topologyServiceCreateSchema } from "../shared/validation";

const edges = [
  { from_node_id: "service:portal", to_node_id: "service:checkout" },
  { from_node_id: "service:checkout", to_node_id: "service:database" },
  { from_node_id: "service:database", to_node_id: "server:db01" },
  { from_node_id: "service:portal", to_node_id: "server:cache01" },
];

describe("registered dependency graph", () => {
  it("never treats a service as healthy without service-level telemetry", () => {
    expect(deriveDependencyHealth(["HEALTHY", "HEALTHY"])).toBe("UNKNOWN");
    expect(deriveDependencyHealth(["HEALTHY", "DOWN"])).toBe("IMPACTED");
    expect(deriveDependencyHealth([])).toBe("UNKNOWN");
  });

  it("finds upstream impact paths from a failed dependency", () => {
    const impacted = findImpactPaths(edges, "server:db01");
    expect(impacted.get("service:database")).toEqual(["service:database", "server:db01"]);
    expect(impacted.get("service:portal")).toEqual([
      "service:portal",
      "service:checkout",
      "service:database",
      "server:db01",
    ]);
    expect(impacted.has("server:cache01")).toBe(false);
  });

  it("traverses only explicitly registered dependencies", () => {
    const dependencies = findDependencyPaths(edges, "service:portal");
    expect(dependencies.get("server:db01")).toEqual([
      "service:portal",
      "service:checkout",
      "service:database",
      "server:db01",
    ]);
    expect(dependencies.has("server:unregistered")).toBe(false);
  });

  it("rejects a new edge that would create a cycle", () => {
    expect(wouldCreateDependencyCycle(edges, "server:db01", "service:portal")).toBe(true);
    expect(wouldCreateDependencyCycle(edges, "server:db01", "server:db01")).toBe(true);
    expect(wouldCreateDependencyCycle(edges, "service:portal", "server:unregistered")).toBe(false);
  });
});

describe("topology input validation", () => {
  it("accepts a registered service definition and rejects invalid criticality", () => {
    expect(topologyServiceCreateSchema.safeParse({
      name: "Payroll API",
      kind: "APPLICATION",
      criticality: "HIGH",
    }).success).toBe(true);
    expect(topologyServiceCreateSchema.safeParse({
      name: "Payroll API",
      kind: "APPLICATION",
      criticality: "URGENT",
    }).success).toBe(false);
  });

  it("requires distinct, UUID-backed registered node references", () => {
    const valid = {
      from_node_id: "service:123e4567-e89b-42d3-a456-426614174000",
      to_node_id: "server:123e4567-e89b-42d3-a456-426614174001",
      relation_type: "HOSTED_ON",
    };
    expect(topologyDependencyCreateSchema.safeParse(valid).success).toBe(true);
    expect(topologyDependencyCreateSchema.safeParse({
      ...valid,
      to_node_id: valid.from_node_id,
    }).success).toBe(false);
    expect(topologyDependencyCreateSchema.safeParse({
      ...valid,
      to_node_id: "server:not-a-uuid",
    }).success).toBe(false);
  });
});
