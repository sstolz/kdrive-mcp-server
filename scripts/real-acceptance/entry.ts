import type { ProbeChecks } from "./probe-protocol.ts";
import { execFileSync } from "node:child_process";
import {
  appendFileSync,
  existsSync,
  readdirSync,
  lstatSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { withinDeadline } from "../deadline.ts";
import {
  array,
  object,
  REPOSITORY,
  type Api,
  type Admission,
} from "./admission.ts";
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
function guardedFile(directory: string, name: string) {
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
  if (raw.includes("\uFEFF")) throw new Error("private file refused");
  return raw.trim();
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
  const text = (name: string) => guardedFile(directory, name);
  const account = (prefix: string) => {
    const token = text(`${prefix}-token`);
    if (!/^[\x21-\x7e]{1,8192}$/u.test(token))
      throw new Error("credential refused");
    const identity = object(JSON.parse(text(`${prefix}-identity`)) as unknown);
    if (
      typeof identity.account !== "string" ||
      typeof identity.user !== "string" ||
      !identity.account ||
      !identity.user ||
      Object.keys(identity).length !== 2
    )
      throw new Error("identity refused");
    const drives = array(JSON.parse(text(`${prefix}-drives`)) as unknown);
    if (
      !drives.length ||
      drives.length > 32 ||
      drives.some((n) => !Number.isSafeInteger(n) || Number(n) < 1) ||
      new Set(drives).size !== drives.length
    )
      throw new Error("drives refused");
    return {
      token,
      identity: { account: identity.account, user: identity.user },
      drives: drives as number[],
    };
  };
  const accountA = account("a");
  const probe = object(JSON.parse(text("probe")) as unknown);
  for (const key of ["drive", "prefix", "anchor"])
    if (!Number.isSafeInteger(probe[key]) || Number(probe[key]) < 1)
      throw new Error("probe refused");
  if (
    !accountA.drives.includes(Number(probe.drive)) ||
    typeof probe.anchorName !== "string" ||
    !probe.anchorName ||
    typeof probe.initial !== "string" ||
    probe.initial.length > 4096 ||
    !Number.isSafeInteger(probe.modified) ||
    Number(probe.modified) < 0 ||
    Number(probe.anchor) === Number(probe.prefix) ||
    Object.keys(probe).some(
      (key) =>
        ![
          "drive",
          "prefix",
          "anchor",
          "anchorName",
          "initial",
          "modified",
        ].includes(key),
    )
  )
    throw new Error("probe refused");
  const result: Setup = {
    ...accountA,
    drive: Number(probe.drive),
    prefix: Number(probe.prefix),
    anchor: Number(probe.anchor),
    anchorName: probe.anchorName,
    initial: probe.initial,
    modified: Number(probe.modified),
  };
  if (text("b-token")) result.B = { ...result, ...account("b") };
  return result;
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
}
export interface EntryDependencies {
  checks?: ProbeChecks | undefined;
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
async function runEntry(dependencies: EntryDependencies) {
  const state = mkdtempSync(join(dependencies.paths.state, "qualification-"));
  const file = join(dependencies.paths.evidence, "summary.json");
  const result = await runQualification({
    context: context(),
    inspect: () => inspect(dependencies.runGit),
    api: dependencies.api,
    load: () => loadSetup(dependencies.paths.private),
    provider: await productionProvider(dependencies.network),
    checks: dependencies.checks,
    operator: new Operator(),
    journal: new Journal(join(state, "journal")),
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
  }
  if (!result.success) process.exitCode = 1;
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
