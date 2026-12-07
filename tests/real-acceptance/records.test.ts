import {
  render,
  validateSummary,
} from "../../scripts/real-acceptance/evidence.ts";
import { runQualification } from "../../scripts/real-acceptance/runtime.ts";
import { composition, runtimeDeps } from "./support.ts";
import { routeComposition } from "./route-double.ts";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
it("TestBR471_v3_records_and_result_status", () => {
  for (let n = 460; n <= 474; n++) checkRuleRecord(n);
  const docs = readFileSync("docs/real-acceptance.md", "utf8");
  const br015 = readFileSync("business-rules/BR-015.md", "utf8");
  expect(br015).toContain("version: 13");
  expect(br015).toContain("status: active");
  expect(br015).toContain("source: F-062 v1");
  expect(br015).toContain("v12 accepted — 2026-12-05 — [#87 acceptance]");
  expect(br015).toContain("v13 accepted — 2026-12-07 — [#79 acceptance]");
  expect(
    readFileSync("features/F-058-b-setup-qualification.md", "utf8"),
  ).toContain("status: done");
  for (const word of [
    "main-only",
    "before storing",
    "secret-free",
    "pending setup",
    "1,200",
    "6,200",
    "5,000",
    "unresolved",
    "#75",
    "#87",
  ])
    expect(docs).toContain(word);
});
function acceptedSourceVersion(n: number) {
  if ([461, 463, 467, 472].includes(n)) return 5;
  if (n === 464) return 1;
  if ([465, 471].includes(n)) return 3;
  return 2;
}
function acceptanceLine(n: number, accepted: Map<number, number>) {
  if (n === 460) return "v2 accepted — 2026-12-07 — [#78 acceptance]";
  if (n === 463) return "v4 accepted — 2026-12-07 — [#79 acceptance]";
  if (accepted.has(n))
    return `v${accepted.get(n)} accepted — 2026-12-05 — [#87 acceptance]`;
  return undefined;
}
function ruleSource(
  n: number,
  accepted: Map<number, number>,
  infoAccepted: Map<number, number>,
  revised: boolean,
) {
  if (n === 463) return "source: F-062 v1";
  if (infoAccepted.has(n)) return "source: F-059 v1";
  if (n === 460) return "source: F-061 v1";
  if (accepted.has(n)) return `source: F-058 v${acceptedSourceVersion(n)}`;
  return `source: F-057 v${revised ? 3 : 2}`;
}
function checkRuleRecord(n: number) {
  const text = readFileSync(`business-rules/BR-${n}.md`, "utf8");
  const revised = [464, 466, 471, 472, 474].includes(n);
  const accepted = new Map([
    [460, 2],
    [461, 5],
    [463, 4],
    [464, 4],
    [465, 5],
    [467, 5],
    [471, 6],
    [472, 6],
    [474, 3],
  ]);
  const infoAccepted = new Map([
    [464, 5],
    [467, 6],
    [472, 7],
  ]);
  expect(text).toContain("status: active");
  if (infoAccepted.has(n))
    expect(text).toContain(
      `v${infoAccepted.get(n)} accepted — 2026-12-05 — [#75 acceptance]`,
    );
  const acceptance = acceptanceLine(n, accepted);
  if (acceptance !== undefined) expect(text).toContain(acceptance);
  expect(text).toContain(ruleSource(n, accepted, infoAccepted, revised));
  expect(text).toContain(`TestBR${n}_`);
  expect(text).toContain(
    `version: ${infoAccepted.get(n) ?? accepted.get(n) ?? ([464, 466, 471].includes(n) ? 3 : [460, 463, 468, 473, 474].includes(n) ? 1 : 2)}`,
  );
  if (![460, 463, 468, 472, 473, 474].includes(n))
    expect(text).toMatch(/## History[\s\S]*v2[\s\S]*F-057/u);
}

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
      versionDelete: "not run",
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
      anchor: "not run",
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
      share: "not qualified",
      versionDelete: "not run",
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
it.each(casesWithB)("TestBR471_v3_records_and_result_status", async (entry) => {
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
    B: "pending setup",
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
  for (const line of [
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
  ])
    expect(render(summary)).toContain(line);
});

it("TestBR471_v3_records_and_result_status retained capacity documentation", () => {
  const docs = readFileSync("docs/real-acceptance.md", "utf8");
  expect(docs).toContain("at most 8 retained children");
  expect(docs).toContain("eight");
  expect(docs).toContain(
    "the owner must manually purge only the verified disposable qualification children",
  );
  expect(docs).toContain(
    "The probe first creates a disposable child and qualifies its timestamp setter.\nOnly a qualified setter permits writing the run marker to the anchor.",
  );
});

it("TestBR471_v3_records_and_result_status token-only recovery documentation", () => {
  const docs = readFileSync("docs/real-acceptance.md", "utf8");
  for (const phrase of [
    "ACCEPTANCE_A_TOKEN",
    "kdrive-mcp-acceptance-marker",
    "Private",
    "created_by",
    "1700000000",
    "kdrive-mcp-acceptance-anchor-v2",
    "positive control",
    "identity",
    "recovery",
    "eight",
    "one disposable",
    "read-only",
  ])
    expect(docs).toContain(phrase);
  expect(docs).toMatch(/signed in as (?:account )?A/u);
  expect(docs).toMatch(/personal[\s\S]*web UI/u);
  expect(docs).toMatch(/token[\s\S]*marker[\s\S]*before[\s\S]*delet/u);
  expect(docs).toMatch(/repeat contradiction[\s\S]*next F-057 version/u);
  expect(docs).toMatch(/preserv[\s\S]*marker/u);
  const capability = readFileSync("capability-map.md", "utf8");
  expect(capability).toContain("F-057 v2");
  expect(capability).toContain("pending acceptance");
  expect(readFileSync("CHANGELOG.md", "utf8")).toMatch(
    /Unreleased[\s\S]*token-only/u,
  );
  const learnings = readFileSync("learnings.md", "utf8");
  for (const text of [">|", "brief", "set -o pipefail"])
    expect(learnings).toContain(text);
});

import { v2Composition } from "./v2-double.ts";
it("TestBR471_v3_records_and_result_status successful unavailable setter status", async () => {
  const c = v2Composition({ setter: 405 });
  const summary = await c.summary();
  expect(summary).toMatchObject({
    success: true,
    identityBinding: "first-create-bound",
    results: {
      anchor: "not run",
      timestamp: "not qualified",
      identity: "qualified",
      inventory: "qualified",
      B: "pending setup",
    },
  });
  expect(validateSummary(summary)).toEqual(summary);
  for (const identityBinding of [
    "unresolved",
    "contradiction",
    "not-attempted",
  ])
    expect(() => validateSummary({ ...summary, identityBinding })).toThrow();
  for (const result of ["identity", "inventory", "versions"])
    expect(() =>
      validateSummary({
        ...summary,
        results: { ...summary.results, [result]: "not run" },
      }),
    ).toThrow();
  expect(render(summary)).toContain("anchor: not run");
  expect(render(summary)).toContain("B: pending setup");
});

it("TestBR471_v6_records_and_result_status", () => {
  const docs = readFileSync("docs/real-acceptance.md", "utf8");
  for (const phrase of [
    "Owner setup",
    "B recovery",
    "ACCEPTANCE_B_TOKEN",
    "ACCEPTANCE_A_EMAIL",
    "user-check-failed",
    "invitation-check-failed",
    "invitationListing",
    "entry-field",
    "subtree",
    "marker-check-failed",
    "share-check-failed",
    "recovery done",
    "user management",
  ])
    expect(docs).toContain(phrase);
  const accepted = [
    [475, 2],
    [476, 3],
    [477, 4],
    [478, 4],
  ];
  for (const [id, version] of accepted) {
    const record = readFileSync(`business-rules/BR-${id}.md`, "utf8");
    expect(record).toContain(`version: ${version}`);
    expect(record).toContain("status: active");
    expect(record).toContain(
      `v${version} accepted — 2026-12-05 — [#87 acceptance]`,
    );
  }
});
import { bComposition } from "./b-double.ts";
it("TestBR471_v6_records_and_result_status B result matrix", async () => {
  const summary = await bComposition().summary();
  for (const result of [
    "qualified",
    "not qualified",
    "failed",
    "not run",
    "pending setup",
  ]) {
    const changed = { ...summary, results: { ...summary.results, B: result } };
    if (result === "qualified")
      expect(() => validateSummary(changed)).not.toThrow();
    else expect(() => validateSummary(changed)).toThrow();
    expect(() => validateSummary({ ...changed, success: false })).not.toThrow();
  }
  expect(render(summary)).toContain("never claims full acceptance");
});

it("TestBR471_v6_records_and_result_status v5 cleanup recovery classes", () => {
  const docs = readFileSync("docs/real-acceptance.md", "utf8");
  // Markdown column padding does not change the required first-cell value.
  const rows = docs
    .split("\n")
    .map((line) =>
      line
        .split("|")
        .map((cell) => cell.trim())
        .join(" | ")
        .trim(),
    )
    .join("\n");
  for (const value of [
    "none",
    "b-token",
    "journal",
    "folder-proof",
    "access-check",
    "trash-identity",
    "trash-proof",
    "trash-control",
    "purge-send",
    "purge-proof",
    "invitation-check",
    "a-denial",
    "budget",
  ])
    expect(rows).toContain(`| \`${value}\` |`);
  for (const value of [
    "not-run",
    "purged",
    "uncertain",
    "not-sent:b-token",
    "not-sent:journal",
    "not-sent:folder-proof",
    "not-sent:trash-identity",
    "not-sent:trash-proof",
    "not-sent:purge-send",
    "not-sent:budget",
  ])
    expect(rows).toContain(`| \`${value}\` |`);
});

it("F-050 and F-059 accepted records retain versions and evidence", () => {
  const acceptance =
    "[#75 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/75#issuecomment-7441136090)";
  const records = [
    ["063", 2, "F-050 v1", 1],
    ["428", 2, "F-050 v1", 1],
    ["436", 1, "F-050 v1", 0],
    ["437", 1, "F-050 v1", 0],
    ["464", 5, "F-059 v1", 4],
    ["467", 6, "F-059 v1", 5],
    ["472", 7, "F-059 v1", 6],
    ["479", 1, "F-059 v1", 0],
    ["480", 1, "F-059 v1", 0],
    ["481", 1, "F-059 v1", 0],
  ] as const;
  for (const [id, version, source, previous] of records) {
    const record = readFileSync(`business-rules/BR-${id}.md`, "utf8");
    expect(record).toContain(
      `version: ${version}\nstatus: active\nsource: ${source}\n`,
    );
    expect(record).toContain(
      `v${version} accepted — 2026-12-05 — ${acceptance} — main ` +
        "`992e141`; " +
        `v${version} is the active rule`,
    );
    if (previous)
      expect(record).toContain(
        `v${previous} is accepted, superseded by v${version}`,
      );
  }
  for (const feature of [
    "F-050-info-size-and-modification-time",
    "F-059-info-real-acceptance",
  ])
    expect(readFileSync(`features/${feature}.md`, "utf8")).toContain(
      "status: done",
    );
});
