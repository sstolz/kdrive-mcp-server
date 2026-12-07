import { exerciseCheckoutPin } from "../helpers/checkout-pin.js";
import { createHash } from "node:crypto";
import { readFileSync, readdirSync } from "node:fs";
import { expect, it, vi } from "vitest";
import { parse } from "yaml";
import {
  admission,
  object,
  type Admission,
  REPOSITORY,
} from "../../scripts/real-acceptance/admission.ts";
import {
  validatePolicy,
  validateQualification,
} from "../../scripts/real-acceptance/policy.ts";
import { runQualification } from "../../scripts/real-acceptance/runtime.ts";
import { admitted, composition, policy, runtimeDeps } from "./support.ts";

it("TestBR460_admission_and_environment_matrix", async () => {
  const events: string[] = [];
  expect(
    await admission(
      admitted(),
      (route) => {
        events.push(route);
        return Promise.resolve(policy(route));
      },
      (status) => {
        events.push(status);
      },
    ),
  ).toBe("admitted");
  expect(events.at(-1)).toBe("qualified");
  for (const change of [
    { repository: "fork/repo" },
    { event: "pull_request" },
    { event: "pull_request_target" },
    { ref: "refs/tags/v1" },
    { ref: "refs/heads/other" },
    { clean: false },
    { sha: "b".repeat(40) },
    { main: "b".repeat(40) },
    { head: "b".repeat(40) },
    { event: "schedule" },
  ]) {
    const input: Admission = { ...admitted(), ...change };
    await expect(
      admission(
        input,
        (route) => Promise.resolve(policy(route)),
        () => undefined,
      ),
    ).rejects.toThrow();
  }
  for (const value of [
    undefined,
    {},
    {
      deployment_branch_policy: {
        protected_branches: true,
        custom_branch_policies: false,
      },
    },
  ])
    await expect(
      admission(
        admitted(),
        () => Promise.resolve(value),
        () => undefined,
      ),
    ).rejects.toThrow();
  expect(REPOSITORY).toBe("sstolz/kdrive-mcp-server");
});
it.each([
  "wildcard",
  "multiple",
  "required-reviewers",
  "missing-branch-endpoint",
])(
  "BR-460 rejects environment policy mutation %s before loading absent A",
  async (mutation) => {
    const dependencies = runtimeDeps(composition());
    const events: string[] = [];
    dependencies.api = (route) => {
      events.push(route);
      if (route.endsWith("deployment-branch-policies")) {
        if (mutation === "missing-branch-endpoint") {
          return Promise.reject(new Error("not found"));
        }
        if (mutation === "wildcard") {
          return Promise.resolve({
            total_count: 1,
            branch_policies: [{ name: "*", type: "branch" }],
          });
        }
        if (mutation === "multiple") {
          return Promise.resolve({
            total_count: 2,
            branch_policies: [
              { name: "main", type: "branch" },
              { name: "other", type: "branch" },
            ],
          });
        }
      }
      if (mutation === "required-reviewers") {
        return Promise.resolve({
          ...object(policy(route)),
          protection_rules: [{ type: "required_reviewers" }],
        });
      }
      return Promise.resolve(policy(route));
    };
    dependencies.load = () => {
      events.push("absent A");
      throw new Error("absent A");
    };
    const result = await runQualification(dependencies);
    expect(result).toMatchObject({
      success: false,
      policy: "refused",
      failure: "refused",
      cleanup: "not needed",
    });
    expect(events).not.toContain("absent A");
    expect(events).toHaveLength(mutation === "required-reviewers" ? 1 : 2);
  },
);
it("BR-460 qualified policy is recorded before absent-A refusal", async () => {
  const dependencies = runtimeDeps(composition());
  const events: string[] = [];
  dependencies.api = (route) => {
    events.push(
      route.endsWith("deployment-branch-policies")
        ? "branch policy"
        : "environment policy",
    );
    return Promise.resolve(policy(route));
  };
  dependencies.load = () => {
    events.push("absent A");
    throw new Error("absent A");
  };
  const result = await runQualification(dependencies);
  expect(events).toEqual(["environment policy", "branch policy", "absent A"]);
  expect(result).toMatchObject({
    policy: "qualified",
    success: false,
    failure: "refused",
    cleanup: "not needed",
  });
});
const workflow = (): unknown =>
  parse(readFileSync(".github/workflows/real-acceptance.yml", "utf8"));
it("TestBR463_v4_closed_qualification_workflow_and_pin_only_release_delta", () => {
  expect(() => {
    validateQualification(workflow());
  }).not.toThrow();
  assertReleasePinDelta();
  const text = JSON.stringify(workflow());
  for (const [from, to] of [
    ["qualification", "baseline"],
    ["ubuntu-24.04", "self-hosted"],
    ["real-acceptance-fixtures", "other"],
    ['"cancel-in-progress":false', '"cancel-in-progress":true'],
    ['"timeout-minutes":55', '"timeout-minutes":45'],
    ['"timeout-minutes":55', '"timeout-minutes":53'],
    ['"timeout-minutes":35', '"timeout-minutes":33'],
    ['"timeout-minutes":35', '"timeout-minutes":25'],
    ['"timeout-minutes":35', '"timeout-minutes":34'],
    ['"persist-credentials":false', '"persist-credentials":true'],
    ['"permissions":{}', '"permissions":{"contents":"write"}'],
    ['"contents":"read"', '"contents":"write"'],
    [
      "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1",
      "actions/checkout@main",
    ],
    ['"ref":"${{ github.sha }}"', '"ref":"main"'],
  ]) {
    expect(() => {
      validateQualification(JSON.parse(text.replaceAll(from!, to!)));
    }).toThrow();
  }
});
it("BR-463 rejects scheduled qualification triggers", () => {
  const scheduled = object(workflow());
  scheduled.on = { ...object(scheduled.on), schedule: [{ cron: "0 0 * * *" }] };
  expect(() => {
    validateQualification(scheduled);
  }).toThrow("workflow policy");
});
it("TestBR015_v12_acceptance_secret_policy", () => {
  const all = Object.fromEntries(
    readdirSync(".github/workflows")
      .filter((name) => /\.ya?ml$/u.test(name))
      .map((name) => [
        name,
        parse(readFileSync(`.github/workflows/${name}`, "utf8")) as unknown,
      ]),
  );
  expect(() => {
    validatePolicy(all);
  }).not.toThrow();
  for (const [value, error] of [
    ["${{ toJSON(secrets) }}", "secret policy"],
    ["${{ join(secrets.*, ',') }}", "secret policy"],
    ["${{ secrets['ACCEPTANCE_A_TOKEN'] }}", "secret policy"],
    ["${{ secrets[inputs.key] }}", "secret policy"],
    ["${{ secrets.ACCEPTANCE_A_TOKEN }}", "acceptance secret policy"],
  ] as const) {
    expect(() => {
      validatePolicy({
        ...all,
        "bad.yml": { jobs: { other: { steps: [{ env: { BAD: value } }] } } },
      });
    }).toThrow(error);
  }
  for (const environment of [
    "real-acceptance",
    { name: "real-acceptance" },
    { name: "${{ 'real-acceptance' }}" },
  ]) {
    expect(() => {
      validatePolicy({
        ...all,
        "bad.yml": { jobs: { other: { environment } } },
      });
    }).toThrow("environment policy");
  }
  expect(() => {
    validatePolicy({
      ...all,
      "bad.yml": {
        jobs: { reusable: { uses: "./x.yml", secrets: "inherit" } },
      },
    });
  }).toThrow("secret policy");
});

function assertReleasePinDelta(): void {
  const release = readFileSync(".github/workflows/release.yml", "utf8");
  const pin = "actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1";
  expect(release.split(pin)).toHaveLength(6);
  const restored = release.replaceAll(
    pin,
    "actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683",
  );
  expect(createHash("sha256").update(restored).digest("hex")).toBe(
    "1d9e7e028235ea6736a538d82a065748fe3b59f5831892dded5f4cc6a9d85fcf",
  );
  expect(createHash("sha256").update(release).digest("hex")).toBe(
    "b40769cfbde71e0286e22d2a5726e023627a13c9019c91a1c264208064f382f3",
  );
}
it("BR-463 v4 release workflow admits only five checkout pin substitutions", () => {
  assertReleasePinDelta();
});

it.each([
  "ACCEPTANCE_A_IDENTITY",
  "ACCEPTANCE_A_DRIVES",
  "ACCEPTANCE_PROBE",
  "ACCEPTANCE_B_TOKEN",
  "ACCEPTANCE_B_EMAIL",
  "ACCEPTANCE_A_EMAIL",
  "ACCEPTANCE_B_IDENTITY",
  "ACCEPTANCE_B_DRIVES",
])("TestBR015_v12_acceptance_secret_policy", (secret) => {
  const parsed = object(workflow());
  const jobs = object(parsed.jobs);
  const runtime = object(jobs["real-acceptance"]);
  const steps = runtime.steps as Record<string, unknown>[];
  const provision = steps.find((step) =>
    JSON.stringify(step).includes("secrets.ACCEPTANCE_A_TOKEN"),
  );
  expect(provision).toBeDefined();
  provision!.env = {
    ...object(provision!.env),
    LEGACY: "${{ secrets." + secret + " }}",
  };
  expect(() => {
    validatePolicy({ "real-acceptance.yml": parsed });
  }).toThrow();
});
it.each(["ACCEPTANCE_A_TOKEN", "ACCEPTANCE_B_TOKEN"])(
  "TestBR015_v12_acceptance_secret_policy misplaced %s",
  (secret) => {
    for (const event of ["pull_request", "workflow_dispatch"]) {
      const parsed = {
        on: event,
        jobs: {
          other: { steps: [{ env: { BAD: "${{ secrets." + secret + " }}" } }] },
        },
      };
      expect(() => {
        validatePolicy({ "other.yml": parsed });
      }).toThrow();
    }
  },
);

function canonicalDiagnostic(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalDiagnostic);
  if (value && typeof value === "object")
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalDiagnostic(object(value)[key])]),
    );
  return value;
}
it("TestBR015_v13_admits_only_checkout_pin_delta", async () => {
  const original: unknown = parse(
    readFileSync(".github/workflows/share-diagnostic.yml", "utf8"),
  );
  const digest = createHash("sha256")
    .update(JSON.stringify(canonicalDiagnostic(original)))
    .digest("hex");
  expect(digest).toBe(
    "427a1c2be09b7392932db3e5c61631552a8d84c7945081fede0db783b1558dad",
  );
  expect(() => {
    validatePolicy({ "share-diagnostic.yml": original });
  }).not.toThrow();
  const modified = { ...object(original), name: "Changed diagnostic" };
  vi.resetModules();
  vi.doMock("../../scripts/share-diagnostic/workflow.ts", () => ({
    DIAGNOSTIC_WORKFLOW: modified,
  }));
  try {
    const policy = await import("../../scripts/real-acceptance/policy.ts");
    expect(() => {
      policy.validatePolicy({ "share-diagnostic.yml": modified });
    }).toThrow();
    expect(() => {
      policy.validatePolicy({ "share-diagnostic.yml": original });
    }).toThrow();
  } finally {
    vi.doUnmock("../../scripts/share-diagnostic/workflow.ts");
    vi.resetModules();
  }
});

it("TestBR485_v1_verified_checkout_pin", () => {
  exerciseCheckoutPin(workflow(), validateQualification);
});
