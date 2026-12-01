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
    expect(c.provider.calls.filter((r) => r === "received-share")).toHaveLength(
      0,
    );
  }
  const c = composition({ unauthorized: true });
  const result = await runQualification(runtimeDeps(c));
  expect(result.failure).toBe("token invalid or access lost");
  expect(c.provider.calls).toEqual(["init"]);
  expect(TOKEN_FAILURE).toContain("ACCEPTANCE_TOKEN_INVALID_OR_ACCESS_LOST:");
  const absent = runtimeDeps(composition());
  absent.load = async () => {
    throw new Error("absent");
  };
  expect((await runQualification(absent)).success).toBe(false);
});
it("TestBR462_secret_lifetime_and_evidence_canaries", async () => {
  const c = composition({ canary: "private-canary" });
  const deps = runtimeDeps(c);
  let removed = false;
  deps.remove = async () => {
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
