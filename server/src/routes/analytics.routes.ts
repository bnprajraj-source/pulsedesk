import { Router } from "express";
import { requireRole } from "../middleware/auth";
import { ApiError } from "../middleware/error";
import {
  buildAlertStats,
  buildEngineerPerformance,
  buildIncidentStats,
  buildInfrastructure,
  buildOverview,
  buildTicketTrends,
  parseRange,
} from "../services/analytics.service";

const router = Router();

router.use(requireRole("ADMIN", "ENGINEER", "VIEWER"));

function rangeFrom(req: { query: Record<string, unknown> }) {
  return parseRange(
    req.query.from ? String(req.query.from) : undefined,
    req.query.to ? String(req.query.to) : undefined,
  );
}

/** GET /api/analytics/overview — headline dashboard metrics. */
router.get("/overview", async (req, res, next) => {
  try {
    const category = req.query.category ? String(req.query.category) : undefined;
    res.json(await buildOverview(rangeFrom(req), category));
  } catch (err) {
    next(err);
  }
});

/** GET /api/analytics/trends — daily ticket created/resolved curves. */
router.get("/trends", async (req, res, next) => {
  try {
    res.json(await buildTicketTrends(rangeFrom(req)));
  } catch (err) {
    next(err);
  }
});

/** GET /api/analytics/engineers — engineer performance table. */
router.get("/engineers", async (req, res, next) => {
  try {
    res.json(await buildEngineerPerformance(rangeFrom(req)));
  } catch (err) {
    next(err);
  }
});

/** GET /api/analytics/infrastructure — per-server uptime and utilisation. */
router.get("/infrastructure", async (req, res, next) => {
  try {
    res.json(await buildInfrastructure(rangeFrom(req)));
  } catch (err) {
    next(err);
  }
});

/** GET /api/analytics/alerts — alert frequency and breakdowns. */
router.get("/alerts", async (req, res, next) => {
  try {
    res.json(await buildAlertStats(rangeFrom(req)));
  } catch (err) {
    next(err);
  }
});

/** GET /api/analytics/incidents — incident trends and MTTR. */
router.get("/incidents", async (req, res, next) => {
  try {
    res.json(await buildIncidentStats(rangeFrom(req)));
  } catch (err) {
    next(err);
  }
});

/** GET /api/analytics — sanity index for the analytics surface. */
router.get("/", (_req, res) => {
  res.json({
    endpoints: [
      "/api/analytics/overview",
      "/api/analytics/trends",
      "/api/analytics/engineers",
      "/api/analytics/infrastructure",
      "/api/analytics/alerts",
      "/api/analytics/incidents",
    ],
    query: { from: "ISO date", to: "ISO date", category: "optional ticket category" },
  });
});

export default router;
