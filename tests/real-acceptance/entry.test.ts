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
    expect(result.results.B).toBe(B ? "deferred in v1" : "pending setup");
    const A = [
      "init",
      "init",
      "item",
      "item",
      "download",
      "children",
      "trash-read",
      "item",
      "create",
      "item",
      "item",
      "timestamp",
      "item",
      "item",
      "upload",
      "item",
      "download",
      "item",
      "item",
      "item",
      "upload",
      "download",
      "versions",
      "item",
      "share",
      "share",
      "item",
      "version-delete",
      "share",
      "item",
      "share-delete",
      "share",
      "item",
      "trash",
      "trash-read",
      "trash-read",
      "trash-purge",
      "item",
      "download",
      "item",
      "upload",
      "item",
      "download",
      "item",
      "timestamp",
      "item",
      "children",
      "item",
      "download",
      "item",
    ];
    const expected = A.map((route) => ({ route, token: c.setup.token }));
    expected.splice(
      2,
      0,
      ...(B
        ? [
            { route: "init", token: "private-B-canary" },
            { route: "init", token: "private-B-canary" },
          ]
        : []),
    );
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
  const { mkdtempSync, symlinkSync, writeFileSync, chmodSync } =
    await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  const { spawnSync } = await import("node:child_process");
  const { loadSetup } = await import("../../scripts/real-acceptance/entry.ts");
  const dir = mkdtempSync(join(tmpdir(), "qualification-paths-"));
  const link = `${dir}-link`;
  symlinkSync(dir, link);
  expect(() => loadSetup(link)).toThrow();
  chmodSync(dir, 0o755);
  expect(() => loadSetup(dir)).toThrow();
  const docker = join(dir, "docker");
  writeFileSync(docker, "#!/bin/sh\nprintf 'unexpected runtime'\nexit 99\n");
  chmodSync(docker, 0o700);
  for (const root of ["relative", process.cwd(), link]) {
    const run = spawnSync(
      "/bin/sh",
      ["scripts/real-acceptance-entry.sh", "qualification", docker],
      { env: { ...process.env, RUNNER_TEMP: root }, encoding: "utf8" },
    );
    expect(run.status).toBe(1);
    expect(run.stdout).not.toContain("unexpected runtime");
  }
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
    for (const id of [undefined, 0, -1, 1.5, Number.NaN]) {
      await expect(
        provider.request(
          route,
          route === "versions" ? "GET" : "DELETE",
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

it.each(["init", "item", "download", "versions", "trash", "share"] as const)(
  "TestBR461 expected-access %s 401 stops even an otherwise exploratory alias",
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
