import { expect, it } from "vitest";
import { qualify } from "../../scripts/real-acceptance/probe.ts";
import { composition } from "./support.ts";

function restart(components: ReturnType<typeof composition>) {
  const fresh = composition();
  return qualify(
    components.setup,
    components.provider,
    fresh.operator,
    fresh.journal,
  );
}
it.each(["versions", "trash"] as const)(
  "BR-461 mid-run %s 401 preserves the diagnostic and stops requests",
  async (unauthorizedRoute) => {
    const components = composition();
    const request = components.provider.request.bind(components.provider);
    let afterUnauthorized = false;
    let laterRequests = 0;
    components.provider.request = (...parameters) => {
      if (afterUnauthorized) laterRequests++;
      if (parameters[0] === unauthorizedRoute) {
        afterUnauthorized = true;
        return Promise.resolve({ status: 401 });
      }
      return request(...parameters);
    };
    const result = await qualify(
      components.setup,
      components.provider,
      components.operator,
      components.journal,
    );
    expect(afterUnauthorized).toBe(true);
    expect(result.failure).toBe("token invalid or access lost");
    expect(result.cleanup).toBe("unresolved");
    expect(result.success).toBe(false);
    expect(laterRequests).toBe(0);
    expect(
      components.provider.writes.some((write) => write.route === "create"),
    ).toBe(true);
  },
);
const blockedOwners = [
  { target: 10, owner: undefined },
  { target: 10, owner: "foreign" },
  { target: 11, owner: undefined },
  { target: 11, owner: "foreign" },
].flatMap((testCase) =>
  (["normal", "no-identity"] as const).map((variant) => ({
    ...testCase,
    variant,
  })),
);
it.each(blockedOwners)(
  "TestBR466 owner $owner on $target with $variant blocks writes while reads continue",
  async ({ target, owner, variant }) => {
    const components = composition({ variant });
    const request = components.provider.request.bind(components.provider);
    components.provider.request = async (...parameters) => {
      const reply = await request(...parameters);
      if (parameters[0] === "item" && parameters[2].id === target) {
        return {
          ...reply,
          data: { ...(reply.data as object), user_id: owner },
        };
      }
      return reply;
    };
    const result = await qualify(
      components.setup,
      components.provider,
      components.operator,
      components.journal,
    );
    expect(result).toEqual({
      success: false,
      failure: "refused",
      cleanup: "not needed",
      results: {
        identity: variant === "normal" ? "qualified" : "not qualified",
        inventory: "qualified",
        anchor: "not qualified",
        versions: "not qualified",
        share: "not qualified",
        trash: "not qualified",
        timestamp: "not qualified",
        versionDelete: "not qualified",
        trashPurge: "not qualified",
        B: "pending setup",
      },
    });
    expect(components.provider.calls).toEqual([
      "init",
      "init",
      "item",
      "item",
      "download",
      "children",
      "trash-read",
    ]);
    expect(components.provider.writes).toEqual([]);
    expect(components.journal.entries).toEqual([]);
  },
);
it.each(["9", 9])(
  "BR-466 unqualified identity with matching owner %s allows writes",
  async (owner) => {
    const components = composition({ variant: "no-identity", owner });
    const result = await qualify(
      components.setup,
      components.provider,
      components.operator,
      components.journal,
    );
    expect(result).toMatchObject({
      success: true,
      failure: "none",
      cleanup: "retained trash/history",
    });
    expect(result.results.identity).toBe("not qualified");
    expect(result.results.inventory).toBe("qualified");
    expect(
      components.provider.writes.filter((write) => write.route === "create"),
    ).toHaveLength(1);
  },
);
const faultOutcomes = [
  { fault: "intent", creates: 0, cleanup: "clean" },
  { fault: "dispatch", creates: 1, cleanup: "retained trash/history" },
  { fault: "readback", creates: 1, cleanup: "retained trash/history" },
  { fault: "cleanup", creates: 1, cleanup: "unresolved" },
  { fault: "lost-create", creates: 1, cleanup: "retained trash/history" },
  { fault: "residual", creates: 0, cleanup: "not needed" },
] as const;
it.each(faultOutcomes)(
  "TestBR466_probe_write_uncertainty_and_cleanup: $fault",
  async ({ fault, creates, cleanup }) => {
    const components = composition({ fault });
    const result = await qualify(
      components.setup,
      components.provider,
      components.operator,
      components.journal,
    );
    expect(result).toMatchObject({
      success: false,
      failure: "probe failed",
      cleanup,
    });
    expect(
      components.provider.writes.filter((write) => write.route === "create"),
    ).toHaveLength(creates);
    expect(components.journal.unresolved).toBe(fault === "cleanup");
  },
);
it.each(["cleanup", "residual"] as const)(
  "BR-466 fresh restart refuses provider residual from %s",
  async (fault) => {
    const components = composition({ fault });
    const initial = await qualify(
      components.setup,
      components.provider,
      components.operator,
      components.journal,
    );
    expect(initial.cleanup).toBe(
      fault === "cleanup" ? "unresolved" : "not needed",
    );
    const writesBefore = components.provider.writes.length;
    const requestsBefore = components.provider.calls.length;
    const result = await restart(components);
    expect(result).toMatchObject({
      success: false,
      failure: "probe failed",
      cleanup: "not needed",
    });
    expect(components.provider.calls.slice(requestsBefore).at(-1)).toBe(
      fault === "cleanup" ? "download" : "children",
    );
    expect(components.provider.writes).toHaveLength(writesBefore);
  },
);
it("BR-466 known disposed retained trash permits a fresh restart", async () => {
  const components = composition({ unsupported: true });
  const initial = await qualify(
    components.setup,
    components.provider,
    components.operator,
    components.journal,
  );
  expect(initial).toMatchObject({
    success: true,
    cleanup: "retained trash/history",
  });
  expect(components.provider.trashed).toBe(true);
  const requestsBefore = components.provider.calls.length;
  const result = await restart(components);
  expect(result).toMatchObject({
    success: true,
    failure: "none",
    cleanup: "retained trash/history",
  });
  expect(
    components.provider.calls
      .slice(requestsBefore)
      .filter((route) => route === "trash-read"),
  ).toHaveLength(4);
  expect(
    components.provider.writes.filter((write) => write.route === "create"),
  ).toHaveLength(2);
});
it.each(["incomplete", "unknown-child"])(
  "BR-466 unresolved scoped trash %s blocks a fresh restart",
  async (variant) => {
    const components = composition();
    const request = components.provider.request.bind(components.provider);
    components.provider.request = (...parameters) => {
      if (parameters[0] === "trash-read" && parameters[2].id === undefined) {
        return Promise.resolve({
          status: 200,
          data:
            variant === "incomplete"
              ? []
              : [
                  {
                    id: 99,
                    parent_id: 10,
                    user_id: "9",
                    name: "unknown-child",
                    is_trashed: true,
                  },
                ],
          has_more: variant === "incomplete",
        });
      }
      return request(...parameters);
    };
    const result = await restart(components);
    expect(result).toMatchObject({
      success: false,
      failure: "probe failed",
      cleanup: "not needed",
    });
    expect(components.provider.calls).toContain("children");
    expect(components.provider.writes).toEqual([]);
  },
);
