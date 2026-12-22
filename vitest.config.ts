import { defineConfig } from "vitest/config";

// Root test runner: covers tests/ (integration & shared) and server/src (unit).
export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts", "server/src/**/*.test.ts"],
    environment: "node",
    testTimeout: 20000,
    hookTimeout: 20000,
    globals: false,
  },
});
