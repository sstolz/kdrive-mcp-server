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
  for (const fault of [
    "repo",
    "workflow",
    "event",
    "ref",
    "sha",
    "attempt",
    "job",
    "artifact",
    "window",
    "ambiguous",
    "unreadable",
    "publish",
  ] as const) {
    const bad = githubDouble(summary, fault);
    await expect(publish(summary, bad)).rejects.toThrow();
    if (fault !== "publish") expect(bad.comments).toEqual([]);
  }
  const closed = githubDouble(summary, "closed");
  await publish(summary, closed);
  expect(closed.comments).toEqual([]);
});
