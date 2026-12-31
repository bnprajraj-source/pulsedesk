import { Router } from "express";
import { ApiError } from "../middleware/error";
import type { AuthedRequest } from "../middleware/auth";
import { requireRole } from "../middleware/auth";
import { requireAdmin } from "../lib/supabase";

const router = Router();
const allowAdmin = requireRole("ADMIN");

/**
 * POST /api/email/send - Send an email notification
 */
router.post("/send", allowAdmin, async (req, res, next) => {
  try {
    const { to, subject, template } = req.body;

    if (!to || !subject) {
      throw new ApiError(400, "Recipient email and subject are required");
    }

    // In a production system, would use SendGrid, Mailgun, AWS SES, etc.
    // For now, we'll log the email intent and return a response
    const sentAt = new Date().toISOString();

    // Log the email attempt against the authenticated admin
    const authed = req as unknown as AuthedRequest;
    await requireAdmin().from("audit_logs").insert({
      actor_id: authed.user?.id ?? "system",
      action: "email.send",
      entity_type: "notification",
      entity_id: null,
      metadata: { to, subject, template, sent_at: sentAt },
      ip: req.ip,
    });

    // In production, would integrate with email service
    // const emailService = new EmailService();
    // await emailService.send({ to, subject, body });

    res.json({ success: true, sent_at: sentAt, to, subject });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/email/templates - List email templates
 */
router.get("/templates", allowAdmin, async (_req, res, next) => {
  try {
    // Return default email templates
    const templates = [
      {
        id: "ticket-created",
        name: "Ticket Created",
        subject: "New Ticket Created: {{ticket_number}} - {{title}}",
        body: "A new ticket has been created in PulseDesk.\n\nTicket #{{ticket_number}}: {{title}}\n\nDescription: {{description}}\n\nPriority: {{priority}}\n\nAssignee: {{assignee_name}}\n\nPlease track the resolution at: {{portal_url}}",
      },
      {
        id: "ticket-updated",
        name: "Ticket Updated",
        subject: "Ticket Updated: {{ticket_number}} - {{title}}",
        body: "Ticket #{{ticket_number}} has been updated.\n\nTitle: {{title}}\n\nStatus: {{status}}\n\nLatest comment: {{latest_comment}}\n\nView ticket: {{portal_url}}",
      },
      {
        id: "incident-created",
        name: "Incident Created",
        subject: "Critical Incident: {{incident_title}}",
        body: "A critical infrastructure incident has been detected.\n\nTitle: {{incident_title}}\n\nDescription: {{incident_description}}\n\nSeverity: {{severity}}\n\nServer: {{server_name}}\n\nInvestigation ID: {{incident_id}}\n\nTeam, please respond immediately.",
      },
    ];

    res.json({ success: true, templates });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/email/template - Create a custom email template
 */
router.post("/template", allowAdmin, async (req, res, next) => {
  try {
    const { name, subject, body } = req.body;

    if (!name || !subject || !body) {
      throw new ApiError(400, "Name, subject, and body are required");
    }

    // In production, would store in database
    // For now, just acknowledge and log
    await requireAdmin().from("audit_logs").insert({
      actor_id: "system",
      action: "email.template_create",
      entity_type: "email_template",
      entity_id: name,
      metadata: { name, subject_length: subject.length, body_length: body.length },
      ip: req.ip,
    });

    res.json({ success: true, name, template_id: `temp-${Date.now()}` });
  } catch (err) {
    next(err);
  }
});

export default router;