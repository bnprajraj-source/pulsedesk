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
import { authenticate } from "../middleware/auth";

/**
 * All /api routes live behind Supabase bearer-token authentication except the
 * agent ingestion endpoint (authenticated with the agent secret instead).
 */
const api = Router();

// Agent ingestion authenticates with x-agent-secret — mount before auth.
api.use("/agents", agentRoutes);

api.use(authenticate);
api.use("/", profileRoutes);
api.use("/tickets", ticketRoutes);
api.use("/servers", serverRoutes);
api.use("/topology", topologyRoutes);
api.use("/incidents", incidentRoutes);
api.use("/alerts", alertRoutes);
api.use("/notifications", notificationRoutes);
api.use("/analytics", analyticsRoutes);
api.use("/admin", adminRoutes);

export default api;
