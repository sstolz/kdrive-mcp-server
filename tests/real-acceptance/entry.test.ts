import { expect, it } from "vitest";
import {
  runQualification,
  TOKEN_FAILURE,
} from "../../scripts/real-acceptance/runtime.ts";
import { validateSummary } from "../../scripts/real-acceptance/evidence.ts";
import { composition, runtimeDeps } from "./support.ts";
it("TestBR461_setup_pending_B_and_token_failure", async () => {
  for (const B of [false, true]) {
    const c = composition({ B });
    const result = await runQualification(runtimeDeps(c));
    expect(result.results.B).toBe("pending setup");
    const ancestry = ["item", "item"];
    const A = [
      "init",
      "children",
      "item",
      "children",
      "item",
      "children",
      "item",
      "download",
      "trash-read",
      "trash-read",
      ...ancestry,
      "create",
      "item",
      "download",
      ...ancestry,
      "item",
      "timestamp",
      "item",
      "download",
      ...ancestry,
      "item",
      "upload",
      "download",
      ...ancestry,
      "item",
      "upload",
      "download",
      "versions",
      "share",
      ...ancestry,
      "item",
      "share",
      "share",
      ...ancestry,
      "item",
      "version-delete",
      "share",
      ...ancestry,
      "item",
      "share-delete",
      "share",
      ...ancestry,
      "item",
      "trash",
      "trash-read",
      "trash-read",
      "trash-read",
      ...ancestry,
      "trash-read",
      "trash-purge",
      "download",
      ...ancestry,
      "item",
      "timestamp",
      "item",
      "download",
      // Clean final state lists the prefix; the anchor was verified just above.
      "children",
    ];
    const expected = A.map((route) => ({ route, token: c.setup.token }));
    expect(c.provider.tokenCalls).toEqual(expected);
  }
  const c = composition({ unauthorized: true });
  const result = await runQualification(runtimeDeps(c));
  expect(result.failure).toBe("token invalid or access lost");
  expect(c.provider.calls).toEqual(["init"]);
  expect(TOKEN_FAILURE).toContain("ACCEPTANCE_TOKEN_INVALID_OR_ACCESS_LOST:");
  const absentComponents = composition();
  const absent = runtimeDeps(absentComponents);
  absent.load = () => {
    throw new Error("absent");
  };
  expect(await runQualification(absent)).toMatchObject({
    success: false,
    failure: "refused",
    policy: "qualified",
    cleanup: "not needed",
  });
  expect(absentComponents.provider.calls).toEqual([]);
  expect(absentComponents.provider.tokenCalls).toEqual([]);
});
it("TestBR462_secret_lifetime_and_evidence_canaries", async () => {
  const c = composition({ canary: "private-canary" });
  const deps = runtimeDeps(c);
  let removed = false;
  deps.remove = () => {
    removed = true;
  };
  const result = await runQualification(deps);
  expect(removed).toBe(true);
  expect(JSON.stringify(validateSummary(result))).not.toContain(
    "private-canary",
  );
  expect(() =>
    validateSummary({ ...result, failure: "private-canary" }),
  ).toThrow();
  expect(() =>
    validateSummary({ ...result, arbitrary: "private-canary" }),
  ).toThrow();
});

it("BR-462 every real transport hop keeps bearer API-only and refuses foreign storage", async () => {
  const { productionProvider } =
    await import("../../scripts/real-acceptance/provider.ts");
  const { startUpstream, transport, API_HOST, STORAGE_HOST, CANARY } =
    await import("../helpers/kdrive.ts");
  const upstream = await startUpstream((r) =>
    r.host === API_HOST
      ? {
          status: 302,
          headers: { location: `https://${STORAGE_HOST}/synthetic` },
        }
      : { body: "private-content-canary" },
  );
  try {
    const network = transport(upstream);
    const provider = await productionProvider(network);
    const first = await provider.request(
      "download",
      "GET",
      { drive: 101, id: 11 },
      undefined,
      new AbortController().signal,
      CANARY,
    );
    expect(first.status).toBe(302);
    const second = await provider.storage!(
      first.location!,
      new AbortController().signal,
    );
    expect(second.content).toBe("private-content-canary");
    expect(upstream.seen[0]?.headers.authorization).toBe(`Bearer ${CANARY}`);
    expect(upstream.seen[1]?.headers.authorization).toBeUndefined();
    expect(upstream.seen[1]?.headers.cookie).toBeUndefined();
    expect(upstream.leaks).toEqual([]);
    const before = upstream.seen.length;
    await expect(
      provider.storage!(
        "https://foreign.invalid/private",
        new AbortController().signal,
      ),
    ).rejects.toThrow();
    expect(upstream.seen).toHaveLength(before);
  } finally {
    await upstream.close();
  }
});

it("BR-462 private path refusals precede credential reads and runtime dispatch", async () => {
  const {
    mkdtempSync,
    mkdirSync,
    cpSync,
    symlinkSync,
    writeFileSync,
    chmodSync,
    existsSync,
  } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join, resolve } = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const { loadSetup } = await import("../../scripts/real-acceptance/entry.ts");
  const dir = mkdtempSync(join(tmpdir(), "qualification-paths-"));
  const checkout = join(dir, "checkout");
  mkdirSync(join(checkout, "scripts"), { recursive: true });
  cpSync(
    resolve("scripts/real-acceptance-entry.sh"),
    join(checkout, "scripts/real-acceptance-entry.sh"),
  );
  const link = `${dir}-link`;
  symlinkSync(dir, link);
  expect(() => loadSetup(link)).toThrow();
  chmodSync(dir, 0o755);
  expect(() => loadSetup(dir)).toThrow();
  const docker = join(dir, "docker");
  const marker = join(dir, "docker-reached");
  writeFileSync(
    docker,
    '#!/bin/sh\nprintf reached > "$DOCKER_MARKER"\nexit 0\n',
  );
  chmodSync(docker, 0o700);
  const environment = {
    PATH: process.env.PATH,
    GITHUB_RUN_ID: "123",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_SHA: "a".repeat(40),
    DOCKER_MARKER: marker,
  };
  for (const root of ["relative", checkout, link]) {
    const run = spawnSync(
      "/bin/sh",
      ["scripts/real-acceptance-entry.sh", "qualification", docker],
      {
        cwd: checkout,
        env: { ...environment, RUNNER_TEMP: root },
        encoding: "utf8",
      },
    );
    expect(run.status).toBe(1);
    expect(run.stderr).toBe("real-acceptance: refused or incomplete\n");
    expect(existsSync(marker)).toBe(false);
  }
  const control = spawnSync(
    "/bin/sh",
    ["scripts/real-acceptance-entry.sh", "qualification", docker],
    {
      cwd: checkout,
      env: { ...environment, RUNNER_TEMP: dir },
      encoding: "utf8",
    },
  );
  expect(control.status, control.stderr).toBe(0);
  expect(existsSync(marker)).toBe(true);
});

it("BR-466 unexpected qualification exception preserves unresolved checkpoint", async () => {
  const c = composition();
  const deps = runtimeDeps(c);
  const checkpoints: unknown[] = [];
  deps.checkpoint = (summary) => {
    checkpoints.push(summary);
  };
  c.operator.cleanup = () => Promise.reject(new Error("cleanup interrupted"));
  const result = await runQualification(deps);
  expect(checkpoints).toHaveLength(1);
  expect(checkpoints[0]).toMatchObject({
    success: false,
    cleanup: "unresolved",
    failure: "probe failed",
    policy: "qualified",
  });
  expect(result).toMatchObject({
    success: false,
    cleanup: "unresolved",
    failure: "probe failed",
    policy: "qualified",
    localState: "removed",
  });
});

it.each([
  "version-delete",
  "trash-purge",
  "versions",
  "timestamp",
  "share",
  "share-delete",
] as const)(
  "BR-466 candidate %s refuses a missing or invalid exact file id before transport",
  async (route) => {
    const { productionProvider } =
      await import("../../scripts/real-acceptance/provider.ts");
    let lookups = 0;
    const provider = await productionProvider({
      lookup: () => {
        lookups++;
        return Promise.resolve([{ address: "127.0.0.1", family: 4 }]);
      },
    });
    const mutationMethod = ["timestamp", "share"].includes(route)
      ? "POST"
      : "DELETE";
    const method = route === "versions" ? "GET" : mutationMethod;
    for (const id of [undefined, 0, -1, 1.5, Number.NaN]) {
      await expect(
        provider.request(
          route,
          method,
          { drive: 101, version: 1, ...(id === undefined ? {} : { id }) },
          undefined,
          new AbortController().signal,
          "private-canary",
        ),
      ).rejects.toThrow("target refused");
    }
    expect(lookups).toBe(0);
  },
);

it.each(["init", "item", "download", "trash"] as const)(
  "TestBR461 observed-route %s 401 stops requests",
  async (route) => {
    const c = composition();
    expect(
      await c.operator.call(
        route,
        route === "trash" ? "DELETE" : "GET",
        () => Promise.resolve({ status: 401 }),
        true,
      ),
    ).toEqual({ status: 401 });
    expect(c.operator.tokenLost).toBe(true);
    expect(c.operator.stopped).toBe(true);
    await c.operator.cleanup();
    expect(() => {
      c.operator.reserve(1, 0);
    }).toThrow("operator bound");
    expect(
      c.operator
        .metrics()
        .filter((row) => row.count > 0)
        .map((row) => ({
          route: row.route,
          error: row.error,
          count: row.count,
        })),
    ).toEqual([{ route, error: 1, count: 1 }]);
  },
);

import { loadSetup } from "../../scripts/real-acceptance/entry.ts";
import { mkdtempSync, writeFileSync, readdirSync, lstatSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call } from "../../scripts/real-acceptance/probe-protocol.ts";
import { v2Composition, jsonReply } from "./v2-double.ts";

it("TestBR461_v2_token_only_and_candidate_401", () => {
  const directory = mkdtempSync(join(tmpdir(), "qualification-token-only-"));
  writeFileSync(join(directory, "a-token"), "private-canary", { mode: 0o600 });
  expect(loadSetup(directory)).toEqual({ token: "private-canary" });
  // A missing B token exposes only its setup state.
  writeFileSync(join(directory, "b-token"), "private-B-canary", {
    mode: 0o600,
  });
  expect(loadSetup(directory)).toEqual({
    token: "private-canary",
    bToken: "private-B-canary",
  });
  for (const name of [
    "a-identity",
    "a-drives",
    "probe",
    "prefix",
    "anchor",
    "initial",
  ]) {
    const isolated = mkdtempSync(join(tmpdir(), "qualification-legacy-"));
    writeFileSync(join(isolated, "a-token"), "private-canary", { mode: 0o600 });
    writeFileSync(join(isolated, name), "private-legacy-canary", {
      mode: 0o600,
    });
    expect(() => loadSetup(isolated), name).toThrow();
  }
});

it.each(["versions", "share", "trash-filtered", "trash-unfiltered"] as const)(
  "TestBR461_v2_token_only_and_candidate_401",
  async (candidate) => {
    const c = v2Composition();
    let denials = 0;
    let afterDenial = false;
    let fallbackAfterDenial = 0;
    c.before.push((request) => {
      const denied =
        request.method === "GET" &&
        (request.route === candidate ||
          (candidate.startsWith("trash-") &&
            request.route === "trash-read" &&
            request.params.id === undefined &&
            (candidate === "trash-filtered"
              ? request.params.parent !== undefined
              : request.params.parent === undefined)));
      if (
        afterDenial &&
        request.route === "trash-read" &&
        request.params.id === undefined
      )
        fallbackAfterDenial++;
      if (!denied) return undefined;
      denials++;
      afterDenial = true;
      return { status: 401 };
    });
    const summary = await c.summary();
    expect(denials).toBe(1);
    expect(c.operator.tokenLost).toBe(false);
    expect(summary.failure).not.toBe("token invalid or access lost");
    if (candidate.startsWith("trash-")) {
      expect(summary.success).toBe(false);
      expect(c.writes).toEqual([]);
      expect(fallbackAfterDenial).toBe(0);
    } else {
      expect(summary.results[candidate]).toBe("not qualified");
      expect(c.writes.some((request) => request.route === "trash")).toBe(true);
    }
  },
);

it.each(["init", "item", "trash"] as const)(
  "TestBR461_v2_token_only_and_candidate_401",
  async (route) => {
    const c = v2Composition();
    let deniedAt = -1;
    c.before.push((request) => {
      if (request.route === route) {
        deniedAt = c.calls.length;
        return { status: 401 };
      }
      return undefined;
    });
    const summary = await c.summary();
    expect(deniedAt).toBeGreaterThan(0);
    expect(c.calls).toHaveLength(deniedAt);
    expect(c.operator.tokenLost).toBe(true);
    expect(summary.failure).toBe("token invalid or access lost");
  },
);

it("TestBR461_v2_token_only_and_candidate_401 legacy B is never loaded", async () => {
  const c = v2Composition();
  let BRead = false;
  Object.defineProperty(c.setup, "B", {
    get() {
      BRead = true;
      throw new Error("must not load legacy B");
    },
  });
  const summary = await c.summary();
  expect(summary.success).toBe(true);
  expect(summary.results.B).toBe("pending setup");
  expect(BRead).toBe(false);
  expect(c.calls.every((request) => request.token === "private-canary")).toBe(
    true,
  );
  const deliberate = v2Composition();
  deliberate.before.push(() => ({ status: 401 }));
  expect(
    await call(
      deliberate.setup,
      deliberate.provider,
      deliberate.operator,
      "item",
      "GET",
      { drive: 101, id: 3 },
      undefined,
      false,
    ),
  ).toEqual({ status: 401 });
  expect(deliberate.operator.tokenLost).toBe(false);
});

it("TestBR462_v2_secret_lifetime_and_evidence_canaries", async () => {
  const c = v2Composition();
  const checkpoints: unknown[] = [];
  c.deps.checkpoint = (summary) => {
    checkpoints.push(validateSummary(summary));
  };
  let removed = false;
  c.deps.remove = () => {
    removed = true;
  };
  c.init.privateUnknown = {
    credential: "private-canary",
    cursor: "private-cursor-canary",
    etag: "private-etag-canary",
    cookie: "private-cookie-canary",
  };
  c.faults.push((request, reply) =>
    request.route === "share"
      ? jsonReply({
          result: "success",
          data: { url: "private-url-canary", file_id: 20, right: "public" },
          privateError: "private-error-canary",
        })
      : reply,
  );
  const summary = await c.summary();
  expect(removed).toBe(true);
  for (const output of [...checkpoints, validateSummary(summary)]) {
    expect(JSON.stringify(output)).not.toContain("private-");
    expect(output).toHaveProperty("fieldPresence");
    expect(output).toHaveProperty("identityBinding");
  }
  const directory = mkdtempSync(join(tmpdir(), "qualification-private-"));
  writeFileSync(join(directory, "a-token"), "private-canary", { mode: 0o600 });
  expect(lstatSync(directory).mode & 0o077).toBe(0);
  expect(lstatSync(join(directory, "a-token")).mode & 0o077).toBe(0);
  expect(loadSetup(directory)).toEqual({ token: "private-canary" });
  expect(readdirSync(directory)).toEqual(["a-token"]);
});

it.each(["versions", "share"] as const)(
  "TestBR461_v2_token_only_and_candidate_401",
  async (route) => {
    const c = v2Composition();
    expect((await c.run()).success).toBe(true);
    expect(
      await call(c.setup, c.provider, c.operator, route, "GET", {
        drive: 101,
        id: 20,
      }),
    ).toMatchObject({ status: 200 });
    c.before.push((request) =>
      request.route === route && request.method === "GET"
        ? { status: 401 }
        : undefined,
    );
    expect(
      await call(c.setup, c.provider, c.operator, route, "GET", {
        drive: 101,
        id: 20,
      }),
    ).toEqual({ status: 401 });
    expect(c.operator.tokenLost).toBe(false);
  },
);

import { bComposition, qualifiedAProtocol } from "./b-double.ts";
it("TestBR461_v5_two_secret_admission_and_b_setup", async () => {
  for (const [bToken, state] of [
    [undefined, "absent"],
    ["synthetic", "present"],
  ] as const) {
    const c = bComposition();
    Object.assign(c.a.setup, { bToken });
    const summary = await c.summary();
    expect(summary.bSetup).toBe(state);
    if (state !== "present") {
      expect(c.calls).toEqual([]);
      expect(summary.results.B).toBe("pending setup");
      expect(summary.success).toBe(true);
    }
  }
});
it.each(["init", "marker", "after-write"])(
  "TestBR461_v5_two_secret_admission_and_b_setup B 401 at %s",
  async (stage) => {
    const c = bComposition();
    const route = stage === "init" ? "b-init" : "b-item";
    const id = () => (stage === "marker" ? 3 : c.folder());
    c.before.push((x) =>
      x.route === route && (stage === "init" || x.params.id === id())
        ? { status: 401 }
        : undefined,
    );
    const summary = await c.summary();
    expect(summary.tokenLostAccount).toBe("B");
    expect(summary.results.B).toBe("failed");
    expect(summary.results.identity).toBe("qualified");
    expect(summary.bQualification.cleanup).toBe(
      stage === "after-write" ? "unresolved" : "not-run",
    );
    const lost = c.calls.findIndex(
      (x) => x.route === route && (stage === "init" || x.params.id === id()),
    );
    expect(lost).toBeGreaterThanOrEqual(0);
    expect(c.calls.slice(lost + 1)).toEqual([]);
    if (stage === "marker") {
      expect(summary.bQualification).toMatchObject({
        boundary: "refused",
        preconditions: "not-run",
      });
      expect(c.writes).toEqual([]);
      expect(c.journal.entries.filter((x) => x.route.startsWith("b-"))).toEqual(
        [],
      );
    }
  },
);
it("TestBR461_v5_two_secret_admission_and_b_setup account isolation", async () => {
  for (const bLost of [false, true]) {
    const c = bComposition();
    if (bLost)
      c.before.push((x) =>
        x.route === "b-init" ? { status: 401 } : undefined,
      );
    c.a.before.push((x) => (x.route === "init" ? { status: 401 } : undefined));
    const summary = await c.summary();
    expect(summary.tokenLostAccount).toBe(bLost ? "both" : "A");
    expect(summary.results.B).toBe(bLost ? "failed" : "not run");
    expect(c.writes).toEqual([]);
  }
  const c = bComposition();
  c.before.push((x) =>
    x.route === "shared-with-me" && c.folder() ? { status: 401 } : undefined,
  );
  const summary = await c.summary();
  expect(summary).toMatchObject({
    tokenLostAccount: "none",
    results: { B: "qualified" },
    bQualification: { aListing: "unverified", cleanup: "clean" },
  });
  expect(c.writes.some((x) => x.route === "b-trash-purge")).toBe(true);
});
it("TestBR461_v5_two_secret_admission_and_b_setup private file boundary", () => {
  for (const present of [false, true]) {
    const directory = mkdtempSync(join(tmpdir(), "qualification-b-boundary-"));
    writeFileSync(join(directory, "a-token"), "private-canary", {
      mode: 0o600,
    });
    if (present)
      writeFileSync(join(directory, "b-token"), "private-B-canary", {
        mode: 0o600,
      });
    expect(loadSetup(directory)).toEqual({
      token: "private-canary",
      ...(present ? { bToken: "private-B-canary" } : {}),
    });
    writeFileSync(join(directory, "a-email"), "<EMAIL>", { mode: 0o600 });
    expect(() => loadSetup(directory)).toThrow();
  }
});

it("TestBR461_v5_two_secret_admission_and_b_setup B init failures", async () => {
  for (const fault of ["timeout", "503", "429", "two-drives"]) {
    const c = bComposition();
    const request = c.provider.request.bind(c.provider);
    c.provider.request = async (...args) => {
      if (args[0] !== "b-init") return request(...args);
      if (fault === "timeout") {
        await c.operator.time.sleep(5000);
        throw new Error("synthetic");
      }
      if (fault === "two-drives")
        return {
          status: 200,
          data: {
            drives: [
              { id: 202, role: "admin" },
              { id: 203, role: "admin" },
            ],
          },
        };
      return { status: Number(fault) };
    };
    const summary = await c.summary();
    expect(summary.bQualification).toMatchObject({
      boundary: fault === "429" ? "not-run" : "refused",
      preconditions: "not-run",
      cleanup: "not-run",
    });
    expect(summary.results.B).toBe(
      fault === "429" ? "not run" : "not qualified",
    );
    expect(c.writes).toEqual([]);
    if (fault !== "429")
      expect(c.a.calls.map((x) => x.route)).toEqual(qualifiedAProtocol);
    if (fault !== "429")
      expect(summary.results).toMatchObject({
        inventory: "qualified",
        identity: "qualified",
        anchor: "qualified",
        timestamp: "qualified",
        versions: "qualified",
        share: "qualified",
        versionDelete: "qualified",
        trash: "qualified",
        trashPurge: "qualified",
      });
  }
});

it("TestBR471_v6_B_dispatch_checkpoints_before_provider_without_finalizer", async () => {
  const c = bComposition();
  let checkpoint: ReturnType<typeof validateSummary> | undefined;
  c.deps.checkpoint = async (summary) => {
    await Promise.resolve();
    checkpoint = validateSummary(structuredClone(summary));
  };
  let dispatchedCheckpoint: typeof checkpoint;
  c.before.push((call) => {
    if (call.route === "b-directory") {
      dispatchedCheckpoint = structuredClone(checkpoint);
      expect(dispatchedCheckpoint).toMatchObject({
        results: { B: "failed" },
        success: false,
        bQualification: { cleanup: "unresolved", preconditions: "met" },
      });
    }
    return undefined;
  });
  const summary = await c.summary();
  expect(dispatchedCheckpoint).toBeDefined();
  expect(summary.results.B).toBe("qualified");
  expect(summary.bQualification.cleanup).toBe("clean");
});
