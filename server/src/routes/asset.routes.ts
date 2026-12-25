import { Router } from "express";
import { assetCreateSchema, assetQuerySchema, assetUpdateSchema } from "@pulsedesk/shared/validation";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { writeLimiter } from "../middleware/rateLimit";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";

const router = Router();

const ASSET_SELECT = "*, assignee:profiles!assets_assigned_to_fkey(id,full_name,email)";

/** GET /api/assets/assignees — active people an asset can be assigned to. */
router.get("/assignees", requireRole("ADMIN", "ENGINEER", "VIEWER"), async (_req, res, next) => {
  try {
    const db = requireAdmin();
    const { data, error } = await db
      .from("profiles")
      .select("id, full_name, email, role")
      .eq("is_active", true)
      .order("full_name");
    if (error) throw new ApiError(400, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** GET /api/assets/stats — inventory totals for the dashboard header. */
router.get("/stats", async (_req, res, next) => {
  try {
    const db = requireAdmin();
    const { data, error } = await db.from("assets").select("status, type, cost, warranty_expiry");
    if (error) throw new ApiError(400, error.message);
    const rows = data ?? [];

    const byStatus: Record<string, number> = {};
    const byType: Record<string, number> = {};
    let totalCost = 0;
    let warrantyExpiringSoon = 0;
    const soon = new Date();
    soon.setDate(soon.getDate() + 30);

    for (const row of rows) {
      const status = String(row.status);
      const type = String(row.type);
      byStatus[status] = (byStatus[status] ?? 0) + 1;
      byType[type] = (byType[type] ?? 0) + 1;
      if (row.cost !== null && row.cost !== undefined) totalCost += Number(row.cost);
      if (
        row.status !== "Retired" &&
        row.status !== "Lost" &&
        row.warranty_expiry &&
        new Date(`${row.warranty_expiry as string}T00:00:00Z`) >= new Date() &&
        new Date(`${row.warranty_expiry as string}T00:00:00Z`) <= soon
      ) {
        warrantyExpiringSoon += 1;
      }
    }

    res.json({
      total: rows.length,
      by_status: byStatus,
      by_type: byType,
      total_cost: Math.round(totalCost * 100) / 100,
      warranty_expiring_soon: warrantyExpiringSoon,
    });
  } catch (err) {
    next(err);
  }
});

/** GET /api/assets — paginated, filterable inventory list (all authenticated roles). */
router.get("/", validate(assetQuerySchema, "query"), async (req, res, next) => {
  try {
    const q = validated<{
      page: number;
      size: number;
      search?: string;
      type?: string;
      status?: string;
      assigned_to?: string;
      sort: string;
      order: "asc" | "desc";
    }>(req);
    const db = requireAdmin();

    let query = db.from("assets").select(ASSET_SELECT, { count: "exact" });
    if (q.type) query = query.eq("type", q.type);
    if (q.status) query = query.eq("status", q.status);
    if (q.assigned_to) query = query.eq("assigned_to", q.assigned_to);
    if (q.search) {
      const term = q.search.replace(/[%_,()]/g, " ").trim();
      if (term) {
        query = query.or(
          `name.ilike.%${term}%,asset_tag.ilike.%${term}%,serial_number.ilike.%${term}%,manufacturer.ilike.%${term}%,model.ilike.%${term}%,location.ilike.%${term}%`,
        );
      }
    }

    query = query
      .order(q.sort, { ascending: q.order === "asc", nullsFirst: false })
      .order("created_at", { ascending: false })
      .range((q.page - 1) * q.size, q.page * q.size - 1);

    const { data, count, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json({ items: data ?? [], page: q.page, size: q.size, total: count ?? 0 });
  } catch (err) {
    next(err);
  }
});

/** GET /api/assets/:id */
router.get("/:id", async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { data, error } = await db.from("assets").select(ASSET_SELECT).eq("id", req.params.id).maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Asset not found");
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** POST /api/assets — register an asset (ADMIN/ENGINEER). */
router.post("/", writeLimiter, requireRole("ADMIN", "ENGINEER"), validate(assetCreateSchema), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<Record<string, unknown>>(req);
    const db = requireAdmin();
    const { data, error } = await db
      .from("assets")
      .insert(input)
      .select(ASSET_SELECT)
      .single();
    if (error) {
      if (String(error.code) === "23505") throw new ApiError(409, "An asset with that asset tag already exists");
      throw new ApiError(400, error.message);
    }

    await logAudit({
      actorId: authed.user.id,
      action: "asset.create",
      entityType: "asset",
      entityId: data.id as string,
      metadata: { asset_tag: data.asset_tag, name: data.name },
      ip: authed.ip,
    });
    res.status(201).json(data);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/assets/:id — update asset details or lifecycle status. */
router.patch("/:id", requireRole("ADMIN", "ENGINEER"), validate(assetUpdateSchema), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<Record<string, unknown>>(req);
    const db = requireAdmin();
    const { data, error } = await db
      .from("assets")
      .update({ ...input, updated_at: new Date().toISOString() })
      .eq("id", req.params.id)
      .select(ASSET_SELECT)
      .maybeSingle();
    if (error) {
      if (String(error.code) === "23505") throw new ApiError(409, "An asset with that asset tag already exists");
      throw new ApiError(400, error.message);
    }
    if (!data) throw new ApiError(404, "Asset not found");

    await logAudit({
      actorId: authed.user.id,
      action: "asset.update",
      entityType: "asset",
      entityId: data.id as string,
      metadata: { changed: Object.keys(input), status: data.status },
      ip: authed.ip,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/assets/:id — remove an asset record (ADMIN). */
router.delete("/:id", requireRole("ADMIN"), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const db = requireAdmin();
    const { data, error } = await db.from("assets").delete().eq("id", req.params.id).select("id, asset_tag").maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Asset not found");

    await logAudit({
      actorId: authed.user.id,
      action: "asset.delete",
      entityType: "asset",
      entityId: data.id as string,
      metadata: { asset_tag: data.asset_tag },
      ip: authed.ip,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
