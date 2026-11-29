// F-056 v1 / BR-452–BR-459: one bounded Release write, then read-only proof.
// Only Node built-ins; errors never disclose notes, credentials or responses.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import process from "node:process";

const REPOSITORY = "sstolz/kdrive-mcp-server";
const ROOT = `/repos/${REPOSITORY}`;
const TIMEOUT_MS = 30_000;
const RELEASE_LOOKUP_FAILED = "GitHub Release lookup failed";
const NUMBER = "(?:0|[1-9][0-9]*)";
const STABLE = new RegExp(
  `^${NUMBER}\\.${NUMBER}\\.${NUMBER}$(?![\\s\\S])`,
  "u",
);
const VERSION = new RegExp(
  `^${NUMBER}\\.${NUMBER}\\.${NUMBER}(?:-beta\\.${NUMBER})?$(?![\\s\\S])`,
  "u",
);

class Failure extends Error {
  readonly status: number;
  constructor(message: string, status = 1) {
    super(message);
    this.status = status;
  }
}
function fail(message: string, status = 1): never {
  throw new Failure(message, status);
}
function canonical(body: string): string {
  const lines = body.replaceAll("\r\n", "\n").split("\n");
  while (lines.length && /^[ \t]*$/u.test(lines[0] ?? "")) lines.shift();
  while (lines.length && /^[ \t]*$/u.test(lines.at(-1) ?? "")) lines.pop();
  return lines.length ? `${lines.join("\n")}\n` : "";
}
function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(date)) return false;
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return month >= 1 && month <= 12 && day >= 1 && day <= (days[month - 1] ?? 0);
}
interface Fence {
  character: string;
  length: number;
}
function openingFence(line: string): Fence | undefined {
  let start = 0;
  while (line[start] === " " && start < 4) start++;
  if (start > 3) return undefined;
  const character = line[start];
  if (character !== "`" && character !== "~") return undefined;
  let end = start;
  while (line[end] === character) end++;
  const length = end - start;
  if (length < 3) return undefined;
  if (character === "`" && line.slice(end).includes("`")) return undefined;
  // Match the original whole-line fence grammar, including its line terminators.
  if (!/^.*$/u.test(line.slice(end))) return undefined;
  return { character, length };
}
function closesFence(line: string, fence: Fence): boolean {
  const match = /^ {0,3}([`~]+)[ \t]*$/u.exec(line);
  const run = match?.[1] ?? "";
  return (
    run.length >= fence.length &&
    Array.from(run).every((c) => c === fence.character)
  );
}
function readChangelog(): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      readFileSync("CHANGELOG.md"),
    );
  } catch {
    return fail("CHANGELOG unreadable");
  }
}
/** File-wide fences and candidate counting take precedence over selection. */
class Changelog {
  fence: Fence | undefined;
  candidates = 0;
  malformed = false;
  selected = false;
  readonly body: string[] = [];
  readonly version: string;
  constructor(version: string) {
    this.version = version;
  }
  heading(line: string): boolean {
    if (line.startsWith("## ")) this.selected = false;
    if (!line.startsWith(`## [${this.version}]`)) return false;
    this.candidates++;
    const prefix = `## [${this.version}] - `;
    if (!line.startsWith(prefix) || !validDate(line.slice(prefix.length)))
      this.malformed = true;
    this.selected = this.candidates === 1;
    return true;
  }
  consume(line: string): void {
    if (this.fence) {
      if (this.selected) this.body.push(line);
      if (closesFence(line, this.fence)) this.fence = undefined;
      return;
    }
    if (this.heading(line)) return;
    const opened = openingFence(line);
    const reference = /^[ \t]{0,3}\[[^\]\r\n]+\]:[ \t]*\S.*$/u.test(line);
    if (this.selected && (opened || !reference)) this.body.push(line);
    this.fence = opened;
  }
  finish(): string {
    if (this.candidates > 1) fail("CHANGELOG version section duplicated");
    if (this.malformed || this.fence)
      fail("CHANGELOG version section malformed");
    if (!this.candidates) fail("CHANGELOG version section missing");
    const result = canonical(this.body.join("\n"));
    if (!result) fail("CHANGELOG version section empty");
    if (Array.from(result).length > 125_000)
      fail("CHANGELOG version section too large");
    return result;
  }
}
function notes(version: string): string {
  const changelog = new Changelog(version);
  for (const line of readChangelog().replaceAll("\r\n", "\n").split("\n"))
    changelog.consume(line);
  return changelog.finish();
}

function git(argv: string[]): string {
  // eslint-disable-next-line sonarjs/no-os-command-from-path -- Git is supplied by the repository's Docker toolchain, as for release.ts.
  const result = spawnSync("git", argv, {
    env: { PATH: process.env.PATH },
    encoding: "utf8",
    timeout: TIMEOUT_MS,
    stdio: ["ignore", "pipe", "pipe"],
  });
  return result.status === 0 ? result.stdout.trim() : "";
}
interface Answer {
  status: number;
  value: unknown;
}
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
interface Release {
  id: number;
  tag_name: string;
  name: string | null;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
}
function isRelease(value: unknown): value is Release {
  if (!isRecord(value)) return false;
  return (
    typeof value.id === "number" &&
    Number.isInteger(value.id) &&
    value.id > 0 &&
    typeof value.tag_name === "string" &&
    (value.name === null || typeof value.name === "string") &&
    (value.body === null || typeof value.body === "string") &&
    typeof value.draft === "boolean" &&
    typeof value.prerelease === "boolean"
  );
}
class Forge {
  readonly origin: string;
  readonly token: string;
  constructor(token: string) {
    this.origin =
      process.env.RELEASE_GITHUB_API_URL || "https://api.github.com";
    this.token = token;
  }
  async request(
    path: string,
    payload?: Record<string, unknown>,
  ): Promise<Answer> {
    try {
      const response = await fetch(`${this.origin}${ROOT}${path}`, {
        method: payload ? "POST" : "GET",
        headers: {
          "user-agent": "kdrive-mcp-server-release",
          accept: "application/vnd.github+json",
          authorization: `Bearer ${this.token}`,
          "x-github-api-version": "2022-11-28",
          ...(payload ? { "content-type": "application/json" } : {}),
        },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
        redirect: "manual",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      // Malformed JSON retains the status, notably an uncertain 201.
      let value: unknown;
      try {
        value = await response.json();
      } catch {
        value = undefined;
      }
      return { status: response.status, value };
    } catch {
      return { status: 0, value: undefined };
    }
  }
  async remoteTag(tag: string, sha: string): Promise<void> {
    let answer = await this.request(`/git/ref/tags/${tag}`);
    if (!isRecord(answer.value) || answer.value.ref !== `refs/tags/${tag}`)
      fail("remote release tag missing or on another commit");
    const seen = new Set<string>();
    let count = 0;
    while (answer.status === 200 && isRecord(answer.value)) {
      const object = answer.value.object;
      if (
        !isRecord(object) ||
        typeof object.sha !== "string" ||
        !/^[0-9a-f]{40}$(?![\s\S])/u.test(object.sha)
      )
        break;
      if (object.type === "commit") {
        if (object.sha === sha) return;
        break;
      }
      if (object.type !== "tag" || seen.has(object.sha) || count >= 8) break;
      seen.add(object.sha);
      count++;
      answer = await this.request(`/git/tags/${object.sha}`);
    }
    fail("remote release tag missing or on another commit");
  }
  async scanDrafts(tag: string): Promise<void> {
    for (let page = 1; page <= 10; page++) {
      const answer = await this.request(
        `/releases?per_page=100&page=${String(page)}`,
      );
      const entries = answer.value;
      if (
        answer.status !== 200 ||
        !Array.isArray(entries) ||
        entries.length > 100
      )
        fail(RELEASE_LOOKUP_FAILED);
      // Validate the whole page before interpreting it as lookup evidence.
      if (!entries.every(validListEntry)) fail(RELEASE_LOOKUP_FAILED);
      if (
        entries.some(
          (entry: unknown) =>
            isRecord(entry) && entry.draft === true && entry.tag_name === tag,
        )
      )
        fail("draft GitHub Release exists for tag");
      if (entries.length < 100) return;
    }
    fail("GitHub Release list bound exceeded");
  }
  async lookup(tag?: string): Promise<Release | undefined> {
    const answer = await this.request(
      tag ? `/releases/tags/${tag}` : "/releases/latest",
    );
    if (answer.status === 404) return undefined;
    if (
      answer.status !== 200 ||
      !isRelease(answer.value) ||
      (tag !== undefined && answer.value.draft)
    )
      fail(tag ? RELEASE_LOOKUP_FAILED : "GitHub Latest lookup failed");
    return answer.value;
  }
}
function validListEntry(value: unknown): boolean {
  return (
    isRecord(value) &&
    typeof value.id === "number" &&
    Number.isInteger(value.id) &&
    value.id > 0 &&
    typeof value.tag_name === "string" &&
    typeof value.draft === "boolean"
  );
}
function sameLatest(a: Release | undefined, b: Release | undefined): boolean {
  return a === undefined || b === undefined
    ? a === b
    : a.id === b.id && a.tag_name === b.tag_name;
}
function olderStable(tag: string, candidate: string): boolean {
  if (!tag.startsWith("v") || !STABLE.test(tag.slice(1))) return false;
  const before = tag.slice(1).split(".").map(BigInt);
  const after = candidate.split(".").map(BigInt);
  for (let n = 0; n < 3; n++) {
    const a = before[n] ?? 0n;
    const b = after[n] ?? 0n;
    if (a !== b) return a < b;
  }
  return false;
}
function compare(
  release: Release,
  version: string,
  body: string,
  before: Release | undefined,
  after: Release | undefined,
  normalCreate: boolean,
): void {
  const beta = !STABLE.test(version);
  if (
    release.tag_name !== `v${version}` ||
    release.name !== `v${version}` ||
    release.body === null ||
    canonical(release.body) !== body ||
    release.prerelease !== beta
  )
    fail(
      normalCreate
        ? "GitHub Release confirmation differs"
        : "existing GitHub Release differs",
    );
  if (
    beta
      ? after?.id === release.id || !sameLatest(before, after)
      : after?.id !== release.id
  )
    fail("GitHub Latest state differs");
}
interface Inputs {
  version: string;
  sha: string;
  dryRun: boolean;
}
function inputs(version: string): Inputs {
  const sha = process.env.RELEASE_SHA ?? "";
  if (!/^[0-9a-f]{40}$(?![\s\S])/u.test(sha))
    fail("sha is not a full commit id", 2);
  const dry = process.env.RELEASE_DRY_RUN;
  if (dry !== "true" && dry !== "false") fail("dry_run is not a boolean", 2);
  return { version, sha, dryRun: dry === "true" };
}
async function publish(input: Inputs): Promise<string> {
  const { version, sha, dryRun } = input;
  if (dryRun) return "skipped dry_run=true";
  const token = process.env.GITHUB_TOKEN;
  if (!token) fail("GITHUB_TOKEN is required");
  if (
    git(["rev-parse", "HEAD"]) !== sha ||
    (process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_SHA !== sha)
  )
    fail("checkout does not match release SHA");
  const tag = `v${version}`;
  if (
    git(["rev-parse", "--verify", "--quiet", `refs/tags/${tag}^{commit}`]) !==
    sha
  )
    fail("local release tag missing or on another commit");
  const body = notes(version);
  const forge = new Forge(token);
  await forge.remoteTag(tag, sha);
  await forge.scanDrafts(tag);
  const existing = await forge.lookup(tag);
  const baseline = await forge.lookup();
  if (existing) {
    const after = await forge.lookup();
    compare(existing, version, body, baseline, after, false);
    return "already matches";
  }
  const beta = !STABLE.test(version);
  if (!beta && baseline && !olderStable(baseline.tag_name, version))
    fail("GitHub Latest state differs");
  await forge.remoteTag(tag, sha);
  const answer = await forge.request("/releases", {
    tag_name: tag,
    name: tag,
    body,
    draft: false,
    prerelease: beta,
    make_latest: beta ? "false" : "true",
  });
  // Every POST attempt, including disconnect/malformed 201, is followed by
  // binding proof before any confirmation reads. No second POST exists.
  await forge.remoteTag(tag, sha);
  const normalCreate =
    answer.status === 201 && isRelease(answer.value) && !answer.value.draft;
  const confirmed = await forge.lookup(tag);
  if (!confirmed)
    fail(
      normalCreate
        ? "GitHub Release confirmation differs"
        : "GitHub Release creation unconfirmed",
    );
  const after = await forge.lookup();
  compare(confirmed, version, body, baseline, after, normalCreate);
  return normalCreate ? "created" : "already matches";
}
async function main(): Promise<void> {
  if (
    process.env.GITHUB_ACTIONS === "true" &&
    process.env.RELEASE_GITHUB_API_URL !== undefined
  )
    fail("endpoint override refused in CI", 2);
  const mode = process.argv[2];
  if (process.argv.length !== 3 || (mode !== "notes" && mode !== "publish"))
    fail("mode must be notes or publish", 2);
  const version = process.env.RELEASE_VERSION ?? "";
  if (!VERSION.test(version)) fail("unsupported release version", 2);
  if (mode === "notes") process.stdout.write(notes(version));
  else
    process.stdout.write(`release-github: ${await publish(inputs(version))}\n`);
}
try {
  await main();
} catch (error) {
  const known = error instanceof Failure;
  process.stderr.write(
    `release-github: FAIL ${known ? error.message : "internal error"}\n`,
  );
  process.exitCode = known ? error.status : 1;
}
