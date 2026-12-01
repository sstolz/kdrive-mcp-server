import { providerChecks } from "../../scripts/real-acceptance/probe-protocol.ts";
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
  const result = await qualify(
    c.setup,
    c.provider,
    c.operator,
    c.journal,
    c.checks,
  );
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
    const run = c.checks.boundary(c.setup, c.provider, c.operator);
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
    const result = await qualify(
      c.setup,
      c.provider,
      c.operator,
      c.journal,
      c.checks,
    );
    const expected = { ...qualifiedResults, [candidate]: "not qualified" };
    if (candidate === "versions") expected.versionDelete = "not qualified";
    if (candidate === "timestamp") expected.anchor = "not qualified";
    if (candidate === "trash") expected.trashPurge = "not qualified";
    if (candidate === "anchor") {
      Object.assign(expected, {
        versions: "not run",
        timestamp: "qualified",
        share: "not run",
        versionDelete: "not qualified",
        trash: "qualified",
        trashPurge: "qualified",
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
          ? "clean"
          : candidate === "trash"
            ? "unresolved"
            : candidate === "trashPurge"
              ? "retained trash/history"
              : "clean",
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
    ).toHaveLength(1);
  },
);
const contradictions = [
  {
    candidate: "anchor",
    cleanup: "unresolved",
    changes: {
      anchor: "not qualified",
      versions: "not run",
      share: "not run",
      versionDelete: "not qualified",
    },
  },
  {
    candidate: "versions",
    cleanup: "clean",
    changes: {
      versions: "not run",
      share: "not run",
      versionDelete: "not qualified",
    },
  },
  {
    candidate: "timestamp",
    cleanup: "clean",
    changes: {
      anchor: "not qualified",
      timestamp: "not run",
      versions: "not run",
      share: "not run",
      versionDelete: "not qualified",
    },
  },
  {
    candidate: "share",
    cleanup: "clean",
    changes: { share: "not run", versionDelete: "not qualified" },
  },
  {
    candidate: "versionDelete",
    cleanup: "clean",
    changes: { versionDelete: "not qualified" },
  },
  {
    candidate: "trash",
    cleanup: "unresolved",
    changes: { trash: "not run", trashPurge: "not qualified" },
  },
  {
    candidate: "trashPurge",
    cleanup: "retained trash/history",
    changes: { trashPurge: "not qualified" },
  },
] as const;
it.each(contradictions)(
  "BR-464 $candidate read-back contradiction prevents qualification",
  async ({ candidate, cleanup, changes }) => {
    const c = routeComposition(candidate, "contradiction");
    const result = await qualify(
      c.setup,
      c.provider,
      c.operator,
      c.journal,
      c.checks,
    );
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

it("BR-467 all candidate routes and 302 downloads finish in 26 cleanup attempts", async () => {
  const c = routeComposition("anchor", "none");
  const request = c.provider.request.bind(c.provider);
  let content = "";
  c.provider.request = async (...parameters) => {
    const reply = await request(...parameters);
    if (parameters[0] !== "download") return reply;
    content = reply.content ?? "";
    return { status: 302, location: "https://storage.invalid/exact" };
  };
  c.provider.storage = (location) => {
    expect(location).toBe("https://storage.invalid/exact");
    return Promise.resolve({ status: 200, content });
  };
  let cleanupStarts = 0;
  const cleanup = c.operator.cleanup.bind(c.operator);
  c.operator.cleanup = async () => {
    cleanupStarts = c.operator
      .metrics()
      .reduce((sum, row) => sum + row.count, 0);
    await cleanup();
  };
  const result = await qualify(
    c.setup,
    c.provider,
    c.operator,
    c.journal,
    c.checks,
  );
  const attempts = c.operator
    .metrics()
    .reduce((sum, row) => sum + row.count, 0);
  expect(attempts - cleanupStarts).toBe(26);
  expect(attempts - cleanupStarts).toBeLessThanOrEqual(48);
  expect(result).toEqual({
    success: true,
    failure: "none",
    cleanup: "clean",
    results: qualifiedResults,
  });
  expect(c.journal.unresolved).toBe(false);
});

it.each(["unsupported", "contradiction"] as const)(
  "BR-466 timestamp %s makes zero anchor writes",
  async (fault) => {
    const c = routeComposition("timestamp", fault);
    const result = await qualify(
      c.setup,
      c.provider,
      c.operator,
      c.journal,
      c.checks,
    );
    expect(result.results.anchor).toBe("not qualified");
    expect(result.results.timestamp).toBe(
      fault === "unsupported" ? "not qualified" : "not run",
    );
    expect(result.cleanup).toBe("clean");
    expect(result.failure).toBe(
      fault === "unsupported" ? "none" : "probe failed",
    );
    expect(
      c.provider.writes.filter((write) => write.id === c.setup.anchor),
    ).toEqual([]);
    expect(c.attempted.filter((call) => call === "timestamp:POST")).toEqual([
      "timestamp:POST",
    ]);
    expect(
      c.journal.entries.filter((entry) => entry.params.id === c.setup.anchor),
    ).toEqual([]);
  },
);

it("BR-466 unsupported setter double rejects both child and anchor ids", async () => {
  const c = composition({ unsupported: true });
  const result = await qualify(
    c.setup,
    c.provider,
    c.operator,
    c.journal,
    c.checks,
  );
  expect(result.results.anchor).toBe("not qualified");
  expect(result.results.timestamp).toBe("not qualified");
  expect(result.cleanup).toBe("retained trash/history");
  expect(c.provider.writes.filter((write) => write.id === 11)).toEqual([]);
  for (const id of [11, 12]) {
    const reply = await c.provider.request(
      "timestamp",
      "POST",
      { drive: 101, id },
      { last_modified_at: 1001 },
      new AbortController().signal,
      c.setup.token,
    );
    expect(reply).toEqual({ status: 405 });
  }
});

it("TestBR465 recorded init without identity or terminal-page proof refuses before fixture access", async () => {
  const c = composition();
  const reply = await c.provider.request(
    "init",
    "GET",
    { drive: 101 },
    undefined,
    new AbortController().signal,
    c.setup.token,
  );
  expect(reply).toEqual({
    status: 200,
    data: {
      drives: [
        { id: 101, role: "admin" },
        { id: 102, role: "external" },
      ],
    },
  });
  await expect(boundary(c.setup, c.provider, c.operator)).rejects.toThrow(
    "inventory not qualified",
  );
  c.provider.calls.length = 0;
  const result = await qualify(c.setup, c.provider, c.operator, c.journal);
  expect(result).toEqual({
    success: false,
    failure: "probe failed",
    cleanup: "not needed",
    results: {
      identity: "not qualified",
      inventory: "not qualified",
      anchor: "not run",
      versions: "not run",
      share: "not run",
      trash: "not run",
      timestamp: "not run",
      versionDelete: "not run",
      trashPurge: "not run",
      B: "pending setup",
    },
  });
  expect(c.provider.calls).toEqual(["init"]);
  expect(c.provider.writes).toEqual([]);
  expect(c.journal.entries).toEqual([]);
});

it("TestBR464 unobserved candidate bodies cannot qualify production checks", () => {
  expect(() => providerChecks.share({ status: 200 })).toThrow();
  expect(providerChecks.share({ status: 200, data: {} })).toBeUndefined();
  expect(providerChecks.versions({ status: 200 })).toBeUndefined();
});
