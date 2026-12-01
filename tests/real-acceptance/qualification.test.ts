import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSetup } from "../../scripts/real-acceptance/entry.ts";
import { expect, it } from "vitest";
import { qualify, boundary } from "../../scripts/real-acceptance/probe.ts";
import { composition } from "./support.ts";
import {
  candidateRoutes,
  routeComposition,
  type Candidate,
} from "./route-double.ts";
it("TestBR464_A_only_route_qualification", async () => {
  const c = composition();
  const result = await qualify(c.setup, c.provider, c.operator, c.journal);
  expect(result.results).toEqual({
    identity: "qualified",
    inventory: "qualified",
    anchor: "qualified",
    versions: "qualified",
    share: "qualified",
    trash: "qualified",
    timestamp: "qualified",
    versionDelete: "not qualified",
    trashPurge: "not qualified",
    B: "pending setup",
  });
  expect(result.success).toBe(true);
  expect(result.failure).toBe("none");
  expect(result.cleanup).toBe("retained trash/history");
  expect(
    c.provider.writes
      .filter((w) => w.id === c.setup.anchor)
      .map((w) => w.route),
  ).toEqual(["upload", "upload", "timestamp"]);
});
it("TestBR465_identity_and_reachable_drive_equality", async () => {
  for (const variant of [
    "normal",
    "no-identity",
    "extra-drive",
    "missing-drive",
    "identity-mismatch",
    "truncated",
    "duplicate",
  ] as const) {
    const c = composition({ variant });
    const run = boundary(c.setup, c.provider, c.operator);
    if (["normal", "no-identity"].includes(variant))
      expect(await run).toMatchObject({
        inventory: "qualified",
        identity: variant === "normal" ? "qualified" : "not qualified",
      });
    else await expect(run).rejects.toThrow();
    expect(c.provider.writes).toEqual([]);
  }
});

const qualifiedResults = {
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
const candidates: Candidate[] = [
  "anchor",
  "versions",
  "timestamp",
  "share",
  "versionDelete",
  "trash",
  "trashPurge",
];
it.each(candidates)(
  "BR-464 unsupported %s is measured independently",
  async (candidate) => {
    const c = routeComposition(candidate, "unsupported");
    const result = await qualify(c.setup, c.provider, c.operator, c.journal);
    const expected = { ...qualifiedResults, [candidate]: "not qualified" };
    if (candidate === "versions") expected.versionDelete = "not qualified";
    if (candidate === "trash") expected.trashPurge = "not qualified";
    if (candidate === "anchor") {
      Object.assign(expected, {
        versions: "not run",
        timestamp: "not run",
        share: "not run",
        versionDelete: "not run",
        trash: "not run",
        trashPurge: "not run",
      });
    }
    expect(result).toEqual({
      success: !["anchor", "trash"].includes(candidate),
      results: expected,
      failure: ["anchor", "trash"].includes(candidate)
        ? "probe failed"
        : "none",
      cleanup:
        candidate === "anchor"
          ? "not needed"
          : candidate === "trash"
            ? "unresolved"
            : "retained trash/history",
    });
    const method =
      candidate === "versions"
        ? "GET"
        : ["versionDelete", "trash", "trashPurge"].includes(candidate)
          ? "DELETE"
          : "POST";
    expect(
      c.attempted.filter(
        (call) => call === `${candidateRoutes[candidate]}:${method}`,
      ),
    ).toHaveLength(candidate === "timestamp" ? 2 : 1);
  },
);
const contradictions = [
  {
    candidate: "anchor",
    cleanup: "unresolved",
    changes: {
      anchor: "not run",
      versions: "not run",
      timestamp: "not run",
      share: "not run",
      versionDelete: "not run",
      trash: "not run",
      trashPurge: "not run",
    },
  },
  {
    candidate: "versions",
    cleanup: "retained trash/history",
    changes: {
      versions: "not run",
      timestamp: "not run",
      share: "not run",
      versionDelete: "not qualified",
    },
  },
  {
    candidate: "timestamp",
    cleanup: "retained trash/history",
    changes: {
      timestamp: "not run",
      share: "not run",
      versionDelete: "not qualified",
    },
  },
  {
    candidate: "share",
    cleanup: "retained trash/history",
    changes: { share: "not run", versionDelete: "not qualified" },
  },
  {
    candidate: "versionDelete",
    cleanup: "retained trash/history",
    changes: { versionDelete: "not qualified" },
  },
  {
    candidate: "trash",
    cleanup: "unresolved",
    changes: { trash: "not run", trashPurge: "not qualified" },
  },
  {
    candidate: "trashPurge",
    cleanup: "unresolved",
    changes: { trashPurge: "not qualified" },
  },
] as const;
it.each(contradictions)(
  "BR-464 $candidate read-back contradiction prevents qualification",
  async ({ candidate, cleanup, changes }) => {
    const c = routeComposition(candidate, "contradiction");
    const result = await qualify(c.setup, c.provider, c.operator, c.journal);
    expect(result).toEqual({
      success: false,
      results: { ...qualifiedResults, ...changes },
      failure: "probe failed",
      cleanup,
    });
    expect(c.journal.unresolved).toBe(cleanup === "unresolved");
  },
);

it.each(["routes", "predicates"])(
  "BR-464 protected probe secrets cannot supply %s",
  (key) => {
    const directory = mkdtempSync(
      join(tmpdir(), "qualification-secret-shape-"),
    );
    const c = composition();
    const probe = {
      drive: c.setup.drive,
      prefix: c.setup.prefix,
      anchor: c.setup.anchor,
      anchorName: c.setup.anchorName,
      initial: c.setup.initial,
      modified: c.setup.modified,
    };
    const files = {
      "a-token": c.setup.token,
      "a-identity": JSON.stringify(c.setup.identity),
      "a-drives": JSON.stringify(c.setup.drives),
      probe: JSON.stringify(probe),
      "b-token": "",
    };
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(directory, name), content, { mode: 0o600 });
    }
    expect(loadSetup(directory)).toEqual(c.setup);
    writeFileSync(
      join(directory, "probe"),
      JSON.stringify({
        ...probe,
        [key]: { upload: "private-route-or-predicate" },
      }),
    );
    expect(() => loadSetup(directory)).toThrow("probe refused");
    expect(c.provider.calls).toEqual([]);
    expect(c.provider.writes).toEqual([]);
  },
);
