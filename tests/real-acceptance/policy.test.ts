import { readFileSync, readdirSync } from "node:fs";
import { expect, it } from "vitest";
import { parse } from "yaml";
import {
  admission,
  type Admission,
  REPOSITORY,
} from "../../scripts/real-acceptance/admission.ts";
import {
  validatePolicy,
  validateQualification,
} from "../../scripts/real-acceptance/policy.ts";
import { admitted, policy } from "./support.ts";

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
const workflow = (): unknown =>
  parse(readFileSync(".github/workflows/real-acceptance.yml", "utf8"));
it("TestBR463_closed_qualification_workflow", () => {
  expect(() => {
    validateQualification(workflow());
  }).not.toThrow();
  const text = JSON.stringify(workflow());
  for (const [from, to] of [
    ["qualification", "baseline"],
    ["ubuntu-24.04", "self-hosted"],
    ["real-acceptance-fixtures", "other"],
    ['"cancel-in-progress":false', '"cancel-in-progress":true'],
    ['"timeout-minutes":45', '"timeout-minutes":40'],
    ['"persist-credentials":false', '"persist-credentials":true'],
  ]) {
    expect(() => {
      validateQualification(JSON.parse(text.replaceAll(from!, to!)));
    }).toThrow();
  }
});
it("TestBR015_v8_acceptance_secret_policy", () => {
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
  for (const value of [
    "${{ toJSON(secrets) }}",
    "${{ secrets['ACCEPTANCE_A_TOKEN'] }}",
    "${{ secrets[inputs.key] }}",
    "${{ secrets.ACCEPTANCE_A_TOKEN }}",
  ]) {
    expect(() => {
      validatePolicy({
        ...all,
        "bad.yml": { jobs: { other: { steps: [{ env: { BAD: value } }] } } },
      });
    }).toThrow();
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
    }).toThrow();
  }
  expect(() => {
    validatePolicy({
      ...all,
      "bad.yml": {
        jobs: { reusable: { uses: "./x.yml", secrets: "inherit" } },
      },
    });
  }).toThrow();
});
