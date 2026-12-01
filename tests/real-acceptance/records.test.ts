import {
  render,
  validateSummary,
} from "../../scripts/real-acceptance/evidence.ts";
import { runQualification } from "../../scripts/real-acceptance/runtime.ts";
import { composition, runtimeDeps } from "./support.ts";
import { routeComposition } from "./route-double.ts";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
it("TestBR471_phase1_records_and_result_status", () => {
  for (let n = 460; n <= 471; n++) {
    const text = readFileSync(`business-rules/BR-${n}.md`, "utf8");
    expect(text).toContain("status: pending acceptance");
    expect(text).toContain("source: F-057 v1");
    expect(text).toContain(`TestBR${n}_`);
  }
  expect(readFileSync("business-rules/BR-015.md", "utf8")).toContain(
    "version: 8",
  );
  const docs = readFileSync("docs/real-acceptance.md", "utf8");
  for (const word of [
    "main-only",
    "before storing",
    "secret-free",
    "pending setup",
    "deferred in v1",
    "1,200",
    "6,200",
    "5,000",
    "unresolved",
    "#75",
    "#87",
  ])
    expect(docs).toContain(word);
});

const qualified = {
  identity: "qualified",
  inventory: "qualified",
  anchor: "qualified",
  versions: "qualified",
  share: "qualified",
  trash: "qualified",
  timestamp: "qualified",
  versionDelete: "qualified",
  trashPurge: "qualified",
  B: "pending setup",
};
const renderingCases = [
  {
    candidate: "share-delete",
    fault: "unsupported",
    success: false,
    cleanup: "unresolved",
    changes: { share: "not qualified" },
  },
  {
    candidate: "anchor",
    fault: "none",
    success: true,
    cleanup: "clean",
    changes: {},
  },
  {
    candidate: "anchor",
    fault: "unsupported",
    success: false,
    cleanup: "clean",
    changes: {
      anchor: "not qualified",
      versions: "not run",
      share: "not run",
      versionDelete: "not qualified",
    },
  },
  {
    candidate: "versions",
    fault: "unsupported",
    success: true,
    cleanup: "clean",
    changes: {
      versions: "not qualified",
      versionDelete: "not qualified",
    },
  },
  {
    candidate: "timestamp",
    fault: "unsupported",
    success: true,
    cleanup: "clean",
    changes: {
      timestamp: "not qualified",
      anchor: "not qualified",
    },
  },
  {
    candidate: "share",
    fault: "unsupported",
    success: true,
    cleanup: "clean",
    changes: { share: "not qualified" },
  },
  {
    candidate: "versionDelete",
    fault: "unsupported",
    success: true,
    cleanup: "clean",
    changes: { versionDelete: "not qualified" },
  },
  {
    candidate: "trash",
    fault: "unsupported",
    success: false,
    cleanup: "unresolved",
    changes: {
      trash: "not qualified",
      trashPurge: "not qualified",
    },
  },
  {
    candidate: "trashPurge",
    fault: "unsupported",
    success: true,
    cleanup: "retained trash/history",
    changes: { trashPurge: "not qualified" },
  },
  {
    candidate: "share",
    fault: "contradiction",
    success: false,
    cleanup: "clean",
    changes: {
      share: "not run",
      versionDelete: "not qualified",
    },
  },
  {
    candidate: "uncertain",
    fault: "cleanup",
    success: false,
    cleanup: "unresolved",
    changes: {
      versionDelete: "not qualified",
      trash: "not run",
      trashPurge: "not qualified",
    },
  },
] as const;
const casesWithB = renderingCases.flatMap((entry) =>
  [false, true].map((B) => ({ ...entry, B })),
);
it.each(casesWithB)(
  "TestBR471_phase1_records_and_result_status $candidate $fault B=$B",
  async (entry) => {
    const c =
      entry.candidate === "uncertain"
        ? composition({ fault: "cleanup" })
        : routeComposition(
            entry.candidate === "share-delete" ? "anchor" : entry.candidate,
            entry.candidate === "share-delete" ? "none" : entry.fault,
          );
    if (entry.candidate === "share-delete") {
      const request = c.provider.request.bind(c.provider);
      c.provider.request = (...parameters) =>
        parameters[0] === "share-delete"
          ? Promise.resolve({ status: 405 })
          : request(...parameters);
    }
    Object.assign(
      c.setup,
      entry.B ? { B: { ...c.setup, token: "private-B-canary" } } : {},
    );
    const summary = await runQualification(runtimeDeps(c));
    const results = {
      ...qualified,
      ...entry.changes,
      B: entry.B ? "deferred in v1" : "pending setup",
    };
    const failure = entry.success ? "none" : "probe failed";
    expect(validateSummary(summary)).toEqual({
      ...summary,
      success: entry.success,
      cleanup: entry.cleanup,
      failure,
      results,
      policy: "qualified",
      localState: "removed",
    });
    expect(render(summary)).toBe(
      [
        "### 87-qualification-123.1-real-acceptance-workflow",
        "Date: 2026-12-01",
        "Command: `make real-acceptance MODE=qualification`",
        `Actual-main SHA: \`${"a".repeat(40)}\``,
        "Run: 123; attempt: 1",
        `Runtime: ${entry.success ? "qualification complete" : "unsuccessful"}; policy: qualified; cleanup: ${entry.cleanup}; local state: removed; failure: ${failure}.`,
        ...Object.entries(results).map(([key, value]) => `${key}: ${value}`),
        `Maximum rolling-60-second attempts: ${String(summary.maximumWindow)}; pacing waits ms: ${String(summary.pacingWait)}. Cap is not achieved throughput. Timeouts are censored; percentile lowSample flags identify maximum-rank estimates.`,
        "Direct probe only; no #77 product-traffic measurement. Phase 1 never claims full acceptance, activation, or #75/#87 closure.",
        "```json",
        JSON.stringify(summary.metrics),
        "```",
      ].join("\n"),
    );
  },
);

it("TestBR471 documents the exact disposal bound and child/setter/anchor order", () => {
  const docs = readFileSync("docs/real-acceptance.md", "utf8");
  expect(docs).toContain("at most 8 retained children");
  expect(docs).toContain(
    "A ninth retained\nchild or an incomplete page refuses all new writes",
  );
  expect(docs).toContain(
    "the owner must manually purge only the verified disposable qualification children",
  );
  expect(docs).toContain(
    "The probe first creates a disposable child and qualifies its timestamp setter.\nOnly a qualified setter permits writing the run marker to the anchor.",
  );
});
