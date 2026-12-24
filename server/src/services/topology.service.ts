import type {
  DependencyRelation,
  ResourceCriticality,
  Server,
  ServerMetric,
  TopologyEdge,
  TopologyHealth,
  TopologyNode,
  TopologyNodeKind,
  TopologyResponse,
} from "@pulsedesk/shared/types";
import { env } from "../config/env";
import { requireAdmin } from "../lib/supabase";
import { ApiError } from "../middleware/error";
import { isAgentConnected } from "../utils/agentHeartbeat";
import { deriveDependencyHealth, findDependencyPaths } from "@pulsedesk/shared/utils/topology";

interface ServiceRecord {
  id: string;
  name: string;
  kind: Exclude<TopologyNodeKind, "SERVER">;
  description: string | null;
  criticality: ResourceCriticality;
  is_active: boolean;
}

interface DependencyRecord {
  id: string;
  dependent_server_id: string | null;
  dependent_service_id: string | null;
  dependency_server_id: string | null;
  dependency_service_id: string | null;
  relation_type: DependencyRelation;
  created_at: string;
}

function nodeId(resourceType: "server" | "service", id: string): string {
  return `${resourceType}:${id}`;
}

function resourceNodeId(serverId: string | null, serviceId: string | null): string {
  if (serverId) return nodeId("server", serverId);
  if (serviceId) return nodeId("service", serviceId);
  throw new ApiError(500, "Invalid dependency record");
}

function resolveServiceHealth(
  node: TopologyNode,
  edges: TopologyEdge[],
  nodesById: Map<string, TopologyNode>,
  path: Set<string> = new Set(),
): TopologyHealth {
  if (node.health === "DISABLED") return "DISABLED";
  if (path.has(node.id)) return "UNKNOWN";

  const dependencies = edges
    .filter((edge) => edge.from_node_id === node.id)
    .map((edge) => nodesById.get(edge.to_node_id))
    .filter((dependency): dependency is TopologyNode => dependency !== undefined);
  if (dependencies.length === 0) return "UNKNOWN";

  const nextPath = new Set(path);
  nextPath.add(node.id);
  const states = dependencies.map((dependency) =>
    dependency.kind === "SERVER"
      ? dependency.health
      : resolveServiceHealth(dependency, edges, nodesById, nextPath),
  );
  return deriveDependencyHealth(states);
}

/** Build the topology exclusively from registered resources and explicit edges. */
export async function buildTopology(): Promise<TopologyResponse> {
  const db = requireAdmin();
  const [serversResult, servicesResult, dependenciesResult, alertsResult] = await Promise.all([
    db.from("servers").select("*").order("name"),
    db.from("service_catalog").select("*").order("name"),
    db.from("service_dependencies").select("*").order("created_at"),
    db
      .from("alerts")
      .select("server_id,alert_type,status")
      .in("status", ["Open", "Acknowledged", "Escalated"]),
  ]);
  if (serversResult.error) throw new ApiError(500, serversResult.error.message);
  if (servicesResult.error) throw new ApiError(500, servicesResult.error.message);
  if (dependenciesResult.error) throw new ApiError(500, dependenciesResult.error.message);
  if (alertsResult.error) throw new ApiError(500, alertsResult.error.message);

  const servers = (serversResult.data ?? []) as Server[];
  const services = (servicesResult.data ?? []) as ServiceRecord[];
  const dependencies = (dependenciesResult.data ?? []) as DependencyRecord[];
  const alerts = (alertsResult.data ?? []) as Array<{
    server_id: string | null;
    alert_type: string;
    status: string;
  }>;

  const serverMetrics = await Promise.all(
    servers.map(async (server) => {
      const [latestResult, latestAgentResult] = await Promise.all([
        db
          .from("server_metrics")
          .select("*")
          .eq("server_id", server.id)
          .order("collected_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
        db
          .from("server_metrics")
          .select("collected_at")
          .eq("server_id", server.id)
          .eq("source", "agent")
          .order("collected_at", { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (latestResult.error) throw new ApiError(500, latestResult.error.message);
      if (latestAgentResult.error) throw new ApiError(500, latestAgentResult.error.message);
      return {
        server,
        metric: latestResult.data as ServerMetric | null,
        lastAgentSeenAt: (latestAgentResult.data?.collected_at as string | undefined) ?? null,
      };
    }),
  );

  const nodes: TopologyNode[] = serverMetrics.map(({ server, metric, lastAgentSeenAt }) => {
    const activeDownAlert = alerts.some(
      (alert) =>
        alert.server_id === server.id && ["SERVER_DOWN", "WEBSITE_DOWN"].includes(alert.alert_type),
    );
    const agentStale =
      lastAgentSeenAt !== null &&
      !isAgentConnected(lastAgentSeenAt, Date.now(), env.agentHeartbeatTimeoutSeconds);
    const health: TopologyHealth = !server.is_active
      ? "DISABLED"
      : activeDownAlert || metric?.is_available === false || (agentStale && metric?.source === "agent")
        ? "DOWN"
        : metric && metric.source !== "demo"
          ? "HEALTHY"
          : "UNKNOWN";
    return {
      id: nodeId("server", server.id),
      resource_id: server.id,
      kind: "SERVER",
      name: server.name,
      description: `${server.hostname} · ${server.environment}`,
      criticality: server.criticality,
      health,
      last_seen_at: lastAgentSeenAt ?? metric?.collected_at ?? null,
      simulated: metric?.source === "demo",
      single_point_of_failure_candidate: false,
    };
  });

  for (const service of services) {
    nodes.push({
      id: nodeId("service", service.id),
      resource_id: service.id,
      kind: service.kind,
      name: service.name,
      description: service.description,
      criticality: service.criticality,
      health: service.is_active ? "UNKNOWN" : "DISABLED",
      last_seen_at: null,
      simulated: false,
      single_point_of_failure_candidate: false,
    });
  }

  const edges: TopologyEdge[] = dependencies.map((dependency) => ({
    id: dependency.id,
    from_node_id: resourceNodeId(dependency.dependent_server_id, dependency.dependent_service_id),
    to_node_id: resourceNodeId(dependency.dependency_server_id, dependency.dependency_service_id),
    relation_type: dependency.relation_type,
    created_at: dependency.created_at,
  }));
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  for (const node of nodes) {
    if (node.kind !== "SERVER") {
      node.health = resolveServiceHealth(node, edges, nodesById);
    }
  }

  const criticalServices = nodes.filter(
    (node) => node.kind === "BUSINESS_SERVICE" && ["HIGH", "CRITICAL"].includes(node.criticality),
  );
  for (const service of criticalServices) {
    for (const dependencyId of findDependencyPaths(edges, service.id).keys()) {
      const dependency = nodesById.get(dependencyId);
      if (dependency) dependency.single_point_of_failure_candidate = true;
    }
  }

  return { nodes, edges };
}
