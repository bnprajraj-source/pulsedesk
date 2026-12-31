import { Router } from "express";
import profileRoutes from "./profile.routes";
import ticketRoutes from "./ticket.routes";
import serverRoutes from "./server.routes";
import agentRoutes from "./agent.routes";
import incidentRoutes from "./incident.routes";
import alertRoutes from "./alert.routes";
import notificationRoutes from "./notification.routes";
import analyticsRoutes from "./analytics.routes";
import adminRoutes from "./admin.routes";
import topologyRoutes from "./topology.routes";
import knowledgeRoutes from "./knowledge.routes";
import assetRoutes from "./asset.routes";
import changeRoutes from "./change.routes";
import portalRoutes from "./portal.routes";
import maintenanceRoutes from "./maintenance.routes";
import publicRoutes from "./public.routes";
import githubRoutes from "./github.routes";
import emailRoutes from "./email.routes";
import slackRoutes from "./slack.routes";
import platformMiddleware from "./platform.routes";
import { authenticate } from "../middleware/auth";

/**
 * All /api routes live behind Supabase bearer-token authentication except the
 * agent ingestion endpoint (authenticated with the agent secret instead) and
 * the public status page / customer portal endpoints.
 */
const api = Router();

// Agent ingestion authenticates with x-agent-secret — mount before auth.
api.use("/agents", agentRoutes);
// Public, unauthenticated status page and customer portal endpoints.
api.use("/public", publicRoutes);

api.use(authenticate);
// Admin-only integrations (mounted after auth so requireRole can run).
api.use("/github", githubRoutes);
api.use("/slack", slackRoutes);
api.use("/email", emailRoutes);
api.use("/", profileRoutes);
api.use("/tickets", ticketRoutes);
api.use("/servers", serverRoutes);
api.use("/topology", topologyRoutes);
api.use("/incidents", incidentRoutes);
api.use("/alerts", alertRoutes);
api.use("/notifications", notificationRoutes);
api.use("/analytics", analyticsRoutes);
api.use("/admin", adminRoutes);
api.use("/knowledge", knowledgeRoutes);
api.use("/assets", assetRoutes);
api.use("/changes", changeRoutes);
api.use("/portal", portalRoutes);
api.use("/maintenance-windows", maintenanceRoutes);
// AI-native platform modules (see shared/platform/router.ts). Mounted last so
// existing routes win; unmatched requests fall through to the shared handler.
api.use(platformMiddleware);

export default api;
