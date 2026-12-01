import {
  type Admission,
  type Api,
} from "../../scripts/real-acceptance/admission.ts";
import { Operator } from "../../scripts/real-acceptance/operator.ts";
import {
  Journal,
  type Setup,
  type Provider,
  type Params,
  type Reply,
} from "../../scripts/real-acceptance/probe.ts";
import type { Alias, Method } from "../../scripts/real-acceptance/operator.ts";
import type {
  RuntimeDeps,
  Summary,
} from "../../scripts/real-acceptance/runtime.ts";
import {
  artifactName,
  type Publisher,
} from "../../scripts/real-acceptance/evidence.ts";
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
interface Options {
  B?: boolean;
  unauthorized?: boolean;
  canary?: string;
  unsupported?: boolean;
  owner?: string | undefined;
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
    sleep: async (ms) => {
      time += ms;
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
  const items = new Map<number, Record<string, unknown>>([
    [10, { id: 10, user_id: "9" }],
    [
      11,
      {
        id: 11,
        parent_id: 10,
        user_id: "9",
        name: setup.anchorName,
        last_modified_at: setup.modified,
      },
    ],
  ]);
  if ("owner" in options)
    for (const item of items.values()) item.user_id = options.owner;
  if (options.fault === "residual")
    items.set(13, {
      id: 13,
      parent_id: 10,
      user_id: "9",
      name: "old-live-probe",
    });
  const content = new Map<number, string>([[11, setup.initial]]);
  let lostReadback = false;
  const provider: Provider & {
    calls: string[];
    writes: { route: Alias; id?: number }[];
    trashed: boolean;
  } = {
    calls: [],
    writes: [],
    trashed: false,
    async request(
      route: Alias,
      method: Method,
      p: Params,
      body: unknown,
    ): Promise<Reply> {
      this.calls.push(route);
      if (options.unauthorized) return { status: 401 };
      if (method !== "GET")
        this.writes.push({
          route,
          ...(p.id === undefined ? {} : { id: p.id }),
        });
      if (route === "init") {
        const identity =
          options.variant === "no-identity"
            ? {}
            : {
                account: { id: "8" },
                user: {
                  id: options.variant === "identity-mismatch" ? "foreign" : "9",
                },
              };
        let drives = p.cursor ? [{ id: 102, received: true }] : [{ id: 101 }];
        if (options.variant === "extra-drive") drives.push({ id: 103 });
        if (options.variant === "missing-drive") drives = [];
        if (options.variant === "duplicate" && p.cursor) drives = [{ id: 101 }];
        return {
          status: 200,
          data: { ...identity, drives },
          has_more: options.variant === "truncated" ? undefined : !p.cursor,
          cursor: "page-two",
        };
      }
      if (route === "item") {
        if (p.id === 12 && options.fault === "readback" && !lostReadback) {
          lostReadback = true;
          throw new Error("private-canary");
        }
        return { status: items.has(p.id!) ? 200 : 404, data: items.get(p.id!) };
      }
      if (route === "children")
        return {
          status: 200,
          data: [...items.values()].filter(
            (v) => v.parent_id === 10 && v.is_trashed !== true,
          ),
          has_more: false,
        };
      if (route === "download")
        return { status: 200, content: content.get(p.id!) ?? "" };
      if (route === "create") {
        items.set(12, {
          id: 12,
          parent_id: 10,
          user_id: "9",
          name: p.name,
          last_modified_at: 1000,
        });
        if (options.fault === "lost-create" || options.fault === "dispatch")
          throw new Error("lost create private-canary");
        return { status: 200, data: { id: 12 } };
      }
      if (route === "upload") {
        content.set(p.id!, String(body));
        return { status: 200, data: items.get(p.id!) };
      }
      if (route === "versions")
        return options.unsupported
          ? { status: 405 }
          : { status: 200, data: [{ id: 1 }] };
      if (route === "timestamp") {
        if (options.unsupported && p.id === 12) return { status: 405 };
        Object.assign(items.get(p.id!)!, body);
        return { status: 200, data: items.get(p.id!) };
      }
      if (route === "share")
        return options.unsupported
          ? { status: 405 }
          : { status: 200, data: { enabled: true } };
      if (route === "trash") {
        if (options.fault === "cleanup")
          throw new Error("cleanup lost private-canary");
        items.get(p.id!)!.is_trashed = true;
        provider.trashed = true;
        return { status: 200 };
      }
      if (route === "trash-read")
        return p.id === undefined
          ? {
              status: 200,
              data: [...items.values()].filter((v) => v.is_trashed === true),
              has_more: false,
            }
          : { status: 200, data: items.get(p.id) };
      return { status: 405 };
    },
  };
  return { setup, provider, operator, journal };
}
export function runtimeDeps(c: ReturnType<typeof composition>): RuntimeDeps {
  return {
    context: { sha, run: "123", attempt: 1, date: "2026-12-01" },
    inspect: async () => admitted(),
    api: async (route) => policy(route),
    load: async () => c.setup,
    ...c,
    remove: async () => undefined,
  };
}
export type GithubFault =
  | "repo"
  | "workflow"
  | "event"
  | "ref"
  | "sha"
  | "attempt"
  | "job"
  | "artifact"
  | "window"
  | "ambiguous"
  | "unreadable"
  | "publish"
  | "closed";
export function githubDouble(
  s: Summary,
  fault?: GithubFault,
): Publisher & { comments: string[]; rendered: string[] } {
  const comments: string[] = [],
    rendered: string[] = [];
  const api: Api = async (route, method, body) => {
    if (fault === "unreadable") throw new Error("unavailable");
    if (route.includes("/compare/")) return { status: "identical" };
    if (route.endsWith("/artifacts?per_page=100"))
      return {
        total_count: 1,
        artifacts: [
          {
            name: artifactName(s),
            expired: false,
            workflow_run: {
              id: 123,
              head_sha: fault === "artifact" ? "b".repeat(40) : sha,
            },
            created_at:
              fault === "window"
                ? "2026-12-02T00:00:00Z"
                : "2026-12-01T00:01:00Z",
          },
        ],
      };
    if (route.includes("/jobs?per_page=100"))
      return {
        total_count: fault === "ambiguous" ? 3 : 1,
        jobs: [
          {
            name: fault === "job" ? "other" : "real-acceptance",
            run_id: 123,
            run_attempt: 1,
            head_sha: sha,
            status: "completed",
            conclusion: s.success ? "success" : "failure",
            started_at: "2026-12-01T00:00:00Z",
            completed_at: "2026-12-01T00:02:00Z",
          },
        ],
      };
    if (route.endsWith("/issues/87"))
      return { state: fault === "closed" ? "closed" : "open" };
    if (method === "POST") {
      if (
        route !== "/repos/sstolz/kdrive-mcp-server/issues/87/comments" ||
        fault === "publish"
      )
        throw new Error("publish failed");
      comments.push(JSON.stringify(body));
      return {};
    }
    return {
      repository: {
        full_name: fault === "repo" ? "fork/repo" : "sstolz/kdrive-mcp-server",
      },
      path:
        fault === "workflow"
          ? "other"
          : ".github/workflows/real-acceptance.yml",
      event: fault === "event" ? "pull_request" : "workflow_dispatch",
      head_branch: fault === "ref" ? "other" : "main",
      head_sha: fault === "sha" ? "b".repeat(40) : sha,
      run_attempt: fault === "attempt" ? 2 : 1,
    };
  };
  return {
    context: { sha: s.sha, run: s.run, attempt: s.attempt },
    api,
    comments,
    rendered,
    summary: async (text) => {
      rendered.push(text);
    },
  };
}
