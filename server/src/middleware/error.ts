import type { NextFunction, Request, Response } from "express";

/** Application error carrying an HTTP status and optional structured details. */
export class ApiError extends Error {
  status: number;
  details?: unknown;

  constructor(status: number, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
    this.name = "ApiError";
  }
}

export function notFoundHandler(_req: Request, res: Response): void {
  res.status(404).json({ error: "Route not found" });
}

/** Central error handler — normalises Zod, Supabase and unknown errors. */
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (err instanceof ApiError) {
    res.status(err.status).json({ error: err.message, details: err.details });
    return;
  }

  const anyErr = err as { status?: number; message?: string; name?: string; type?: string };

  // Body parser payload-too-large / malformed JSON
  if (anyErr?.type === "entity.too.large") {
    res.status(413).json({ error: "Request body is too large" });
    return;
  }
  if (anyErr?.type === "entity.parse.failed") {
    res.status(400).json({ error: "Malformed JSON body" });
    return;
  }

  const status = typeof anyErr?.status === "number" ? anyErr.status : 500;
  // Errors carrying an explicit status (ApiError, "database not configured",
  // auth config errors) are controlled outcomes — only unexpected errors get
  // a server-side stack trace.
  const isControlled = err instanceof ApiError || typeof anyErr?.status === "number";
  if (status >= 500 && !isControlled) console.error("[api] unhandled error:", err);
  res.status(status).json({ error: anyErr?.message ?? "Internal server error" });
}
