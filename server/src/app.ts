import express = require("express");
import cors = require("cors");
import helmet from "helmet";
import { env } from "./config/env";
import { apiLimiter } from "./middleware/rateLimit";
import { errorHandler, notFoundHandler } from "./middleware/error";
import apiRoutes from "./routes";

export const app = express();

// Security & parsing -------------------------------------------------------
app.use(helmet());
app.use(
  cors({
    origin: env.webOrigins,
    credentials: true,
  }),
);

// Attachment uploads send base64 JSON bodies — allow a larger limit for that
// specific route before the global 1 MB parser runs.
const uploadParser = express.json({ limit: "16mb" });
app.use((req, res, next) => {
  const isAttachmentUpload =
    req.method === "POST" && /\/api\/tickets\/[^/]+\/attachments$/.test(req.path);
  if (isAttachmentUpload) uploadParser(req, res, next);
  else next();
});
app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

app.use(apiLimiter);

// Health -------------------------------------------------------------------
app.get("/health", (_req, res) => {
  res.json({
    ok: true,
    service: "PulseDesk API",
    time: new Date().toISOString(),
    database: env.isDatabaseConfigured ? "configured" : "missing",
    collector: env.enableLocalCollector ? "enabled" : "disabled",
    probes: env.enableProbes ? "enabled" : "disabled",
  });
});

app.get("/ready", (_req, res) => {
  if (!env.isDatabaseConfigured || !env.isAuthConfigured) {
    res.status(503).json({
      ok: false,
      database: env.isDatabaseConfigured ? "configured" : "missing",
      auth: env.isAuthConfigured ? "configured" : "missing",
    });
    return;
  }
  res.json({ ok: true, database: "configured", auth: "configured" });
});

// API ----------------------------------------------------------------------
app.use("/api", apiRoutes);

// Errors -------------------------------------------------------------------
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
