import { Router } from "express";
import { profileUpdateSchema } from "@pulsedesk/shared/validation";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { validate, validated } from "../middleware/validate";
import { ApiError } from "../middleware/error";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";

const router = Router();

/** GET /api/profile — the signed-in user's profile row. */
router.get("/profile", async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { data, error } = await db
      .from("profiles")
      .select("*")
      .eq("id", (req as unknown as AuthedRequest).user.id)
      .maybeSingle();
    if (error) throw new ApiError(500, error.message);
    if (!data) throw new ApiError(404, "Profile not found");
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/profile — self-service profile update (role is immutable here). */
router.patch("/profile", validate(profileUpdateSchema), async (req, res, next) => {
  try {
    const payload = validated<{ full_name: string; avatar_url?: string | null }>(req);
    const db = requireAdmin();
    const { data, error } = await db
      .from("profiles")
      .update(payload)
      .eq("id", (req as unknown as AuthedRequest).user.id)
      .select("*")
      .single();
    if (error) throw new ApiError(400, error.message);
    await logAudit({
      actorId: (req as unknown as AuthedRequest).user.id,
      action: "profile.update",
      entityType: "profile",
      entityId: (req as unknown as AuthedRequest).user.id,
      metadata: { fields: Object.keys(payload) },
      ip: req.ip,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/engineers — assignable support engineers (ADMIN/ENGINEER only).
 * Used by assignment dropdowns in web and mobile.
 */
router.get("/engineers", requireRole("ADMIN", "ENGINEER"), async (_req, res, next) => {
  try {
    const db = requireAdmin();
    const { data, error } = await db
      .from("profiles")
      .select("id, full_name, email, role")
      .eq("role", "ENGINEER")
      .eq("is_active", true)
      .order("full_name");
    if (error) throw new ApiError(500, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

export default router;
