// F-056 v1: execute the real entry points against bounded offline doubles.
import { readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join, resolve } from "node:path";
import { afterAll, afterEach, expect, it } from "vitest";
import {
  cleanupTemporaries,
  executable,
  gitEnv,
  run,
  temporary,
  type Result,
} from "./helpers/release.js";

const SCRIPT = resolve("scripts/release-github.ts");
const SHA = "a".repeat(40);
const OTHER = "b".repeat(40);
const TOKEN = "SYNTHETIC-CONTENTS-WRITE-SENTINEL";
const BODY = "### Added\n\n- Synthetic release.\n";
const BASE = "/repos/sstolz/kdrive-mcp-server";
const servers: (() => Promise<void>)[] = [];
afterAll(cleanupTemporaries);
afterEach(async () => {
  for (const close of servers.splice(0)) await close();
});
interface Release {
  id: number;
  tag_name: string;
  name: string | null;
  body: string | null;
  draft: boolean;
  prerelease: boolean;
}
function object(version = "1.1.1", id = 7): Release {
  return {
    id,
    tag_name: `v${version}`,
    name: `v${version}`,
    body: BODY,
    draft: false,
    prerelease: version.includes("beta"),
  };
}
interface Forge {
  release: Release | undefined;
  latest: Release | undefined;
  pages: unknown[][];
  posts: Record<string, unknown>[];
  seen: string[];
  remote: string;
  tagObjects: Record<string, { type: string; sha: string }>;
  postStatus: number;
  commit: boolean;
  malformedPost: boolean;
  disconnect: boolean;
  staleLatest: boolean;
  moveAfterPost: boolean;
  moveBeforePost: boolean;
  malformed: string | undefined;
  failure: { path: string; status: number } | undefined;
  latestReads: number;
  changeLatest: boolean;
  replies: Record<
    string,
    { status: number; body?: unknown; afterPost?: boolean }
  >;
  confirmation: Partial<Release> | undefined;
  transportFailure: string | undefined;
}
function postReply(
  state: Forge,
  bytes: string,
  request: import("node:http").IncomingMessage,
) {
  const payload = JSON.parse(bytes) as Record<string, unknown>;
  state.posts.push(payload);
  if (state.commit) {
    state.release = { id: 7, ...payload } as unknown as Release;
    if (!payload.prerelease && !state.staleLatest) state.latest = state.release;
  }
  if (state.moveAfterPost) state.remote = OTHER;
  if (state.disconnect) {
    request.socket.destroy();
    return undefined;
  }
  return {
    status: state.postStatus,
    body: state.malformedPost ? {} : (state.release ?? object()),
  };
}
function remoteTagReply(state: Forge, path: string) {
  if (state.moveBeforePost && state.seen.some((s) => s.includes("/latest")))
    state.remote = OTHER;
  return {
    ref: `refs/tags/${path.split("/").at(-1)!}`,
    object: {
      type: state.tagObjects[state.remote] ? "tag" : "commit",
      sha: state.remote,
    },
  };
}
function getReply(state: Forge, path: string) {
  let status = 200;
  let body: unknown;
  if (path.includes("/git/ref/tags/")) {
    body = remoteTagReply(state, path);
  } else if (path.includes("/git/tags/")) {
    body = { object: state.tagObjects[path.split("/").at(-1)!] };
  } else if (path.includes("?per_page=")) {
    const page = Number(/page=(\d+)$/u.exec(path)?.[1]);
    body = state.pages[page - 1] ?? [];
  } else if (path.endsWith("/latest")) {
    state.latestReads++;
    body = state.latest;
    if (state.changeLatest && state.latestReads > 1) body = object("1.1.0", 8);
    if (!body) status = 404;
  } else {
    body = state.release;
    if (!body) status = 404;
  }
  return { status, body };
}
function replyOverrides(
  state: Forge,
  path: string,
  reply: { status: number; body: unknown },
) {
  if (
    state.posts.length &&
    state.confirmation &&
    path.includes("/releases/tags/")
  )
    reply.body = { ...state.release, ...state.confirmation };
  const override = state.replies[path];
  if (override?.status === -1) return undefined;
  if (override && (!override.afterPost || state.posts.length > 0)) {
    reply.status = override.status;
    reply.body = override.body;
  }
  if (state.malformed === path) reply.body = { synthetic: "invalid" };
  if (state.failure?.path === path) reply.status = state.failure.status;
  return reply;
}

async function forge() {
  const state: Forge = {
    release: undefined,
    latest: undefined,
    pages: [[]],
    posts: [],
    seen: [],
    remote: SHA,
    tagObjects: {},
    postStatus: 201,
    commit: true,
    malformedPost: false,
    disconnect: false,
    staleLatest: false,
    moveAfterPost: false,
    moveBeforePost: false,
    malformed: undefined,
    failure: undefined,
    latestReads: 0,
    changeLatest: false,
    replies: {},
    confirmation: undefined,
    transportFailure: undefined,
  };
  const server = createServer((request, response) => {
    const path = request.url ?? "";
    const method = request.method ?? "";
    state.seen.push(`${method} ${path}`);
    expect(request.headers.authorization).toBe(`Bearer ${TOKEN}`);
    let bytes = "";
    request.setEncoding("utf8");
    request.on("data", (chunk: string) => {
      bytes += chunk;
    });
    request.on("end", () => {
      const initial =
        method === "POST"
          ? postReply(state, bytes, request)
          : getReply(state, path);
      if (!initial) return;
      if (state.transportFailure === path) {
        request.socket.destroy();
        return;
      }
      const reply = replyOverrides(state, path, initial);
      if (!reply) return; // Harness timeout: retain socket until cleanup.
      const { status, body } = reply;
      response.writeHead(status, { "content-type": "application/json" });
      response.end(JSON.stringify(body ?? {}));
    });
  });
  await new Promise<void>((done) => {
    server.listen(0, "127.0.0.1", done);
  });
  servers.push(
    () =>
      new Promise<void>((done) => {
        server.closeAllConnections();
        server.close(() => {
          done();
        });
      }),
  );
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("double unavailable");
  return { state, url: `http://127.0.0.1:${address.port}` };
}
function checkout(
  version = "1.1.1",
  mainHead = SHA,
  head = SHA,
  localTag = SHA,
) {
  const root = temporary("release-github-");
  const log = join(root, "git.log");
  const envLog = join(root, "git-env.log");
  const bin = join(root, "bin");
  executable(
    join(bin, "git"),
    `#!/bin/sh
printf '%s\\n' "$*" >> '${log}'
env >> '${envLog}'
case "$*" in
  'rev-parse HEAD') printf '%s\\n' '${head}' ;;
  'rev-parse refs/heads/main') printf '%s\\n' '${mainHead}' ;;
  'rev-parse --verify --quiet refs/tags/v${version}^{commit}') printf '%s\\n' '${localTag}' ;;
  *) exit 1 ;;
esac
`,
  );
  writeFileSync(
    join(root, "CHANGELOG.md"),
    `## [${version}] - 2026-11-29\n\n${BODY}`,
  );
  return { root, bin, log, envLog, version };
}
function invoke(
  mode: string,
  repo: ReturnType<typeof checkout>,
  extra: Record<string, string> = {},
  args: string[] = [],
): Promise<Result> {
  return run(process.execPath, [SCRIPT, mode, ...args], {
    cwd: repo.root,
    env: {
      ...gitEnv(),
      PATH: `${repo.bin}:${process.env.PATH ?? "/usr/bin:/bin"}`,
      RELEASE_VERSION: repo.version,
      RELEASE_SHA: SHA,
      RELEASE_DRY_RUN: "false",
      GITHUB_TOKEN: TOKEN,
      ...extra,
    },
  });
}
function failure(result: Result, text: string, status = 1) {
  expect(result).toEqual({
    status,
    stdout: "",
    stderr: `release-github: FAIL ${text}\n`,
  });
  expect(result.stderr).not.toContain(TOKEN);
  expect(result.stderr).not.toContain(BODY);
}
const releaseGets = (state: Forge) =>
  state.seen.filter((s) => s.includes("/releases/") && !s.includes("?"));

it("TestBR452_v1_dependency_outcomes_and_dry_run", async () => {
  const repo = checkout();
  const result = await invoke(
    "publish",
    { ...repo, root: temporary("release-dry-empty-") },
    {
      RELEASE_DRY_RUN: "true",
      GITHUB_TOKEN: "",
      RELEASE_GITHUB_API_URL: "invalid-synthetic-endpoint",
    },
  );
  expect(result).toEqual({
    status: 0,
    stdout: "release-github: skipped dry_run=true\n",
    stderr: "",
  });
  expect(() => readFileSync(repo.log)).toThrow();
});

it("TestBR453_v1_exact_changelog_notes", async () => {
  for (const version of ["1.1.1", "1.2.0-beta.1"]) {
    const repo = checkout(version);
    const fixture = readFileSync(
      "tests/fixtures/release/github-release/notes.md",
      "utf8",
    ).replaceAll("VERSION", version);
    const expected = readFileSync(
      "tests/fixtures/release/github-release/notes.expected.md",
      "utf8",
    ).replaceAll("VERSION", version);
    for (const newline of ["\n", "\r\n"]) {
      writeFileSync(
        join(repo.root, "CHANGELOG.md"),
        fixture.replaceAll("\n", newline),
      );
      expect(await invoke("notes", repo)).toEqual({
        status: 0,
        stdout: expected,
        stderr: "",
      });
    }
    writeFileSync(
      join(repo.root, "CHANGELOG.md"),
      `## [${version}] - 2024-02-29\n${BODY.trimEnd()}`,
    );
    expect((await invoke("notes", repo)).stdout).toBe(BODY);
  }
});

it("TestBR453_v1_invalid_notes_fail_closed", async () => {
  failure(
    await run(process.execPath, [SCRIPT, "notes"], {
      cwd: temporary("release-invalid-version-no-changelog-"),
      env: { ...gitEnv(), RELEASE_VERSION: "01.1.1" },
    }),
    "unsupported release version",
    2,
  );
  const repo = checkout();
  const cases: [string | Buffer, string][] = [
    ["", "missing"],
    ["## [1.1.1]\nbody", "malformed"],
    ["## [1.1.1] - 2025-02-29\nbody", "malformed"],
    ["## [1.1.1] - 2026-11-29 \nbody", "malformed"],
    ["## [1.1.1] / 2026-11-29\nbody", "malformed"],
    ["## [1.1.1] - 2026-11-29 extra\nbody", "malformed"],
    ["## [1.1.1] - 2026-11-29\n[ref]: /synthetic\n \t", "empty"],
    ["## [1.1.1] - 2026-11-29\n```\nbody", "malformed"],
    [Buffer.from([0xff]), "unreadable"],
  ];
  for (const [bytes, reason] of cases) {
    writeFileSync(join(repo.root, "CHANGELOG.md"), bytes);
    const diagnostic =
      reason === "unreadable" ? reason : `version section ${reason}`;
    failure(await invoke("notes", repo), `CHANGELOG ${diagnostic}`);
  }
  const missing = checkout();
  failure(
    await run(process.execPath, [SCRIPT, "notes"], {
      cwd: temporary("release-no-changelog-"),
      env: { ...gitEnv(), RELEASE_VERSION: missing.version },
    }),
    "CHANGELOG unreadable",
  );
});

it("TestBR457_v1_notes_diagnostic_precedence", async () => {
  const repo = checkout();
  for (const [body, reason] of [
    ["## [1.1.1]\n## [Other]\n## [1.1.1] - 2026-11-29\n```", "duplicated"],
    ["```\nno target", "malformed"],
    ["## [1.1.1] - 2026-11-29\nbody\n## [Other]\n~~~", "malformed"],
  ]) {
    writeFileSync(join(repo.root, "CHANGELOG.md"), body!);
    failure(await invoke("notes", repo), `CHANGELOG version section ${reason}`);
  }
});

it("TestBR453_v1_notes_size_bound", async () => {
  const repo = checkout();
  for (const character of ["x", "\u{1f680}"]) {
    for (const count of [124999, 125000]) {
      writeFileSync(
        join(repo.root, "CHANGELOG.md"),
        `## [1.1.1] - 2026-11-29\n${character.repeat(count)}`,
      );
      const result = await invoke("notes", repo);
      if (count === 124999) {
        expect(result.status).toBe(0);
        expect(result.stdout).toBe(`${character.repeat(count)}\n`);
      } else failure(result, "CHANGELOG version section too large");
    }
  }
});

it("TestBR454_v1_stable_latest_and_beta_prerelease", async () => {
  for (const version of ["1.1.1", "1.2.0-beta.1"]) {
    for (const prior of [undefined, object("1.1.0", 4)]) {
      const repo = checkout(version);
      const { state, url } = await forge();
      state.latest = prior;
      const result = await invoke("publish", repo, {
        RELEASE_GITHUB_API_URL: url,
      });
      expect(result).toEqual({
        status: 0,
        stdout: "release-github: created\n",
        stderr: "",
      });
      expect(state.posts).toEqual([
        {
          tag_name: `v${version}`,
          name: `v${version}`,
          body: BODY,
          draft: false,
          prerelease: version.includes("beta"),
          make_latest: version.includes("beta") ? "false" : "true",
        },
      ]);
      expect(releaseGets(state)).toEqual([
        `GET ${BASE}/releases/tags/v${version}`,
        `GET ${BASE}/releases/latest`,
        `GET ${BASE}/releases/tags/v${version}`,
        `GET ${BASE}/releases/latest`,
      ]);
      expect(state.seen.filter((s) => !s.startsWith("GET "))).toEqual([
        `POST ${BASE}/releases`,
      ]);
    }
  }
});

it("TestBR454_v1_stable_create_latest_guard", async () => {
  for (const latest of [
    "1.1.1",
    "1.1.2",
    "1.2.0-beta.1",
    "unsupported",
    "01.0.0",
    "1.0.0+build",
  ]) {
    const repo = checkout();
    const { state, url } = await forge();
    state.latest = object(latest, 99);
    failure(
      await invoke("publish", repo, { RELEASE_GITHUB_API_URL: url }),
      "GitHub Latest state differs",
    );
    expect(state.posts).toEqual([]);
  }
});

function configureTagChain(state: Forge, variant: string) {
  const count = variant === "bound" ? 9 : variant === "nested" ? 8 : 1;
  for (let n = 0; n < count; n++) {
    state.tagObjects[String(n).repeat(40)] = {
      type: n === count - 1 ? "commit" : "tag",
      sha: n === count - 1 ? SHA : String(n + 1).repeat(40),
    };
  }
}

function configureTag(state: Forge, variant: string) {
  if (variant === "wrong") state.remote = OTHER;
  if (variant === "move") state.moveBeforePost = true;
  if (["annotated", "nested", "cycle", "bound", "tree"].includes(variant)) {
    state.remote = "0".repeat(40);
    configureTagChain(state, variant);
    if (variant === "cycle")
      state.tagObjects[state.remote] = { type: "tag", sha: state.remote };
    if (variant === "tree")
      state.tagObjects[state.remote] = { type: "tree", sha: SHA };
  }
  if (variant === "absent")
    state.replies[`${BASE}/git/ref/tags/v1.1.1`] = { status: 404 };
  if (variant === "wrong-ref")
    state.replies[`${BASE}/git/ref/tags/v1.1.1`] = {
      status: 200,
      body: { ref: "refs/tags/v1.1.0", object: { type: "tag", sha: SHA } },
    };
}

it("TestBR455_v1_existing_tag_and_sha_binding", async () => {
  const repo = checkout();
  failure(
    await invoke("publish", checkout("1.1.1", SHA, OTHER)),
    "checkout does not match release SHA",
  );
  failure(
    await invoke("publish", repo, {
      GITHUB_ACTIONS: "true",
      GITHUB_SHA: OTHER,
    }),
    "checkout does not match release SHA",
  );
  failure(
    await invoke("publish", checkout("1.1.1", SHA, SHA, OTHER)),
    "local release tag missing or on another commit",
  );
  for (const variant of [
    "lightweight",
    "annotated",
    "nested",
    "cycle",
    "bound",
    "wrong",
    "wrong-ref",
    "move",
    "tree",
    "absent",
  ]) {
    const { state, url } = await forge();
    configureTag(state, variant);
    const result = await invoke("publish", repo, {
      RELEASE_GITHUB_API_URL: url,
    });
    if (["lightweight", "annotated", "nested"].includes(variant))
      expect(result.status).toBe(0);
    else {
      failure(result, "remote release tag missing or on another commit");
      expect(state.posts).toEqual([]);
      if (variant === "wrong-ref")
        expect(state.seen).toEqual([`GET ${BASE}/git/ref/tags/v1.1.1`]);
    }
  }
  const gitEnvironment = readFileSync(repo.envLog, "utf8");
  expect(gitEnvironment).toContain("PATH=");
  expect(gitEnvironment).not.toContain(TOKEN);
  expect(gitEnvironment).not.toContain("GITHUB_TOKEN=");
});

it("TestBR455_v1_post_create_remote_tag_recheck", async () => {
  for (const outcome of ["normal", "malformed", "disconnect", "422"]) {
    const { state, url } = await forge();
    state.moveAfterPost = true;
    state.malformedPost = outcome === "malformed";
    state.disconnect = outcome === "disconnect";
    state.postStatus = outcome === "422" ? 422 : 201;
    failure(
      await invoke("publish", checkout(), { RELEASE_GITHUB_API_URL: url }),
      "remote release tag missing or on another commit",
    );
    expect(state.posts).toHaveLength(1);
    expect(state.seen.at(-1)).toContain("/git/ref/tags/");
    expect(releaseGets(state)).toHaveLength(2);
  }
});

it("TestBR456_v1_existing_release_matches", async () => {
  for (const version of ["1.1.1", "1.2.0-beta.1"]) {
    for (const latest of [undefined, object("1.1.0", 4)]) {
      const { state, url } = await forge();
      state.release = object(version);
      state.release.body = `\r\n \t\r\n${BODY.replaceAll("\n", "\r\n")}\r\n`;
      state.latest = version.includes("beta") ? latest : state.release;
      expect(
        await invoke("publish", checkout(version), {
          RELEASE_GITHUB_API_URL: url,
        }),
      ).toEqual({
        status: 0,
        stdout: "release-github: already matches\n",
        stderr: "",
      });
      expect(state.posts).toEqual([]);
      expect(releaseGets(state)).toEqual([
        `GET ${BASE}/releases/tags/v${version}`,
        `GET ${BASE}/releases/latest`,
        `GET ${BASE}/releases/latest`,
      ]);
    }
  }
});

it("TestBR456_v1_existing_release_conflicts", async () => {
  for (const delta of [
    { tag_name: "v1.0.0" },
    { name: null },
    { name: "different" },
    { body: null },
    { body: BODY.replace("- ", "-  ") },
    { prerelease: true },
  ]) {
    const { state, url } = await forge();
    state.release = { ...object(), ...delta };
    failure(
      await invoke("publish", checkout(), { RELEASE_GITHUB_API_URL: url }),
      "existing GitHub Release differs",
    );
    expect(state.posts).toEqual([]);
  }
  for (const version of ["1.1.1", "1.2.0-beta.1"]) {
    const { state, url } = await forge();
    state.release = object(version);
    state.latest = version.includes("beta") ? state.release : undefined;
    failure(
      await invoke("publish", checkout(version), {
        RELEASE_GITHUB_API_URL: url,
      }),
      "GitHub Latest state differs",
    );
  }
  const { state, url } = await forge();
  state.release = object("1.2.0-beta.1");
  state.latest = object("1.0.0", 2);
  state.changeLatest = true;
  failure(
    await invoke("publish", checkout("1.2.0-beta.1"), {
      RELEASE_GITHUB_API_URL: url,
    }),
    "GitHub Latest state differs",
  );
});

it("TestBR456_v1_draft_release_scan_and_bound", async () => {
  const full = Array.from({ length: 100 }, (_, n) => ({
    id: n + 1,
    tag_name: "v0.0.1",
    draft: true,
  }));
  for (const page of [1, 2, 10, 11]) {
    const { state, url } = await forge();
    state.pages = Array.from({ length: 10 }, () => [...full]);
    if (page <= 10)
      state.pages[page - 1]![99] = { id: 101, tag_name: "v1.1.1", draft: true };
    state.release = object();
    failure(
      await invoke("publish", checkout(), { RELEASE_GITHUB_API_URL: url }),
      page <= 10
        ? "draft GitHub Release exists for tag"
        : "GitHub Release list bound exceeded",
    );
    expect(state.posts).toEqual([]);
    expect(state.seen.filter((s) => s.includes("?per_page="))).toHaveLength(
      Math.min(page, 10),
    );
  }
  const { state, url } = await forge();
  state.pages = [[{ id: 1, tag_name: "v0.0.1", draft: true }]];
  state.latest = { ...object("1.0.0", 2), name: null };
  expect(
    (await invoke("publish", checkout(), { RELEASE_GITHUB_API_URL: url }))
      .status,
  ).toBe(0);
});

it.each(
  ["disconnect", "malformed", "302", "422", "403", "500", "normal"].flatMap(
    (outcome) => [false, true].map((committed) => ({ outcome, committed })),
  ),
)(
  "TestBR456_v1_uncertain_create_read_only_reconciliation",
  async ({ outcome, committed }) => {
    const { state, url } = await forge();
    state.disconnect = outcome === "disconnect";
    state.malformedPost = outcome === "malformed";
    state.postStatus = /^\d+$/u.test(outcome) ? Number(outcome) : 201;
    state.commit = committed;
    const result = await invoke("publish", checkout(), {
      RELEASE_GITHUB_API_URL: url,
    });
    if (committed)
      expect(result.stdout).toBe(
        `release-github: ${outcome === "normal" ? "created" : "already matches"}\n`,
      );
    else
      failure(
        result,
        outcome === "normal"
          ? "GitHub Release confirmation differs"
          : "GitHub Release creation unconfirmed",
      );
    expect(state.posts).toHaveLength(1);
    expect(releaseGets(state)).toHaveLength(committed ? 4 : 3);
    expect(releaseGets(state)).toEqual([
      `GET ${BASE}/releases/tags/v1.1.1`,
      `GET ${BASE}/releases/latest`,
      `GET ${BASE}/releases/tags/v1.1.1`,
      ...(committed ? [`GET ${BASE}/releases/latest`] : []),
    ]);
  },
);

it("TestBR456_v1_uncertain_create_read_only_reconciliation_conflicts", async () => {
  for (const malformedPost of [false, true]) {
    const { state, url } = await forge();
    state.malformedPost = malformedPost;
    state.confirmation = { body: "SYNTHETIC-CONFLICT\n" };
    failure(
      await invoke("publish", checkout(), { RELEASE_GITHUB_API_URL: url }),
      malformedPost
        ? "existing GitHub Release differs"
        : "GitHub Release confirmation differs",
    );
    expect(state.posts).toHaveLength(1);
  }
  const { state, url } = await forge();
  state.confirmation = { name: null };
  // A failed post-attempt Latest read takes precedence over differing content.
  state.replies[`${BASE}/releases/latest`] = { status: 500, afterPost: true };
  failure(
    await invoke("publish", checkout(), { RELEASE_GITHUB_API_URL: url }),
    "GitHub Latest lookup failed",
  );
  expect(state.posts).toHaveLength(1);
});

it("TestBR456_v1_delayed_latest_safe_rerun", async () => {
  const { state, url } = await forge();
  const repo = checkout();
  state.staleLatest = true;
  failure(
    await invoke("publish", repo, { RELEASE_GITHUB_API_URL: url }),
    "GitHub Latest state differs",
  );
  state.latest = state.release;
  expect(
    (await invoke("publish", repo, { RELEASE_GITHUB_API_URL: url })).stdout,
  ).toBe("release-github: already matches\n");
  expect(state.posts).toHaveLength(1);
});

it("TestBR457_v1_exact_diagnostics_inputs", async () => {
  for (const [extra, reason] of [
    [{ RELEASE_VERSION: "01.1.1" }, "unsupported release version"],
    [{ RELEASE_VERSION: "1.1.1\n" }, "unsupported release version"],
    [{ RELEASE_VERSION: "1.1.1-rc.1" }, "unsupported release version"],
    [{ RELEASE_VERSION: "1.1.1+build" }, "unsupported release version"],
    [{ RELEASE_SHA: `${SHA}\n` }, "sha is not a full commit id"],
    [{ RELEASE_SHA: "invalid" }, "sha is not a full commit id"],
    [{ RELEASE_DRY_RUN: "yes" }, "dry_run is not a boolean"],
  ] as [Record<string, string>, string][]) {
    failure(await invoke("publish", checkout(), extra), reason, 2);
  }
});

it("TestBR457_v1_exact_diagnostics_mode", async () => {
  failure(
    await invoke("unknown", checkout()),
    "mode must be notes or publish",
    2,
  );
  failure(
    await invoke("notes", checkout(), {}, ["extra"]),
    "mode must be notes or publish",
    2,
  );
  failure(
    await invoke("publish", checkout(), { GITHUB_TOKEN: "" }),
    "GITHUB_TOKEN is required",
  );
});

it("TestBR457_v1_exact_diagnostics_malformed_release", async () => {
  for (const invalid of [
    { id: 0 },
    { tag_name: null },
    { name: 1 },
    { body: 1 },
    { draft: true },
    { prerelease: null },
  ]) {
    const { state, url } = await forge();
    state.replies[`${BASE}/releases/tags/v1.1.1`] = {
      status: 200,
      body: { ...object(), ...invalid },
    };
    failure(
      await invoke("publish", checkout(), { RELEASE_GITHUB_API_URL: url }),
      "GitHub Release lookup failed",
    );
    expect(state.posts).toEqual([]);
  }
});

it("TestBR457_v1_exact_diagnostics_list_entries", async () => {
  for (const list of [
    [{ id: 0, tag_name: "v0.0.1", draft: false }],
    [{ id: 1, tag_name: "v0.0.1" }],
    Array.from({ length: 101 }, () => ({
      id: 1,
      tag_name: "v0.0.1",
      draft: false,
    })),
  ]) {
    const { state, url } = await forge();
    state.pages = [list];
    failure(
      await invoke("publish", checkout(), { RELEASE_GITHUB_API_URL: url }),
      "GitHub Release lookup failed",
    );
  }
});

it("TestBR457_v1_exact_diagnostics_fixed_failure", async () => {
  const repo = checkout();
  const preload = join(repo.root, "fixed-failure.mjs");
  writeFileSync(
    preload,
    'process.stdout.write = () => { throw new Error("SYNTHETIC-PRIVATE-EXCEPTION"); };\n',
  );
  failure(
    await invoke("notes", repo, { NODE_OPTIONS: `--import=file://${preload}` }),
    "internal error",
  );
  // A short harness clock on the POST only covers transport timeout without
  // adding a product seam; GETs keep the product timeout so slow runners
  // (coverage) do not time out the tag recheck.
  writeFileSync(
    preload,
    'const fetch0 = globalThis.fetch; globalThis.fetch = (url, init = {}) => fetch0(url, init.method === "POST" ? { ...init, signal: AbortSignal.timeout(50) } : init);\n',
  );
  for (const committed of [false, true]) {
    const { state, url } = await forge();
    state.commit = committed;
    state.replies[`${BASE}/releases`] = { status: -1 };
    const result = await invoke("publish", repo, {
      RELEASE_GITHUB_API_URL: url,
      NODE_OPTIONS: `--import=file://${preload}`,
    });
    if (committed)
      expect(result.stdout).toBe("release-github: already matches\n");
    else failure(result, "GitHub Release creation unconfirmed");
    expect(state.posts).toHaveLength(1);
  }
});

it("TestBR457_v1_exact_diagnostics_request_paths", async () => {
  for (const path of [
    `${BASE}/releases?per_page=100&page=1`,
    `${BASE}/releases/tags/v1.1.1`,
    `${BASE}/releases/latest`,
  ]) {
    const { state, url } = await forge();
    state.transportFailure = path;
    failure(
      await invoke("publish", checkout(), { RELEASE_GITHUB_API_URL: url }),
      path.endsWith("latest")
        ? "GitHub Latest lookup failed"
        : "GitHub Release lookup failed",
    );
    expect(state.posts).toEqual([]);
  }
});

it.each(
  [
    `${BASE}/releases?per_page=100&page=1`,
    `${BASE}/releases/tags/v1.1.1`,
    `${BASE}/releases/latest`,
  ].flatMap((path) =>
    [200, 302, 401, 403, 500].map((status) => ({ path, status })),
  ),
)("TestBR457_v1_exact_diagnostics", async ({ path, status }) => {
  const { state, url } = await forge();
  state.failure = { path, status };
  if (status === 200) state.malformed = path;
  failure(
    await invoke("publish", checkout(), { RELEASE_GITHUB_API_URL: url }),
    path.endsWith("latest")
      ? "GitHub Latest lookup failed"
      : "GitHub Release lookup failed",
  );
  expect(state.posts).toEqual([]);
});

it("TestBR459_v1_endpoint_and_token_isolation", async () => {
  for (const mode of ["notes", "publish", "invalid"]) {
    failure(
      await invoke(mode, checkout(), {
        GITHUB_ACTIONS: "true",
        RELEASE_GITHUB_API_URL: "",
        RELEASE_VERSION: "invalid",
        RELEASE_DRY_RUN: "true",
      }),
      "endpoint override refused in CI",
      2,
    );
  }
  const source = readFileSync(SCRIPT, "utf8");
  expect(source).not.toMatch(
    /NODE_OPTIONS|SYNTHETIC_|RELEASE_NPM_REGISTRY_URL|RELEASE_GHCR_URL/u,
  );
});

it("TestBR458_v1_recovery_guide_content", () => {
  const source = readFileSync("docs/publishing.md", "utf8");
  expect(source).toMatch(/^5\. If a Release/gmu);
  const guide = source.replace(/\s+/gu, " ");
  for (const phrase of [
    "release-github recovery blocked: publication evidence incomplete",
    "release-github recovery blocked: owner go required",
    "RELEASE_READ_TOKEN",
    "RELEASE_CONTENTS_WRITE_TOKEN",
    "Contents write only",
    "short expiry",
    "revocation",
    "original",
    "read-back",
    "Latest",
    "If either registry publication is missing or uncertain, create no Release",
    "If both publish jobs succeeded but read-back failed, keep the Release absent",
    "reruns only that failed job in the original run when available",
    "If that retry is unavailable",
    "accepted despite a failed publish command",
    "original exact-pair go/dry-run/approval evidence",
    "original verified tarball hash and stable image digest",
    "unchanged original tag",
    "Obtain an explicit owner go for this Release-only operation",
    "No Release write follows failed verification",
    "If a Release already exists with different notes/flags, stop without a change",
    "add no historical-read-back bypass",
    "zero POSTs",
    "unset RELEASE_GITHUB_API_URL RELEASE_NPM_REGISTRY_URL RELEASE_GHCR_URL",
    "The owner checks that no project `.env` file defines `RELEASE_GITHUB_API_URL`, `RELEASE_NPM_REGISTRY_URL` or `RELEASE_GHCR_URL`, because `unset` only clears the shell.",
  ])
    expect(guide).toContain(phrase);
});

function configureLifecycle(state: Forge, version: string, scenario: string) {
  const previous = { ...object("1.1.0", 3), name: null };
  state.latest = previous;
  if (scenario.startsWith("existing")) {
    state.release = object(version);
    if (!version.includes("beta")) state.latest = state.release;
    if (scenario === "existing conflict") state.release.body = "different\n";
  }
  state.disconnect = scenario === "uncertain create";
  if (scenario === "failed final create") {
    state.postStatus = 500;
    state.commit = false;
  }
}

async function expectLifecycleOutcome(
  scenario: string,
  result: Result,
  trace: string[],
  state: Forge,
  block: string,
  repo: ReturnType<typeof checkout>,
  env: Record<string, string>,
) {
  if (
    [
      "read-back failed",
      "missing artifact evidence",
      "changed defaults",
    ].includes(scenario)
  ) {
    expect(result.status).not.toBe(0);
    expect(trace).not.toContain("publish");
    expect(state.posts).toEqual([]);
  } else if (scenario === "existing conflict") {
    expect(result.status).not.toBe(0);
    expect(state.posts).toEqual([]);
  } else if (scenario === "failed final create") {
    expect(result.status).not.toBe(0);
    expect(state.posts).toHaveLength(1);
    state.postStatus = 201;
    state.commit = true;
    const rerun = await run("/bin/sh", ["-c", block], { cwd: repo.root, env });
    expect(rerun.status, rerun.stdout + rerun.stderr).toBe(0);
    expect(state.posts).toHaveLength(2); // One per invocation; first proved absent.
  } else {
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(trace.indexOf("verify")).toBeLessThan(trace.indexOf("publish"));
    expect(trace.lastIndexOf("read-back request")).toBeLessThan(
      trace.indexOf("publish"),
    );
    if (scenario === "uncertain create") {
      state.disconnect = false;
      const rerun = await run("/bin/sh", ["-c", block], {
        cwd: repo.root,
        env,
      });
      expect(rerun.status, rerun.stdout + rerun.stderr).toBe(0);
    }
    if (scenario === "retry unavailable") {
      expect(state.posts).toHaveLength(2);
      expect(state.release?.tag_name).toBe(`v${repo.version}`);
    } else expect(state.posts.length).toBeLessThanOrEqual(1);
  }
}

// The registry publishers' argv, approvals, digest and default-restoration
// controls remain in release.test.ts. This rehearsal continues their durable
// publication evidence through the new final job and the exact recovery block.
it.each(
  ["1.1.1", "1.2.0-beta.1"].flatMap((version) =>
    [
      "success",
      "read-back failed",
      "npm accepted despite failure",
      "uncertain create",
      "failed final create",
      "main advanced",
      "retry unavailable",
      "missing artifact evidence",
      "changed defaults",
      "existing match",
      "existing conflict",
    ].map((scenario) => ({ version, scenario })),
  ),
)(
  "TestBR458_v1_release_lifecycle_rehearsal",
  async ({ version, scenario }) => {
    const guide = readFileSync("docs/publishing.md", "utf8");
    const block = [...guide.matchAll(/^```sh\n([\s\S]*?)^```/gmu)]
      .map((m) => m[1]!)
      .find((b) => b.includes('GITHUB_TOKEN="$RELEASE_READ_TOKEN"'))!;
    expect(block).toBeDefined();
    const repo = checkout(version, scenario === "main advanced" ? OTHER : SHA);
    const { state, url } = await forge();
    const journal = join(repo.root, "journal");
    const transport = join(repo.root, "transport.mjs");
    const npmDocument = join(repo.root, "npm-document.json");
    configureLifecycle(state, version, scenario);
    const tarball = Buffer.from("SYNTHETIC-VERIFIED-TARBALL");
    const index = JSON.stringify({
      mediaType: "application/vnd.oci.image.index.v1+json",
      manifests: [
        { platform: { os: "linux", architecture: "amd64" } },
        { platform: { os: "linux", architecture: "arm64" } },
      ],
    });
    const priorIndex = `${index}\n`;
    const placeholder = "0.0.0-placeholder.0";
    const doc = {
      "dist-tags": {
        latest: version.includes("beta") ? "1.1.0" : version,
        beta: version,
      },
      versions: {
        [placeholder]: {
          version: placeholder,
          deprecated: "Synthetic placeholder",
        },
        "1.1.0": { version: "1.1.0" },
        [version]: {
          version,
          dist: {
            tarball: "https://registry.npmjs.org/synthetic.tgz",
            attestations: { provenance: {} },
          },
        },
      },
      time: {
        [placeholder]: "2026-01-01",
        "1.1.0": "2026-11-28",
        [version]: "2026-11-29",
      },
    };
    if (scenario === "changed defaults") doc["dist-tags"].latest = "9.0.0";
    if (scenario === "npm accepted despite failure") {
      // The bounded publisher commits registry state before reporting failure.
      const npm = await run(
        process.execPath,
        [
          "-e",
          'require("node:fs").writeFileSync(process.argv[1], process.argv[2]); process.exit(1);',
          npmDocument,
          JSON.stringify(doc),
        ],
        { cwd: repo.root, env: gitEnv() },
      );
      expect(npm.status).toBe(1);
      expect(
        (
          JSON.parse(readFileSync(npmDocument, "utf8")) as {
            versions: Record<string, unknown>;
          }
        ).versions[version],
      ).toEqual(doc.versions[version]);
    } else writeFileSync(npmDocument, JSON.stringify(doc));
    // Harness-only default-origin routing: no product variable or Make forwarding.
    writeFileSync(
      transport,
      `
import { appendFileSync, readFileSync } from "node:fs";
import timers from "node:timers/promises";
import { syncBuiltinESMExports } from "node:module";
timers.setTimeout = async () => {};
syncBuiltinESMExports();
const realFetch = globalThis.fetch;
const doc = JSON.parse(readFileSync(${JSON.stringify(npmDocument)}, "utf8"));
globalThis.fetch = async (input, options = {}) => {
  const value = String(input);
  const token = options.headers?.authorization;
  if (value.startsWith("https://api.github.com")) {
    if (token !== "Bearer ${TOKEN}") throw new Error("wrong synthetic credential");
    appendFileSync(${JSON.stringify(journal)}, "release request\\n");
    return realFetch(value.replace("https://api.github.com", ${JSON.stringify(url)}), options);
  }
  if (token === "Bearer ${TOKEN}") throw new Error("write credential reached registry");
  appendFileSync(${JSON.stringify(journal)}, "read-back request\\n");
  if (${JSON.stringify(scenario)} === "read-back failed") return new Response("{}", { status: 500 });
  if (value === "https://registry.npmjs.org/synthetic.tgz") return new Response(Buffer.from(${JSON.stringify(tarball.toString("base64"))}, "base64"));
  if (value.startsWith("https://registry.npmjs.org")) return Response.json(doc);
  if (value.includes("/token?")) return Response.json({ token: "SYNTHETIC-PULL" });
  if (value.startsWith("https://ghcr.io")) {
    const prior = value.endsWith("/1.1.0") || (${version.includes("beta")} && value.endsWith("/latest"));
    return new Response(prior ? ${JSON.stringify(priorIndex)} : ${JSON.stringify(index)}, { headers: { "content-type": "application/vnd.oci.image.index.v1+json" } });
  }
  throw new Error("unexpected synthetic endpoint");
};
`,
    );
    // Fake Compose honors the real -e list. NODE_OPTIONS is injected solely
    // inside this harness, and default overrides must already be unset.
    const preloadOption = `--import=file://${transport}`;
    // The copied package.json declares ESM; this require-based shim needs CJS.
    const docker = join(repo.bin, "docker.cjs");
    executable(
      docker,
      `#!/usr/bin/env node
const fs = require("node:fs");
const { spawnSync } = require("node:child_process");
const args = process.argv.slice(2);
for (const key of ["RELEASE_GITHUB_API_URL", "RELEASE_NPM_REGISTRY_URL", "RELEASE_GHCR_URL"])
  if (process.env[key] !== undefined) process.exit(91);
const position = args.indexOf("dev");
if (args[0] !== "compose" || args[1] !== "run" || position < 0) process.exit(92);
const env = { PATH: process.env.PATH, NODE_OPTIONS: ${JSON.stringify(preloadOption)} };
for (let n = 2; n < position; n++) if (args[n] === "-e") {
  const key = args[++n];
  if (process.env[key] !== undefined) env[key] = process.env[key];
}
const command = args.slice(position + 1);
const mode = command.at(-1);
if (mode === "verify" && env.GITHUB_TOKEN !== "SYNTHETIC-READ-SENTINEL") process.exit(93);
if (mode === "publish" && env.GITHUB_TOKEN !== ${JSON.stringify(TOKEN)}) process.exit(94);
if (command[1]?.startsWith("scripts/")) command[1] = ${JSON.stringify(resolve("."))} + "/" + command[1];
fs.appendFileSync(${JSON.stringify(journal)}, mode + "\\n");
const result = spawnSync(command[0], command.slice(1), { env, stdio: "inherit" });
process.exit(result.status ?? 1);
`,
    );
    for (const file of [
      "Makefile",
      "compose.yaml",
      "Dockerfile.dev",
      "package.json",
    ])
      writeFileSync(join(repo.root, file), readFileSync(file));
    const { createHash } = await import("node:crypto");
    const hash = (bytes: string | Buffer) =>
      createHash("sha256").update(bytes).digest("hex");
    const env = {
      ...gitEnv(),
      PATH: `${repo.bin}:${process.env.PATH ?? "/usr/bin:/bin"}`,
      DOCKER: docker,
      RELEASE_VERSION: version,
      RELEASE_SHA: SHA,
      RELEASE_DRY_RUN: "false",
      RELEASE_TARBALL_SHA256:
        scenario === "missing artifact evidence" ? "" : hash(tarball),
      RELEASE_IMAGE_DIGEST: `sha256:${hash(index)}`,
      RELEASE_READ_TOKEN: "SYNTHETIC-READ-SENTINEL",
      RELEASE_CONTENTS_WRITE_TOKEN: TOKEN,
      RELEASE_GITHUB_API_URL: "SYNTHETIC-STALE-GITHUB",
      RELEASE_NPM_REGISTRY_URL: "SYNTHETIC-STALE-NPM",
      RELEASE_GHCR_URL: "SYNTHETIC-STALE-GHCR",
    };
    if (scenario === "main advanced") {
      const main = await run(
        join(repo.bin, "git"),
        ["rev-parse", "refs/heads/main"],
        { cwd: repo.root, env },
      );
      expect(main.status).toBe(0);
      expect(main.stdout.trim()).toBe(OTHER);
      expect(env.RELEASE_SHA).toBe(SHA);
      expect(env.RELEASE_SHA).not.toBe(main.stdout.trim());
    }
    if (scenario === "retry unavailable") {
      state.postStatus = 500;
      state.commit = false;
      failure(
        await invoke("publish", repo, { RELEASE_GITHUB_API_URL: url }),
        "GitHub Release creation unconfirmed",
      );
      expect(state.posts).toHaveLength(1);
      expect(state.release).toBeUndefined();
      state.postStatus = 201;
      state.commit = true;
      // No job rerun: proceed directly to the guide's Release-only recovery.
    }
    // Publication outcomes are already established, so the guide block must
    // never schedule setup, pack, npm, image or absence preflight.
    const result = await run("/bin/sh", ["-c", block], { cwd: repo.root, env });
    const trace = readFileSync(journal, "utf8").split("\n").filter(Boolean);
    await expectLifecycleOutcome(
      scenario,
      result,
      trace,
      state,
      block,
      repo,
      env,
    );
    if (scenario === "main advanced") {
      expect(state.release?.tag_name).toBe(`v${version}`);
      expect(state.remote).toBe(SHA);
      expect(state.posts).toHaveLength(1);
      const calls = readFileSync(repo.log, "utf8").split("\n");
      expect(calls).toContain("rev-parse HEAD");
      expect(calls).toContain(
        `rev-parse --verify --quiet refs/tags/v${version}^{commit}`,
      );
    }
    expect(trace.filter((line) => !line.endsWith(" request"))).toEqual(
      trace.includes("publish") ? ["verify", "publish"] : ["verify"],
    );
    for (const secret of [TOKEN, "SYNTHETIC-READ-SENTINEL"])
      expect(result.stdout + result.stderr + trace.join("\n")).not.toContain(
        secret,
      );
  },
  120_000,
);
