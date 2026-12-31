import { Router } from "express";
import crypto = require("node:crypto");
import {
  attachmentCreateSchema,
  commentCreateSchema,
  ticketCreateSchema,
  ticketFeedbackCreateSchema,
  ticketQuerySchema,
  ticketUpdateSchema,
  TicketFeedbackCreateInput,
} from "@pulsedesk/shared/validation";
import { ALLOWED_ATTACHMENT_MIME_TYPES, MAX_ATTACHMENT_BYTES } from "@pulsedesk/shared/constants";
import type { Ticket } from "@pulsedesk/shared/types";
import { AuthedRequest, requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import { validate, validated } from "../middleware/validate";
import { writeLimiter } from "../middleware/rateLimit";
import { requireAdmin } from "../lib/supabase";
import { logAudit } from "../services/audit.service";
import { notify } from "../services/notification.service";
import { env } from "../config/env";
import {
  computeDueAt,
  getAccessibleTicket,
  publishTicketEvent,
  scopeTicketQuery,
  submitTicketFeedback,
} from "../services/ticket.service";

const router = Router();

const TICKET_SELECT =
  "*, requester:profiles!tickets_requester_id_fkey(id,full_name,email), assignee:profiles!tickets_assignee_id_fkey(id,full_name,email)";

function isMissingOrganizationColumn(error: { message?: string } | null): boolean {
  return Boolean(error?.message?.includes("tickets.organization_id") && error.message.includes("does not exist"));
}

/** Fetch a ticket for the caller or throw 404 (avoids existence leaks). */
async function mustAccess(req: AuthedRequest, ticketId: string): Promise<Ticket> {
  const ticket = await getAccessibleTicket(ticketId, req.user.id, req.role);
  if (!ticket) throw new ApiError(404, "Ticket not found");
  return ticket;
}

// ---------------------------------------------------------------------------
// Collection
// ---------------------------------------------------------------------------

/** GET /api/tickets — filtered, sorted, paginated ticket list. */
router.get("/", validate(ticketQuerySchema, "query"), async (req, res, next) => {
  try {
    const q = validated<{
      page: number;
      size: number;
      status?: string;
      priority?: string;
      category?: string;
      assignee_id?: string;
      requester_id?: string;
      search?: string;
      sort: string;
      order: "asc" | "desc";
      organization_id?: string;
    }>(req);
    const db = requireAdmin();
    const authed = req as unknown as AuthedRequest;
    const orgId = env.organizationId ?? q.organization_id;

    const buildQuery = (applyOrgFilter: boolean) => {
      let query = db
        .from("tickets")
        .select(TICKET_SELECT, { count: "exact" })
        .is("archived_at", null);

      if (applyOrgFilter && orgId) query = query.eq("organization_id", orgId);

      query = scopeTicketQuery(query, authed.user.id, authed.role);

      if (q.status) query = query.eq("status", q.status);
      if (q.priority) query = query.eq("priority", q.priority);
      if (q.category) query = query.eq("category", q.category);
      if (q.assignee_id) query = query.eq("assignee_id", q.assignee_id);
      if (q.requester_id) query = query.eq("requester_id", q.requester_id);
      if (q.search) {
        const term = q.search.replace(/[%_,()]/g, " ").trim();
        if (term) query = query.or(`title.ilike.%${term}%,description.ilike.%${term}%`);
      }

      return query
        .order(q.sort, { ascending: q.order === "asc" })
        .order("created_at", { ascending: false })
        .range((q.page - 1) * q.size, q.page * q.size - 1);
    };

    let result = await buildQuery(Boolean(orgId));
    if (isMissingOrganizationColumn(result.error)) {
      result = await buildQuery(false);
    }
    if (result.error) throw new ApiError(400, result.error.message);
    const { data, count } = result;
    res.json({ items: data ?? [], page: q.page, size: q.size, total: count ?? 0 });
  } catch (err) {
    next(err);
  }
});

/** POST /api/tickets — create a ticket (ADMIN/ENGINEER/EMPLOYEE). */
router.post(
  "/",
  writeLimiter,
  requireRole("ADMIN", "ENGINEER", "EMPLOYEE"),
  validate(ticketCreateSchema),
  async (req, res, next) => {
    try {
      const input = validated<{
        title: string;
        description?: string | null;
        category: string;
        priority: string;
        assignee_id?: string | null;
      }>(req);
      const authed = req as unknown as AuthedRequest;
      const db = requireAdmin();
      const { due_at, sla_policy_id } = await computeDueAt(input.priority);

      const { data, error } = await db
        .from("tickets")
        .insert({
          title: input.title,
          description: input.description ?? null,
          category: input.category,
          priority: input.priority,
          assignee_id: input.assignee_id ?? null,
          requester_id: authed.user.id,
          due_at,
          sla_policy_id,
        })
        .select(TICKET_SELECT)
        .single();
      if (error) throw new ApiError(400, error.message);

      const ticket = data as unknown as Ticket;
      await publishTicketEvent("created", ticket, authed.user.id);
      res.status(201).json(ticket);
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// Single ticket
// ---------------------------------------------------------------------------

/** GET /api/tickets/:id */
router.get("/:id", async (req, res, next) => {
  try {
    const ticket = await mustAccess(req as unknown as AuthedRequest, req.params.id);
    res.json(ticket);
  } catch (err) {
    next(err);
  }
});

/**
 * PATCH /api/tickets/:id
 * ADMIN/ENGINEER: full update. EMPLOYEE: requester may edit own ticket but
 * cannot change status or assignment (support owns the workflow).
 */
router.patch("/:id", validate(ticketUpdateSchema), async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const input = validated<Record<string, unknown>>(req);
    const existing = await mustAccess(authed, req.params.id);

    const isStaff = authed.role === "ADMIN" || authed.role === "ENGINEER";
    const isRequester = existing.requester_id === authed.user.id;
    if (!isStaff && !(authed.role === "EMPLOYEE" && isRequester)) {
      throw new ApiError(403, "You cannot modify this ticket");
    }
    if (!isStaff) {
      if ("status" in input || "assignee_id" in input) {
        throw new ApiError(403, "Only support staff can change status or assignment");
      }
    }

    const update: Record<string, unknown> = { ...input };
    const changed = Object.keys(update);

    if (update.status === "Resolved" && !existing.resolved_at) {
      update.resolved_at = new Date().toISOString();
    }
    if (update.status && update.status !== "Resolved") {
      update.resolved_at = null;
    }
    if (update.priority && update.priority !== existing.priority && existing.status !== "Closed") {
      const { due_at, sla_policy_id } = await computeDueAt(String(update.priority));
      update.due_at = due_at;
      update.sla_policy_id = sla_policy_id;
    }

    const db = requireAdmin();
    const { data, error } = await db
      .from("tickets")
      .update(update)
      .eq("id", existing.id)
      .select(TICKET_SELECT)
      .single();
    if (error) throw new ApiError(400, error.message);

    const ticket = data as unknown as Ticket;
    await publishTicketEvent("updated", ticket, authed.user.id);
    await logAudit({
      actorId: authed.user.id,
      action: "ticket.update",
      entityType: "ticket",
      entityId: ticket.id,
      metadata: { changed, status: ticket.status },
      ip: authed.ip,
    });

    // Targeted notifications for workflow changes.
    const notices: Array<{ recipientId: string; title: string; body: string; link: string }> = [];
    if (update.assignee_id && ticket.assignee_id && ticket.assignee_id !== existing.assignee_id) {
      notices.push({
        recipientId: ticket.assignee_id,
        title: `Ticket #${ticket.number} assigned to you`,
        body: ticket.title,
        link: `/tickets/${ticket.id}`,
      });
    }
    if (update.status && ticket.status !== existing.status && ticket.requester_id !== authed.user.id) {
      notices.push({
        recipientId: ticket.requester_id,
        title: `Ticket #${ticket.number} is now ${ticket.status}`,
        body: ticket.title,
        link: `/tickets/${ticket.id}`,
      });
    }
    await notify(notices);
    res.json(ticket);
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/tickets/:id — soft archive (ADMIN only). */
router.delete("/:id", requireRole("ADMIN"), async (req, res, next) => {
  try {
    const db = requireAdmin();
    const authed = req as unknown as AuthedRequest;
    const { data, error } = await db
      .from("tickets")
      .update({ archived_at: new Date().toISOString() })
      .eq("id", req.params.id)
      .is("archived_at", null)
      .select("id, number")
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Ticket not found");

    await logAudit({
      actorId: authed.user.id,
      action: "ticket.archive",
      entityType: "ticket",
      entityId: data.id as string,
      metadata: { number: data.number },
      ip: authed.ip,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Comments
// ---------------------------------------------------------------------------

/** GET /api/tickets/:id/comments */
router.get("/:id/comments", async (req, res, next) => {
  try {
    await mustAccess(req as unknown as AuthedRequest, req.params.id);
    const db = requireAdmin();
    const { data, error } = await db
      .from("ticket_comments")
      .select("*, author:profiles(id,full_name,avatar_url)")
      .eq("ticket_id", req.params.id)
      .order("created_at", { ascending: true });
    if (error) throw new ApiError(400, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** POST /api/tickets/:id/comments */
router.post(
  "/:id/comments",
  writeLimiter,
  validate(commentCreateSchema),
  async (req, res, next) => {
    try {
      const authed = req as unknown as AuthedRequest;
      const input = validated<{ body: string }>(req);
      const ticket = await mustAccess(authed, req.params.id);

      const db = requireAdmin();
      const { data, error } = await db
        .from("ticket_comments")
        .insert({ ticket_id: ticket.id, author_id: authed.user.id, body: input.body })
        .select("*, author:profiles(id,full_name,avatar_url)")
        .single();
      if (error) throw new ApiError(400, error.message);

      const recipients = [ticket.requester_id, ticket.assignee_id].filter(
        (id): id is string => Boolean(id) && id !== authed.user.id,
      );
      await notify(
        recipients.map((recipientId) => ({
          recipientId,
          title: `New comment on ticket #${ticket.number}`,
          body: input.body.slice(0, 140),
          link: `/tickets/${ticket.id}`,
        })),
      );
      res.status(201).json(data);
    } catch (err) {
      next(err);
    }
  },
);

// ---------------------------------------------------------------------------
// History (audit trail)
// ---------------------------------------------------------------------------

/** GET /api/tickets/:id/history — who changed what, and when. */
router.get("/:id/history", async (req, res, next) => {
  try {
    await mustAccess(req as unknown as AuthedRequest, req.params.id);
    const db = requireAdmin();
    const { data, error } = await db
      .from("audit_logs")
      .select("*, actor:profiles(id,full_name,email)")
      .eq("entity_type", "ticket")
      .eq("entity_id", req.params.id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new ApiError(400, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

// ---------------------------------------------------------------------------
// Attachments (validated base64 upload proxied into Supabase Storage)
// ---------------------------------------------------------------------------

function sanitiseFileName(name: string): string {
  return name.replace(/[/\\?%*:|"<>]/g, "_").slice(0, 200);
}

/** GET /api/tickets/:id/attachments */
router.get("/:id/attachments", async (req, res, next) => {
  try {
    await mustAccess(req as unknown as AuthedRequest, req.params.id);
    const db = requireAdmin();
    const { data, error } = await db
      .from("ticket_attachments")
      .select("*")
      .eq("ticket_id", req.params.id)
      .order("created_at", { ascending: false });
    if (error) throw new ApiError(400, error.message);
    res.json(data ?? []);
  } catch (err) {
    next(err);
  }
});

/** POST /api/tickets/:id/attachments — { file_name, mime_type, content_base64, size_bytes } */
router.post(
  "/:id/attachments",
  writeLimiter,
  requireRole("ADMIN", "ENGINEER", "EMPLOYEE"),
  validate(attachmentCreateSchema),
  async (req, res, next) => {
    try {
      const authed = req as unknown as AuthedRequest;
      const input = validated<{
        file_name: string;
        mime_type: string;
        content_base64: string;
        size_bytes: number;
      }>(req);
      const ticket = await mustAccess(authed, req.params.id);

      if (!(ALLOWED_ATTACHMENT_MIME_TYPES as readonly string[]).includes(input.mime_type)) {
        throw new ApiError(415, `File type not allowed. Allowed: ${ALLOWED_ATTACHMENT_MIME_TYPES.join(", ")}`);
      }
      if (input.size_bytes > MAX_ATTACHMENT_BYTES) {
        throw new ApiError(413, `File exceeds the ${Math.round(MAX_ATTACHMENT_BYTES / 1024 / 1024)} MB limit`);
      }

      const buffer = Buffer.from(input.content_base64, "base64");
      if (buffer.length === 0 || buffer.length > MAX_ATTACHMENT_BYTES) {
        throw new ApiError(400, "Decoded file size is invalid");
      }
      if (Math.abs(buffer.length - input.size_bytes) > 16) {
        throw new ApiError(400, "Declared size does not match the uploaded content");
      }

      const fileName = sanitiseFileName(input.file_name);
      const storagePath = `${ticket.id}/${crypto.randomUUID()}-${fileName}`;
      const db = requireAdmin();

      const { error: uploadError } = await db.storage
        .from("ticket-attachments")
        .upload(storagePath, buffer, { contentType: input.mime_type, upsert: false });
      if (uploadError) throw new ApiError(400, `Upload failed: ${uploadError.message}`);

      const { data: row, error } = await db
        .from("ticket_attachments")
        .insert({
          ticket_id: ticket.id,
          uploader_id: authed.user.id,
          file_name: fileName,
          storage_path: storagePath,
          mime_type: input.mime_type,
          size_bytes: buffer.length,
        })
        .select("*")
        .single();
      if (error) {
        await db.storage.from("ticket-attachments").remove([storagePath]);
        throw new ApiError(400, error.message);
      }

      await logAudit({
        actorId: authed.user.id,
        action: "ticket.attachment_add",
        entityType: "ticket",
        entityId: ticket.id,
        metadata: { file_name: fileName, size_bytes: buffer.length },
        ip: authed.ip,
      });
      res.status(201).json(row);
    } catch (err) {
      next(err);
    }
  },
);

/** GET /api/tickets/:id/attachments/:attachmentId/url — short-lived signed URL. */
router.get("/:id/attachments/:attachmentId/url", async (req, res, next) => {
  try {
    await mustAccess(req as unknown as AuthedRequest, req.params.id);
    const db = requireAdmin();
    const { data, error } = await db
      .from("ticket_attachments")
      .select("*")
      .eq("id", req.params.attachmentId)
      .eq("ticket_id", req.params.id)
      .maybeSingle();
    if (error) throw new ApiError(400, error.message);
    if (!data) throw new ApiError(404, "Attachment not found");

    const { data: signed, error: signError } = await db.storage
      .from("ticket-attachments")
      .createSignedUrl(data.storage_path as string, 600);
    if (signError || !signed) throw new ApiError(500, "Could not sign attachment URL");
    res.json({ url: signed.signedUrl, expires_in: 600 });
  } catch (err) {
    next(err);
  }
});

/** DELETE /api/tickets/:id/attachments/:attachmentId */
router.delete("/:id/attachments/:attachmentId", async (req, res, next) => {
  try {
    const authed = req as unknown as AuthedRequest;
    const ticket = await mustAccess(authed, req.params.id);
    const db = requireAdmin();

    const { data: attachment } = await db
      .from("ticket_attachments")
      .select("*")
      .eq("id", req.params.attachmentId)
      .eq("ticket_id", ticket.id)
      .maybeSingle();
    if (!attachment) throw new ApiError(404, "Attachment not found");

    const isOwner = attachment.uploader_id === authed.user.id;
    if (!isOwner && authed.role !== "ADMIN") {
      throw new ApiError(403, "Only the uploader or an administrator can delete this attachment");
    }

    await db.storage.from("ticket-attachments").remove([attachment.storage_path as string]);
    const { error } = await db.from("ticket_attachments").delete().eq("id", attachment.id as string);
    if (error) throw new ApiError(400, error.message);

    await logAudit({
      actorId: authed.user.id,
      action: "ticket.attachment_delete",
      entityType: "ticket",
      entityId: ticket.id,
      metadata: { file_name: attachment.file_name },
      ip: authed.ip,
    });
    res.status(204).send();
  } catch (err) {
    next(err);
  }
});

/** POST /api/tickets/:id/feedback — submit ticket feedback (requester only). */
router.post(
  "/:id/feedback",
  writeLimiter,
  requireRole("ADMIN", "ENGINEER", "EMPLOYEE"),
  validate(ticketFeedbackCreateSchema),
  async (req, res, next) => {
    try {
      const authed = req as unknown as AuthedRequest;
      const input = validated<{
        rating: number;
        title: string;
        comment?: string | null;
        is_anonymous: boolean;
      }>(req);

      // Ensure ticket ID is a string
      const ticketId = typeof req.params.id === "string" ? req.params.id : String(req.params.id);

      // EMPLOYEE can only submit if they are the requester
      if (authed.role === "EMPLOYEE") {
        const ticket = await mustAccess(authed, ticketId);
        if (ticket.requester_id !== authed.user.id) {
          throw new ApiError(403, "Only the ticket requester can submit feedback");
        }
      }

      const feedback = await submitTicketFeedback(
        ticketId,
        authed.user.id as string,
        input.rating,
        input.title,
        input.comment ?? null,
        input.is_anonymous,
      );

      if (!feedback) throw new ApiError(404, "Ticket not found");

      res.status(201).json(feedback);
    } catch (err) {
      next(err);
    }
  },
);

/** GET /api/tickets/:id/feedback — get all feedback for a ticket (ADMIN/ENGINEER). */
router.get(
  "/:id/feedback",
  requireRole("ADMIN", "ENGINEER", "VIEWER"),
  async (req, res, next) => {
    try {
      const db = requireAdmin();
      const { data, error } = await db
        .from("ticket_feedback")
        .select("*, requester:profiles(id,full_name,email)")
        .eq("ticket_id", req.params.id)
        .order("created_at", { ascending: false });

      if (error) throw new ApiError(400, error.message);
      res.json(data ?? []);
    } catch (err) {
      next(err);
    }
  },
);

export default router;
