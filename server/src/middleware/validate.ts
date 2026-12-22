import type { NextFunction, Request, Response } from "express";
import type { ZodType } from "zod";
import { ApiError } from "./error";

/**
 * Validates `body`, `query` or `params` with a Zod schema and stores the
 * parsed (and defaulted) value on `req.validated`.
 */
export function validate(schema: ZodType, source: "body" | "query" | "params" = "body") {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const parsed = schema.safeParse(req[source]);
    if (!parsed.success) {
      next(new ApiError(400, "Validation failed", parsed.error.flatten()));
      return;
    }
    (req as Request & { validated: unknown }).validated = parsed.data;
    next();
  };
}

/** Convenience accessor for the parsed payload attached by `validate`. */
export function validated<T>(req: Request): T {
  return (req as Request & { validated: T }).validated;
}
