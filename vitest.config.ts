import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    passWithNoTests: false,
    // At most 4 workers: on a loaded host, the default (one per spare CPU)
    // let child processes stall tests past their timeouts, and 4 workers ran
    // the suite no slower in measurement (#212).
    maxWorkers: Math.max(1, Math.min(4, availableParallelism() - 1)),
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      reporter: ["text", "lcov", "json-summary"],
      reportsDirectory: "coverage",
      clean: true,
    },
  },
});
