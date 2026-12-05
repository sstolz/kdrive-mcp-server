import { object, array, REPOSITORY, WORKFLOW, type Api } from "./admission.ts";
import type { Summary } from "./runtime.ts";
import { validateSummary } from "./evidence-schema.ts";
export { validateSummary } from "./evidence-schema.ts";
export interface Publisher {
  api: Api;
  context: { sha: string; run: string; attempt: number };
  summary(text: string): void | Promise<void>;
}
const path = `/repos/${REPOSITORY}`;
function timestamp(value: unknown) {
  if (typeof value !== "string") throw new Error("missing window");
  const milliseconds = Date.parse(value);
  if (!Number.isFinite(milliseconds)) throw new Error("missing window");
  return milliseconds;
}
function exact(value: unknown, expected: unknown) {
  if (value !== expected) throw new Error("provenance");
}
export function artifactName(summary: {
  run: string;
  attempt: number;
  sha: string;
}) {
  return `real-acceptance-summary-${summary.run}-${String(summary.attempt)}-${summary.sha}`;
}
export function render(summary: Summary) {
  const id = `87-qualification-${summary.run}.${String(summary.attempt)}-real-acceptance-workflow`;
  return [
    `### ${id}`,
    `Date: ${summary.date}`,
    "Command: `make real-acceptance MODE=qualification`",
    `Actual-main SHA: \`${summary.sha}\``,
    `Run: ${summary.run}; attempt: ${String(summary.attempt)}`,
    `Runtime: ${summary.success ? "qualification complete" : "unsuccessful"}; policy: ${summary.policy}; cleanup: ${summary.cleanup}; local state: ${summary.localState}; failure: ${summary.failure}.`,
    `shareAbsence: ${summary.shareAbsence}`,
    `shareCleanupAbsence: ${summary.shareCleanupAbsence}`,
    ...Object.entries(summary.mutationFailureStatus).map(
      ([key, status]) => `mutationFailureStatus ${key}: ${status}`,
    ),
    `bSetup: ${summary.bSetup}; tokenLostAccount: ${summary.tokenLostAccount}`,
    ...Object.entries(summary.bQualification).map(
      ([key, value]) => `bQualification ${key}: ${value}`,
    ),
    ...Object.entries(summary.info).map(
      ([key, value]) => `info ${key}: ${String(value)}`,
    ),
    ...(summary.info.received === "unavailable" ||
    summary.info.received === "role-unattainable"
      ? [
          "Received metadata and received-namespace authorization remain unverified; residual risk includes omitted received listings.",
        ]
      : []),
    `identityBinding: ${summary.identityBinding}`,
    ...Object.entries(summary.fieldPresence).map(
      ([key, present]) => `${key}: ${present ? "yes" : "no"}`,
    ),
    ...Object.entries(summary.results).map(
      ([key, value]) => `${key}: ${value}`,
    ),
    `Maximum rolling-60-second attempts: ${String(summary.maximumWindow)}; pacing waits ms: ${String(summary.pacingWait)}. Cap is not achieved throughput. Timeouts are censored; percentile lowSample flags identify maximum-rank estimates.`,
    "Info scalars additionally use read-only local adapter snapshot inspection; no live MCP client run.",
    "Direct probe only; no #77 product-traffic measurement. Phase 1 never claims full acceptance, activation, or #75/#87 closure.",
    "```json",
    JSON.stringify(summary.metrics),
    "```",
  ].join("\n");
}
async function runtimeWindow(api: Api, summary: Summary, attempt: number) {
  const metadata = object(
    await api(
      `${path}/actions/runs/${summary.run}/attempts/${String(attempt)}/jobs?per_page=100`,
    ),
  );
  const jobs = array(metadata.jobs);
  if (metadata.total_count !== jobs.length || jobs.length > 100)
    throw new Error("incomplete jobs");
  const runtime = jobs
    .map(object)
    .filter((job) => job.name === "real-acceptance");
  if (runtime.length !== 1) throw new Error("missing runtime");
  const job = runtime[0];
  if (!job) throw new Error("runtime missing");
  exact(job.run_id, Number(summary.run));
  exact(job.run_attempt, attempt);
  exact(job.head_sha, summary.sha);
  exact(job.status, "completed");
  const start = timestamp(job.started_at),
    end = timestamp(job.completed_at);
  if (
    end < start ||
    !["success", "failure", "cancelled", "timed_out"].includes(
      String(job.conclusion),
    )
  )
    throw new Error("job window");
  if (
    attempt === summary.attempt &&
    summary.success &&
    job.conclusion !== "success"
  )
    throw new Error("runtime status contradiction");
  return { start, end };
}
/** No downloaded code is executed; every source is independent of artifact JSON/name. */
export async function publish(input: unknown, publisher: Publisher) {
  const summary = validateSummary(input);
  exact(summary.run, publisher.context.run);
  exact(summary.attempt, publisher.context.attempt);
  exact(summary.sha, publisher.context.sha);
  const run = object(
    await publisher.api(`${path}/actions/runs/${summary.run}`),
  );
  exact(object(run.repository).full_name, REPOSITORY);
  exact(run.event, "workflow_dispatch");
  exact(run.head_branch, "main");
  exact(run.head_sha, summary.sha);
  exact(run.path, WORKFLOW);
  exact(run.run_attempt, summary.attempt);
  const ancestry = object(
    await publisher.api(`${path}/compare/${summary.sha}...main`),
  );
  if (!["ahead", "identical"].includes(String(ancestry.status)))
    throw new Error("ancestry");
  const artifacts = object(
    await publisher.api(
      `${path}/actions/runs/${summary.run}/artifacts?per_page=100`,
    ),
  );
  const list = array(artifacts.artifacts);
  if (artifacts.total_count !== list.length || list.length > 100)
    throw new Error("artifact inventory");
  const matches = list
    .map(object)
    .filter((artifact) => artifact.name === artifactName(summary));
  if (matches.length !== 1) throw new Error("artifact ambiguity");
  const artifact = matches[0];
  if (!artifact) throw new Error("artifact missing");
  exact(artifact.expired, false);
  exact(object(artifact.workflow_run).id, Number(summary.run));
  exact(object(artifact.workflow_run).head_sha, summary.sha);
  const created = timestamp(artifact.created_at);
  const windows: { attempt: number; start: number; end: number }[] = [];
  for (let attempt = 1; attempt <= summary.attempt; attempt++) {
    const { start, end } = await runtimeWindow(publisher.api, summary, attempt);
    windows.push({ attempt, start, end });
  }
  const binding = windows.filter(
    (window) => created >= window.start && created <= window.end,
  );
  if (binding.length !== 1 || binding[0]?.attempt !== summary.attempt)
    throw new Error("artifact attempt");
  const issue = object(await publisher.api(`${path}/issues/87`));
  if (issue.state !== "open" && issue.state !== "closed") {
    throw new Error("schema enum");
  }
  const text = render(summary);
  await publisher.summary(text);
  if (issue.state === "open")
    await publisher.api(`${path}/issues/87/comments`, "POST", { body: text });
}
