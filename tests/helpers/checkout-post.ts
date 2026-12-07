// Command-level surrogate of actions/checkout v7.0.1 cleanup -> removeAuth.
// Source: https://github.com/actions/checkout/blob/3d3c42e5aac5ba805825da76410c181273ba90b1/src/git-auth-helper.ts
// This models the ordered post commands, not the action runtime or its main step.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, rmSync, statSync } from "node:fs";
import { join } from "node:path";

// The pinned regexp-helper escapes every non-word ASCII character.
function escapeConfig(value: string): string {
  return value.replaceAll(/\W/gu, (character) => `\\${character}`);
}

export function checkoutPost(root: string, runner: string, marker: string) {
  const commands: string[][] = [];
  const markerAfter: boolean[] = [];
  const removed: string[] = [];
  let guard = "present";
  try {
    if (!statSync(join(root, ".git/config")).isFile()) guard = "skip";
  } catch (error) {
    guard =
      (error as NodeJS.ErrnoException).code === "ENOENT"
        ? "skip"
        : `warning:${(error as NodeJS.ErrnoException).code ?? "unknown"}`;
  }
  if (guard !== "present") return { guard, commands, markerAfter, removed };
  const home = join(runner, "post-home");
  mkdirSync(home, { recursive: true });
  const git = (args: string[], allowedFailure = false): string => {
    commands.push(args);
    const result = spawnSync("git", args, {
      cwd: root,
      encoding: "utf8",
      timeout: 5000,
      env: {
        PATH: process.env.PATH ?? "/usr/bin:/bin",
        HOME: home,
        RUNNER_TEMP: runner,
        GIT_CONFIG_NOSYSTEM: "1",
        GIT_TERMINAL_PROMPT: "0",
        GCM_INTERACTIVE: "Never",
      },
    });
    markerAfter.push(existsSync(marker));
    if (result.error || (result.status !== 0 && !allowedFailure))
      throw new Error("post command failed");
    return result.status === 0 ? result.stdout.trim() : "";
  };
  const configArgs = (file?: string) =>
    file ? ["config", "--file", file] : ["config", "--local"];
  const credentials = new Set<string>();
  const removeIncludes = (file?: string) => {
    const keys = git(
      [
        ...configArgs(file),
        "--name-only",
        "--get-regexp",
        "^includeIf\\.gitdir:",
      ],
      true,
    )
      .split("\n")
      .filter(Boolean);
    for (const key of keys) {
      const values = git([...configArgs(file), "--get-all", key], true).split(
        "\n",
      );
      for (const value of values) {
        if (/git-credentials-[0-9a-f-]+\.config$/iu.test(value)) {
          credentials.add(value);
          git([...configArgs(file), "--unset", key, escapeConfig(value)], true);
        }
      }
    }
  };
  try {
    git(["version"]);
    git(["config", "--global", "--add", "safe.directory", root], true);
    for (const key of [
      "core.sshCommand",
      "http.https://github.com/.extraheader",
    ]) {
      const pattern = escapeConfig(key);
      if (
        git(["config", "--local", "--name-only", "--get-regexp", pattern], true)
      ) {
        git(["config", "--local", "--unset-all", key], true);
      }
      git([
        "submodule",
        "foreach",
        "--recursive",
        `sh -c "git config --local --name-only --get-regexp '${pattern}' && git config --local --unset-all '${key}' || :"`,
      ]);
    }
    removeIncludes();
    const paths = git([
      "submodule",
      "foreach",
      "--recursive",
      "git config --local --show-origin --name-only --get-regexp remote.origin.url",
    ]);
    for (const line of paths.split("\n")) {
      const match = /^(file:)([^\t]+)\tremote\.origin\.url$/u.exec(line.trim());
      if (match?.[2]) removeIncludes(match[2]);
    }
    for (const path of credentials) {
      // Deliberately mirrors the pinned action's string-prefix check.
      if (path.startsWith(runner)) {
        rmSync(path, { recursive: true, force: true });
        removed.push(path);
      }
    }
  } catch {
    guard = "warning:command";
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
  return { guard, commands, markerAfter, removed };
}
