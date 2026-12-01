import type { Api } from "../../scripts/real-acceptance/admission.ts";
import type { Summary } from "../../scripts/real-acceptance/runtime.ts";
import {
  artifactName,
  type Publisher,
} from "../../scripts/real-acceptance/evidence.ts";
const sha = "a".repeat(40);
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
  | "overlapping-windows"
  | "earlier-window"
  | "unreadable"
  | "publish"
  | "closed";
export function githubDouble(
  summary: Pick<Summary, "run" | "attempt" | "sha" | "success">,
  fault?: GithubFault,
): Publisher & { comments: string[]; rendered: string[] } {
  const comments: string[] = [],
    rendered: string[] = [];
  function artifactMetadata() {
    return {
      total_count: 1,
      artifacts: [
        {
          name: artifactName(summary),
          expired: false,
          workflow_run: {
            id: 123,
            head_sha: fault === "artifact" ? "b".repeat(40) : sha,
          },
          created_at:
            fault === "window"
              ? "2026-12-02T00:00:00Z"
              : summary.attempt === 2 &&
                  fault !== "earlier-window" &&
                  fault !== "overlapping-windows"
                ? "2026-12-01T00:03:00Z"
                : "2026-12-01T00:01:00Z",
        },
      ],
    };
  }
  function jobMetadata(route: string) {
    const attempt = Number(route.split("/attempts/")[1]?.split("/")[0]);
    return {
      total_count: fault === "ambiguous" ? 3 : 1,
      jobs: [
        {
          name: fault === "job" ? "other" : "real-acceptance",
          run_id: 123,
          run_attempt: attempt,
          head_sha: sha,
          status: "completed",
          conclusion: summary.success ? "success" : "failure",
          started_at:
            attempt === 1 || fault === "overlapping-windows"
              ? "2026-12-01T00:00:00Z"
              : "2026-12-01T00:02:00Z",
          completed_at:
            attempt === 1 ? "2026-12-01T00:02:00Z" : "2026-12-01T00:04:00Z",
        },
      ],
    };
  }
  function runMetadata() {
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
      run_attempt: fault === "attempt" ? summary.attempt + 1 : summary.attempt,
    };
  }
  function respond(route: string, method?: "POST", body?: unknown): unknown {
    if (fault === "unreadable") throw new Error("unavailable");
    if (route.includes("/compare/")) return { status: "identical" };
    if (route.endsWith("/artifacts?per_page=100")) return artifactMetadata();
    if (route.includes("/jobs?per_page=100")) return jobMetadata(route);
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
    return runMetadata();
  }
  const api: Api = (route, method, body) =>
    Promise.resolve().then(() => respond(route, method, body));
  return {
    context: { sha: summary.sha, run: summary.run, attempt: summary.attempt },
    api,
    comments,
    rendered,
    summary: (text) => {
      rendered.push(text);
    },
  };
}
