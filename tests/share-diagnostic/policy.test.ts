import { exerciseCheckoutPin } from "../helpers/checkout-pin.js";
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { parse } from "yaml";
import { validatePolicy } from "../../scripts/real-acceptance/policy.ts";
import { DIAGNOSTIC_WORKFLOW } from "../../scripts/share-diagnostic/workflow.ts";
import { diagnosticRoute } from "../../scripts/share-diagnostic/routes.ts";
it("BR-015 deviation (#87 diagnostic): admits only the exact protected diagnostic workflow", () => {
  const workflow: unknown = parse(
    readFileSync(".github/workflows/share-diagnostic.yml", "utf8"),
  );
  expect(workflow).toEqual(DIAGNOSTIC_WORKFLOW);
  expect(() => {
    validatePolicy({ "share-diagnostic.yml": workflow });
  }).not.toThrow();
  expect(() => {
    validatePolicy({ "other.yml": workflow });
  }).toThrow();
  for (const change of [
    "guard",
    "permission",
    "schedule",
    "command",
    "secrets",
    "concurrency",
    "action",
  ]) {
    const altered = structuredClone(DIAGNOSTIC_WORKFLOW);
    const job = altered.jobs["share-diagnostic"];
    if (change === "guard") job.if = "always()";
    if (change === "permission") job.permissions.contents = "write";
    if (change === "schedule")
      Object.assign(altered.on, { schedule: [{ cron: "0 * * * *" }] });
    if (change === "command")
      job.steps.push({ run: "make real-acceptance", "timeout-minutes": 15 });
    if (change === "secrets")
      Object.assign(job, {
        env: { ACCEPTANCE_A_TOKEN: "${{ secrets.ACCEPTANCE_A_TOKEN }}" },
      });
    if (change === "concurrency")
      altered.concurrency["cancel-in-progress"] = true;
    if (change === "action") job.steps[0]!.uses = "actions/checkout@main";
    expect(() => {
      validatePolicy({ "share-diagnostic.yml": altered });
    }).toThrow();
  }
});
it("limits routes to validated positive coordinates and encoded bounded cursors", () => {
  expect(
    diagnosticRoute("scoped", { drive: 123, cursor: "x&injected=y" }).route
      .target,
  ).toContain("cursor=x%26injected%3Dy");
  for (const id of [0, -1, Number.NaN, Number.MAX_SAFE_INTEGER + 1]) {
    expect(() =>
      diagnosticRoute("revoke", { drive: 1, id: 2, user: id }),
    ).toThrow();
    expect(() => diagnosticRoute("item", { drive: id, id: 2 })).toThrow();
  }
  expect(() =>
    diagnosticRoute("unscoped", { cursor: "x".repeat(1025) }),
  ).toThrow();
});

it("TestBR485_v1_verified_checkout_pin", () => {
  exerciseCheckoutPin(
    parse(readFileSync(".github/workflows/share-diagnostic.yml", "utf8")),
    (value) => {
      validatePolicy({ "share-diagnostic.yml": value });
    },
  );
});
