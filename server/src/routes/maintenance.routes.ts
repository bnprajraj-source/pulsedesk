import { Router } from "express";
import {
  maintenanceWindowCreateSchema,
  maintenanceWindowUpdateSchema,
} from "@pulsedesk/shared/validation";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";

/** Planned maintenance windows — staff can read, ADMIN can manage. */
const router = Router();

/** GET /api/maintenance-windows — upcoming and past windows. */
router.get("/", requireRole("ADMIN", "ENGINEER", "VIEWER"), async (_req, res, next) => {
  try {
    const db = requireAdmin();
    const { data, error } = await db
      .from("maintenance_windows")
      .select("*")
      .order("starts_at", { ascending: false })
      .limit(200);
    if (error) throw new ApiError(400, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** POST /api/maintenance-windows — schedule a maintenance window (ADMIN). */
router.post("/", requireRole("ADMIN"), validate(maintenanceWindowCreateSchema), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<{
      title: string;
      description?: string | null;
      server_id?: string | null;
      starts_at: Date;
      ends_at: Date;
      is_public: boolean;
    }>(req);
    const db = requireAdmin();

    const { data, error } = await db
      .from("maintenance_windows")
      .insert({
        title: input.title,
        description: input.description ?? null,
        server_id: input.server_id ?? null,
        starts_at: input.starts_at.toISOString(),
        ends_at: input.ends_at.toISOString(),
        is_public: input.is_public,
        created_by: authed.user.id,
      })
      .select("*")
      .single();
    if (error) throw new ApiError(400, error.message);

    await logAudit({
      actorId: authed.user.id,
      action: "maintenance.create",
      entityType: "maintenance_window",
      entityId: data.id as string,
      metadata: { title: input.title, is_public: input.is_public },
      ip: authed.ip,
    });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/maintenance-windows/:id (ADMIN). */
router.patch("/:id", requireRole("ADMIN"), validate(maintenanceWindowUpdateSchema), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<{
      title?: string;
      description?: string | null;
      server_id?: string | null;
      starts_at?: Date;
      ends_at?: Date;
      is_public?: boolean;
    }>(req);
    const db = requireAdmin();

    const { data: existing, error: fetchError } = await db
      .from("maintenance_windows")
      .select("id, starts_at, ends_at")
      .eq("id", req.params.id)
      .maybeSingle();
    if (fetchError) throw new ApiError(400, fetchError.message);
    if (!existing) throw new ApiError(404, "Maintenance window not found");

    const startsAt = input.starts_at ?? new Date(existing.starts_at as string);
    const endsAt = input.ends_at ?? new Date(existing.ends_at as string);
    if (endsAt <= startsAt) {
      throw new ApiError(422, "End time must be after the start time");
    }

    const update: Record<string, unknown> = { ...input };
    if (input.starts_at) update.starts_at = input.starts_at.toISOString();
    if (input.ends_at) update.ends_at = input.ends_at.toISOString();

    const { data, error } = await db
      .from("maintenance_windows")
      .update(update)
      .eq("id", existing.id as string)
      .select("*")
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Maintenance window not found");

    await logAudit({
      actorId: authed.user.id,
      action: "maintenance.update",
      entityType: "maintenance_window",
      entityId: data.id as string,
      metadata: { changed: Object.keys(input) },
      ip: authed.ip,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/maintenance-windows/:id (ADMIN). */
router.delete("/:id", requireRole("ADMIN"), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const db = requireAdmin();
    const { data, error } = await db
      .from("maintenance_windows")
      .delete()
      .eq("id", req.params.id)
      .select("id, title")
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Maintenance window not found");

    await logAudit({
      actorId: authed.user.id,
      action: "maintenance.delete",
      entityType: "maintenance_window",
      entityId: data.id as string,
      metadata: { title: data.title },
      ip: authed.ip,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
