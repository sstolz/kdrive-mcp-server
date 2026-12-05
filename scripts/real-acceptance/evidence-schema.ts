import { B_ENUMS, bQualified } from "./b-protocol.ts";
import {
  ABSENCE_FORMS,
  CLEANUP_ABSENCE_FORMS,
  MUTATIONS,
  FAILURE_CLASSES,
} from "./v3-protocol.ts";
import { PRESENCE_FIELDS } from "./presence.ts";
import { object, array } from "./admission.ts";
import { ROUTES } from "./operator.ts";
import type { Summary } from "./runtime.ts";
function keys(record: Record<string, unknown>, allowed: string[]) {
  if (Object.keys(record).some((key) => !allowed.includes(key)))
    throw new Error("schema keys");
}
function one(value: unknown, values: readonly unknown[]) {
  if (!values.includes(value)) throw new Error("schema enum");
}
function number(value: unknown, max = 2_080_000) {
  if (
    typeof value !== "number" ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > max
  )
    throw new Error("schema number");
}
function validateProvenance(summary: Record<string, unknown>) {
  if (
    typeof summary.sha !== "string" ||
    !/^[a-f0-9]{40}$/u.test(summary.sha) ||
    typeof summary.run !== "string" ||
    !/^[1-9]\d{0,19}$/u.test(summary.run) ||
    !Number.isSafeInteger(summary.attempt) ||
    Number(summary.attempt) < 1 ||
    Number(summary.attempt) > 1000 ||
    typeof summary.date !== "string" ||
    !/^\d{4}-\d{2}-\d{2}$/u.test(summary.date) ||
    !Number.isFinite(Date.parse(summary.date))
  )
    throw new Error("schema provenance");
}
function validateMeasuredDistribution(
  distribution: Record<string, unknown>,
  metric: Record<string, unknown>,
) {
  keys(distribution, [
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
    number(distribution[name]);
  const buckets = array(distribution.buckets),
    lowSample = array(distribution.lowSample);
  if (
    buckets.length !== 6 ||
    lowSample.length !== 3 ||
    buckets.reduce<number>((sum, value) => {
      number(value, 252);
      return sum + Number(value);
    }, 0) !== metric.count
  )
    throw new Error("metric buckets");
  lowSample.forEach((value, index) => {
    one(value, [true, false]);
    const percentile = [0.5, 0.95, 0.99][index] ?? 0;
    const maximumRank =
      Math.ceil(Number(metric.count) * percentile) === metric.count;
    if (value !== maximumRank) throw new Error("provenance");
  });
  const ordered = [
    distribution.min,
    distribution.p50,
    distribution.p95,
    distribution.p99,
    distribution.max,
  ].map(Number);
  if (
    ordered.some(
      (value, index) => index > 0 && value < (ordered[index - 1] ?? 0),
    ) ||
    Number(distribution.mean) < Number(distribution.min) ||
    Number(distribution.mean) > Number(distribution.max)
  )
    throw new Error("metric distribution");
}
function validateDistribution(metric: Record<string, unknown>) {
  const distribution = object(metric.distribution);
  one(distribution.status, ["measured", "not measured"]);
  if (distribution.status === "not measured") {
    keys(distribution, ["status"]);
    if (metric.count !== 0) throw new Error("metric empty");
  } else {
    validateMeasuredDistribution(distribution, metric);
  }
}
function validateMetricRow(raw: unknown, seen: Set<string>) {
  const metric = object(raw);
  keys(metric, [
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
  one(metric.route, ROUTES);
  one(metric.method, ["GET", "POST", "DELETE"]);
  const key = `${String(metric.method)}:${String(metric.route)}`;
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
    number(metric[name], 252);
    if (!Number.isInteger(metric[name])) throw new Error("metric integer");
  }
  if (
    Number(metric.count) !==
      Number(metric.success) +
        Number(metric.timeout) +
        Number(metric.error) +
        Number(metric.rateLimited) ||
    metric.censored !== metric.timeout
  )
    throw new Error("metric counts");
  validateDistribution(metric);
}
function validateMetrics(summary: Record<string, unknown>) {
  const rows = array(summary.metrics);
  if (rows.length > ROUTES.length * 3) throw new Error("schema metrics");
  const seen = new Set<string>();
  for (const raw of rows) {
    validateMetricRow(raw, seen);
  }
  if (
    rows.reduce((sum: number, raw) => sum + Number(object(raw).count), 0) >
      252 ||
    !Number.isInteger(summary.maximumWindow)
  )
    throw new Error("metric bound");
}
function validateSuccess(
  summary: Record<string, unknown>,
  results: Record<string, unknown>,
) {
  if (summary.success === true) {
    if (
      !(
        (summary.bSetup === "absent" && results.B === "pending setup") ||
        (summary.bSetup === "present" && results.B === "qualified")
      ) ||
      summary.policy !== "qualified" ||
      summary.failure !== "none" ||
      summary.shareCleanupAbsence === "not-proven" ||
      !["clean", "retained trash/history"].includes(String(summary.cleanup)) ||
      summary.localState !== "removed" ||
      results.inventory !== "qualified" ||
      Object.keys(results).length !== 10 ||
      results.identity !== "qualified" ||
      !["init-match", "first-create-bound"].includes(
        String(summary.identityBinding),
      ) ||
      Object.entries(results).some(
        ([key, value]) =>
          value === "failed" ||
          (value === "not run" &&
            !(key === "anchor" && results.timestamp === "not qualified")),
      )
    )
      throw new Error("status contradiction");
  }
}
function validateBCleanup(b: Record<string, unknown>) {
  const inactive = b.cleanup === "clean" || b.cleanup === "not-run";
  if (
    (b.cleanupBlocker === "none") !== inactive ||
    (b.cleanup === "clean" && b.disposal !== "purged") ||
    (b.cleanup === "not-run" && b.disposal !== "not-run") ||
    (b.cleanup === "unresolved" && b.disposal === "not-run") ||
    (b.revocation === "proven" && b.denialClass === "none")
  )
    throw new Error("B cleanup contradiction");
}
export function validateSummary(input: unknown): Summary {
  if (Buffer.byteLength(JSON.stringify(input)) > 65_536)
    throw new Error("schema size");
  const summary = object(input);
  keys(summary, [
    "info",
    "bSetup",
    "tokenLostAccount",
    "bQualification",
    "shareAbsence",
    "shareCleanupAbsence",
    "mutationFailureStatus",
    "identityBinding",
    "fieldPresence",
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
  one(summary.version, [7]);
  const info = object(summary.info);
  keys(info, ["file", "folder", "received"]);
  for (const key of ["file", "folder"])
    one(info[key], ["qualified", "mismatch", "unsupported", "not-run"]);
  one(info.received, [
    "qualified",
    "mismatch",
    "unsupported",
    "not-run",
    "unavailable",
    "role-unattainable",
  ]);
  one(summary.bSetup, ["absent", "present"]);
  one(summary.tokenLostAccount, ["none", "A", "B", "both"]);
  const b = object(summary.bQualification);
  keys(b, Object.keys(B_ENUMS));
  for (const [key, values] of Object.entries(B_ENUMS)) one(b[key], values);
  validateBCleanup(b);
  one(summary.shareAbsence, ABSENCE_FORMS);
  one(summary.shareCleanupAbsence, CLEANUP_ABSENCE_FORMS);
  const failures = object(summary.mutationFailureStatus);
  keys(failures, [...MUTATIONS]);
  for (const status of Object.values(failures)) one(status, FAILURE_CLASSES);
  one(summary.identityBinding, [
    "init-match",
    "first-create-bound",
    "contradiction",
    "unresolved",
    "not-attempted",
  ]);
  const presence = object(summary.fieldPresence);
  keys(presence, [...PRESENCE_FIELDS]);
  if (Object.keys(presence).length !== PRESENCE_FIELDS.length)
    throw new Error("presence keys");
  for (const field of PRESENCE_FIELDS) one(presence[field], [true, false]);
  one(summary.mode, ["qualification"]);
  one(summary.success, [true, false]);
  validateProvenance(summary);
  one(summary.cleanup, [
    "clean",
    "retained trash/history",
    "unresolved",
    "not needed",
  ]);
  one(summary.failure, [
    "none",
    "refused",
    "probe failed",
    "token invalid or access lost",
  ]);
  one(summary.policy, ["qualified", "refused"]);
  one(summary.localState, ["removed", "unresolved"]);
  number(summary.maximumWindow, 50);
  number(summary.pacingWait);
  const results = object(summary.results);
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
        ? ["pending setup", "qualified", "not qualified", "failed", "not run"]
        : ["qualified", "not qualified", "failed", "not run"],
    );
  }
  validateMetrics(summary);
  if (
    results.B === "qualified" &&
    (summary.bSetup !== "present" ||
      !bQualified(
        b as Summary["bQualification"],
        String(summary.tokenLostAccount),
        array(summary.metrics).some((row) => object(row).rateLimited !== 0),
      ))
  )
    throw new Error("B status contradiction");
  validateSuccess(summary, results);
  return input as Summary;
}
