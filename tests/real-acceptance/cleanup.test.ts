import { expect, it } from "vitest";
import { qualify } from "../../scripts/real-acceptance/probe.ts";
import { composition } from "./support.ts";
it("TestBR466_probe_write_uncertainty_and_cleanup", async () => {
  for (const owner of [undefined, "foreign"]) {
    const c = composition({ variant: "no-identity", owner });
    const r = await qualify(c.setup, c.provider, c.operator, c.journal);
    expect(r.success).toBe(false);
    expect(c.provider.writes).toEqual([]);
  }
  for (const fault of [
    "intent",
    "dispatch",
    "readback",
    "cleanup",
    "lost-create",
    "residual",
  ] as const) {
    const c = composition({ fault });
    const r = await qualify(c.setup, c.provider, c.operator, c.journal);
    expect(r.success).toBe(false);
    expect(c.provider.writes.filter((w) => w.route === "create")).toHaveLength(
      fault === "intent" || fault === "residual" ? 0 : 1,
    );
    if (fault === "cleanup") expect(r.cleanup).toBe("unresolved");
    const before = c.provider.writes.length;
    if (r.cleanup === "unresolved") {
      await qualify(c.setup, c.provider, c.operator, c.journal);
      expect(c.provider.writes).toHaveLength(before);
    }
  }
  const c = composition({ unsupported: true });
  const r = await qualify(c.setup, c.provider, c.operator, c.journal);
  expect(r.cleanup).toBe("retained trash/history");
  expect(c.provider.trashed).toBe(true);
});
