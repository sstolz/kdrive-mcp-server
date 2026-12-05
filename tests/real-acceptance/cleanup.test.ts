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
  );
}
it.each(["versions", "trash"] as const)(
  "BR-461 mid-run %s 401 uses the reviewed method/route classification",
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
    expect(result.failure).toBe(
      unauthorizedRoute === "versions"
        ? "none"
        : "token invalid or access lost",
    );
    expect(result.cleanup).toBe(
      unauthorizedRoute === "versions"
        ? "retained trash/history"
        : "unresolved",
    );
    expect(result.success).toBe(unauthorizedRoute === "versions");
    expect(components.operator.tokenLost).toBe(unauthorizedRoute === "trash");
    if (unauthorizedRoute === "versions") {
      expect(result.results.versions).toBe("not qualified");
      expect(laterRequests).toBeGreaterThan(0);
      expect(components.provider.trashed).toBe(true);
    } else expect(laterRequests).toBe(0);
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
    );
    expect(result).toEqual({
      shareAbsence: expect.any(String) as unknown,
      shareCleanupAbsence: expect.any(String) as unknown,
      mutationFailureStatus: expect.any(Object) as unknown,
      identityBinding: variant === "normal" ? "init-match" : "not-attempted",
      fieldPresence: expect.any(Object) as unknown,
      success: false,
      failure: "probe failed",
      cleanup: "not needed",
      results: {
        identity: variant === "normal" ? "qualified" : "not qualified",
        inventory: "qualified",
        anchor: "not run",
        versions: "not run",
        share: "not run",
        trash: "not run",
        timestamp: "not run",
        versionDelete: "not run",
        trashPurge: "not run",
        B: "pending setup",
      },
    });
    expect(components.provider.calls).toEqual([
      "init",
      "children",
      "item",
      "children",
      "item",
      ...(target === 11 ? ["children", "item"] : []),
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
    expect(result.results.identity).toBe("qualified");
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
  // Four capacity reads, four disposal/control reads, one purge-target read.
  expect(
    components.provider.calls
      .slice(requestsBefore)
      .filter((route) => route === "trash-read"),
  ).toHaveLength(9);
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
                    drive_id: 101,
                    type: "file",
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
    const result = await qualify(c.setup, c.provider, c.operator, c.journal);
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
      { route: "timestamp", id: 11 },
    ]);
    // Restoration verifies the anchor once; the clean final state then lists
    // the prefix without re-verifying the anchor (87-code-decision-4-fable F1).
    expect(c.attempted.slice(-3)).toEqual(
      route === "share-delete"
        ? ["timestamp:POST", "item:GET", "download:GET"]
        : ["item:GET", "download:GET", "children:GET"],
    );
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
        if (fault === "unverifiable" && shareReads > 1)
          throw new Error("share unavailable");
        if (fault === "contradicted-readback" && shareReads === 2)
          return shareReply(false);
      }
      return reply;
    };
    const result = await qualify(c.setup, c.provider, c.operator, c.journal);
    expect(result.success).toBe(fault === "lost-response");
    expect(result.failure).toBe(
      fault === "lost-response" ? "none" : "probe failed",
    );
    expect(result.results.share).toBe("not qualified");
    expect(result.cleanup).toBe(
      fault === "unverifiable" ? "unresolved" : "clean",
    );
    expect(c.journal.unresolved).toBe(fault === "unverifiable");
    const sharedCalls = calls.filter((call) => call.startsWith("share"));
    expect(sharedCalls).toEqual(
      fault === "lost-response"
        ? [
            "share:GET:12",
            "share:POST:12",
            "share:GET:12",
            "share-delete:DELETE:12",
            "share:GET:12",
          ]
        : [
            "share:GET:12",
            "share:POST:12",
            "share:GET:12",
            "share:GET:12",
            "share-delete:DELETE:12",
            "share:GET:12",
          ],
    );
    // Restoration verifies the anchor once; the clean final state then lists
    // the prefix without re-verifying the anchor (87-code-decision-4-fable F1).
    expect(c.attempted.slice(-3)).toEqual(
      fault === "unverifiable"
        ? ["timestamp:POST", "item:GET", "download:GET"]
        : ["item:GET", "download:GET", "children:GET"],
    );
    expect(
      await request(
        "item",
        "GET",
        { drive: 101, id: 11 },
        undefined,
        new AbortController().signal,
        c.setup.token,
      ),
    ).toMatchObject({ data: { last_modified_at: c.setup.modified } });
    expect(
      await request(
        "download",
        "GET",
        { drive: 101, id: 11 },
        undefined,
        new AbortController().signal,
        c.setup.token,
      ),
    ).toMatchObject({ content: c.setup.initial });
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
    const result = await qualify(c.setup, c.provider, c.operator, c.journal);
    expect(result.success).toBe(false);
    expect(result.failure).toBe("probe failed");
    expect(result.cleanup).toBe("unresolved");
    expect(c.journal.unresolved).toBe(true);
    expect(c.provider.writes).toEqual([{ route: "create" }]);
    expect(c.provider.calls.slice(-2)).toEqual(["children", "children"]);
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
    changes: { timestamp: "not qualified", anchor: "not run" },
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
    const result = await qualify(c.setup, c.provider, c.operator, c.journal);
    expect(denials).toBe(1);
    expect(c.operator.tokenLost).toBe(false);
    expect(result).toEqual({
      shareAbsence: expect.any(String) as unknown,
      shareCleanupAbsence: expect.any(String) as unknown,
      mutationFailureStatus: expect.any(Object) as unknown,
      identityBinding: "init-match",
      fieldPresence: expect.any(Object) as unknown,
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
    // Restoration verifies the anchor once; the clean final state then lists
    // the prefix without re-verifying it (87-code-decision-4-fable F1). With
    // the timestamp setter unqualified the anchor is never written, so only
    // the final state verifies it, after listing the prefix.
    const finalCalls: Record<string, string[]> = {
      "share-delete": ["timestamp:POST", "item:GET", "download:GET"],
      timestamp: ["children:GET", "item:GET", "download:GET"],
    };
    expect(c.attempted.slice(-3)).toEqual(
      finalCalls[route] ?? ["item:GET", "download:GET", "children:GET"],
    );
    expect(
      await request(
        "item",
        "GET",
        { drive: 101, id: 11 },
        undefined,
        new AbortController().signal,
        c.setup.token,
      ),
    ).toMatchObject({ data: { last_modified_at: c.setup.modified } });
  },
);

it.each([8, 9])(
  "TestBR466 retained-trash capacity reserves a child slot, retained=%s",
  async (count) => {
    const c = composition({ unsupported: true });
    const request = c.provider.request.bind(c.provider);
    const retained = Array.from({ length: count }, (_, index) => ({
      id: 100 + index,
      drive_id: 101,
      type: "file",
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
    const result = await qualify(c.setup, c.provider, c.operator, c.journal);
    expect(result.success).toBe(false);
    expect(result.failure).toBe("probe failed");
    expect(result.cleanup).toBe("not needed");
    expect(c.provider.writes).toEqual([]);
    expect(c.journal.unresolved).toBe(false);
  },
);

import {
  v2Composition,
  retained,
  prefixName,
  anchorName,
  canonical,
  canonicalTime,
  jsonReply,
} from "./v2-double.ts";

it.each([false, true])(
  "TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation",
  async (bootstrap) => {
    const c = v2Composition({ bootstrap });
    const result = await c.summary();
    expect(result).toMatchObject({
      success: true,
      identityBinding: "first-create-bound",
    });
    const prefix = [...c.items.values()].filter(
      (item) => item.name === prefixName,
    );
    const anchor = [...c.items.values()].filter(
      (item) => item.name === anchorName,
    );
    expect(prefix).toHaveLength(1);
    expect(anchor).toHaveLength(1);
    expect(c.content.get(Number(anchor[0]!.id))).toBe(canonical);
    expect(anchor[0]!.last_modified_at).toBe(canonicalTime);
    const creates = c.writes.filter(
      (call) => call.route === "create" && call.params.name !== anchorName,
    );
    expect(creates).toHaveLength(1);
    const bindingCreate = c.calls.findIndex(
      (call) =>
        call.route === (bootstrap ? "directory" : "create") &&
        call.method === "POST",
    );
    const returnedId = c.journal.entries.find(
      (entry) => entry.route === "timestamp",
    )?.params.id;
    const bindingRead = c.calls.findIndex(
      (call, index) =>
        index > bindingCreate &&
        call.route === "item" &&
        call.params.id === (bootstrap ? Number(prefix[0]!.id) : returnedId),
    );
    expect(bindingRead).toBeGreaterThan(bindingCreate);
    for (const [index, call] of c.calls.entries()) {
      if (
        [
          "versions",
          "share",
          "timestamp",
          "version-delete",
          "trash-purge",
        ].includes(call.route)
      )
        expect(index).toBeGreaterThan(bindingRead);
    }
    if (bootstrap) {
      expect(
        c.writes.filter((call) => call.route === "directory"),
      ).toHaveLength(1);
      expect(
        c.writes.filter(
          (call) => call.route === "create" && call.params.name === anchorName,
        ),
      ).toHaveLength(1);
    } else {
      expect(c.writes.filter((call) => call.route === "directory")).toEqual([]);
      expect(
        c.writes.filter(
          (call) => call.route === "create" && call.params.name === anchorName,
        ),
      ).toEqual([]);
    }
  },
);

it.each([
  "content",
  "timestamp",
  "owner",
  "type",
  "parent",
  "cycle",
  "gap",
  "duplicate-prefix",
  "duplicate-anchor",
  "live-child",
])(
  "TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation",
  async (variant) => {
    const c = v2Composition();
    if (variant === "content") c.content.set(11, "changed-canary");
    if (variant === "timestamp")
      c.items.get(11)!.last_modified_at = canonicalTime + 1;
    if (variant === "owner") c.items.get(10)!.created_by = 88;
    if (variant === "type") c.items.get(10)!.type = "file";
    if (["parent", "cycle", "gap"].includes(variant)) {
      const id = variant === "parent" ? 11 : 10;
      const parents: Record<string, number> = { parent: 1, cycle: 10, gap: 99 };
      const parent = parents[variant];
      c.faults.push((call, reply) =>
        call.route === "item" && call.params.id === id
          ? { ...reply, data: { ...(reply.data as object), parent_id: parent } }
          : undefined,
      );
    }
    if (variant.startsWith("duplicate")) {
      const original = c.items.get(variant === "duplicate-prefix" ? 10 : 11)!;
      c.items.set(99, { ...original, id: 99 });
    }
    if (variant === "live-child")
      c.items.set(99, { ...retained(99), status: "ok" });
    const result = await c.run();
    expect(result.success, variant).toBe(false);
    expect(c.writes, variant).toEqual([]);
  },
);

it.each(["missing", "null", "invalid", "foreign"])(
  "TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation",
  async (variant) => {
    for (const bootstrap of [false, true]) {
      const c = v2Composition({ bootstrap });
      let created: number | undefined;
      let contradicted = false;
      c.faults.push((call, reply) => {
        if (
          (call.route === "directory" || call.route === "create") &&
          call.method === "POST"
        )
          created = (reply.data as { id: number }).id;
        if (
          created !== undefined &&
          ["item", "trash-read"].includes(call.route) &&
          call.params.id === created
        ) {
          contradicted = true;
          const data = { ...(reply.data as Record<string, unknown>) };
          if (variant === "missing") delete data.created_by;
          else
            data.created_by =
              variant === "null" ? null : variant === "invalid" ? {} : 88;
          return { ...reply, data };
        }
        return undefined;
      });
      const result = await c.summary();
      expect(contradicted).toBe(true);
      expect(result).toMatchObject({
        success: false,
        identityBinding: "contradiction",
      });
      expect(
        c.writes.filter((call) =>
          [
            "timestamp",
            "upload",
            "share",
            "share-delete",
            "version-delete",
            "trash-purge",
          ].includes(call.route),
        ),
      ).toEqual([]);
      expect(
        c.writes.filter(
          (call) =>
            call.method === "DELETE" && [3, 10, 11].includes(call.params.id!),
        ),
      ).toEqual([]);
      expect(c.writes.filter((call) => call.method === "DELETE")).toEqual(
        bootstrap
          ? []
          : [
              {
                route: "trash",
                method: "DELETE",
                params: { drive: 101, id: created },
                body: undefined,
                token: c.setup.token,
              },
            ],
      );
      expect([...c.journal.targets]).toEqual(bootstrap ? [] : [created]);
    }
  },
);

it.each(["intent", "dispatch", "readback", "ack"])(
  "TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation",
  async (checkpoint) => {
    const c = v2Composition({ bootstrap: true });
    let injected = false;
    if (checkpoint === "intent" || checkpoint === "ack") {
      const record = c.journal.record.bind(c.journal);
      c.journal.record = (entry) => {
        if (
          !injected &&
          entry.route === "directory" &&
          entry.state === (checkpoint === "intent" ? "intent" : "ack")
        ) {
          injected = true;
          throw new Error("private-journal-canary");
        }
        record(entry);
      };
    } else
      c.faults.push((call) => {
        if (
          !injected &&
          ((checkpoint === "dispatch" && call.route === "directory") ||
            (checkpoint === "readback" &&
              call.route === "item" &&
              call.params.id === 20))
        ) {
          injected = true;
          throw new Error("private-create-canary");
        }
        return undefined;
      });
    const result = await c.summary();
    expect(injected).toBe(true);
    expect(result.success).toBe(false);
    if (checkpoint !== "ack")
      expect(result.identityBinding).toBe(
        checkpoint === "intent" ? "not-attempted" : "unresolved",
      );
    expect(c.writes.filter((call) => call.route === "directory")).toHaveLength(
      checkpoint === "intent" ? 0 : 1,
    );
    expect(
      c.writes.filter(
        (call) => call.route === "create" || call.method === "DELETE",
      ),
    ).toEqual([]);
  },
);

it.each(["zero", "multiple", "incomplete", "wrong-owner", "exact"])(
  "TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation",
  async (variant) => {
    const c = v2Composition();
    let lost = false;
    let reconciliations = 0;
    c.faults.push((call, reply) => {
      if (call.route === "create") {
        lost = true;
        throw new Error("private-lost-reply");
      }
      if (lost && call.route === "children" && call.params.id === 10) {
        const children = [...c.items.values()].filter(
          (item) =>
            item.parent_id === 10 && item.id !== 11 && item.status === "ok",
        );
        if (children.length) reconciliations++;
        const selected =
          variant === "zero"
            ? []
            : variant === "multiple"
              ? [...children, { ...children[0], id: 999 }]
              : variant === "wrong-owner"
                ? children.map((item) => ({ ...item, created_by: 88 }))
                : children;
        return jsonReply({
          result: "success",
          data: [c.items.get(11), ...selected],
          has_more: variant === "incomplete",
        });
      }
      return reply;
    });
    const result = await c.run();
    expect(result.success).toBe(false);
    expect(c.writes.filter((call) => call.route === "create")).toHaveLength(1);
    expect(reconciliations).toBe(variant === "exact" ? 1 : 2);
    expect(result.cleanup).toBe(
      variant === "exact" ? "retained trash/history" : "unresolved",
    );
    expect(
      c.writes.filter((call) =>
        ["upload", "timestamp", "share"].includes(call.route),
      ),
    ).toEqual([]);
  },
);

it.each([
  "malformed",
  "incomplete",
  "owner",
  "foreign-live",
  "filtered-extra",
  "fallback",
  "partial-eight",
  "eight",
])(
  "TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation",
  async (variant) => {
    const c = v2Composition({ purge: 405 });
    const count = ["partial-eight", "eight"].includes(variant) ? 8 : 1;
    for (let i = 0; i < count; i++) c.items.set(100 + i, retained(100 + i));
    if (variant === "owner") c.items.get(100)!.created_by = 88;
    if (variant === "foreign-live") c.items.get(100)!.status = "ok";
    let unfiltered = 0;
    let created = false;
    c.before.push((call) => {
      if (call.route === "create") created = true;
      if (
        call.route === "trash-read" &&
        call.params.id === undefined &&
        call.params.parent !== undefined &&
        variant === "fallback"
      )
        return { status: 400 };
      return undefined;
    });
    c.faults.push((call, reply) => {
      if (call.route !== "trash-read" || call.params.id !== undefined)
        return undefined;
      if (call.params.parent === undefined && !created) unfiltered++;
      if (variant === "incomplete") return { ...reply, has_more: true };
      if (variant === "malformed") return { ...reply, data: [null] };
      if (variant === "partial-eight" && call.params.parent !== undefined)
        return { ...reply, data: [retained(100)] };
      if (variant === "filtered-extra" && call.params.parent === undefined)
        return { ...reply, data: [] };
      return undefined;
    });
    const result = await c.run();
    expect(result.success).toBe(variant === "fallback");
    if (variant !== "fallback") expect(c.writes).toEqual([]);
    if (
      ["fallback", "partial-eight", "eight", "filtered-extra"].includes(variant)
    )
      expect(unfiltered).toBe(1);
  },
);

it.each([
  "valid",
  "empty",
  "duplicate",
  "wrong-id",
  "owner",
  "parent",
  "status",
  "incomplete",
  "fallback-found",
  "fallback-missing",
])(
  "TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation",
  async (variant) => {
    const c = v2Composition();
    c.items.set(100, retained(100));
    let trashed: number | undefined;
    let controlSeen = false;
    let unfilteredControl = 0;
    c.faults.push((call, reply) => {
      if (call.route === "trash" && reply.status === 200)
        trashed = call.params.id;
      if (call.route === "trash-purge") expect(controlSeen).toBe(true);
      if (
        trashed === undefined ||
        call.route !== "trash-read" ||
        call.params.id !== undefined
      )
        return undefined;
      controlSeen = true;
      if (call.params.parent === undefined) unfilteredControl++;
      if (
        variant === "valid" ||
        (variant === "fallback-found" && call.params.parent === undefined)
      )
        return undefined;
      const child = c.items.get(trashed)!;
      let data: unknown[] = [retained(100), child];
      if (["empty", "fallback-found", "fallback-missing"].includes(variant))
        data = [retained(100)];
      if (variant === "duplicate") data.push(child);
      if (variant === "wrong-id") data = [retained(100), { ...child, id: 999 }];
      if (["owner", "parent", "status"].includes(variant))
        data = [
          retained(100),
          {
            ...child,
            [(
              {
                owner: "created_by",
                parent: "parent_id",
                status: "status",
              } as Record<string, string>
            )[variant]!]: (
              { owner: 99, parent: 99, status: "ok" } as Record<string, unknown>
            )[variant],
          },
        ];
      return { ...reply, data, has_more: variant === "incomplete" };
    });
    const result = await c.run();
    expect(controlSeen).toBe(true);
    expect(result.success).toBe(variant === "valid");
    if (variant !== "valid") expect(result.results.trash).toBe("not qualified");
    if (
      ["empty", "fallback-found", "fallback-missing", "wrong-id"].includes(
        variant,
      )
    )
      expect(unfilteredControl).toBe(1);
    expect(
      c.writes.filter(
        (call) => call.route === "trash-purge" && call.params.id === 100,
      ),
    ).toEqual([]);
  },
);

it.each(["empty-filter", "partial-filter", "honored"])(
  "TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation",
  async (variant) => {
    const c = v2Composition({ purge: 405 });
    c.faults.push((call, reply) =>
      call.route === "trash-read" &&
      call.params.id === undefined &&
      call.params.parent !== undefined &&
      variant !== "honored"
        ? {
            ...reply,
            data:
              variant === "empty-filter"
                ? []
                : (reply.data as unknown[]).slice(0, 1),
          }
        : undefined,
    );
    for (let run = 0; run < 9; run++) {
      const fresh = v2Composition();
      const before = c.writes.length;
      const result = await qualify(
        c.setup,
        c.provider,
        fresh.operator,
        fresh.journal,
      );
      const newChildren = c.writes
        .slice(before)
        .filter(
          (call) => call.route === "create" && call.params.name !== anchorName,
        );
      expect(newChildren).toHaveLength(run < 8 ? 1 : 0);
      expect(result.success).toBe(
        run < 8 &&
          (variant === "honored" ||
            (variant === "partial-filter" && run === 0)),
      );
      expect(
        [...c.items.values()].filter((item) => item.status === "trashed"),
      ).toHaveLength(Math.min(run + 1, 8));
    }
  },
);

it.each([undefined, null, {}, 88])(
  "BR-465 v2 init-match first child owner mismatch is a contradiction",
  async (owner) => {
    const c = v2Composition({ initUser: 9 });
    c.faults.push((call, reply) => {
      if (call.route === "create" && call.method === "POST") {
        const id = (reply.data as { id: number }).id;
        c.items.get(id)!.created_by = owner;
      }
      return undefined;
    });
    const result = await c.summary();
    expect(result).toMatchObject({
      success: false,
      identityBinding: "contradiction",
    });
    expect(c.writes.map((call) => call.route)).toEqual(["create", "trash"]);
    const child = c.writes[1]!.params.id!;
    expect(c.journal.targets.has(child)).toBe(true);
    expect(c.items.get(child)?.status).toBe("trashed");
    expect(c.writes[0]!.params.name).toBe(c.items.get(child)?.name);
    expect(c.writes[0]!.params.parent).toBe(10);
    expect(c.content.get(11)).toBe(canonical);
    expect(c.items.get(11)?.last_modified_at).toBe(canonicalTime);
  },
);

import { bComposition } from "./b-double.ts";
it("TestBR478_v4_b_revocation_and_cleanup_proof", async () => {
  for (const invitation of ["accepted", "pending"] as const) {
    const c = bComposition({ invitation });
    const summary = await c.summary();
    expect(summary.bQualification.cleanup).toBe("clean");
    expect(summary.bQualification.revocation).toBe(
      invitation === "accepted" ? "proven" : "not-run",
    );
    expect(c.items.has(c.folder())).toBe(false);
    const dispatched = c.a.journal.entries.filter(
      (x) => x.state === "dispatched",
    );
    expect(dispatched.filter((x) => x.route === "b-share")).toHaveLength(1);
    const operations = dispatched
      .filter((x) => x.route.startsWith("b-"))
      .map((x) => x.operation);
    expect(new Set(operations).size).toBe(operations.length);
  }
  for (const fault of ["delete", "listing", "purge", "denial"]) {
    const c = bComposition({ invitation: "pending" });
    c.before.push((x) => {
      if (fault === "delete" && x.route === "b-access-delete")
        return { status: 404 };
      if (fault === "listing" && x.route === "b-access") return { status: 503 };
      if (fault === "purge" && x.route === "b-trash-purge")
        return { status: 405 };
      if (
        fault === "denial" &&
        x.route === "b-item" &&
        x.token === c.setup.token &&
        c.folder()
      )
        return {
          status: 200,
          data: [{ id: 77, drive_id: 202, type: "dir" }],
          has_more: false,
        };
      return undefined;
    });
    const result = await c.summary();
    expect(result.bQualification.cleanup).toBe("unresolved");
    expect(result.results.B).toBe("failed");
    expect(c.calls.some((x) => x.route === "b-trash")).toBe(true);
  }
});

import { BProbe, type BState } from "../../scripts/real-acceptance/b-probe.ts";
import { Operator } from "../../scripts/real-acceptance/operator.ts";
import { Journal } from "../../scripts/real-acceptance/probe.ts";
it.each(["multiple-users", "unqualified-listing"] as const)(
  "TestBR478_v4_b_revocation_and_cleanup_proof listing 1 %s",
  async (fault) => {
    const c = bComposition({ invitation: "pending" });
    c.before.push((x) => {
      if (x.route !== "b-access") return undefined;
      if (fault === "unqualified-listing") return { status: 503 };
      const owner = {
        id: 19,
        access: "user",
        right: "manage",
        status: "active",
        email: ["synthetic-b", "invalid"].join("@"),
      };
      const a = {
        id: 9,
        access: "user",
        right: "write",
        status: "active",
        email: c.email,
      };
      return { status: 200, data: [owner, a, { ...a, id: 29 }] };
    });
    const summary = await c.summary();
    expect(summary.results.B).toBe("failed");
    expect(summary.bQualification.cleanup).toBe("unresolved");
    expect(summary.bQualification.accessListing).toBe(
      fault === "multiple-users" ? "qualified" : "http-5xx",
    );
    expect(c.writes.map((x) => x.route)).toEqual([
      "b-directory",
      "b-share",
      "b-trash",
      "b-trash-purge",
    ]);
    const operations = c.journal.entries
      .filter((x) => x.route.startsWith("b-") && x.state === "dispatched")
      .map((x) => x.operation);
    expect(operations).toEqual([
      "b-directory",
      "b-share",
      "b-trash",
      "b-trash-purge",
    ]);
    expect(
      c.journal.entries.some((x) =>
        ["cleanup-user", "cleanup-user"].includes(x.operation ?? ""),
      ),
    ).toBe(false);
  },
);
it("TestBR478_v4_b_revocation_and_cleanup_proof invitation delete 404 is unqualified", async () => {
  const c = bComposition({ invitation: "pending" });
  c.before.push((x) =>
    x.route === "b-access-delete" ? { status: 404 } : undefined,
  );
  const summary = await c.summary();
  expect(summary.mutationFailureStatus["b-access-delete"]).toBe("404");
  expect(summary.bQualification).toMatchObject({
    cleanup: "unresolved",
    accessListing: "qualified",
    share: "pending",
  });
  expect(summary.results.B).toBe("failed");
  expect(c.writes.map((x) => x.route)).toEqual([
    "b-directory",
    "b-share",
    "b-access-delete",
    "b-trash",
    "b-trash-purge",
  ]);
  expect(c.writes.find((x) => x.route === "b-access-delete")?.params).toEqual({
    drive: 202,
    id: c.folder(),
    access: 9,
  });
  expect(
    c.journal.entries
      .filter((x) => x.operation === "cleanup-user")
      .map((x) => x.state),
  ).toEqual(["intent", "dispatched", "ack"]);
});
it("TestBR478_v4_b_revocation_and_cleanup_proof post-purge 200 is unresolved", async () => {
  const c = bComposition({ invitation: "pending" });
  c.before.push((x) =>
    x.route === "b-trash-read" &&
    x.params.id === c.folder() &&
    c.writes.some((w) => w.route === "b-trash-purge")
      ? { status: 200, data: {} }
      : undefined,
  );
  const summary = await c.summary();
  expect(summary.bQualification.cleanup).toBe("unresolved");
  expect(summary.results.B).toBe("failed");
  expect(c.writes.map((x) => x.route)).toEqual([
    "b-directory",
    "b-share",
    "b-access-delete",
    "b-trash",
    "b-trash-purge",
  ]);
  expect(
    c.journal.entries
      .filter((x) => x.operation === "b-trash-purge")
      .map((x) => x.state),
  ).toEqual(["intent", "dispatched", "ack"]);
  expect(
    c.calls.filter((x) => x.route === "b-trash-read").at(-1)?.params.id,
  ).toBe(c.folder());
});

async function restoreBCleanup(loss: "token-lost" | "reserve") {
  const c = bComposition({ invitation: "pending" });
  let captured:
    | {
        state: BState;
        allocation: ReturnType<Operator["snapshot"]>;
        store: ReturnType<typeof c.snapshot>;
        calls: typeof c.calls;
        writes: typeof c.writes;
      }
    | undefined;
  if (loss === "token-lost")
    c.before.push((x) =>
      x.route === "b-item" && x.params.id === c.folder()
        ? { status: 401 }
        : undefined,
    );
  c.a.deps.persistB = (state, allocation) => {
    const reached =
      loss === "token-lost"
        ? allocation.bTokenLost
        : state.attempted.includes("cleanup-user") &&
          allocation.samples.some(
            ([, row]) => row.route === "b-access-delete" && row.success === 1,
          );
    if (!captured && reached)
      captured = structuredClone({
        state,
        allocation,
        store: c.snapshot(),
        calls: c.calls,
        writes: c.writes,
      });
  };
  await c.summary();
  expect(captured).toBeDefined();
  const saved = captured!;
  c.restore(saved.store);
  c.calls.splice(0, c.calls.length, ...saved.calls);
  c.writes.splice(0, c.writes.length, ...saved.writes);
  const operator = new Operator(c.operator.time);
  operator.restore(saved.allocation);
  const journal = new Journal();
  const b = new BProbe(c.setup, c.provider, operator, journal, saved.state);
  return { c, saved, operator, journal, b };
}
it("TestBR478_v4_b_revocation_and_cleanup_proof B token loss survives finalizer", async () => {
  const { c, saved, operator, journal, b } =
    await restoreBCleanup("token-lost");
  expect(saved.state.dispatched).toBe(true);
  expect(saved.state.attempted).toEqual(["b-directory"]);
  expect(operator.bTokenLost).toBe(true);
  expect(c.writes.map((x) => x.route)).toEqual(["b-directory"]);
  expect(
    c.journal.entries
      .filter((x) => x.route.startsWith("b-") && x.state === "dispatched")
      .map((x) => x.operation),
  ).toEqual(["b-directory"]);
  const before = c.calls.length;
  await b.cleanup();
  expect(b.state.qualification.cleanup).toBe("unresolved");
  expect(c.calls.slice(before)).toEqual([]);
  expect(c.writes.map((x) => x.route)).toEqual(["b-directory"]);
  expect(journal.entries).toEqual([]);
});
it("TestBR478_v4_b_revocation_and_cleanup_proof shared reserve exhausted in finalizer", async () => {
  const { c, saved, operator, journal, b } = await restoreBCleanup("reserve");
  // Restore a durable partial cleanup with one shared attempt remaining.
  operator.restore({ ...saved.allocation, bCleanupCount: 15 });
  const before = c.calls.length;
  const writes = structuredClone(c.writes);
  await b.cleanup();
  expect(operator.snapshot().bCleanupCount).toBe(15);
  expect(c.calls.slice(before)).toEqual([]);
  expect(c.writes).toEqual(writes);
  expect(b.state.qualification.cleanup).toBe("unresolved");
  expect(
    journal.entries.map((x) => ({ operation: x.operation, state: x.state })),
  ).toEqual([]);
  expect(b.state.qualification).toMatchObject({
    cleanupBlocker: "budget",
    disposal: "not-sent:budget",
  });
});
it.each(["invitation", "partial-cleanup"])(
  "TestBR478_v4_b_revocation_and_cleanup_proof finalizer after $0",
  async (loss) => {
    const c = bComposition({ invitation: "pending" });
    let captured:
      | {
          state: BState;
          allocation: ReturnType<Operator["snapshot"]>;
          store: ReturnType<typeof c.snapshot>;
          calls: typeof c.calls;
          writes: typeof c.writes;
        }
      | undefined;
    c.a.deps.persistB = (state, allocation) => {
      const reached =
        loss === "invitation"
          ? allocation.samples.some(
              ([, row]) => row.route === "b-share" && row.success === 1,
            ) && !allocation.bFinalizing
          : state.attempted.includes("cleanup-user") &&
            allocation.samples.some(
              ([, row]) => row.route === "b-access-delete" && row.success === 1,
            );
      if (!captured && reached)
        captured = structuredClone({
          state,
          allocation,
          store: c.snapshot(),
          calls: c.calls,
          writes: c.writes,
        });
    };
    await c.summary();
    expect(captured).toBeDefined();
    const saved = captured!;
    c.restore(saved.store);
    c.calls.splice(0, c.calls.length, ...saved.calls);
    c.writes.splice(0, c.writes.length, ...saved.writes);
    const operator = new Operator(c.a.operator.time);
    operator.restore(saved.allocation);
    const journal = new Journal();
    const finalizer = new BProbe(
      c.setup,
      c.provider,
      operator,
      journal,
      saved.state,
    );
    await finalizer.cleanup();
    expect(finalizer.state.qualification.cleanup).toBe("clean");
    expect(operator.snapshot().bCleanupCount).toBeLessThanOrEqual(16);
    expect(c.writes.filter((x) => x.route === "b-share")).toHaveLength(1);
    expect(c.writes.filter((x) => x.route === "b-access-delete")).toHaveLength(
      1,
    );
    expect(
      journal.entries
        .filter((x) => x.state === "dispatched")
        .every((x) => x.route !== "b-directory" && x.route !== "b-share"),
    ).toBe(true);
  },
);
it("TestBR478_v4_b_revocation_and_cleanup_proof revocation predicates", async () => {
  for (const fault of ["listing", "shares", "item", "init"]) {
    const c = bComposition();
    let revoked = false;
    c.faults.push((x) => {
      if (x.route === "b-access-delete") revoked = true;
      if (!revoked) return undefined;
      if (fault === "listing" && x.route === "b-access")
        return {
          status: 200,
          data: [
            {
              id: 19,
              access: "user",
              right: "manage",
              status: "active",
              email: c.email,
            },
            {
              id: 9,
              access: "user",
              right: "write",
              status: "accepted",
              email: c.email,
            },
          ],
        };
      if (fault === "shares" && x.route === "shared-with-me")
        return {
          status: 200,
          data: [{ id: c.folder(), drive_id: 202, type: "dir" }],
          has_more: false,
        };
      if (
        fault === "item" &&
        x.route === "b-item" &&
        x.token === c.a.setup.token
      )
        return { status: 200, data: {} };
      return undefined;
    });
    if (fault === "init")
      c.a.before.push((x) =>
        revoked && x.route === "init"
          ? {
              status: 200,
              data: {
                drives: [
                  { id: 101, role: "admin" },
                  { id: 202, role: "external" },
                ],
              },
            }
          : undefined,
      );
    const summary = await c.summary();
    expect(summary.bQualification.revocation).toBe(
      ["init", "shares"].includes(fault) ? "proven" : "not-proven",
    );
    expect(summary.results.B).toBe(
      ["init", "shares"].includes(fault) ? "qualified" : "failed",
    );
    expect(c.writes.some((x) => x.route === "b-trash-purge")).toBe(true);
    if (fault === "listing") {
      expect(
        c.writes.filter((x) => x.route === "b-access-delete"),
      ).toHaveLength(2);
      expect(
        c.journal.entries
          .filter(
            (x) => x.route === "b-access-delete" && x.state === "dispatched",
          )
          .map((x) => x.operation),
      ).toEqual(["revoke", "cleanup-user"]);
    }
  }
  const pending = bComposition({ invitation: "pending" });
  await pending.summary();
  expect(
    pending.writes.find((x) => x.route === "b-access-delete")?.params.access,
  ).toBe(9);
});
