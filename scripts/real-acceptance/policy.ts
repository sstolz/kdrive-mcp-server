import { createHash } from "node:crypto";
import { DIAGNOSTIC_WORKFLOW } from "../share-diagnostic/workflow.ts";
import { isDeepStrictEqual } from "node:util";
import { object, REPOSITORY } from "./admission.ts";
export const GUARD = `github.repository == '${REPOSITORY}' && github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.mode == 'qualification'`;
export const CHECKOUT =
  "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1";
export const UPLOAD =
  "actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02";
export const DOWNLOAD =
  "actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093";
export const SECRET_NAMES = [
  "ACCEPTANCE_A_TOKEN",
  "ACCEPTANCE_B_TOKEN",
] as const;
function keys(value: Record<string, unknown>, names: string[]) {
  if (Object.keys(value).some((name) => !names.includes(name)))
    throw new Error("workflow keys");
}
function equal(actual: unknown, expected: unknown) {
  if (!isDeepStrictEqual(actual, expected)) throw new Error("workflow policy");
}
/** BR-015 v9: traverse parsed forms, including reusable jobs and expressions. */
export function validatePolicy(workflows: Record<string, unknown>) {
  for (const [file, value] of Object.entries(workflows)) {
    if (file === "share-diagnostic.yml") validateDiagnostic(value);
    else if (file === "real-acceptance.yml") validateQualification(value);
    else walk(value, [file]);
  }
}
/** BR-015 v13: independent immutable pin, not equality of two editable copies. */
const DIAGNOSTIC_DIGEST =
  "427a1c2be09b7392932db3e5c61631552a8d84c7945081fede0db783b1558dad";
function compareKeys(a: string, b: string) {
  if (a < b) return -1;
  return a > b ? 1 : 0;
}
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort(compareKeys)
        .map((key) => [key, canonical(object(value)[key])]),
    );
  return value;
}
function validateDiagnostic(value: unknown) {
  for (const form of [value, DIAGNOSTIC_WORKFLOW])
    equal(
      createHash("sha256")
        .update(JSON.stringify(canonical(form)))
        .digest("hex"),
      DIAGNOSTIC_DIGEST,
    );
}
function validateEnvironment(text: string, path: string[]) {
  if (!path.includes("environment")) return;
  if (!text.includes("${{") && text.toLowerCase() !== "real-acceptance") return;
  if (
    path[0] !== "real-acceptance.yml" ||
    path[2] !== "real-acceptance" ||
    text.toLowerCase() !== "real-acceptance"
  ) {
    throw new Error("environment policy");
  }
}
function validateSecretReference(name: string, value: string, path: string[]) {
  if (!name.toUpperCase().startsWith("ACCEPTANCE_")) return;
  if (
    path[0] !== "real-acceptance.yml" ||
    path[2] !== "real-acceptance" ||
    !path.includes("steps") ||
    !path.includes("env") ||
    !SECRET_NAMES.includes(name as (typeof SECRET_NAMES)[number]) ||
    path.at(-1) !== name ||
    value !== "${{ secrets." + name + " }}" ||
    path[4] !== "4"
  ) {
    throw new Error("acceptance secret policy");
  }
}
function validateText(value: string, path: string[]) {
  const text = value.replaceAll(/\s/gu, "");
  if (
    /\bsecrets\b(?!\.[A-Z_]\w*\b)/iu.test(text) ||
    (path.at(-1) === "secrets" && text.toLowerCase() === "inherit")
  ) {
    throw new Error("secret policy");
  }
  validateEnvironment(text, path);
  for (const reference of text.matchAll(/\bsecrets\.([A-Z_]\w*)/giu)) {
    if (reference[1] !== undefined) {
      validateSecretReference(reference[1], value, path);
    }
  }
}
function walk(value: unknown, path: string[]) {
  if (typeof value === "string") {
    validateText(value, path);
  } else if (Array.isArray(value)) {
    value.forEach((child, index) => {
      walk(child, [...path, String(index)]);
    });
  } else if (value && typeof value === "object") {
    for (const [key, child] of Object.entries(value)) {
      walk(child, [...path, key]);
    }
  }
}
function validateStep(value: unknown) {
  const step = object(value);
  if (
    step.uses !== undefined &&
    (typeof step.uses !== "string" ||
      ![CHECKOUT, UPLOAD, DOWNLOAD].includes(step.uses))
  ) {
    throw new Error("action policy");
  }
  if (step.uses === CHECKOUT) {
    equal(step.with, {
      ref: "${{ github.sha }}",
      "persist-credentials": false,
      "fetch-depth": 0,
    });
  }
  const commands = [
    "make release-setup",
    "make build",
    "make real-acceptance-admit",
    "make real-acceptance MODE=qualification",
    "make real-acceptance-finalize",
    "make real-acceptance-evidence",
  ];
  if (
    step.run !== undefined &&
    (typeof step.run !== "string" || !commands.includes(step.run))
  ) {
    throw new Error("command policy");
  }
}
function validateJob(name: string, raw: unknown) {
  const job = object(raw);
  const runtime = name === "real-acceptance";
  equal(job["runs-on"], "ubuntu-24.04");
  equal(job["timeout-minutes"], runtime ? 55 : 5);
  equal(job.if, runtime ? GUARD : `always() && ${GUARD}`);
  equal(
    job.permissions,
    runtime
      ? { contents: "read", actions: "read" }
      : { contents: "read", actions: "read", issues: "write" },
  );
  equal(job.environment, runtime ? "real-acceptance" : undefined);
  if (!runtime) equal(job.needs, ["real-acceptance"]);
  if (!Array.isArray(job.steps)) throw new Error("steps");
  for (const step of job.steps) validateStep(step);
  if (!runtime && /secrets\b/u.test(JSON.stringify(job))) {
    throw new Error("publisher secret");
  }
}
export function validateQualification(value: unknown) {
  const workflow = object(value);
  equal(workflow.on, {
    workflow_dispatch: {
      inputs: {
        mode: {
          type: "choice",
          required: true,
          default: "qualification",
          options: ["qualification"],
        },
      },
    },
  });
  equal(workflow.permissions, {});
  equal(workflow.concurrency, {
    group: "real-acceptance-fixtures",
    "cancel-in-progress": false,
  });
  const jobs = object(workflow.jobs);
  equal(Object.keys(jobs), ["real-acceptance", "acceptance-evidence"]);
  for (const [name, raw] of Object.entries(jobs)) {
    validateJob(name, raw);
  }
  const checkout = {
    uses: CHECKOUT,
    with: {
      ref: "${{ github.sha }}",
      "persist-credentials": false,
      "fetch-depth": 0,
    },
  };
  const artifact =
    "real-acceptance-summary-${{ github.run_id }}-${{ github.run_attempt }}-${{ github.sha }}";
  const token = { GITHUB_TOKEN: "${{ github.token }}" };
  const secretEnv = Object.fromEntries(
    SECRET_NAMES.map((name) => [name, "${{ secrets." + name + " }}"]),
  );
  equal(jobs["real-acceptance"], {
    "runs-on": "ubuntu-24.04",
    if: GUARD,
    environment: "real-acceptance",
    permissions: { contents: "read", actions: "read" },
    "timeout-minutes": 55,
    steps: [
      checkout,
      { run: "make release-setup", "timeout-minutes": 6 },
      { run: "make build", "timeout-minutes": 2 },
      { run: "make real-acceptance-admit", "timeout-minutes": 2, env: token },
      {
        run: "make real-acceptance MODE=qualification",
        "timeout-minutes": 35,
        env: { ...token, ...secretEnv },
      },
      {
        run: "make real-acceptance-finalize",
        if: "always()",
        "timeout-minutes": 5,
      },
      {
        uses: UPLOAD,
        if: "always()",
        with: {
          name: artifact,
          path: `artifacts/${artifact}/summary.json`,
          "retention-days": 30,
          "if-no-files-found": "error",
        },
      },
    ],
  });
  equal(jobs["acceptance-evidence"], {
    "runs-on": "ubuntu-24.04",
    needs: ["real-acceptance"],
    if: `always() && ${GUARD}`,
    permissions: { contents: "read", actions: "read", issues: "write" },
    "timeout-minutes": 5,
    steps: [
      checkout,
      {
        uses: DOWNLOAD,
        with: { name: artifact, path: `artifacts/${artifact}` },
      },
      { run: "make real-acceptance-evidence", env: token },
    ],
  });
  keys(workflow, ["name", "on", "permissions", "concurrency", "env", "jobs"]);
  equal(workflow.name, "Real acceptance qualification");
  equal(workflow.env, { DEV_UID: "1001", DEV_GID: "1001" });
  walk(value, ["real-acceptance.yml"]);
}
