import { rateLimit } from "express-rate-limit";

/** General API ceiling: 150 requests / minute / IP. */
export const apiLimiter = rateLimit({
  windowMs: 60_000,
  limit: 150,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many requests, slow down" },
});

/** Stricter ceiling for write-heavy endpoints. */
export const writeLimiter = rateLimit({
  windowMs: 60_000,
  limit: 40,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many write requests, slow down" },
});
