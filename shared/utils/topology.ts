import type { TopologyEdge, TopologyHealth } from "../types";

/** Do not infer a healthy service state without direct service telemetry. */
export function deriveDependencyHealth(states: TopologyHealth[]): TopologyHealth {
  return states.some((state) => state === "DOWN" || state === "IMPACTED" || state === "DISABLED")
    ? "IMPACTED"
    : "UNKNOWN";
}

/** Edges point from the dependent resource to the resource it requires. */
export function wouldCreateDependencyCycle(
  edges: Pick<TopologyEdge, "from_node_id" | "to_node_id">[],
  fromNodeId: string,
  toNodeId: string,
): boolean {
  if (fromNodeId === toNodeId) return true;

  const pending = [toNodeId];
  const visited = new Set<string>();
  while (pending.length > 0) {
    const current = pending.pop()!;
    if (current === fromNodeId) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    for (const edge of edges) {
      if (edge.from_node_id === current) pending.push(edge.to_node_id);
    }
  }
  return false;
}

/** Return dependent-to-failed paths for every registered upstream resource. */
export function findImpactPaths(
  edges: Pick<TopologyEdge, "from_node_id" | "to_node_id">[],
  failedNodeId: string,
): Map<string, string[]> {
  const dependents = new Map<string, string[]>();
  for (const edge of edges) {
    const current = dependents.get(edge.to_node_id) ?? [];
    current.push(edge.from_node_id);
    dependents.set(edge.to_node_id, current);
  }

  const paths = new Map<string, string[]>();
  const pending: Array<{ id: string; path: string[] }> = [{ id: failedNodeId, path: [failedNodeId] }];
  while (pending.length > 0) {
    const current = pending.shift()!;
    for (const dependentId of dependents.get(current.id) ?? []) {
      if (paths.has(dependentId) || current.path.includes(dependentId)) continue;
      const path = [dependentId, ...current.path];
      paths.set(dependentId, path);
      pending.push({ id: dependentId, path });
    }
  }
  return paths;
}

/** Return the declared dependency paths downstream from a resource. */
export function findDependencyPaths(
  edges: Pick<TopologyEdge, "from_node_id" | "to_node_id">[],
  nodeId: string,
): Map<string, string[]> {
  const dependencies = new Map<string, string[]>();
  for (const edge of edges) {
    const current = dependencies.get(edge.from_node_id) ?? [];
    current.push(edge.to_node_id);
    dependencies.set(edge.from_node_id, current);
  }

  const paths = new Map<string, string[]>();
  const pending: Array<{ id: string; path: string[] }> = [{ id: nodeId, path: [nodeId] }];
  while (pending.length > 0) {
    const current = pending.shift()!;
    for (const dependencyId of dependencies.get(current.id) ?? []) {
      if (paths.has(dependencyId) || current.path.includes(dependencyId)) continue;
      const path = [...current.path, dependencyId];
      paths.set(dependencyId, path);
      pending.push({ id: dependencyId, path });
    }
  }
  return paths;
}
