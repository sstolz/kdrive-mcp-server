import { shareReply } from "./protocol-decisions.ts";
import { expect, it } from "vitest";
import { qualify } from "../../scripts/real-acceptance/probe.ts";
import { composition } from "./support.ts";
import { routeComposition } from "./route-double.ts";

function restart(components: ReturnType<typeof composition>) {
  const fresh = composition();
  return qualify(
    components.setup,
    components.provider,
    fresh.operator,
    fresh.journal,
    components.checks,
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
      components.checks,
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
          data: { ...(reply.data as object), created_by: owner },
        };
      }
      return reply;
    };
    const result = await qualify(
      components.setup,
      components.provider,
      components.operator,
      components.journal,
      components.checks,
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
      components.checks,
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
  { fault: "intent", creates: 0, cleanup: "not needed" },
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
      components.checks,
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
      components.checks,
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
      "children",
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
    components.checks,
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
                    created_by: "9",
                    name: "unknown-child",
                    status: "trashed",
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

const removalFailures = (["share-delete", "trash-purge"] as const).flatMap(
  (route) =>
    ["timeout", "400", "503", "contradiction"].map((fault) => ({
      route,
      fault,
    })),
);
it.each(removalFailures)(
  "BR-466 $route $fault still restores anchor content and mtime",
  async ({ route, fault }) => {
    const c = routeComposition("anchor", "none");
    const request = c.provider.request.bind(c.provider);
    let dispatched = false;
    c.provider.request = async (...parameters) => {
      const [alias, method] = parameters;
      if (alias === route) {
        dispatched = true;
        if (fault === "timeout") throw new Error("lost cleanup response");
        if (fault !== "contradiction") return { status: Number(fault) };
      }
      const reply = await request(...parameters);
      if (dispatched && fault === "contradiction" && method === "GET") {
        if (route === "share-delete" && alias === "share")
          return shareReply(true);
        if (route === "trash-purge" && alias === "trash-read")
          return {
            status: 200,
            data: { id: 12, parent_id: 10, created_by: "9", status: "trashed" },
          };
      }
      return reply;
    };
    const result = await qualify(
      c.setup,
      c.provider,
      c.operator,
      c.journal,
      c.checks,
    );
    expect(dispatched).toBe(true);
    expect(result.success).toBe(false);
    expect(result.failure).toBe("probe failed");
    expect(result.cleanup).toBe(
      route === "share-delete" ? "unresolved" : "retained trash/history",
    );
    expect(c.journal.unresolved).toBe(route === "share-delete");
    expect(
      c.provider.writes.filter((write) => write.id === c.setup.anchor),
    ).toEqual([
      { route: "upload", id: 11 },
      { route: "upload", id: 11 },
      { route: "timestamp", id: 11 },
    ]);
    expect(c.attempted.slice(-4)).toEqual([
      "children:GET",
      "item:GET",
      "download:GET",
      "item:GET",
    ]);
    const signal = new AbortController().signal;
    const item = await request(
      "item",
      "GET",
      { drive: 101, id: 11 },
      undefined,
      signal,
      c.setup.token,
    );
    const content = await request(
      "download",
      "GET",
      { drive: 101, id: 11 },
      undefined,
      signal,
      c.setup.token,
    );
    expect(item.data).toMatchObject({ last_modified_at: c.setup.modified });
    expect(content.content).toBe(c.setup.initial);
  },
);

it.each(["lost-response", "contradicted-readback", "unverifiable"])(
  "BR-466 dispatched share %s is reconciled at its exact reference",
  async (fault) => {
    const c = routeComposition("anchor", "none");
    const request = c.provider.request.bind(c.provider);
    const calls: string[] = [];
    let shareReads = 0;
    c.provider.request = async (...parameters) => {
      const [route, method, params] = parameters;
      calls.push(`${route}:${method}:${params.id ?? "none"}`);
      const reply = await request(...parameters);
      if (route === "share" && method === "POST" && fault === "lost-response")
        throw new Error("share response lost");
      if (route === "share" && method === "GET") {
        shareReads++;
        if (fault === "unverifiable") throw new Error("share unavailable");
        if (fault === "contradicted-readback" && shareReads === 1)
          return shareReply(false);
      }
      return reply;
    };
    const result = await qualify(
      c.setup,
      c.provider,
      c.operator,
      c.journal,
      c.checks,
    );
    expect(result.success).toBe(false);
    expect(result.failure).toBe("probe failed");
    expect(result.results.share).toBe("not run");
    expect(result.cleanup).toBe(
      fault === "unverifiable" ? "unresolved" : "clean",
    );
    expect(c.journal.unresolved).toBe(fault === "unverifiable");
    expect(calls.filter((call) => call.startsWith("share"))).toEqual(
      fault === "unverifiable"
        ? ["share:POST:12", "share:GET:12", "share:GET:12"]
        : fault === "lost-response"
          ? [
              "share:POST:12",
              "share:GET:12",
              "share-delete:DELETE:12",
              "share:GET:12",
            ]
          : [
              "share:POST:12",
              "share:GET:12",
              "share:GET:12",
              "share-delete:DELETE:12",
              "share:GET:12",
            ],
    );
    expect(c.attempted.slice(-4)).toEqual([
      "children:GET",
      "item:GET",
      "download:GET",
      "item:GET",
    ]);
  },
);

it.each(["wrong-name", "anchor-id"])(
  "BR-466 create reply with %s never becomes a mutation or disposal target",
  async (fault) => {
    const c = composition();
    const request = c.provider.request.bind(c.provider);
    let created = false;
    c.provider.request = async (...parameters) => {
      const [route, , params] = parameters;
      const reply = await request(...parameters);
      if (route === "create") {
        created = true;
        return { status: 200, data: { id: fault === "anchor-id" ? 11 : 12 } };
      }
      if (created && route === "item" && params.id === 12)
        return {
          ...reply,
          data: { ...(reply.data as object), name: "wrong-name" },
        };
      if (created && route === "children")
        return { status: 200, data: [], has_more: false };
      return reply;
    };
    const result = await qualify(
      c.setup,
      c.provider,
      c.operator,
      c.journal,
      c.checks,
    );
    expect(result.success).toBe(false);
    expect(result.failure).toBe("probe failed");
    expect(result.cleanup).toBe("unresolved");
    expect(c.journal.unresolved).toBe(true);
    expect(c.provider.writes).toEqual([{ route: "create" }]);
    expect(c.provider.calls.slice(-2)).toEqual(["item", "children"]);
  },
);

const candidateDenials = [
  {
    route: "share",
    changes: { share: "not qualified" },
    cleanup: "clean",
    success: true,
  },
  {
    route: "share-delete",
    changes: { share: "not qualified" },
    cleanup: "unresolved",
    success: false,
  },
  {
    route: "version-delete",
    changes: { versionDelete: "not qualified" },
    cleanup: "clean",
    success: true,
  },
  {
    route: "trash-purge",
    changes: { trashPurge: "not qualified" },
    cleanup: "retained trash/history",
    success: true,
  },
  {
    route: "timestamp",
    changes: { timestamp: "not qualified", anchor: "not qualified" },
    cleanup: "clean",
    success: true,
  },
];
it.each(candidateDenials)(
  "TestBR461 exploratory $route 401 preserves teardown",
  async ({ route, changes, cleanup, success }) => {
    const c = routeComposition("anchor", "none");
    const request = c.provider.request.bind(c.provider);
    let denials = 0;
    c.provider.request = (...parameters) => {
      if (parameters[0] === route && parameters[1] !== "GET") {
        denials++;
        return Promise.resolve({ status: 401 });
      }
      return request(...parameters);
    };
    const result = await qualify(
      c.setup,
      c.provider,
      c.operator,
      c.journal,
      c.checks,
    );
    expect(denials).toBe(1);
    expect(c.operator.tokenLost).toBe(false);
    expect(result).toEqual({
      success,
      cleanup,
      failure: success ? "none" : "probe failed",
      results: {
        identity: "qualified",
        inventory: "qualified",
        anchor: "qualified",
        versions: "qualified",
        share: "qualified",
        trash: "qualified",
        timestamp: "qualified",
        versionDelete: "qualified",
        trashPurge: "qualified",
        B: "pending setup",
        ...changes,
      },
    });
    expect(c.provider.trashed).toBe(true);
    expect(c.attempted.slice(-4)).toEqual([
      "children:GET",
      "item:GET",
      "download:GET",
      "item:GET",
    ]);
  },
);

it.each([8, 9])(
  "TestBR466 retained-trash bound admits exactly eight, count=%s",
  async (count) => {
    const c = composition({ unsupported: true });
    const request = c.provider.request.bind(c.provider);
    const retained = Array.from({ length: count }, (_, index) => ({
      id: 100 + index,
      parent_id: 10,
      created_by: 9,
      name: `qualification-${String(index).padStart(32, "0")}`,
      status: "trashed",
    }));
    c.provider.request = (...parameters) => {
      const [route, , params] = parameters;
      if (route === "trash-read" && params.id !== 12) {
        return Promise.resolve(
          params.id === undefined
            ? { status: 200, data: retained, has_more: false }
            : {
                status: 200,
                data: retained.find((item) => item.id === params.id),
              },
        );
      }
      return request(...parameters);
    };
    const result = await qualify(
      c.setup,
      c.provider,
      c.operator,
      c.journal,
      c.checks,
    );
    expect(result.success).toBe(count === 8);
    expect(result.failure).toBe(count === 8 ? "none" : "probe failed");
    expect(result.cleanup).toBe(
      count === 8 ? "retained trash/history" : "not needed",
    );
    expect(c.provider.writes.map((entry) => entry.route)).toEqual(
      count === 8
        ? ["create", "timestamp", "upload", "share", "trash", "trash-purge"]
        : [],
    );
    expect(c.journal.unresolved).toBe(false);
  },
);
