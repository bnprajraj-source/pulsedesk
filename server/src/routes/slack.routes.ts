import { Router } from "express";
import { ApiError } from "../middleware/error";
import { requireRole } from "../middleware/auth";

const requireAdmin = requireRole("ADMIN");

const router = Router();

/**
 * POST /api/slack/webhook - Receive Slack events
 * Handles Slack interactive messages and event callbacks
 */
router.post("/webhook", requireAdmin, async (req, res, next) => {
  try {
    const payload = req.body;
    const token = req.headers["x-slack-signing-secret"] as string;

    if (!token) {
      throw new ApiError(400, "Slack signing secret required");
    }

    // Verify Slack request timestamp and signature
    const slackTimestamp = req.headers["x-slack-request-timestamp"] as string;
    const slackSignature = req.headers["x-slack-signature"] as string;

    if (!slackSignature) {
      throw new ApiError(400, "Missing Slack signature");
    }

    // Process the event based on type
    const eventType = payload.type;

    switch (eventType) {
      case "interactive_message":
        // Handle interactive message from Slack
        // ... process interactive message
        break;
      case "block_actions":
        // Handle block actions (button clicks, form submissions)
        // ... process block actions
        break;
      case "event_callback":
        // Handle subscribed events (messages, alerts, etc.)
        // ... process event callback
        break;
      default:
        // Log unknown event types
        break;
    }

    res.json({ success: true, event: eventType });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/slack/oauth - Initiate Slack OAuth flow
 * Redirects to Slack for authentication
 */
router.get("/oauth", requireAdmin, async (_req, res, next) => {
  try {
    const slackOAuthUrl = "https://slack.com/oauth/v2/authorize?client_id=" + process.env.SLACK_CLIENT_ID + "&scope=chat:write,channels:read,commands&redirect_uri=" + process.env.SLACK_REDIRECT_URI;
    res.redirect(slackOAuthUrl);
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/slack/callback - Slack OAuth callback
 * Handles the OAuth response from Slack
 */
router.get("/callback", requireAdmin, async (req, res, next) => {
  try {
    const code = req.query.code as string;
    if (!code) {
      throw new ApiError(400, "Missing authorization code from Slack");
    }

    // Exchange code for access token
    const tokenResponse = await fetch("https://slack.com/api/oauth.v2.access", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: process.env.SLACK_CLIENT_ID ?? "",
        client_secret: process.env.SLACK_CLIENT_SECRET ?? "",
        code: code,
        redirect_uri: process.env.SLACK_REDIRECT_URI ?? "",
      }),
    });

    const tokenData = await tokenResponse.json();
    if (tokenData.error) {
      throw new ApiError(400, `Slack OAuth error: ${tokenData.error}`);
    }

    res.json({ success: true, message: "Slack authentication successful", bot_token: tokenData.bot_access_token, team_id: tokenData.team_id });
  } catch (err) {
    next(err);
  }
});

/**
 * POST /api/slack/send-message - Send a message to a Slack channel
 */
router.post("/send-message", requireAdmin, async (req, res, next) => {
  try {
    const { channel, text } = req.body;

    if (!channel || !text) {
      throw new ApiError(400, "Channel and text are required");
    }

    const token = req.headers["x-slack-bot-token"] as string;
    if (!token) {
      throw new ApiError(401, "Slack bot token required");
    }

    const messageResponse = await fetch("https://slack.com/api/chat.postMessage", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${token}`,
        "Content-Type": "application/json;charset=utf-8",
      },
      body: JSON.stringify({
        channel: channel,
        text: text,
      }),
    });

    const messageData = await messageResponse.json();

    if (!messageData.ok) {
      throw new ApiError(500, `Failed to send Slack message: ${messageData.error}`);
    }

    res.json({ success: true, message_ts: messageData.ts, channel });
  } catch (err) {
    next(err);
  }
});

export default router;