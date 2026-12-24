import { useEffect, useMemo, useState } from "react";
import type {
  DependencyRelation,
  ResourceCriticality,
  TopologyNode,
  TopologyNodeKind,
  TopologyResponse,
} from "@pulsedesk/shared/types";
import { findImpactPaths } from "@pulsedesk/shared/utils/topology";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { useApi } from "../hooks/useApi";
import { useRefreshBus } from "../hooks/useSocket";
import { api, errorMessage } from "../services/api";
import { PageHeader } from "../components/common/PageHeader";
import { ErrorState } from "../components/common/ErrorState";
import { EmptyState } from "../components/common/EmptyState";
import { Skeleton } from "../components/common/Skeleton";
import { timeAgo } from "../utils/format";
import { Network, Plus, RefreshCw, ZoomIn, ZoomOut } from "lucide-react";

type NodeFilter = "ALL" | "SERVER" | "SERVICE";
type ServiceKind = Exclude<TopologyNodeKind, "SERVER">;

const SERVICE_KINDS: ServiceKind[] = ["APPLICATION", "BUSINESS_SERVICE", "DATABASE", "NETWORK"];
const CRITICALITIES: ResourceCriticality[] = ["LOW", "MEDIUM", "HIGH", "CRITICAL"];
const RELATIONS: DependencyRelation[] = ["DEPENDS_ON", "HOSTED_ON", "CONNECTS_TO", "DATA_STORED_IN"];
const NODE_WIDTH = 250;
const NODE_HEIGHT = 78;
const CANVAS_WIDTH = 1080;

const HEALTH_STYLES: Record<TopologyNode["health"], { stroke: string; label: string }> = {
  HEALTHY: { stroke: "#10b981", label: "Healthy" },
  DOWN: { stroke: "#ef4444", label: "Down" },
  IMPACTED: { stroke: "#f59e0b", label: "Impacted" },
  UNKNOWN: { stroke: "#94a3b8", label: "Unknown" },
  DISABLED: { stroke: "#64748b", label: "Disabled" },
};

function nodeColumn(kind: TopologyNodeKind): number {
  if (kind === "SERVER") return 55;
  if (kind === "BUSINESS_SERVICE") return 415;
  return 775;
}

function nodeKindLabel(kind: TopologyNodeKind): string {
  return kind.replace(/_/g, " ").toLowerCase().replace(/^\w/, (letter) => letter.toUpperCase());
}

export default function Topology() {
  const { role, isDemo } = useAuth();
  const toast = useToast();
  const canManage = role === "ADMIN" || role === "ENGINEER";
  const topologyState = useApi<TopologyResponse>(() => api.get<TopologyResponse>("/api/topology"), []);

  const [filter, setFilter] = useState<NodeFilter>("ALL");
  const [search, setSearch] = useState("");
  const [zoom, setZoom] = useState(1);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [showResourceForm, setShowResourceForm] = useState(false);
  const [showRelationshipForm, setShowRelationshipForm] = useState(false);
  const [saving, setSaving] = useState(false);
  const [resource, setResource] = useState({
    name: "",
    kind: "APPLICATION" as ServiceKind,
    description: "",
    criticality: "MEDIUM" as ResourceCriticality,
  });
  const [relationship, setRelationship] = useState({
    from_node_id: "",
    to_node_id: "",
    relation_type: "DEPENDS_ON" as DependencyRelation,
  });

  const nodes = topologyState.data?.nodes ?? [];
  const edges = topologyState.data?.edges ?? [];
  const nodesById = useMemo(() => new Map(nodes.map((node) => [node.id, node])), [nodes]);
  const selectedNode = selectedNodeId ? nodesById.get(selectedNodeId) ?? null : null;
  const visibleNodes = nodes.filter((node) => {
    const matchesKind = filter === "ALL" || (filter === "SERVER" ? node.kind === "SERVER" : node.kind !== "SERVER");
    return matchesKind && node.name.toLowerCase().includes(search.trim().toLowerCase());
  });
  const visibleIds = new Set(visibleNodes.map((node) => node.id));
  const visibleEdges = edges.filter((edge) => visibleIds.has(edge.from_node_id) && visibleIds.has(edge.to_node_id));
  const positions = new Map<string, { x: number; y: number }>();
  const orderedNodes = [...visibleNodes].sort((a, b) => a.kind.localeCompare(b.kind) || a.name.localeCompare(b.name));
  const countsByColumn = new Map<number, number>();
  for (const node of orderedNodes) {
    const x = nodeColumn(node.kind);
    const index = countsByColumn.get(x) ?? 0;
    countsByColumn.set(x, index + 1);
    positions.set(node.id, { x, y: 58 + index * 112 });
  }
  const canvasHeight = Math.max(420, ...[...countsByColumn.values()].map((count) => 70 + count * 112));
  const impactPaths = selectedNode ? findImpactPaths(edges, selectedNode.id) : new Map<string, string[]>();
  const connectedResources = selectedNode
    ? edges.filter((edge) => edge.from_node_id === selectedNode.id || edge.to_node_id === selectedNode.id)
    : [];

  useRefreshBus(() => topologyState.reload());

  useEffect(() => {
    if (!nodes.some((node) => node.id === relationship.from_node_id)) {
      setRelationship((current) => ({ ...current, from_node_id: nodes[0]?.id ?? "" }));
    }
    if (!nodes.some((node) => node.id === relationship.to_node_id)) {
      setRelationship((current) => ({ ...current, to_node_id: nodes[1]?.id ?? "" }));
    }
  }, [nodes, relationship.from_node_id, relationship.to_node_id]);

  const submitResource = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post("/api/topology/services", {
        ...resource,
        description: resource.description.trim() || null,
      });
      toast.success(`${resource.name} registered`);
      setResource({ name: "", kind: "APPLICATION", description: "", criticality: "MEDIUM" });
      setShowResourceForm(false);
      topologyState.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const submitRelationship = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSaving(true);
    try {
      await api.post("/api/topology/relationships", relationship);
      toast.success("Dependency relationship added");
      setShowRelationshipForm(false);
      topologyState.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setSaving(false);
    }
  };

  const removeRelationship = async (id: string) => {
    try {
      await api.del(`/api/topology/relationships/${id}`);
      toast.success("Dependency relationship removed");
      topologyState.reload();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  };

  return (
    <div>
      <PageHeader
        title="Dependency topology"
        subtitle="Explore registered infrastructure and trace which resources rely on each other."
        actions={
          <>
            <button type="button" className="btn-ghost" onClick={() => topologyState.reload()}>
              <RefreshCw size={14} /> Refresh
            </button>
            {canManage && !isDemo ? (
              <>
                <button type="button" className="btn-ghost" onClick={() => setShowResourceForm((open) => !open)}>
                  <Plus size={14} /> Register resource
                </button>
                <button type="button" className="btn" onClick={() => setShowRelationshipForm((open) => !open)} disabled={nodes.length < 2}>
                  <Network size={14} /> Add dependency
                </button>
              </>
            ) : null}
          </>
        }
      />

      {showResourceForm ? (
        <form className="card mb-4 grid gap-3 p-4 md:grid-cols-5" onSubmit={(event) => void submitResource(event)}>
          <label className="md:col-span-2">
            <span className="label">Resource name</span>
            <input className="input" required maxLength={120} value={resource.name} onChange={(event) => setResource({ ...resource, name: event.target.value })} />
          </label>
          <label>
            <span className="label">Type</span>
            <select className="input" value={resource.kind} onChange={(event) => setResource({ ...resource, kind: event.target.value as ServiceKind })}>
              {SERVICE_KINDS.map((kind) => <option key={kind} value={kind}>{nodeKindLabel(kind)}</option>)}
            </select>
          </label>
          <label>
            <span className="label">Criticality</span>
            <select className="input" value={resource.criticality} onChange={(event) => setResource({ ...resource, criticality: event.target.value as ResourceCriticality })}>
              {CRITICALITIES.map((value) => <option key={value} value={value}>{value}</option>)}
            </select>
          </label>
          <label className="md:col-span-3">
            <span className="label">Description (optional)</span>
            <input className="input" maxLength={1000} value={resource.description} onChange={(event) => setResource({ ...resource, description: event.target.value })} />
          </label>
          <div className="flex items-end gap-2">
            <button className="btn" type="submit" disabled={saving}>{saving ? "Saving…" : "Register"}</button>
            <button className="btn-ghost" type="button" onClick={() => setShowResourceForm(false)}>Cancel</button>
          </div>
        </form>
      ) : null}

      {showRelationshipForm ? (
        <form className="card mb-4 grid gap-3 p-4 md:grid-cols-4" onSubmit={(event) => void submitRelationship(event)}>
          <label>
            <span className="label">Dependent resource</span>
            <select className="input" required value={relationship.from_node_id} onChange={(event) => setRelationship({ ...relationship, from_node_id: event.target.value })}>
              {nodes.map((node) => <option key={node.id} value={node.id}>{node.name} · {nodeKindLabel(node.kind)}</option>)}
            </select>
          </label>
          <label>
            <span className="label">Depends on</span>
            <select className="input" required value={relationship.to_node_id} onChange={(event) => setRelationship({ ...relationship, to_node_id: event.target.value })}>
              {nodes.map((node) => <option key={node.id} value={node.id} disabled={node.id === relationship.from_node_id}>{node.name} · {nodeKindLabel(node.kind)}</option>)}
            </select>
          </label>
          <label>
            <span className="label">Relationship type</span>
            <select className="input" value={relationship.relation_type} onChange={(event) => setRelationship({ ...relationship, relation_type: event.target.value as DependencyRelation })}>
              {RELATIONS.map((relation) => <option key={relation} value={relation}>{relation.replace(/_/g, " ")}</option>)}
            </select>
          </label>
          <div className="flex items-end gap-2">
            <button className="btn" type="submit" disabled={saving || !relationship.from_node_id || !relationship.to_node_id || relationship.from_node_id === relationship.to_node_id}>
              {saving ? "Saving…" : "Add link"}
            </button>
            <button className="btn-ghost" type="button" onClick={() => setShowRelationshipForm(false)}>Cancel</button>
          </div>
          <p className="text-[11px] text-muted md:col-span-4">Links are recorded as entered by your team; no relationships are inferred. Cycles are rejected.</p>
        </form>
      ) : null}

      {topologyState.error ? (
        <ErrorState error={topologyState.error} onRetry={topologyState.reload} title="Couldn't load dependency topology" />
      ) : topologyState.loading && !topologyState.data ? (
        <div className="card p-5"><Skeleton className="h-[440px] w-full" /></div>
      ) : nodes.length === 0 ? (
        <EmptyState
          icon={Network}
          title={isDemo ? "No simulated dependency map" : "No resources registered"}
          hint={isDemo
            ? "Demo mode does not invent infrastructure relationships. Connect PulseDesk to your database to register real resources."
            : "Register application, business service, database, or network resources, then add links to existing servers and services."}
        />
      ) : (
        <>
          <section className="card p-4" aria-label="Infrastructure topology graph">
            <div className="mb-3 flex flex-wrap items-center gap-2">
              <label className="sr-only" htmlFor="topology-filter">Filter resources</label>
              <select id="topology-filter" className="input w-auto" value={filter} onChange={(event) => setFilter(event.target.value as NodeFilter)}>
                <option value="ALL">All resources</option>
                <option value="SERVER">Servers</option>
                <option value="SERVICE">Services and components</option>
              </select>
              <label className="sr-only" htmlFor="topology-search">Search resources</label>
              <input id="topology-search" className="input w-48" placeholder="Find a resource…" value={search} onChange={(event) => setSearch(event.target.value)} />
              <span className="flex-1" />
              <button type="button" className="btn-ghost px-2" aria-label="Zoom out" onClick={() => setZoom((value) => Math.max(0.65, value - 0.15))}><ZoomOut size={16} /></button>
              <span className="min-w-10 text-center text-xs text-muted">{Math.round(zoom * 100)}%</span>
              <button type="button" className="btn-ghost px-2" aria-label="Zoom in" onClick={() => setZoom((value) => Math.min(1.6, value + 0.15))}><ZoomIn size={16} /></button>
            </div>
            <div className="overflow-auto rounded-lg border border-line bg-bg/30">
              <svg
                role="img"
                aria-label="Registered service dependency graph. Arrows point from a dependent resource to its dependency."
                viewBox={`0 0 ${CANVAS_WIDTH / zoom} ${canvasHeight / zoom}`}
                width="100%"
                height={Math.min(560, canvasHeight)}
                style={{ minWidth: 850 }}
              >
                <defs>
                  <marker id="topology-arrow" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                    <path d="M 0 0 L 10 5 L 0 10 z" fill="#64748b" />
                  </marker>
                </defs>
                <text x="60" y="28" fill="#94a3b8" fontSize="12">SERVERS</text>
                <text x="415" y="28" fill="#94a3b8" fontSize="12">BUSINESS SERVICES</text>
                <text x="775" y="28" fill="#94a3b8" fontSize="12">APPLICATIONS · DATA · NETWORK</text>
                {visibleEdges.map((edge) => {
                  const from = positions.get(edge.from_node_id);
                  const to = positions.get(edge.to_node_id);
                  if (!from || !to) return null;
                  return (
                    <g key={edge.id}>
                      <line
                        x1={from.x + NODE_WIDTH / 2}
                        y1={from.y + NODE_HEIGHT / 2}
                        x2={to.x + NODE_WIDTH / 2}
                        y2={to.y + NODE_HEIGHT / 2}
                        stroke="#64748b"
                        strokeOpacity="0.7"
                        strokeWidth="1.5"
                        markerEnd="url(#topology-arrow)"
                      />
                      <text
                        x={(from.x + to.x + NODE_WIDTH) / 2}
                        y={(from.y + to.y + NODE_HEIGHT) / 2 - 5}
                        fill="#94a3b8"
                        fontSize="10"
                        textAnchor="middle"
                      >
                        {edge.relation_type.replace(/_/g, " ").toLowerCase()}
                      </text>
                    </g>
                  );
                })}
                {visibleNodes.map((node) => {
                  const point = positions.get(node.id);
                  if (!point) return null;
                  const style = HEALTH_STYLES[node.health];
                  const selected = selectedNodeId === node.id;
                  return (
                    <g
                      key={node.id}
                      role="button"
                      tabIndex={0}
                      aria-label={`${node.name}, ${nodeKindLabel(node.kind)}, ${style.label}, ${node.criticality} criticality`}
                      onClick={() => setSelectedNodeId(node.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") setSelectedNodeId(node.id);
                      }}
                      style={{ cursor: "pointer" }}
                    >
                      <rect
                        x={point.x}
                        y={point.y}
                        width={NODE_WIDTH}
                        height={NODE_HEIGHT}
                        rx="10"
                        fill="var(--surface-color, #101827)"
                        stroke={selected ? "#6366f1" : style.stroke}
                        strokeWidth={selected ? 3 : 2}
                      />
                      <circle cx={point.x + 17} cy={point.y + 20} r="5" fill={style.stroke} />
                      <text x={point.x + 30} y={point.y + 23} fill="currentColor" fontSize="13" fontWeight="600">
                        {node.name.length > 25 ? `${node.name.slice(0, 23)}…` : node.name}
                      </text>
                      <text x={point.x + 15} y={point.y + 44} fill="#94a3b8" fontSize="10">
                        {nodeKindLabel(node.kind)} · {node.criticality}
                      </text>
                      <text x={point.x + 15} y={point.y + 62} fill={style.stroke} fontSize="10">
                        {style.label}{node.simulated ? " · Simulated" : ""}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            <p className="mt-2 text-[11px] text-muted">
              Arrows point from a dependent resource to the resource it requires. Health is derived from current monitoring records; resources without telemetry are marked unknown.
            </p>
          </section>

          {selectedNode ? (
            <section className="card mt-4 grid gap-4 p-4 lg:grid-cols-2" aria-label="Selected resource details">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold">{selectedNode.name}</h2>
                  <span className="rounded-full border border-line px-2 py-0.5 text-[10px] uppercase text-muted">{nodeKindLabel(selectedNode.kind)}</span>
                  <span className="rounded-full border border-line px-2 py-0.5 text-[10px] uppercase text-muted">{selectedNode.criticality} criticality</span>
                  <span className="text-xs" style={{ color: HEALTH_STYLES[selectedNode.health].stroke }}>{HEALTH_STYLES[selectedNode.health].label}</span>
                </div>
                {selectedNode.description ? <p className="mt-2 text-sm text-muted">{selectedNode.description}</p> : null}
                {selectedNode.last_seen_at ? <p className="mt-1 text-[11px] text-muted">Last telemetry sample {timeAgo(selectedNode.last_seen_at)}</p> : null}
                <h3 className="caps mt-4">
                  {selectedNode.health === "DOWN" ? "Currently affected resources" : "Potential impact if unavailable"}
                </h3>
                {impactPaths.size === 0 ? (
                  <p className="mt-2 text-sm text-muted">No upstream dependencies are registered for this resource.</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {[...impactPaths.entries()].map(([id, path]) => {
                      const affected = nodesById.get(id);
                      if (!affected) return null;
                      return (
                        <li key={id} className="rounded-lg border border-line px-3 py-2">
                          <p className="text-sm font-medium">{affected.name} <span className="text-xs font-normal text-muted">({nodeKindLabel(affected.kind)})</span></p>
                          <p className="mt-1 break-words text-[11px] text-muted">{path.map((pathId) => nodesById.get(pathId)?.name ?? pathId).join(" → ")}</p>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
              <div>
                <h3 className="caps">Direct registered relationships</h3>
                {connectedResources.length === 0 ? (
                  <p className="mt-2 text-sm text-muted">No direct relationships registered.</p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {connectedResources.map((edge) => {
                      const isDependent = edge.from_node_id === selectedNode.id;
                      const otherId = isDependent ? edge.to_node_id : edge.from_node_id;
                      const other = nodesById.get(otherId);
                      return (
                        <li key={edge.id} className="flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2">
                          <span className="min-w-0 text-sm">
                            {isDependent ? "Depends on" : "Used by"} <strong>{other?.name ?? "Unknown resource"}</strong>
                            <span className="block text-[11px] text-muted">{edge.relation_type.replace(/_/g, " ")}</span>
                          </span>
                          {canManage && !isDemo ? (
                            <button type="button" className="btn-ghost text-xs text-red-500" onClick={() => void removeRelationship(edge.id)}>Remove</button>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
                {selectedNode.single_point_of_failure_candidate ? (
                  <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/5 p-3 text-xs text-amber-700 dark:text-amber-300">
                    SPOF candidate: a high-criticality business service has a registered dependency path through this resource. Redundancy is not yet modeled, so verify this path before treating it as a confirmed single point of failure.
                  </p>
                ) : null}
              </div>
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}
