import { expect, it } from "vitest";
import { qualify, boundary } from "../../scripts/real-acceptance/probe.ts";
import { composition } from "./support.ts";
it("TestBR464_A_only_route_qualification", async () => {
  const c = composition();
  const result = await qualify(c.setup, c.provider, c.operator, c.journal);
  expect(result.results).toMatchObject({
    identity: "qualified",
    inventory: "qualified",
    anchor: "qualified",
    versions: "qualified",
    share: "qualified",
    trash: "qualified",
    timestamp: "qualified",
    B: "pending setup",
  });
  expect(result.success).toBe(true);
  expect(
    c.provider.writes
      .filter((w) => w.id === c.setup.anchor)
      .map((w) => w.route),
  ).toEqual(["upload", "upload", "timestamp"]);
  const unsupported = composition({ unsupported: true });
  expect(
    (
      await qualify(
        unsupported.setup,
        unsupported.provider,
        unsupported.operator,
        unsupported.journal,
      )
    ).results.share,
  ).toBe("not qualified");
});
it("TestBR465_identity_and_reachable_drive_equality", async () => {
  for (const variant of [
    "normal",
    "no-identity",
    "extra-drive",
    "missing-drive",
    "identity-mismatch",
    "truncated",
    "duplicate",
  ] as const) {
    const c = composition({ variant });
    const run = boundary(c.setup, c.provider, c.operator);
    if (["normal", "no-identity"].includes(variant))
      expect(await run).toMatchObject({
        inventory: "qualified",
        identity: variant === "normal" ? "qualified" : "not qualified",
      });
    else await expect(run).rejects.toThrow();
    expect(c.provider.writes).toEqual([]);
  }
});
