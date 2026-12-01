import { isDeepStrictEqual } from "node:util";
import { object, REPOSITORY } from "./admission.ts";
export const GUARD = `github.repository == '${REPOSITORY}' && github.event_name == 'workflow_dispatch' && github.ref == 'refs/heads/main' && inputs.mode == 'qualification'`;
export const CHECKOUT =
  "actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683";
export const UPLOAD =
  "actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02";
export const DOWNLOAD =
  "actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093";
export const SECRET_NAMES = [
  "ACCEPTANCE_A_TOKEN",
  "ACCEPTANCE_A_IDENTITY",
  "ACCEPTANCE_A_DRIVES",
  "ACCEPTANCE_PROBE",
  "ACCEPTANCE_B_TOKEN",
  "ACCEPTANCE_B_IDENTITY",
  "ACCEPTANCE_B_DRIVES",
] as const;
function keys(value: Record<string, unknown>, names: string[]) {
  if (Object.keys(value).some((n) => !names.includes(n)))
    throw new Error("workflow keys");
}
function equal(actual: unknown, expected: unknown) {
  if (!isDeepStrictEqual(actual, expected)) throw new Error("workflow policy");
}
/** BR-015 v8: traverse parsed forms, including reusable jobs and expressions. */
export function validatePolicy(workflows: Record<string, unknown>) {
  for (const [file, value] of Object.entries(workflows)) {
    if (file === "real-acceptance.yml") validateQualification(value);
    else walk(value, [file]);
  }
}
function walk(value: unknown, path: string[]) {
  if (typeof value === "string") {
    const text = value.replaceAll(/\s/gu, "");
    if (
      /tojson\(secrets\)|secrets\[/iu.test(text) ||
      (path.at(-1) === "secrets" && text.toLowerCase() === "inherit")
    )
      throw new Error("secret policy");
    if (
      path.includes("environment") &&
      (text.includes("${{") || text.toLowerCase() === "real-acceptance") &&
      !(
        path[0] === "real-acceptance.yml" &&
        path[2] === "real-acceptance" &&
        text.toLowerCase() === "real-acceptance"
      )
    )
      throw new Error("environment policy");
    const refs = [...text.matchAll(/\bsecrets\.([A-Za-z_][A-Za-z_0-9]*)/giu)];
    for (const ref of refs) {
      if (!ref[1]?.toUpperCase().startsWith("ACCEPTANCE_")) continue;
      if (
        path[0] !== "real-acceptance.yml" ||
        path[2] !== "real-acceptance" ||
        !path.includes("steps") ||
        !path.includes("env") ||
        !SECRET_NAMES.includes(ref[1] as (typeof SECRET_NAMES)[number]) ||
        path.at(-1) !== ref[1] ||
        value !== `\u0024{{ secrets.${ref[1]} }}` ||
        path[4] !== "4"
      )
        throw new Error("acceptance secret policy");
    }
  } else if (Array.isArray(value))
    value.forEach((v, i) => walk(v, [...path, String(i)]));
  else if (value && typeof value === "object")
    for (const [key, child] of Object.entries(value))
      walk(child, [...path, key]);
}
export function validateQualification(value: unknown) {
  const w = object(value);
  equal(w.on, {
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
  equal(w.permissions, {});
  equal(w.concurrency, {
    group: "real-acceptance-fixtures",
    "cancel-in-progress": false,
  });
  const jobs = object(w.jobs);
  equal(Object.keys(jobs), ["real-acceptance", "acceptance-evidence"]);
  for (const [name, raw] of Object.entries(jobs)) {
    const j = object(raw);
    equal(j["runs-on"], "ubuntu-24.04");
    equal(j["timeout-minutes"], name === "real-acceptance" ? 45 : 5);
    equal(j.if, name === "real-acceptance" ? GUARD : `always() && ${GUARD}`);
    equal(
      j.permissions,
      name === "real-acceptance"
        ? { contents: "read", actions: "read" }
        : { contents: "read", actions: "read", issues: "write" },
    );
    equal(
      j.environment,
      name === "real-acceptance" ? "real-acceptance" : undefined,
    );
    if (name === "acceptance-evidence") equal(j.needs, ["real-acceptance"]);
    if (!Array.isArray(j.steps)) throw new Error("steps");
    const steps = j.steps as unknown[];
    for (const rawStep of steps) {
      const s = object(rawStep);
      if (
        s.uses !== undefined &&
        ![CHECKOUT, UPLOAD, DOWNLOAD].includes(String(s.uses))
      )
        throw new Error("action policy");
      if (s.uses === CHECKOUT)
        equal(s.with, {
          ref: "${{ github.sha }}",
          "persist-credentials": false,
          "fetch-depth": 0,
        });
      if (
        s.run !== undefined &&
        ![
          "make release-setup",
          "make build",
          "make real-acceptance-admit",
          "make real-acceptance MODE=qualification",
          "make real-acceptance-finalize",
          "make real-acceptance-evidence",
        ].includes(String(s.run))
      )
        throw new Error("command policy");
    }
    if (name === "acceptance-evidence" && /secrets\b/u.test(JSON.stringify(j)))
      throw new Error("publisher secret");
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
    SECRET_NAMES.map((n) => [n, "${{ secrets." + n + " }}"]),
  );
  equal(jobs["real-acceptance"], {
    "runs-on": "ubuntu-24.04",
    if: GUARD,
    environment: "real-acceptance",
    permissions: { contents: "read", actions: "read" },
    "timeout-minutes": 45,
    steps: [
      checkout,
      { run: "make release-setup", "timeout-minutes": 6 },
      { run: "make build", "timeout-minutes": 2 },
      { run: "make real-acceptance-admit", "timeout-minutes": 2, env: token },
      {
        run: "make real-acceptance MODE=qualification",
        "timeout-minutes": 25,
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
  keys(w, ["name", "on", "permissions", "concurrency", "env", "jobs"]);
  equal(w.name, "Real acceptance qualification");
  equal(w.env, { DEV_UID: "1001", DEV_GID: "1001" });
  walk(value, ["real-acceptance.yml"]);
}
