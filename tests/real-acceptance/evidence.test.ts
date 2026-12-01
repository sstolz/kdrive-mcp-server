import { expect, it } from "vitest";
import { publish } from "../../scripts/real-acceptance/evidence.ts";
import { composition, runtimeDeps, githubDouble } from "./support.ts";
import { runQualification } from "../../scripts/real-acceptance/runtime.ts";
it("TestBR469_publisher_provenance_and_fixed_destination", async () => {
  const summary = await runQualification(runtimeDeps(composition()));
  const good = githubDouble(summary);
  await publish(summary, good);
  expect(good.comments).toHaveLength(1);
  expect(good.comments[0]).toContain(
    "87-qualification-123.1-real-acceptance-workflow",
  );
  for (const [fault, error] of [
    ["repo", "provenance"],
    ["workflow", "provenance"],
    ["event", "provenance"],
    ["ref", "provenance"],
    ["sha", "provenance"],
    ["attempt", "provenance"],
    ["job", "missing runtime"],
    ["artifact", "provenance"],
    ["window", "artifact attempt"],
    ["ambiguous", "incomplete jobs"],
    ["unreadable", "unavailable"],
    ["publish", "publish failed"],
  ] as const) {
    const bad = githubDouble(summary, fault);
    await expect(publish(summary, bad)).rejects.toThrow(error);
    expect(bad.comments).toEqual([]);
    expect(bad.rendered).toHaveLength(fault === "publish" ? 1 : 0);
  }
  const closed = githubDouble(summary, "closed");
  await publish(summary, closed);
  expect(closed.comments).toEqual([]);
});

it.each([
  { fault: "overlapping-windows", error: "artifact attempt" },
  { fault: "earlier-window", error: "artifact attempt" },
] as const)(
  "BR-469 attempt 2 refuses $fault binding",
  async ({ fault, error }) => {
    const summary = {
      ...(await runQualification(runtimeDeps(composition()))),
      attempt: 2,
    };
    const bad = githubDouble(summary, fault);
    await expect(publish(summary, bad)).rejects.toThrow(error);
    expect(bad.comments).toEqual([]);
    expect(bad.rendered).toEqual([]);
  },
);
it("BR-469 attempt 2 publishes its uniquely bound artifact", async () => {
  const summary = {
    ...(await runQualification(runtimeDeps(composition()))),
    attempt: 2,
  };
  const good = githubDouble(summary);
  await publish(summary, good);
  expect(good.comments).toHaveLength(1);
  expect(good.rendered).toHaveLength(1);
  expect(good.comments[0]).toBe(JSON.stringify({ body: good.rendered[0] }));
  expect(good.rendered[0]).toContain(
    "87-qualification-123.2-real-acceptance-workflow",
  );
});
