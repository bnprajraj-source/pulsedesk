// Re-export hub so Metro only needs one shallow relative path into the monorepo `shared/` package.
// Depth check: apps/mobile/src/ → up 3 = project root → `shared/`.
// NOTE: never import shared/validation here — it pulls zod through Metro; forms validate manually.
export * from "../../../shared/types";
export * from "../../../shared/constants";
