import {
  chmodSync,
  cpSync,
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  existsSync,
  symlinkSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { afterEach, expect, it } from "vitest";
import {
  artifactName,
  validateSummary,
} from "../../scripts/real-acceptance/evidence.ts";
import { runQualification } from "../../scripts/real-acceptance/runtime.ts";
import { composition, runtimeDeps } from "./support.ts";
import { TOKEN_FAILURE } from "../../scripts/real-acceptance/probe.ts";

const testDirectories: string[] = [];
const metadataDirectories: string[] = [];
afterEach(() => {
  for (const directory of metadataDirectories.splice(0))
    rmSync(directory, { recursive: true, force: true });
  for (const directory of testDirectories.splice(0)) {
    const runningFile = join(directory, "qualification-running");
    if (!existsSync(runningFile)) continue;
    const processId = Number(readFileSync(runningFile, "utf8"));
    if (isRunning(processId)) process.kill(processId, "SIGKILL");
    rmSync(runningFile, { force: true });
  }
});

function rehearsalEnvironment(directory: string, scenario: string) {
  return {
    ...process.env,
    MODE: "qualification",
    GITHUB_REPOSITORY: "sstolz/kdrive-mcp-server",
    GITHUB_EVENT_NAME: "workflow_dispatch",
    GITHUB_REF: "refs/heads/main",
    REHEARSAL_SCENARIO: scenario,
    REHEARSAL_DIR: directory,
    RUNNER_TEMP: directory,
    GITHUB_STEP_SUMMARY: join(directory, "step-summary"),
    GITHUB_RUN_ID: "123",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_SHA: "a".repeat(40),
    ACCEPTANCE_A_TOKEN: scenario === "absent-A" ? "" : "private-canary",
  };
}
function fakeDocker(directory: string) {
  const docker = join(directory, "docker");
  writeFileSync(
    docker,
    `#!/bin/sh\nexec node '${resolve("tests/real-acceptance/driver.ts")}' "$@"\n`,
  );
  chmodSync(docker, 0o700);
  return docker;
}
function runTarget(
  target: string,
  docker: string,
  environment: NodeJS.ProcessEnv,
) {
  return spawnSync("make", [target, "MODE=qualification", `DOCKER=${docker}`], {
    cwd: environment.REHEARSAL_CHECKOUT!,
    env: environment,
    encoding: "utf8",
    timeout: 20_000,
  });
}
// Copy only launcher inputs; dependencies are read through a link, never installed.
function temporaryCheckout(directory: string) {
  const checkout = join(directory, "checkout");
  mkdirSync(checkout);
  for (const name of [
    "Makefile",
    "scripts",
    "compose.yaml",
    "compose.real-acceptance.yaml",
    "package.json",
    "dist",
    "tests/fixtures/kdrive",
  ]) {
    cpSync(resolve(name), join(checkout, name), { recursive: true });
  }
  symlinkSync(resolve("node_modules"), join(checkout, "node_modules"));
  return checkout;
}
function checkoutListing(directory = process.cwd()): string[] {
  // Sonar snapshots omit .git. An isolated index still applies the checkout's
  // ignore rules, without walking concurrent generated output or changing it.
  const metadata = mkdtempSync(join(tmpdir(), "qualification-index-"));
  const init = spawnSync("git", ["init", "--bare", metadata], {
    encoding: "utf8",
  });
  expect(init.status, init.stderr).toBe(0);
  try {
    // Always use the isolated index: a linked worktree's .git file may point
    // outside the container, and Sonar snapshots have no .git at all.
    const location = [`--git-dir=${metadata}`, `--work-tree=${directory}`];
    const listing = spawnSync(
      "git",
      [
        ...location,
        "ls-files",
        "--cached",
        "--others",
        "--exclude-standard",
        "-z",
      ],
      { encoding: "utf8" },
    );
    expect(listing.status, listing.stderr).toBe(0);
    return listing.stdout.split("\0").filter(Boolean).sort();
  } finally {
    rmSync(metadata, { recursive: true, force: true });
  }
}
it("BR-470 checkout listing ignores generated paths and detects non-ignored paths", () => {
  const directory = mkdtempSync(join(tmpdir(), "qualification-listing-"));
  writeFileSync(join(directory, ".gitignore"), readFileSync(".gitignore"));
  writeFileSync(join(directory, "source.ts"), "export {};\n");
  const expected = [".gitignore", "source.ts"];
  expect(checkoutListing(directory)).toEqual(expected);
  for (const name of ["coverage", "dist", "artifacts"]) {
    mkdirSync(join(directory, name));
    writeFileSync(join(directory, name, "generated.json"), "{}");
  }
  expect(checkoutListing(directory)).toEqual(expected);
  writeFileSync(join(directory, "unexpected.ts"), "export {};\n");
  expect(checkoutListing(directory)).toEqual([...expected, "unexpected.ts"]);
});
function isRunning(processId: number | undefined) {
  if (processId === undefined) return false;
  try {
    process.kill(processId, 0);
    return true;
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !("code" in error) ||
      error.code !== "ESRCH"
    ) {
      throw error;
    }
    return false;
  }
}
const notRun = {
  identity: "qualified",
  inventory: "qualified",
  anchor: "not run",
  versions: "not run",
  share: "not run",
  trash: "not run",
  timestamp: "not run",
  versionDelete: "not run",
  trashPurge: "not run",
  B: "pending setup",
};
const supported = {
  ...notRun,
  anchor: "qualified",
  versions: "qualified",
  share: "qualified",
  timestamp: "qualified",
  trash: "qualified",
  versionDelete: "qualified",
  trashPurge: "not qualified",
};
const unavailableBoundary = {
  ...notRun,
  identity: "not qualified",
  inventory: "not qualified",
};
const expectedResults: Record<string, Record<string, string>> = {
  success: supported,
  unsupported: {
    ...supported,
    anchor: "not run",
    versions: "not qualified",
    versionDelete: "not qualified",
    share: "not qualified",
    timestamp: "not qualified",
  },
  "observed-init": unavailableBoundary,
  refusal: {},
  "absent-A": {},
  failure: unavailableBoundary,
  uncertain: {
    ...notRun,
    identity: "not qualified",
    trash: "qualified",
    trashPurge: "not qualified",
  },
  cleanup: { ...supported, trash: "not run" },
  cancel: { B: "pending setup" },
  timeout: { B: "pending setup" },
  restart: { ...notRun, identity: "not qualified" },
};
const outcomes = [
  {
    scenario: "unsupported",
    exit: 0,
    policy: "qualified",
    cleanup: "retained trash/history",
    failure: "none",
    localState: "removed",
  },
  {
    scenario: "observed-init",
    exit: 2,
    policy: "qualified",
    cleanup: "not needed",
    failure: "probe failed",
    localState: "removed",
  },
  {
    scenario: "success",
    exit: 0,
    policy: "qualified",
    cleanup: "retained trash/history",
    failure: "none",
    localState: "removed",
  },
  {
    scenario: "refusal",
    exit: 2,
    policy: "refused",
    cleanup: "not needed",
    failure: "refused",
    localState: "removed",
  },
  {
    scenario: "absent-A",
    exit: 2,
    policy: "qualified",
    cleanup: "not needed",
    failure: "refused",
    localState: "removed",
  },
  {
    scenario: "failure",
    exit: 2,
    policy: "qualified",
    cleanup: "not needed",
    failure: "token invalid or access lost",
    localState: "removed",
  },
  {
    scenario: "uncertain",
    exit: 2,
    policy: "qualified",
    cleanup: "retained trash/history",
    failure: "probe failed",
    localState: "removed",
  },
  {
    scenario: "cleanup",
    exit: 2,
    policy: "qualified",
    cleanup: "unresolved",
    failure: "probe failed",
    localState: "removed",
  },
  {
    scenario: "cancel",
    exit: 2,
    policy: "qualified",
    cleanup: "unresolved",
    failure: "probe failed",
    localState: "unresolved",
  },
  {
    scenario: "timeout",
    exit: 2,
    policy: "qualified",
    cleanup: "unresolved",
    failure: "probe failed",
    localState: "unresolved",
  },
  {
    scenario: "restart",
    exit: 2,
    policy: "qualified",
    cleanup: "not needed",
    failure: "probe failed",
    localState: "removed",
  },
];
it.each(outcomes)(
  "TestBR470_v2_whole_qualification_procedure_rehearsal",
  async (outcome) => {
    const directory = mkdtempSync(join(tmpdir(), "qualification-double-"));
    testDirectories.push(directory);
    const before = checkoutListing();
    const checkout = temporaryCheckout(directory);
    const docker = fakeDocker(directory);
    const environment = {
      ...rehearsalEnvironment(directory, outcome.scenario),
      REHEARSAL_CHECKOUT: checkout,
    };
    const existingSummary = "existing workflow summary\n";
    writeFileSync(environment.GITHUB_STEP_SUMMARY, existingSummary);
    const publicEnvironment = Object.fromEntries(
      Object.entries(environment).filter(
        ([key]) => !key.startsWith("ACCEPTANCE_"),
      ),
    );
    const evidence = join(
      checkout,
      "artifacts",
      artifactName({ run: "123", attempt: 1, sha: "a".repeat(40) }),
    );
    mkdirSync(evidence, { recursive: true });
    writeFileSync(join(evidence, "summary.json"), "{}");
    const admission = runTarget(
      "real-acceptance-admit",
      docker,
      publicEnvironment,
    );
    expect(admission.status, admission.stderr).toBe(
      outcome.policy === "qualified" ? 0 : 2,
    );
    expect(admission.stdout).toContain(
      `real-acceptance policy: ${outcome.policy}`,
    );
    const runtime = runTarget("real-acceptance", docker, environment);
    expect(runtime.status, runtime.stderr).toBe(outcome.exit);
    expect(runtime.stderr.includes(TOKEN_FAILURE)).toBe(
      outcome.scenario === "failure",
    );
    const interrupted = ["cancel", "timeout"].includes(outcome.scenario);
    const runningFile = join(directory, "qualification-running");
    const processId = existsSync(runningFile)
      ? Number(readFileSync(runningFile, "utf8"))
      : undefined;
    expect(isRunning(processId)).toBe(interrupted);
    const summary = validateSummary(
      JSON.parse(
        readFileSync(join(evidence, "summary.json"), "utf8"),
      ) as unknown,
    );
    expect(summary).toMatchObject({
      success: outcome.exit === 0,
      policy: outcome.policy,
      cleanup: outcome.cleanup,
      failure: outcome.failure,
      localState: outcome.localState,
    });
    expect(summary.version).toBe(7);
    expect(summary).toHaveProperty("shareAbsence");
    expect(summary).toHaveProperty("shareCleanupAbsence");
    expect(summary).toHaveProperty("mutationFailureStatus");
    expect(summary).toHaveProperty("fieldPresence");
    expect(summary).toHaveProperty("identityBinding");
    expect(summary.results).toMatchObject(expectedResults[outcome.scenario]!);
    if (outcome.scenario === "success")
      expect(summary.identityBinding).toBe("first-create-bound");
    if (outcome.scenario === "observed-init")
      expect(summary.identityBinding).toBe("not-attempted");
    const finalizer = runTarget(
      "real-acceptance-finalize",
      docker,
      publicEnvironment,
    );
    expect(finalizer.status, finalizer.stderr).toBe(0);
    expect(existsSync(join(directory, "real-acceptance-private"))).toBe(false);
    expect(existsSync(runningFile)).toBe(false);
    for (let attempt = 0; attempt < 50 && isRunning(processId); attempt++) {
      await setTimeout(10);
    }
    expect(isRunning(processId)).toBe(false);
    const publisher = runTarget(
      "real-acceptance-evidence",
      docker,
      publicEnvironment,
    );
    expect(publisher.status, publisher.stderr).toBe(0);
    const rendered = readFileSync(join(directory, "step-summary"), "utf8");
    expect(rendered).toContain(
      "87-qualification-123.1-real-acceptance-workflow",
    );
    expect(rendered).toContain(`cleanup: ${outcome.cleanup}`);
    expect(rendered.startsWith(existingSummary)).toBe(true);
    const appended = rendered.slice(existingSummary.length).trim();
    expect(readFileSync(join(directory, "published"), "utf8")).toContain(
      JSON.stringify(appended).slice(1, -1),
    );
    expect(rendered).not.toContain("private-canary");
    const invocations = readFileSync(
      join(directory, "docker-invocations"),
      "utf8",
    );
    const commands = invocations
      .trim()
      .split("\n")
      .map((line) => JSON.parse(line) as unknown);
    expect(commands).toContainEqual([
      "compose",
      "-f",
      "compose.real-acceptance.yaml",
      "kill",
      "-s",
      "SIGKILL",
      "qualification",
    ]);
    expect(commands).toContainEqual([
      "compose",
      "-f",
      "compose.real-acceptance.yaml",
      "rm",
      "--force",
      "--stop",
      "qualification",
    ]);
    expect(invocations).not.toContain("private-canary");
    for (const legacy of ["a-identity", "a-drives", "b-token", "probe.json"])
      expect(invocations).not.toContain(legacy);
    expect(checkoutListing()).toEqual(before);
  },
  30_000,
);

it.each(["symlink", "oversized"])(
  "BR-470 publisher entry refuses %s summary files",
  async (variant) => {
    const directory = mkdtempSync(join(tmpdir(), "qualification-publish-"));
    const environment = rehearsalEnvironment(directory, "success");
    const evidence = join(
      directory,
      "artifacts",
      artifactName({ run: "123", attempt: 1, sha: "a".repeat(40) }),
    );
    mkdirSync(evidence, { recursive: true });
    const file = join(evidence, "summary.json");
    const target = join(directory, "large-summary");
    const summary = await runQualification(runtimeDeps(composition()));
    const serialized = JSON.stringify(summary);
    writeFileSync(target, serialized);
    if (variant === "symlink") symlinkSync(target, file);
    else writeFileSync(file, `${serialized}${" ".repeat(65_537)}`);
    const script = join(directory, "publish.ts");
    writeFileSync(
      script,
      `import { main } from ${JSON.stringify(resolve("scripts/real-acceptance/entry.ts"))};
import { githubDouble } from ${JSON.stringify(resolve("tests/real-acceptance/github-double.ts"))};
const publisher = githubDouble(${serialized});
await main({
  api: publisher.api,
  paths: ${JSON.stringify({
    artifacts: join(directory, "artifacts"),
    private: directory,
    evidence: directory,
    state: directory,
  })},
});
`,
    );
    const result = spawnSync("node", [script, "publish"], {
      env: environment,
      encoding: "utf8",
    });
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("real-acceptance: refused or incomplete");
    expect(readdirSync(directory)).not.toContain("step-summary");
  },
);

it.each([
  { scenario: "b-qualified", result: "qualified", exit: 0 },
  { scenario: "b-m10", result: "qualified", exit: 0 },
  { scenario: "b-stale", result: "qualified", exit: 0 },
  { scenario: "b-delay", result: "qualified", exit: 0 },
  { scenario: "b-m9", result: "failed", exit: 2 },
  { scenario: "b-loss", result: "failed", exit: 2 },
  { scenario: "b-pending", result: "not qualified", exit: 2 },
  { scenario: "b-failed", result: "failed", exit: 2 },
  { scenario: "b-not-run", result: "not run", exit: 2 },
  { scenario: "b-absent", result: "pending setup", exit: 0 },
])(
  "TestBR470_v2_whole_qualification_procedure_rehearsal $scenario",
  ({ scenario, result, exit }) => {
    const directory = mkdtempSync(join(tmpdir(), "qualification-b-double-"));
    testDirectories.push(directory);
    const checkout = temporaryCheckout(directory),
      docker = fakeDocker(directory);
    const environment = {
      ...rehearsalEnvironment(directory, scenario),
      REHEARSAL_CHECKOUT: checkout,
      ...(scenario === "b-absent"
        ? {}
        : {
            ACCEPTANCE_B_TOKEN: "private-B-canary",
          }),
    };
    writeFileSync(environment.GITHUB_STEP_SUMMARY, "");
    const runtime = runTarget("real-acceptance", docker, environment);
    expect(runtime.status, runtime.stderr).toBe(exit);
    const evidence = join(
      checkout,
      "artifacts",
      artifactName({ run: "123", attempt: 1, sha: "a".repeat(40) }),
      "summary.json",
    );
    const summary = validateSummary(
      JSON.parse(readFileSync(evidence, "utf8")) as unknown,
    );
    expect(summary.results.B).toBe(result);
    expect(summary.version).toBe(7);
    for (const key of ["aListing", "cleanupBlocker", "disposal", "denialClass"])
      expect(summary.bQualification).toHaveProperty(key);
    if (scenario === "b-m10")
      expect(summary.bQualification.aListing).toBe("not-listed");
    if (scenario === "b-m9")
      expect(summary.bQualification).toMatchObject({
        disposal: "purged",
        cleanupBlocker: "access-check",
      });
    expect(summary.bSetup).toBe(scenario === "b-absent" ? "absent" : "present");
    const publicEnvironment = Object.fromEntries(
      Object.entries(environment).filter(
        ([key]) => !key.startsWith("ACCEPTANCE_"),
      ),
    );
    expect(
      runTarget("real-acceptance-finalize", docker, publicEnvironment).status,
    ).toBe(0);
    expect(
      runTarget("real-acceptance-evidence", docker, publicEnvironment).status,
    ).toBe(0);
    const rendered = readFileSync(join(directory, "step-summary"), "utf8");
    expect(rendered).toContain(
      `B: ${scenario === "b-loss" ? "qualified" : result}`,
    );
    if (scenario === "b-loss") {
      const final = validateSummary(
        JSON.parse(readFileSync(evidence, "utf8")) as unknown,
      );
      expect(final.bQualification).toMatchObject({
        cleanup: "clean",
        disposal: "purged",
      });
    }
    for (const canary of ["private-B-canary", "private-canary"].filter(Boolean))
      expect(rendered).not.toContain(canary);
    expect(existsSync(join(directory, "real-acceptance-private"))).toBe(false);
    expect(existsSync(join(directory, "real-acceptance-state"))).toBe(false);
  },
  30_000,
);

it.each([
  {
    scenario: "info-success",
    file: "qualified",
    folder: "qualified",
    received: "qualified",
    exit: 0,
  },
  {
    scenario: "info-mismatch",
    file: "mismatch",
    folder: "qualified",
    received: "qualified",
    exit: 0,
  },
  {
    scenario: "info-unsupported",
    file: "qualified",
    folder: "unsupported",
    received: "qualified",
    exit: 0,
  },
  {
    scenario: "info-unavailable",
    file: "qualified",
    folder: "qualified",
    received: "unavailable",
    exit: 0,
  },
  {
    scenario: "info-role",
    file: "qualified",
    folder: "qualified",
    received: "role-unattainable",
    exit: 0,
  },
  {
    scenario: "info-interruption",
    file: "not-run",
    folder: "not-run",
    received: "not-run",
    exit: 2,
  },
  {
    scenario: "info-cleanup",
    file: "qualified",
    folder: "qualified",
    received: "qualified",
    exit: 2,
  },
  {
    scenario: "info-resume",
    file: "qualified",
    folder: "qualified",
    received: "qualified",
    exit: 2,
  },
  {
    scenario: "info-checkpoint-kill",
    file: "qualified",
    folder: "not-run",
    received: "not-run",
    exit: 2,
  },
])(
  "TestBR481_v1_whole_info_procedure_rehearsal $scenario",
  ({ scenario, file, folder, received, exit }) => {
    const directory = mkdtempSync(join(tmpdir(), "qualification-info-double-"));
    testDirectories.push(directory);
    const checkout = temporaryCheckout(directory);
    const docker = fakeDocker(directory);
    const environment = {
      ...rehearsalEnvironment(directory, scenario),
      REHEARSAL_CHECKOUT: checkout,
      ...(scenario === "info-unavailable"
        ? {}
        : { ACCEPTANCE_B_TOKEN: "private-B-canary" }),
    };
    const publicEnvironment = Object.fromEntries(
      Object.entries(environment).filter(
        ([key]) => !key.startsWith("ACCEPTANCE_"),
      ),
    );
    writeFileSync(environment.GITHUB_STEP_SUMMARY, "");
    const admission = runTarget(
      "real-acceptance-admit",
      docker,
      publicEnvironment,
    );
    expect(admission.status, admission.stderr).toBe(0);
    const runtime = runTarget("real-acceptance", docker, environment);
    expect(runtime.status, runtime.stderr).toBe(exit);
    const summaryPath = join(
      checkout,
      "artifacts",
      artifactName({ run: "123", attempt: 1, sha: "a".repeat(40) }),
      "summary.json",
    );
    const snapshot = JSON.parse(readFileSync(summaryPath, "utf8")) as unknown;
    expect(snapshot).toMatchObject({
      version: 7,
      info: { file, folder, received },
    });
    expect(() => validateSummary(snapshot)).not.toThrow();
    if (scenario === "info-checkpoint-kill")
      expect(snapshot).toMatchObject({
        success: false,
        results: { B: "failed" },
        cleanup: "unresolved",
        bQualification: { cleanup: "unresolved" },
      });
    const witnessPath = join(directory, "info-adapter-witness");
    const witness = existsSync(witnessPath)
      ? readFileSync(witnessPath, "utf8")
      : "";
    const calls = witness.trim()
      ? witness
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line) as unknown)
      : [];
    expect(calls).toHaveLength(
      scenario === "info-interruption"
        ? 0
        : scenario === "info-checkpoint-kill"
          ? 1
          : scenario === "info-unavailable"
            ? 2
            : 3,
    );
    for (const call of calls)
      expect(call).toMatchObject({
        event: "inspect",
        token: "info-snapshot-placeholder",
      });
    expect(
      runTarget("real-acceptance-finalize", docker, publicEnvironment).status,
    ).toBe(0);
    const finalText = readFileSync(summaryPath, "utf8");
    const final = validateSummary(JSON.parse(finalText) as unknown);
    if (scenario === "info-checkpoint-kill")
      expect(final).toMatchObject({
        success: false,
        cleanup: "unresolved",
        bQualification: { cleanup: "unresolved" },
      });
    expect(final).toMatchObject({
      version: 7,
      info: { file, folder, received },
    });
    // Finalizer recovery may finish disposal, never obtain fresh metadata.
    expect(
      existsSync(witnessPath) ? readFileSync(witnessPath, "utf8") : "",
    ).toBe(witness);
    expect(
      runTarget("real-acceptance-evidence", docker, publicEnvironment).status,
    ).toBe(0);
    const rendered = readFileSync(environment.GITHUB_STEP_SUMMARY, "utf8");
    const published = readFileSync(join(directory, "published"), "utf8");
    for (const [key, value] of Object.entries({ file, folder, received })) {
      expect(rendered).toContain(`info ${key}: ${value}`);
      expect(published).toContain(`info ${key}: ${value}`);
    }
    const output =
      runtime.stdout + runtime.stderr + finalText + rendered + published;
    for (const canary of [
      "private-canary",
      "private-B-canary",
      "private-info-envelope-canary",
      "synthetic-provider-message",
      "/Shared/",
      "size_bytes",
      "last_modified_at",
      "2023-11-14T22:13:21Z",
    ])
      expect(output).not.toContain(canary);
    expect(existsSync(join(directory, "real-acceptance-private"))).toBe(false);
    expect(existsSync(join(directory, "real-acceptance-state"))).toBe(false);
  },
  30_000,
);

// BR-460 v2: these rows invoke the real shell with only an inert Docker double.
const metadataBaseline = {
  GITHUB_RUN_ID: "123",
  GITHUB_RUN_ATTEMPT: "1",
  GITHUB_SHA: "a".repeat(40),
};
type MetadataField = keyof typeof metadataBaseline;
type MetadataMutation = { field: MetadataField; value: string | undefined };
const invalidMetadata: MetadataMutation[] = [
  ...(["GITHUB_RUN_ID", "GITHUB_RUN_ATTEMPT"] as const).flatMap((field) =>
    [undefined, "", "::", "a", "1a", " 1", "1 ", "1/2", "1:2", "1\n2"].map(
      (value) => ({ field, value }),
    ),
  ),
  ...[
    undefined,
    "",
    "::",
    " ",
    "a/b",
    "A".repeat(40),
    "g".repeat(40),
    "a".repeat(39),
    "a".repeat(41),
  ].map((value) => ({ field: "GITHUB_SHA" as const, value })),
];
function metadataLauncher() {
  const directory = mkdtempSync(join(tmpdir(), "qualification-metadata-"));
  metadataDirectories.push(directory);
  const checkout = join(directory, "checkout");
  mkdirSync(join(checkout, "scripts"), { recursive: true });
  cpSync(
    resolve("scripts/real-acceptance-entry.sh"),
    join(checkout, "scripts/real-acceptance-entry.sh"),
  );
  const marker = join(directory, "docker-metadata");
  const docker = join(directory, "docker");
  writeFileSync(
    docker,
    '#!/bin/sh\nprintf "%s|%s\\n" "$*" "${RA_EVIDENCE_DIR-}" >> "$REHEARSAL_DIR/docker-metadata"\nexit 0\n',
  );
  chmodSync(docker, 0o700);
  const environment: NodeJS.ProcessEnv = {
    PATH: process.env.PATH,
    ...metadataBaseline,
    RUNNER_TEMP: directory,
    REHEARSAL_DIR: directory,
    ACCEPTANCE_A_TOKEN: "private-metadata-canary",
    ACCEPTANCE_B_TOKEN: "private-B-metadata-canary",
  };
  return { directory, checkout, marker, docker, environment };
}
function prepareFinalizer(directory: string, bState: boolean) {
  const root = join(directory, "real-acceptance-private");
  const state = join(directory, "real-acceptance-state");
  mkdirSync(root);
  mkdirSync(state);
  for (const name of ["a-token", "b-token"])
    writeFileSync(join(root, name), "private-metadata-canary");
  for (const name of ["b-state-next", "b-finalizer-journal"])
    writeFileSync(join(state, name), "private-metadata-canary");
  if (bState) writeFileSync(join(state, "b-state"), "{}");
}
function launchMetadata(
  fixture: ReturnType<typeof metadataLauncher>,
  mode: string,
) {
  return spawnSync(
    "/bin/sh",
    ["scripts/real-acceptance-entry.sh", mode, fixture.docker],
    { cwd: fixture.checkout, env: fixture.environment, encoding: "utf8" },
  );
}
function assertPrivateCleanup(directory: string) {
  expect(existsSync(join(directory, "real-acceptance-private"))).toBe(false);
  expect(existsSync(join(directory, "real-acceptance-state"))).toBe(false);
}
function mutateMetadata(
  fixture: ReturnType<typeof metadataLauncher>,
  row: MetadataMutation,
) {
  if (row.value === undefined) delete fixture.environment[row.field];
  else fixture.environment[row.field] = row.value;
}
function assertFinalizerTeardown(marker: string) {
  expect(readFileSync(marker, "utf8").trim().split("\n")).toEqual([
    "compose -f compose.real-acceptance.yaml kill -s SIGKILL qualification|",
    "compose -f compose.real-acceptance.yaml rm --force --stop qualification|",
  ]);
}
function refusedMetadata(row: MetadataMutation, mode: string) {
  const fixture = metadataLauncher();
  mutateMetadata(fixture, row);
  if (mode === "finalize") prepareFinalizer(fixture.directory, true);
  const result = launchMetadata(fixture, mode);
  expect(result.status, `${mode} ${row.field} ${String(row.value)}`).toBe(1);
  expect(result.stderr).toBe("real-acceptance: refused or incomplete\n");
  expect(result.stdout).toBe("");
  expect(existsSync(join(fixture.checkout, "artifacts"))).toBe(false);
  expect(
    existsSync(join(fixture.checkout, "artifacts/real-acceptance-summary---")),
  ).toBe(false);
  assertPrivateCleanup(fixture.directory);
  if (mode === "finalize") assertFinalizerTeardown(fixture.marker);
  else expect(existsSync(fixture.marker)).toBe(false);
}
function finalizerWithoutBState(row: MetadataMutation) {
  const fixture = metadataLauncher();
  mutateMetadata(fixture, row);
  prepareFinalizer(fixture.directory, false);
  const result = launchMetadata(fixture, "finalize");
  expect(result.status, result.stderr).toBe(0);
  expect(result.stderr).toBe("");
  assertPrivateCleanup(fixture.directory);
  expect(existsSync(join(fixture.checkout, "artifacts"))).toBe(false);
  assertFinalizerTeardown(fixture.marker);
}
function acceptedMetadata(mode: string) {
  const fixture = metadataLauncher();
  if (mode === "finalize") prepareFinalizer(fixture.directory, true);
  const result = launchMetadata(fixture, mode);
  expect(result.status, result.stderr).toBe(0);
  expect(result.stderr).toBe("");
  const expected = join(
    fixture.checkout,
    "artifacts",
    `real-acceptance-summary-123-1-${"a".repeat(40)}`,
  );
  expect(existsSync(expected)).toBe(true);
  const calls = readFileSync(fixture.marker, "utf8");
  expect(calls).toContain(`|${expected}\n`);
  for (const canary of ["private-metadata-canary", "private-B-metadata-canary"])
    expect(result.stdout + result.stderr + calls).not.toContain(canary);
  assertPrivateCleanup(fixture.directory);
}
it("TestBR460_v2_launcher_metadata_matrix_precedes_side_effects", () => {
  for (const row of invalidMetadata) {
    for (const mode of ["admit", "qualification", "finalize"])
      refusedMetadata(row, mode);
    // Without b-state metadata is unused, but fixed-file cleanup still runs.
    finalizerWithoutBState(row);
  }
  for (const mode of ["admit", "qualification", "finalize"])
    acceptedMetadata(mode);
  const publisher = metadataLauncher();
  delete publisher.environment.GITHUB_RUN_ID;
  const result = launchMetadata(publisher, "publish");
  expect(result.status, result.stderr).toBe(0);
  expect(result.stderr).toBe("");
  expect(readFileSync(publisher.marker, "utf8")).toContain("entry.ts publish|");
  expect(existsSync(join(publisher.checkout, "artifacts"))).toBe(false);
}, 60_000);
