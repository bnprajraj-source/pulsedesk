import { Router } from "express";
import {
  kbArticleCreateSchema,
  kbArticleQuerySchema,
  kbArticleUpdateSchema,
  kbVoteSchema,
} from "@pulsedesk/shared/validation";
import type { KbArticle } from "@pulsedesk/shared/types";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { writeLimiter } from "../middleware/rateLimit";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";

const router = Router();

const ARTICLE_SELECT = "*, author:profiles!kb_articles_author_id_fkey(id,full_name)";

const isStaff = (role: string): boolean => role === "ADMIN" || role === "ENGINEER" || role === "VIEWER";

/** GET /api/knowledge — searchable article list. Employees only ever see published articles. */
router.get("/", validate(kbArticleQuerySchema, "query"), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const q = validated<{
      page: number;
      size: number;
      search?: string;
      category?: string;
      published?: "true" | "false";
      sort: string;
      order: "asc" | "desc";
    }>(req);
    const db = requireAdmin();

    let query = db.from("kb_articles").select(ARTICLE_SELECT, { count: "exact" });
    if (!isStaff(authed.role)) {
      query = query.eq("is_published", true);
    } else if (q.published) {
      query = query.eq("is_published", q.published === "true");
    }
    if (q.category) query = query.eq("category", q.category);
    if (q.search) {
      const term = q.search.replace(/[%_,()]/g, " ").trim();
      if (term) query = query.or(`title.ilike.%${term}%,body.ilike.%${term}%,category.ilike.%${term}%`);
    }

    query = query
      .order(q.sort, { ascending: q.order === "asc" })
      .order("created_at", { ascending: false })
      .range((q.page - 1) * q.size, q.page * q.size - 1);

    const { data, count, error } = await query;
    if (error) throw new ApiError(400, error.message);
    res.json({ items: data ?? [], page: q.page, size: q.size, total: count ?? 0 });
  } catch (err) {
    next(err);
  }
});

/** GET /api/knowledge/:id — read an article (increments the view counter). */
router.get("/:id", async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const db = requireAdmin();
    const { data, error } = await db
      .from("kb_articles")
      .select(ARTICLE_SELECT)
      .eq("id", req.params.id)
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Article not found");
    if (!data.is_published && !isStaff(authed.role)) throw new ApiError(404, "Article not found");

    const nextViews = Number(data.view_count ?? 0) + 1;
    const { data: updated, error: updateError } = await db
      .from("kb_articles")
      .update({ view_count: nextViews })
      .eq("id", data.id)
      .select(ARTICLE_SELECT)
      .single();
    if (updateError) throw new ApiError(400, updateError.message);
    res.json(updated as unknown as KbArticle);
  } catch (err) {
    next(err);
  }
});

/** POST /api/knowledge — create an article (ADMIN/ENGINEER). */
router.post(
  "/",
  writeLimiter,
  requireRole("ADMIN", "ENGINEER"),
  validate(kbArticleCreateSchema),
  async (req, res, next) => {
    try {
      const authed = req as unknown as AuthedRequest;
      const input = validated<{
        title: string;
        category: string;
        body: string;
        tags: string[];
        is_published: boolean;
      }>(req);
      const db = requireAdmin();
      const { data, error } = await db
        .from("kb_articles")
        .insert({ ...input, author_id: authed.user.id })
        .select(ARTICLE_SELECT)
        .single();
      if (error) throw new ApiError(400, error.message);

      await logAudit({
        actorId: authed.user.id,
        action: "kb.create",
        entityType: "kb_article",
        entityId: data.id as string,
        metadata: { title: input.title, published: input.is_published },
        ip: authed.ip,
      });
      res.status(201).json(data);
    } catch (err) {
      next(err);
    }
  },
);

/** PATCH /api/knowledge/:id — edit or publish/unpublish an article. */
router.patch(
  "/:id",
  requireRole("ADMIN", "ENGINEER"),
  validate(kbArticleUpdateSchema),
  async (req, res, next) => {
    try {
      const authed = req as unknown as AuthedRequest;
      const input = validated<Record<string, unknown>>(req);
      const db = requireAdmin();
      const { data, error } = await db
        .from("kb_articles")
        .update({ ...input, updated_at: new Date().toISOString() })
        .eq("id", req.params.id)
        .select(ARTICLE_SELECT)
        .maybeSingle();
      if (error) throw new ApiError(400, error.message);
      if (!data) throw new ApiError(404, "Article not found");

      await logAudit({
        actorId: authed.user.id,
        action: "kb.update",
        entityType: "kb_article",
        entityId: data.id as string,
        metadata: { changed: Object.keys(input) },
        ip: authed.ip,
      });
      res.json(data);
    } catch (err) {
      next(err);
    }
  },
);

/** DELETE /api/knowledge/:id — remove an article (ADMIN). */
router.delete("/:id", requireRole("ADMIN"), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const db = requireAdmin();
    const { data, error } = await db.from("kb_articles").delete().eq("id", req.params.id).select("id, title").maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Article not found");

    await logAudit({
      actorId: authed.user.id,
      action: "kb.delete",
      entityType: "kb_article",
      entityId: data.id as string,
      metadata: { title: data.title },
      ip: authed.ip,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

/** POST /api/knowledge/:id/vote — was this article helpful? */
router.post("/:id/vote", writeLimiter, validate(kbVoteSchema), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<{ helpful: boolean }>(req);
    const db = requireAdmin();
    const { data: existing, error } = await db
      .from("kb_articles")
      .select("id, helpful_count, not_helpful_count, is_published")
      .eq("id", req.params.id)
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!existing || (!existing.is_published && !isStaff(authed.role))) {
      throw new ApiError(404, "Article not found");
    }

    const patch = input.helpful
      ? { helpful_count: Number(existing.helpful_count ?? 0) + 1 }
      : { not_helpful_count: Number(existing.not_helpful_count ?? 0) + 1 };
    const { data, error: updateError } = await db
      .from("kb_articles")
      .update(patch)
      .eq("id", existing.id)
      .select("id, helpful_count, not_helpful_count")
      .single();
    if (updateError) throw new ApiError(400, updateError.message);
    res.json(data);
  } catch (err) {
    next(err);
  }
});

export default router;
