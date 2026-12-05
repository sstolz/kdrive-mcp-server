import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { expect, it } from "vitest";
const launcher = resolve("scripts/share-diagnostic-entry.sh");
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "share-launcher-"));
  const checkout = join(root, "checkout"),
    temporary = join(root, "runner");
  mkdirSync(checkout);
  mkdirSync(temporary);
  const docker = join(root, "docker-double");
  writeFileSync(
    docker,
    `#!/bin/sh
set -eu
test -z "\${ACCEPTANCE_A_TOKEN-}" && test -z "\${ACCEPTANCE_B_TOKEN-}" || exit 71
case "$*" in *synthetic-token*) exit 72 ;; esac
if test "$1" = rm; then exit 0; fi
test "$(cat "$RA_SECRET_DIR/a-token")" = synthetic-token-A || exit 73
test "$(cat "$RA_SECRET_DIR/b-token")" = synthetic-token-B || exit 74
test "$(stat -c %a "$RA_SECRET_DIR")" = 700 || exit 75
test "$(stat -c %a "$RA_SECRET_DIR/a-token")" = 600 || exit 76
printf '%s' '{"cleanup":{"result":"clean"}}' > "$RA_EVIDENCE_DIR/summary.json"
printf '%s\\n' 'safe-double-output'
`,
    { mode: 0o700 },
  );
  const env = {
    PATH: process.env.PATH,
    RUNNER_TEMP: temporary,
    GITHUB_RUN_ID: "123456789",
    GITHUB_RUN_ATTEMPT: "1",
    GITHUB_SHA: "a".repeat(40),
    ACCEPTANCE_A_TOKEN: "synthetic-token-A",
    ACCEPTANCE_B_TOKEN: "synthetic-token-B",
  };
  return { checkout, temporary, docker, env };
}
it("launches through private token files, strips token environment and removes temporary state", () => {
  const f = fixture();
  const result = spawnSync("/bin/sh", [launcher, f.docker], {
    cwd: f.checkout,
    env: f.env,
    encoding: "utf8",
  });
  expect(result.status).toBe(0);
  expect(result.stdout).toBe("safe-double-output\n");
  expect(result.stderr).toBe("");
  expect(result.stdout + result.stderr).not.toContain("synthetic-token");
  expect(readdirSync(f.temporary)).toEqual([]);
});
it("refuses missing B token before invoking Docker", () => {
  const f = fixture();
  const result = spawnSync("/bin/sh", [launcher, f.docker], {
    cwd: f.checkout,
    env: { ...f.env, ACCEPTANCE_B_TOKEN: "" },
    encoding: "utf8",
  });
  expect(result.status).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toBe("share-diagnostic: refused or incomplete\n");
  expect(readdirSync(f.temporary)).toEqual([]);
});
