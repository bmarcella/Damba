import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["__tests__/**/*.test.ts"],
    environment: "node",
    globals: false,
    pool: "forks", // each test file gets its own process — avoids the global BullMQ/registry state leak between tests
  },
});
