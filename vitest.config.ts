import { availableParallelism } from "node:os";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    passWithNoTests: false,
    // At most 4 workers: full-gate runs at the default (one per spare CPU)
    // stalled tests past their timeouts on a loaded host. Fewer workers is the
    // hypothesis under test; 4 workers ran the suite no slower (#212).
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
