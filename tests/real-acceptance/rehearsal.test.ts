import { chmodSync, mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { expect, it } from "vitest";
it("TestBR470_whole_qualification_procedure_rehearsal", () => {
  const dir = mkdtempSync(join(tmpdir(), "qualification-double-"));
  const docker = join(dir, "docker");
  writeFileSync(
    docker,
    `#!/bin/sh\nexec node '${resolve("tests/real-acceptance/driver.ts")}' "$@"\n`,
  );
  chmodSync(docker, 0o700);
  for (const scenario of [
    "success",
    "refusal",
    "failure",
    "uncertain",
    "cleanup",
    "cancel",
    "restart",
  ]) {
    const fakeGit = join(dir, "git");
    writeFileSync(
      fakeGit,
      `#!/bin/sh\ncase "$*" in *ls-remote*) printf '%s\\n' '${"a".repeat(40)} refs/heads/main';; *rev-parse*) printf '%s\\n' '${"a".repeat(40)}';; *status*) ${scenario === "refusal" ? "printf ' M changed\\n'" : ":"};; *) exit 1;; esac\n`,
    );
    chmodSync(fakeGit, 0o700);
    const env = {
      ...process.env,
      PATH: `${dir}:${process.env.PATH ?? ""}`,
      MODE: "qualification",
      GITHUB_REPOSITORY: "sstolz/kdrive-mcp-server",
      GITHUB_EVENT_NAME: "workflow_dispatch",
      GITHUB_REF: "refs/heads/main",
      REHEARSAL_SCENARIO: scenario,
      REHEARSAL_DIR: dir,
      RUNNER_TEMP: dir,
      GITHUB_RUN_ID: "123",
      GITHUB_RUN_ATTEMPT: "1",
      GITHUB_SHA: "a".repeat(40),
      ACCEPTANCE_A_TOKEN: "private-canary",
      ACCEPTANCE_A_IDENTITY: JSON.stringify({ account: "8", user: "9" }),
      ACCEPTANCE_A_DRIVES: "[101,102]",
      ACCEPTANCE_PROBE: JSON.stringify({
        drive: 101,
        prefix: 10,
        anchor: 11,
        anchorName: "private-anchor",
        initial: "synthetic initial",
        modified: 1000,
      }),
    };
    const runtime = spawnSync(
      "make",
      ["real-acceptance", "MODE=qualification", `DOCKER=${docker}`],
      { env, encoding: "utf8" },
    );
    expect(runtime.status, runtime.stderr).toBe(scenario === "success" ? 0 : 2);
    const publisher = spawnSync(
      "make",
      ["real-acceptance-evidence", `DOCKER=${docker}`],
      { env, encoding: "utf8" },
    );
    expect(publisher.status, publisher.stderr).toBe(0);
    const result = readFileSync(join(dir, "published"), "utf8");
    expect(result).toContain("87-qualification-123.1-real-acceptance-workflow");
    expect(result).not.toContain("private-canary");
  }
}, 30_000);
