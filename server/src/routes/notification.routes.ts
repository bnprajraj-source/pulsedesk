import { Router } from "express";
import { AuthedRequest } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";

const router = Router();

/** GET /api/notifications — the caller's inbox (newest first). */
router.get("/", async (req, res, next) => {
  try {
    const db = requireAdmin();
    const limit = Math.min(200, Math.max(1, Number(req.query.limit ?? 50)));
    let query = db
      .from("notifications")
      .select("*")
      .eq("recipient_id", (req as unknown as AuthedRequest).user.id)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (req.query.unread === "true") query = query.eq("is_read", false);
    const { data, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** GET /api/notifications/unread-count — badge counter. */
router.get("/unread-count", async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { count, error } = await db
      .from("notifications")
      .select("id", { count: "exact", head: true })
      .eq("recipient_id", (req as unknown as AuthedRequest).user.id)
      .eq("is_read", false);
    if (error) throw new ApiError(400, error.message);
    res.json({ count: count ?? 0 });
  } catch (err) {
    next(err);
  }
});

/** PATCH /api/notifications/:id/read */
router.patch("/:id/read", async (req, res, next) => {
  try {
    const db = requireAdmin();
    const { data, error } = await db
      .from("notifications")
      .update({ is_read: true })
      .eq("id", req.params.id)
      .eq("recipient_id", (req as unknown as AuthedRequest).user.id)
      .select("*")
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Notification not found");
    res.json(data);
  } catch (err) {
    next(err);
  }
});

/** POST /api/notifications/read-all */
router.post("/read-all", async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const db = requireAdmin();
    const { error } = await db
      .from("notifications")
      .update({ is_read: true })
      .eq("recipient_id", authed.user.id)
      .eq("is_read", false);
    if (error) throw new ApiError(400, error.message);
    await logAudit({ actorId: authed.user.id, action: "notification.read_all", entityType: "notification", ip: authed.ip });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

export default router;
