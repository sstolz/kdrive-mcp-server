export const REPOSITORY = "sstolz/kdrive-mcp-server";
export const WORKFLOW = ".github/workflows/real-acceptance.yml";
export type Api = (
  path: string,
  method?: "POST",
  body?: unknown,
) => Promise<unknown>;
export interface Admission {
  repository: string;
  event: string;
  ref: string;
  sha: string;
  main: string;
  head: string;
  clean: boolean;
  mode: string;
}
export function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("invalid object");
  return value as Record<string, unknown>;
}
export function array(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error("invalid array");
  return value;
}
export async function admission(
  input: Admission,
  api: Api,
  outcome: (status: "qualified" | "refused") => void,
) {
  try {
    if (
      input.repository !== REPOSITORY ||
      input.event !== "workflow_dispatch" ||
      input.ref !== "refs/heads/main" ||
      input.mode !== "qualification" ||
      !input.clean ||
      !/^[a-f0-9]{40}$/u.test(input.sha) ||
      input.sha !== input.main ||
      input.sha !== input.head
    )
      throw new Error("admission refused");
    const base = `/repos/${REPOSITORY}/environments/real-acceptance`;
    const env = object(await api(base));
    const branch = object(env.deployment_branch_policy);
    if (
      env.name !== "real-acceptance" ||
      branch.protected_branches !== false ||
      branch.custom_branch_policies !== true ||
      array(env.protection_rules).some(
        (r) => object(r).type === "required_reviewers",
      )
    )
      throw new Error("policy refused");
    const policies = object(await api(`${base}/deployment-branch-policies`));
    const rules = array(policies.branch_policies);
    if (
      policies.total_count !== 1 ||
      rules.length !== 1 ||
      object(rules[0]).name !== "main" ||
      object(rules[0]).type !== "branch"
    )
      throw new Error("policy refused");
    outcome("qualified");
    return "admitted" as const;
  } catch {
    outcome("refused");
    throw new Error("admission refused");
  }
}
