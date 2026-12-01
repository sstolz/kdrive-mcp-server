import { object, array, REPOSITORY, WORKFLOW, type Api } from "./admission.ts";
import { ROUTES } from "./operator.ts";
import type { Summary } from "./runtime.ts";
function keys(o: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(o).some((k) => !allowed.includes(k)))
    throw new Error("schema keys");
}
function one(value: unknown, values: readonly unknown[]) {
  if (!values.includes(value)) throw new Error("schema enum");
}
function number(value: unknown, max = 1_500_000) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > max
  )
    throw new Error("schema number");
}
export function validateSummary(input: unknown): Summary {
  if (Buffer.byteLength(JSON.stringify(input)) > 65_536)
    throw new Error("schema size");
  const s = object(input);
  keys(s, [
    "version",
    "mode",
    "sha",
    "run",
    "attempt",
    "date",
    "success",
    "results",
    "cleanup",
    "failure",
    "policy",
    "metrics",
    "maximumWindow",
    "pacingWait",
    "localState",
  ]);
  one(s.version, [1]);
  one(s.mode, ["qualification"]);
  one(s.success, [true, false]);
  if (
    typeof s.sha !== "string" ||
    !/^[a-f0-9]{40}$/u.test(s.sha) ||
    typeof s.run !== "string" ||
    !/^[1-9]\d{0,19}$/u.test(s.run) ||
    !Number.isSafeInteger(s.attempt) ||
    Number(s.attempt) < 1 ||
    Number(s.attempt) > 1000 ||
    typeof s.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/u.test(s.date) ||
    !Number.isFinite(Date.parse(s.date))
  )
    throw new Error("schema provenance");
  one(s.cleanup, [
    "clean",
    "retained trash/history",
    "unresolved",
    "not needed",
  ]);
  one(s.failure, [
    "none",
    "refused",
    "probe failed",
    "token invalid or access lost",
  ]);
  one(s.policy, ["qualified", "refused"]);
  one(s.localState, ["removed", "unresolved"]);
  number(s.maximumWindow, 50);
  number(s.pacingWait);
  const results = object(s.results);
  keys(results, [
    "identity",
    "inventory",
    "anchor",
    "versions",
    "share",
    "trash",
    "timestamp",
    "versionDelete",
    "trashPurge",
    "B",
  ]);
  for (const [key, status] of Object.entries(results)) {
    one(
      status,
      key === "B"
        ? ["pending setup", "deferred in v1"]
        : ["qualified", "not qualified", "failed", "not run"],
    );
  }
  const rows = array(s.metrics);
  if (rows.length > ROUTES.length * 3) throw new Error("schema metrics");
  const seen = new Set<string>();
  for (const raw of rows) {
    const r = object(raw);
    keys(r, [
      "route",
      "method",
      "count",
      "success",
      "timeout",
      "error",
      "rateLimited",
      "distribution",
      "censored",
    ]);
    one(r.route, ROUTES);
    one(r.method, ["GET", "POST", "DELETE"]);
    const key = `${String(r.method)}:${String(r.route)}`;
    if (seen.has(key)) throw new Error("duplicate metrics");
    seen.add(key);
    for (const name of [
      "count",
      "success",
      "timeout",
      "error",
      "rateLimited",
      "censored",
    ]) {
      number(r[name], 176);
      if (!Number.isInteger(r[name])) throw new Error("metric integer");
    }
    if (
      Number(r.count) !==
        Number(r.success) +
          Number(r.timeout) +
          Number(r.error) +
          Number(r.rateLimited) ||
      r.censored !== r.timeout
    )
      throw new Error("metric counts");
    const dist = object(r.distribution);
    one(dist.status, ["measured", "not measured"]);
    if (dist.status === "not measured") {
      keys(dist, ["status"]);
      if (r.count !== 0) throw new Error("metric empty");
    } else {
      keys(dist, [
        "status",
        "mean",
        "min",
        "p50",
        "p95",
        "p99",
        "max",
        "buckets",
        "lowSample",
      ]);
      for (const name of ["mean", "min", "p50", "p95", "p99", "max"])
        number(dist[name]);
      const buckets = array(dist.buckets),
        low = array(dist.lowSample);
      if (
        buckets.length !== 6 ||
        low.length !== 3 ||
        buckets.reduce<number>((sum, n) => {
          number(n, 176);
          return sum + Number(n);
        }, 0) !== r.count
      )
        throw new Error("metric buckets");
      low.forEach((v, i) => {
        one(v, [true, false]);
        const percentile = [0.5, 0.95, 0.99][i] ?? 0;
        exact(v, Math.ceil(Number(r.count) * percentile) === r.count);
      });
      const ordered = [dist.min, dist.p50, dist.p95, dist.p99, dist.max].map(
        Number,
      );
      if (
        ordered.some((n, i) => i > 0 && n < (ordered[i - 1] ?? 0)) ||
        Number(dist.mean) < Number(dist.min) ||
        Number(dist.mean) > Number(dist.max)
      )
        throw new Error("metric distribution");
    }
  }
  if (
    rows.reduce((sum: number, raw) => sum + Number(object(raw).count), 0) >
      176 ||
    !Number.isInteger(s.maximumWindow)
  )
    throw new Error("metric bound");
  if (s.success === true) {
    if (
      s.policy !== "qualified" ||
      s.failure !== "none" ||
      !["clean", "retained trash/history"].includes(String(s.cleanup)) ||
      s.localState !== "removed" ||
      results.inventory !== "qualified" ||
      results.anchor !== "qualified" ||
      Object.keys(results).length !== 10 ||
      Object.values(results).some((v) =>
        ["not run", "failed"].includes(String(v)),
      )
    )
      throw new Error("status contradiction");
  }
  return input as Summary;
}
export interface Publisher {
  api: Api;
  context: { sha: string; run: string; attempt: number };
  summary(text: string): Promise<void>;
}
const path = `/repos/${REPOSITORY}`;
function timestamp(value: unknown) {
  if (typeof value !== "string") throw new Error("missing window");
  const n = Date.parse(value);
  if (!Number.isFinite(n)) throw new Error("missing window");
  return n;
}
function exact(value: unknown, expected: unknown) {
  if (value !== expected) throw new Error("provenance");
}
export function artifactName(s: { run: string; attempt: number; sha: string }) {
  return `real-acceptance-summary-${s.run}-${String(s.attempt)}-${s.sha}`;
}
export function render(s: Summary) {
  const id = `87-qualification-${s.run}.${String(s.attempt)}-real-acceptance-workflow`;
  return [
    `### ${id}`,
    `Date: ${s.date}`,
    "Command: `make real-acceptance MODE=qualification`",
    `Actual-main SHA: \`${s.sha}\``,
    `Run: ${s.run}; attempt: ${String(s.attempt)}`,
    `Runtime: ${s.success ? "qualification complete" : "unsuccessful"}; policy: ${s.policy}; cleanup: ${s.cleanup}; local state: ${s.localState}; failure: ${s.failure}.`,
    ...Object.entries(s.results).map(([k, v]) => `${k}: ${v}`),
    `Maximum rolling-60-second attempts: ${String(s.maximumWindow)}; pacing waits ms: ${String(s.pacingWait)}. Cap is not achieved throughput. Timeouts are censored; percentile lowSample flags identify maximum-rank estimates.`,
    "Direct probe only; no #77 product-traffic measurement. Phase 1 never claims full acceptance, activation, or #75/#87 closure.",
    "```json",
    JSON.stringify(s.metrics),
    "```",
  ].join("\n");
}
/** No downloaded code is executed; every source is independent of artifact JSON/name. */
export async function publish(input: unknown, p: Publisher) {
  const s = validateSummary(input);
  exact(s.run, p.context.run);
  exact(s.attempt, p.context.attempt);
  exact(s.sha, p.context.sha);
  const run = object(await p.api(`${path}/actions/runs/${s.run}`));
  exact(object(run.repository).full_name, REPOSITORY);
  exact(run.event, "workflow_dispatch");
  exact(run.head_branch, "main");
  exact(run.head_sha, s.sha);
  exact(run.path, WORKFLOW);
  exact(run.run_attempt, s.attempt);
  const ancestry = object(await p.api(`${path}/compare/${s.sha}...main`));
  if (!["ahead", "identical"].includes(String(ancestry.status)))
    throw new Error("ancestry");
  const artifacts = object(
    await p.api(`${path}/actions/runs/${s.run}/artifacts?per_page=100`),
  );
  const list = array(artifacts.artifacts);
  if (artifacts.total_count !== list.length || list.length > 100)
    throw new Error("artifact inventory");
  const matches = list.map(object).filter((a) => a.name === artifactName(s));
  if (matches.length !== 1) throw new Error("artifact ambiguity");
  const a = matches[0];
  if (!a) throw new Error("artifact missing");
  exact(a.expired, false);
  exact(object(a.workflow_run).id, Number(s.run));
  exact(object(a.workflow_run).head_sha, s.sha);
  const created = timestamp(a.created_at);
  const windows: { attempt: number; start: number; end: number }[] = [];
  for (let attempt = 1; attempt <= s.attempt; attempt++) {
    const metadata = object(
      await p.api(
        `${path}/actions/runs/${s.run}/attempts/${String(attempt)}/jobs?per_page=100`,
      ),
    );
    const jobs = array(metadata.jobs);
    if (metadata.total_count !== jobs.length || jobs.length > 100)
      throw new Error("incomplete jobs");
    const runtime = jobs
      .map(object)
      .filter((j) => j.name === "real-acceptance");
    if (runtime.length !== 1) throw new Error("missing runtime");
    const j = runtime[0];
    if (!j) throw new Error("runtime missing");
    exact(j.run_id, Number(s.run));
    exact(j.run_attempt, attempt);
    exact(j.head_sha, s.sha);
    exact(j.status, "completed");
    const start = timestamp(j.started_at),
      end = timestamp(j.completed_at);
    if (
      end < start ||
      !["success", "failure", "cancelled", "timed_out"].includes(
        String(j.conclusion),
      )
    )
      throw new Error("job window");
    if (attempt === s.attempt && s.success && j.conclusion !== "success")
      throw new Error("runtime status contradiction");
    windows.push({ attempt, start, end });
  }
  const binding = windows.filter((w) => created >= w.start && created <= w.end);
  if (binding.length !== 1 || binding[0]?.attempt !== s.attempt)
    throw new Error("artifact attempt");
  const issue = object(await p.api(`${path}/issues/87`));
  one(issue.state, ["open", "closed"]);
  const text = render(s);
  await p.summary(text);
  if (issue.state === "open")
    await p.api(`${path}/issues/87/comments`, "POST", { body: text });
}
