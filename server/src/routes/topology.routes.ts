import { Router } from "express";
import {
  topologyDependencyCreateSchema,
  topologyServiceCreateSchema,
  uuid,
} from "@pulsedesk/shared/validation";
import type { DependencyRelation, TopologyEdge } from "@pulsedesk/shared/types";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";
import { buildTopology } from "../services/topology.service";
import { wouldCreateDependencyCycle } from "@pulsedesk/shared/utils/topology";
import { z } from "zod";
import { emitToStaff } from "../sockets";

const router = Router();
const READ_ROLES = ["ADMIN", "ENGINEER", "VIEWER"] as const;
const WRITE_ROLES = ["ADMIN", "ENGINEER"] as const;
const relationshipParamsSchema = z.object({ id: uuid });

function parseNodeId(value: string): { type: "server" | "service"; id: string } {
  const [type, id] = value.split(":");
  if ((type !== "server" && type !== "service") || !uuid.safeParse(id).success) {
    throw new ApiError(400, "Invalid topology node");
  }
  return { type, id };
}

function endpointColumns(value: string, side: "dependent" | "dependency"): Record<string, string> {
  const resource = parseNodeId(value);
  return { [`${side}_${resource.type}_id`]: resource.id };
}

router.get("/:server_id/dependencies", requireRole(...READ_ROLES), async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { server_id } = req.params as { server_id: string };
    // Get all dependencies where this server is either dependent or dependency
    const { data: deps, error } = await db
      .from("service_dependencies")
      .select(
        "*",
      )
      .or(`dependent_server_id.eq.${server_id},dependency_server_id.eq.${server_id}`);
    if (error) throw new ApiError(500, error.message);
    res.json(deps);
  } catch (error) {
    next(error);
  }
});

router.get("/:server_id/dependency-graph", requireRole(...READ_ROLES), async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { server_id } = req.params as { server_id: string };
    // Get the server and its dependencies
    const { data: server, error: serverError } = await db
      .from("servers")
      .select("*, organizations!inner(id, name)")
      .eq("id", server_id)
      .maybeSingle();
    if (serverError || !server) throw new ApiError(404, "Server not found");

    // Get dependencies where server is involved
    const { data: deps, error: depError } = await db
      .from("service_dependencies")
      .select(
        "*",
      )
      .or(`dependent_server_id.eq.${server_id},dependency_server_id.eq.${server_id}`);
    if (depError) throw new ApiError(500, depError.message);

    // Get services involved
    const serviceIds = new Set<string>();
    const depsWithServices = deps?.filter((d: any) => {
      if (d.dependent_service_id) serviceIds.add(d.dependent_service_id);
      if (d.dependency_service_id) serviceIds.add(d.dependency_service_id);
      return true;
    });

    const { data: services, error: svcError } = await db
      .from("service_catalog")
      .select("*")
      .in("id", Array.from(serviceIds));
    if (svcError) throw new ApiError(500, svcError.message);

    res.json({ server, dependencies: deps, services });
  } catch (error) {
    next(error);
  }
});

router.post(
  "/services",
  requireRole(...WRITE_ROLES),
  validate(topologyServiceCreateSchema),
  async (req, res, next) => {
    try {
      const input = validated<{
        name: string;
        kind: string;
        description?: string | null;
        criticality: string;
      }>(req);
      const actorId = (req as AuthedRequest).user.id;
      const { data, error } = await requireAdmin()
        .from("service_catalog")
        .insert({ ...input, created_by: actorId })
        .select("*")
        .single();
      if (error?.code === "23505") throw new ApiError(409, "A service with this name already exists");
      if (error || !data) throw new ApiError(400, error?.message ?? "Service could not be registered");

      await logAudit({
        actorId,
        action: "topology.service.create",
        entityType: "service_catalog",
        entityId: data.id,
        metadata: { name: data.name, kind: data.kind, criticality: data.criticality },
        ip: req.ip,
      });
      emitToStaff("topology:updated", undefined);
      res.status(201).json(data);
    } catch (error) {
      next(error);
    }
  },
);

router.post(
  "/relationships",
  requireRole(...WRITE_ROLES),
  validate(topologyDependencyCreateSchema),
  async (req, res, next) => {
    try {
      const input = validated<{
        from_node_id: string;
        to_node_id: string;
        relation_type: DependencyRelation;
      }>(req);
      const from = parseNodeId(input.from_node_id);
      const to = parseNodeId(input.to_node_id);
      const db = requireAdmin();

      const existenceChecks = await Promise.all([
        db.from(from.type === "server" ? "servers" : "service_catalog").select("id").eq("id", from.id).maybeSingle(),
        db.from(to.type === "server" ? "servers" : "service_catalog").select("id").eq("id", to.id).maybeSingle(),
      ]);
      if (existenceChecks.some((check) => check.error)) {
        throw new ApiError(500, "Could not verify topology resources");
      }
      if (existenceChecks.some((check) => !check.data)) {
        throw new ApiError(404, "Both topology resources must be registered before linking them");
      }

      const { data: existingRows, error: existingError } = await db
        .from("service_dependencies")
        .select("id,dependent_server_id,dependent_service_id,dependency_server_id,dependency_service_id,relation_type");
      if (existingError) throw new ApiError(500, existingError.message);
      const existingEdges = (existingRows ?? []).map((row) => ({
        id: row.id as string,
        from_node_id: row.dependent_server_id
          ? `server:${row.dependent_server_id}`
          : `service:${row.dependent_service_id}`,
        to_node_id: row.dependency_server_id
          ? `server:${row.dependency_server_id}`
          : `service:${row.dependency_service_id}`,
        relation_type: row.relation_type as DependencyRelation,
        created_at: "",
      })) satisfies TopologyEdge[];
      if (wouldCreateDependencyCycle(existingEdges, input.from_node_id, input.to_node_id)) {
        throw new ApiError(400, "This relationship would create a dependency cycle");
      }

      const { data, error } = await db
        .from("service_dependencies")
        .insert({
          ...endpointColumns(input.from_node_id, "dependent"),
          ...endpointColumns(input.to_node_id, "dependency"),
          relation_type: input.relation_type,
          created_by: (req as AuthedRequest).user.id,
        })
        .select("*")
        .single();
      if (error?.code === "23505") throw new ApiError(409, "This dependency relationship already exists");
      if (error || !data) throw new ApiError(400, error?.message ?? "Relationship could not be registered");

      await logAudit({
        actorId: (req as AuthedRequest).user.id,
        action: "topology.relationship.create",
        entityType: "service_dependency",
        entityId: data.id,
        metadata: input,
        ip: req.ip,
      });
      emitToStaff("topology:updated", undefined);
      res.status(201).json(data);
    } catch (error) {
      next(error);
    }
  },
);

router.delete(
  "/relationships/:id",
  requireRole(...WRITE_ROLES),
  validate(relationshipParamsSchema, "params"),
  async (req, res, next) => {
    try {
      const { data, error } = await requireAdmin()
        .from("service_dependencies")
        .delete()
        .eq("id", req.params.id)
        .select("id")
        .maybeSingle();
      if (error) throw new ApiError(400, error.message);
      if (!data) throw new ApiError(404, "Relationship not found");

      await logAudit({
        actorId: (req as AuthedRequest).user.id,
        action: "topology.relationship.delete",
        entityType: "service_dependency",
        entityId: req.params.id,
        ip: req.ip,
      });
      emitToStaff("topology:updated", undefined);
      res.status(204).send();
    } catch (error) {
      next(error);
    }
  },
);

export default router;
