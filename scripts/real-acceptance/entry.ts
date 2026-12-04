import { BProbe, type BState } from "./b-probe.ts";
import { bSetup } from "./b-protocol.ts";
import type { Summary } from "./runtime.ts";
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  readdirSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  openSync,
  closeSync,
  fsyncSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { withinDeadline } from "../deadline.ts";
import { REPOSITORY, type Api, type Admission } from "./admission.ts";
import { Operator } from "./operator.ts";
import { Journal, TOKEN_FAILURE, type Setup } from "./probe.ts";
import { runQualification, type Provenance } from "./runtime.ts";
import { productionProvider } from "./provider.ts";
import { artifactName, publish, validateSummary } from "./evidence.ts";
const env = (key: string) => process.env[key] ?? "";
export const github: Api = (path, method, body) =>
  withinDeadline(30_000, async (signal) => {
    if (!path.startsWith(`/repos/${REPOSITORY}/`))
      throw new Error("destination refused");
    const response = await fetch(`https://api.github.com${path}`, {
      signal,
      redirect: "error",
      method: method ?? "GET",
      headers: {
        authorization: `Bearer ${env("GITHUB_TOKEN")}`,
        accept: "application/vnd.github+json",
        "x-github-api-version": "2022-11-28",
        ...(body ? { "content-type": "application/json" } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) throw new Error("GitHub unavailable");
    const text = await response.text();
    if (text.length > 4_194_304) throw new Error("GitHub bound");
    return JSON.parse(text) as unknown;
  });
function git(args: string[]) {
  return execFileSync("/usr/bin/git", args, {
    stdio: ["ignore", "pipe", "ignore"],
    timeout: 30_000,
    maxBuffer: 8_388_608,
    env: {
      PATH: "/usr/bin:/bin",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_TERMINAL_PROMPT: "0",
    },
  })
    .toString("utf8")
    .trim();
}
export function inspect(runGit: (args: string[]) => string = git): Admission {
  // Fetch the canonical URL, never a caller-controlled remote or ref.
  const fetched = runGit([
    "-c",
    "core.hooksPath=/dev/null",
    "-c",
    "core.fsmonitor=false",
    "ls-remote",
    `https://github.com/${REPOSITORY}.git`,
    "refs/heads/main",
  ]);
  const forbidden = [
    ".env",
    "compose.override.yaml",
    "compose.override.yml",
    "docker-compose.override.yaml",
    "docker-compose.override.yml",
    "GNUmakefile",
  ];
  const clean =
    runGit(["status", "--porcelain", "--untracked-files=all"]) === "" &&
    forbidden.every((name) => !existsSync(name)) &&
    !readdirSync(".").includes("makefile");
  return {
    repository: env("GITHUB_REPOSITORY"),
    event: env("GITHUB_EVENT_NAME"),
    ref: env("GITHUB_REF"),
    sha: env("GITHUB_SHA"),
    head: runGit(["rev-parse", "HEAD"]),
    main: fetched.split(/\s/u)[0] ?? "",
    clean,
    mode: env("MODE"),
  };
}
function guardedFile(directory: string, name: string, trim = true) {
  const file = join(directory, name);
  const stat = lstatSync(file);
  if (
    !stat.isFile() ||
    stat.isSymbolicLink() ||
    stat.size > 65_536 ||
    (stat.mode & 0o077) !== 0 ||
    realpathSync(file) !== file
  )
    throw new Error("private file refused");
  const raw = readFileSync(file, "utf8");
  if (trim && raw.includes("\uFEFF")) throw new Error("private file refused");
  return trim ? raw.trim() : raw;
}
export function loadSetup(directory: string): Setup {
  const stat = lstatSync(directory);
  if (
    !stat.isDirectory() ||
    stat.isSymbolicLink() ||
    (stat.mode & 0o077) !== 0 ||
    realpathSync(directory) !== directory ||
    resolve(directory).startsWith(`${process.cwd()}/`)
  )
    throw new Error("private directory refused");
  if (
    readdirSync(directory).some(
      (name) => !["a-token", "b-token", "a-email"].includes(name),
    )
  )
    throw new Error("legacy setup refused");
  const token = guardedFile(directory, "a-token");
  if (!/^[\x21-\x7e]{1,8192}$/u.test(token))
    throw new Error("credential refused");
  const hasB = existsSync(join(directory, "b-token"));
  const hasEmail = existsSync(join(directory, "a-email"));
  if (!hasB && !hasEmail) return { token };
  if (!hasB || !hasEmail) return { token, bSetup: "partial" };
  const aEmail = guardedFile(directory, "a-email", false);
  if (bSetup("present", aEmail) !== "present")
    return { token, bSetup: "invalid" };
  const bToken = guardedFile(directory, "b-token");
  return { token, bToken, aEmail };
}
function context(): Provenance {
  return {
    sha: env("GITHUB_SHA"),
    run: env("GITHUB_RUN_ID"),
    attempt: Number(env("GITHUB_RUN_ATTEMPT")),
    date: new Date().toISOString().slice(0, 10),
  };
}
export interface EntryPaths {
  artifacts: string;
  private: string;
  evidence: string;
  state: string;
  recovery?: string;
}
export interface EntryDependencies {
  api: Api;
  runGit: (args: string[]) => string;
  network: Parameters<typeof productionProvider>[0];
  paths: EntryPaths;
}
const productionPaths: EntryPaths = {
  artifacts: "artifacts",
  private: "/run/real-acceptance",
  evidence: "/run/real-evidence",
  state: tmpdir(),
  recovery: "/run/real-state",
};
function summaryFile(paths: EntryPaths, provenance: Provenance) {
  return join(paths.artifacts, artifactName(provenance), "summary.json");
}
function writeSummary(file: string, result: unknown) {
  writeFileSync(file, `${JSON.stringify(validateSummary(result))}\n`, {
    mode: 0o600,
  });
}
async function admitEntry(dependencies: EntryDependencies) {
  const result = await runQualification({
    context: context(),
    inspect: () => inspect(dependencies.runGit),
    api: dependencies.api,
    load: () => {
      throw new Error("secret-free admission");
    },
    provider: {
      request: () => {
        throw new Error("no provider admission");
      },
    },
    operator: new Operator(),
    journal: new Journal(),
    remove: () => undefined,
  });
  writeSummary(summaryFile(dependencies.paths, result), result);
  process.stdout.write(`real-acceptance policy: ${result.policy}\n`);
  if (result.policy !== "qualified") process.exitCode = 1;
}
function persistPrivate(directory: string, value: unknown) {
  const temporary = join(directory, "b-state-next");
  const fd = openSync(temporary, "w", 0o600);
  try {
    writeFileSync(fd, JSON.stringify(value));
    fsyncSync(fd);
  } finally {
    closeSync(fd);
  }
  renameSync(temporary, join(directory, "b-state"));
  const parent = openSync(directory, "r");
  try {
    fsyncSync(parent);
  } finally {
    closeSync(parent);
  }
}
async function runEntry(dependencies: EntryDependencies) {
  const state = mkdtempSync(join(dependencies.paths.state, "qualification-"));
  const file = join(dependencies.paths.evidence, "summary.json");
  const result = await runQualification({
    context: context(),
    inspect: () => inspect(dependencies.runGit),
    api: dependencies.api,
    load: () => loadSetup(dependencies.paths.private),
    provider: await productionProvider(dependencies.network),
    operator: new Operator(),
    journal: new Journal(join(state, "journal")),
    persistB: (b, allocation) => {
      const directory = dependencies.paths.recovery;
      if (!directory) return;
      persistPrivate(directory, { context: context(), b, allocation });
    },
    checkpoint: (partial) => {
      writeSummary(file, partial);
    },
    remove: () => {
      rmSync(state, { recursive: true, force: true });
    },
  });
  writeSummary(file, result);
  if (result.failure === "token invalid or access lost") {
    process.stderr.write(`${TOKEN_FAILURE}\n`);
    if (result.tokenLostAccount === "both")
      process.stderr.write(`${TOKEN_FAILURE}\n`);
  }
  if (!result.success) process.exitCode = 1;
}
async function finalizeEntry(dependencies: EntryDependencies) {
  const directory = dependencies.paths.recovery;
  if (!directory || !existsSync(join(directory, "b-state"))) return;
  const value = JSON.parse(guardedFile(directory, "b-state")) as {
    context: Provenance;
    b: BState;
    allocation: ReturnType<Operator["snapshot"]>;
  };
  const provenance = context();
  if (
    value.context.sha !== provenance.sha ||
    value.context.run !== provenance.run ||
    value.context.attempt !== provenance.attempt
  )
    throw new Error("recovery provenance refused");
  if (!value.b.dispatched || value.b.qualification.cleanup === "clean") return;
  const setup = loadSetup(dependencies.paths.private);
  if (bSetup(setup.bToken, setup.aEmail) !== "present") return;
  const operator = new Operator();
  operator.restore(value.allocation);
  const save = () => {
    persistPrivate(directory, {
      context: provenance,
      b: b.state,
      allocation: operator.snapshot(),
    });
  };
  const b = new BProbe(
    setup,
    await productionProvider(dependencies.network),
    operator,
    new Journal(join(directory, "b-finalizer-journal")),
    value.b,
    save,
  );
  operator.onChange = save;
  await b.cleanup();
  save();
  if (
    operator.tokenLostAccount !== "none" &&
    operator.bTokenLost &&
    !value.allocation.bTokenLost
  )
    process.stderr.write(`${TOKEN_FAILURE}\n`);
  const summaryPath = join(dependencies.paths.evidence, "summary.json");
  const summary = validateSummary(
    JSON.parse(readFileSync(summaryPath, "utf8")) as unknown,
  );
  const flags = { ...summary.fieldPresence };
  for (const key of Object.keys(flags) as (keyof typeof flags)[])
    flags[key] ||= b.state.presence[key];
  const result: Summary = {
    ...summary,
    fieldPresence: flags,
    failure:
      operator.tokenLost || operator.bTokenLost
        ? "token invalid or access lost"
        : summary.failure,
    bQualification: b.state.qualification,
    tokenLostAccount: operator.tokenLostAccount,
    mutationFailureStatus: {
      ...summary.mutationFailureStatus,
      ...b.state.failures,
    },
    results: { ...summary.results, B: b.result(summary) },
    metrics: operator.metrics(),
    maximumWindow: operator.maximumWindow,
    pacingWait: operator.pacingWait,
    success: false,
  };
  writeSummary(summaryPath, result);
}
async function publishEntry(dependencies: EntryDependencies) {
  const provenance = context();
  const file = summaryFile(dependencies.paths, provenance);
  const stat = lstatSync(file);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size > 65_536) {
    throw new Error("summary refused");
  }
  const summary = JSON.parse(readFileSync(file, "utf8")) as unknown;
  await publish(summary, {
    context: provenance,
    api: dependencies.api,
    summary: (text) => {
      appendFileSync(env("GITHUB_STEP_SUMMARY"), `${text}\n`);
    },
  });
}
/** Only external boundaries vary; rehearsal uses the production dispatcher. */
export async function main(overrides: Partial<EntryDependencies> = {}) {
  const dependencies: EntryDependencies = {
    api: github,
    runGit: git,
    network: {},
    paths: productionPaths,
    ...overrides,
  };
  try {
    switch (process.argv[2]) {
      case "admit":
        await admitEntry(dependencies);
        break;
      case "run":
        await runEntry(dependencies);
        break;
      case "finalize":
        await finalizeEntry(dependencies);
        break;
      case "publish":
        await publishEntry(dependencies);
        break;
      default:
        throw new Error("mode refused");
    }
  } catch {
    process.stderr.write("real-acceptance: refused or incomplete\n");
    process.exitCode = 1;
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  await main();
}
