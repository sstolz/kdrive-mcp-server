import { protocolDecisions } from "./protocol-decisions.ts";
import { type Admission } from "../../scripts/real-acceptance/admission.ts";
import { Operator } from "../../scripts/real-acceptance/operator.ts";
import { Journal, type Setup } from "../../scripts/real-acceptance/probe.ts";
import type { RuntimeDeps } from "../../scripts/real-acceptance/runtime.ts";
import { providerDouble } from "./provider-double.ts";
export { githubDouble, type GithubFault } from "./github-double.ts";
export const sha = "a".repeat(40);
export function admitted(): Admission {
  return {
    repository: "sstolz/kdrive-mcp-server",
    event: "workflow_dispatch",
    ref: "refs/heads/main",
    sha,
    main: sha,
    head: sha,
    clean: true,
    mode: "qualification",
  };
}
export function policy(route: string): unknown {
  return route.endsWith("deployment-branch-policies")
    ? { total_count: 1, branch_policies: [{ name: "main", type: "branch" }] }
    : {
        name: "real-acceptance",
        deployment_branch_policy: {
          protected_branches: false,
          custom_branch_policies: true,
        },
        protection_rules: [],
      };
}
export interface Options {
  B?: boolean;
  unauthorized?: boolean;
  canary?: string;
  unsupported?: boolean;
  owner?: string | number | undefined;
  variant?:
    | "normal"
    | "no-identity"
    | "extra-drive"
    | "missing-drive"
    | "identity-mismatch"
    | "truncated"
    | "duplicate";
  fault?:
    "intent" | "dispatch" | "readback" | "cleanup" | "lost-create" | "residual";
}
export function composition(options: Options = {}) {
  const setup: Setup = {
    token: "private-canary",
    identity: { account: "8", user: "9" },
    drives: [101, 102],
    drive: 101,
    prefix: 10,
    anchor: 11,
    anchorName: "private-anchor",
    initial: "synthetic initial",
    modified: 1000,
  };
  if (options.B) setup.B = { ...setup, token: "private-B-canary" };
  let time = 0;
  const operator = new Operator({
    now: () => time,
    sleep: (ms) => {
      time += ms;
      return Promise.resolve();
    },
  });
  class DoubleJournal extends Journal {
    override record(entry: Parameters<Journal["record"]>[0]) {
      if (options.fault === "intent" && this.entries.length === 0)
        throw new Error("intent loss");
      super.record(entry);
    }
  }
  const journal = new DoubleJournal();
  const provider = providerDouble(setup, options);
  return {
    setup,
    provider,
    operator,
    journal,
    checks: protocolDecisions(options),
  };
}
export function runtimeDeps(
  components: ReturnType<typeof composition>,
): RuntimeDeps {
  return {
    context: { sha, run: "123", attempt: 1, date: "2026-12-01" },
    inspect: () => admitted(),
    api: (route) => Promise.resolve(policy(route)),
    load: () => components.setup,
    ...components,
    remove: () => undefined,
  };
}
