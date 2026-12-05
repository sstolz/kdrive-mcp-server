import { expect, it } from "vitest";
import {
  Operator,
  distribution,
} from "../../scripts/real-acceptance/operator.ts";

it("TestBR467_v2_direct_call_pacing_and_budget_bounds", async () => {
  let time = 0;
  const starts: number[] = [];
  const operator = new Operator({
    now: () => time,
    sleep: (ms) => {
      time += ms;
      return Promise.resolve();
    },
  });
  for (let i = 0; i < 128; i++) {
    await operator.call("init", "GET", () => {
      starts.push(time);
      return Promise.resolve({ status: 200 });
    });
  }
  expect(starts[0]).toBe(60_000);
  expect(
    starts.slice(1).every((duration, i) => duration - starts[i]! >= 1200),
  ).toBe(true);
  await expect(
    operator.call("init", "GET", () => Promise.resolve({ status: 200 })),
  ).rejects.toThrow("bound");
  expect(operator.maximumWindow).toBe(50);
  await operator.cleanup();
  for (let i = 0; i < 48; i++)
    await operator.call("trash", "DELETE", () =>
      Promise.resolve({ status: 200 }),
    );
  await expect(
    operator.call("trash", "DELETE", () => Promise.resolve({ status: 200 })),
  ).rejects.toThrow();
  const limited = new Operator({
    now: () => time,
    sleep: (ms) => {
      time += ms;
      return Promise.resolve();
    },
  });
  await limited.call("init", "GET", () => Promise.resolve({ status: 429 }));
  await expect(
    limited.call("init", "GET", () => Promise.resolve({ status: 200 })),
  ).rejects.toThrow();
  const before = time;
  await limited.cleanup();
  expect(time - before).toBe(60_000);
  const expired = new Operator({
    now: () => time,
    sleep: (ms) => {
      time += ms;
      return Promise.resolve();
    },
  });
  time += 899_000;
  expect(() => {
    expired.reserve(2, 4);
  }).toThrow("bound");
});

it("TestBR468_direct_route_metrics", async () => {
  expect(distribution([])).toEqual({ status: "not measured" });
  const samples = distribution([0, 100, 500, 1000, 2500, 5000, 50, 50, 50, 50]);
  expect(samples).toMatchObject({
    mean: 930,
    min: 0,
    p50: 50,
    p95: 5000,
    p99: 5000,
    max: 5000,
    buckets: [5, 1, 1, 1, 1, 1],
    lowSample: [false, true, true],
  });
  let time = 0;
  const operator = new Operator({
    now: () => time,
    sleep: (ms) => {
      time += ms;
      return Promise.resolve();
    },
  });
  await expect(
    operator.call("init", "GET", () => {
      throw new Error("private-canary");
    }),
  ).rejects.toThrow();
  await operator.call("init", "GET", () => {
    time += 20;
    return Promise.resolve({ status: 429 });
  });
  expect(operator.metrics()[0]).toMatchObject({
    route: "init",
    method: "GET",
    count: 2,
    error: 1,
    rateLimited: 1,
  });
  expect(JSON.stringify(operator.metrics())).not.toContain("private-canary");
});

it("BR-468 timeouts are censored terminal samples and cancellation settles once", async () => {
  let time = 0;
  const operator = new Operator({
    now: () => time,
    sleep: (ms) => {
      time += ms;
      return Promise.resolve();
    },
  });
  await expect(
    operator.call("download", "GET", () => {
      time += 5000;
      return Promise.reject(new Error("timeout-private"));
    }),
  ).rejects.toThrow();
  await expect(
    operator.call("item", "GET", () => {
      return Promise.reject(new Error("cancel-private"));
    }),
  ).rejects.toThrow();
  expect(operator.metrics().find((m) => m.route === "download")).toMatchObject({
    count: 1,
    timeout: 1,
    censored: 1,
    distribution: { min: 5000, max: 5000 },
  });
  expect(operator.metrics().find((m) => m.route === "item")).toMatchObject({
    count: 1,
    error: 1,
    censored: 0,
  });
  expect(operator.pacingWait).toBe(61_200);
});

import { v2Composition } from "./v2-double.ts";
it.each(["probe", "cleanup"])(
  "TestBR467_v2_direct_call_pacing_and_budget_bounds",
  async (phase) => {
    const c = v2Composition();
    let cleanup = false;
    let limitedAt = -1;
    let limitedTime = 0;
    const finalize = c.operator.cleanup.bind(c.operator);
    c.operator.cleanup = async () => {
      cleanup = true;
      await finalize();
    };
    c.before.push((request) => {
      if (
        limitedAt === -1 &&
        (phase === "probe"
          ? request.route === "upload" && !cleanup
          : request.route === "trash" && cleanup)
      ) {
        limitedAt = c.calls.length;
        limitedTime = c.starts.at(-1)!;
        return { status: 429 };
      }
      return undefined;
    });
    const result = await c.summary();
    expect(limitedAt).toBeGreaterThan(0);
    expect(result.success).toBe(false);
    expect(result.cleanup).not.toBe("clean");
    expect(c.operator.rateLimited).toBe(true);
    const limitedCall = c.calls[limitedAt - 1]!;
    expect(
      c.calls
        .slice(limitedAt)
        .filter(
          (call) =>
            call.route === limitedCall.route &&
            call.method === limitedCall.method &&
            call.params.id === limitedCall.params.id,
        ),
    ).toEqual([]);
    expect(c.calls.length).toBeGreaterThan(limitedAt);
    if (phase === "probe")
      expect(c.starts[limitedAt]! - limitedTime).toBe(60_000);
    if (phase === "cleanup") {
      const laterStarts = c.starts.slice(limitedAt);
      expect(laterStarts.length).toBeGreaterThan(0);
      let previous = limitedTime;
      for (const start of laterStarts) {
        expect(start - previous).toBe(1200);
        previous = start;
      }
      expect(
        c.operator.metrics().reduce((sum, row) => sum + row.rateLimited, 0),
      ).toBe(1);
    }
    expect(c.operator.maximumWindow).toBeLessThanOrEqual(50);
    expect(c.calls.length).toBeLessThanOrEqual(176);
  },
);

import { counterComposition } from "./counter-double.ts";
import { ACTION_ATTEMPTS } from "../../scripts/real-acceptance/v3-protocol.ts";

it("TestBR467_v2_direct_call_pacing_and_budget_bounds D14 maximum", async () => {
  const c = counterComposition();
  const summary = await c.summary();
  expect(summary.success).toBe(true);
  expect(c.counts()).toEqual({ probe: 113, cleanup: 47, total: 160 });
});

const reservationCases = [
  { action: "prefix", attempts: 86 },
  { action: "child", attempts: 58 },
  { action: "directory", attempts: 13 },
  { action: "create", attempts: 18 },
  { action: "timestamp", attempts: 8 },
  { action: "upload", attempts: 7 },
  { action: "share", attempts: 6 },
  { action: "version-delete", attempts: 6 },
  { action: "reconcile", attempts: 11 },
  { action: "shareAction", attempts: 7 },
  { action: "shareCleanup", attempts: 7 },
  { action: "share-delete", attempts: 6 },
  { action: "trash", attempts: 6 },
  { action: "control", attempts: 10 },
  { action: "trash-purge", attempts: 6 },
  { action: "restore", attempts: 10 },
  { action: "listing", attempts: 8 },
] as const;
it.each(
  reservationCases.flatMap((entry) =>
    [0, 1].map((short) => ({ ...entry, short })),
  ),
)(
  "TestBR467_v2_direct_call_pacing_and_budget_bounds $action short $short",
  async ({ action, attempts, short }) => {
    expect(ACTION_ATTEMPTS[action]).toBe(attempts);
    let time = 0;
    const op = new Operator({
      now: () => time,
      sleep: (ms) => {
        time += ms;
        return Promise.resolve();
      },
    });
    const cleanup = [
      "reconcile",
      "shareCleanup",
      "share-delete",
      "trash",
      "control",
      "trash-purge",
      "restore",
      "listing",
    ].includes(action);
    if (cleanup) await op.cleanup();
    const cap = cleanup ? 48 : 128;
    for (let i = 0; i < cap - attempts + short; i++)
      await op.call("item", "GET", () => Promise.resolve({ status: 200 }));
    if (short)
      expect(() => {
        op.reserve(attempts, action === "shareAction" ? 7 : 47);
      }).toThrow();
    else
      expect(() => {
        op.reserve(attempts, action === "shareAction" ? 7 : 47);
      }).not.toThrow();
  },
);

it.each([6, 7])(
  "TestBR467_v2_direct_call_pacing_and_budget_bounds share reservation remaining %s",
  async (remaining) => {
    const c = v2Composition({ privateMarker: true });
    let probeCount = 0;
    const cleanup = c.operator.cleanup.bind(c.operator);
    c.operator.cleanup = async () => {
      probeCount = c.operator.metrics().reduce((n, row) => n + row.count, 0);
      await cleanup();
    };
    const request = c.provider.request.bind(c.provider);
    let padded = false;
    c.provider.request = async (...args) => {
      const reply = await request(...args);
      if (!padded && args[0] === "versions" && args[1] === "GET") {
        padded = true;
        // The in-flight versions attempt is recorded on return.
        while (
          c.operator.metrics().reduce((n, row) => n + row.count, 0) <
          128 - remaining - 1
        )
          await c.operator.call("item", "GET", () =>
            Promise.resolve({ status: 200 }),
          );
      }
      return reply;
    };
    const summary = await c.summary();
    if (remaining === 7) expect(probeCount).toBe(128);
    expect(c.calls.filter((x) => x.route === "share").length > 0).toBe(
      remaining === 7,
    );
    expect(summary.results.share).toBe(
      remaining === 7 ? "qualified" : "not qualified",
    );
  },
);

it("TestBR467_v2_direct_call_pacing_and_budget_bounds lost anchor cleanup", async () => {
  const c = counterComposition();
  c.faults.push((x) => {
    if (
      x.route === "create" &&
      x.params.name === "kdrive-mcp-acceptance-anchor.txt"
    )
      throw new Error("lost anchor response");
    return undefined;
  });
  const summary = await c.summary();
  expect(summary.success).toBe(false);
  expect(c.counts().cleanup).toBeLessThanOrEqual(48);
  expect(
    c.writes.filter(
      (x) =>
        x.route === "create" &&
        x.params.name === "kdrive-mcp-acceptance-anchor.txt",
    ),
  ).toHaveLength(1);
});

import { boundaryComposition } from "./boundary-double.ts";

const probeBoundaryActions = [
  "prefix",
  "child",
  "directory",
  "create",
  "timestamp",
  "upload",
  "share",
  "version-delete",
  "share-delete",
  "trash",
  "trash-purge",
] as const;
it.each(
  probeBoundaryActions.flatMap((action) =>
    [0, 1].map((short) => ({ action, short })),
  ),
)(
  "TestBR467_v2_direct_call_pacing_and_budget_bounds probe $action short $short",
  async ({ action, short }) => {
    const c = await boundaryComposition(action, short);
    const cleanup = ["share-delete", "trash", "trash-purge"].includes(action);
    expect(c.entered).toBe(true);
    expect(c.count).toBe((cleanup ? 48 : 128) - c.remaining);
    if (short) {
      expect(c.actionCalls).toEqual([]);
      expect(c.laterWrites).toEqual([]);
      if (cleanup) expect(c.summary.cleanup).toBe("unresolved");
    } else {
      expect(c.actionCalls[0]).toMatchObject({
        route: "item",
        method: "GET",
        params: { id: 3 },
      });
      expect(c.laterWrites.length).toBeGreaterThan(0);
    }
  },
);

it("TestBR467_v5_direct_call_pacing_and_budget_bounds", async () => {
  let time = 0;
  const op = new Operator({
    now: () => time,
    sleep: (ms) => {
      time += ms;
      return Promise.resolve();
    },
  });
  expect(() => {
    op.bPhase();
  }).toThrow();
  op.enableB();
  op.bPhase();
  for (let i = 0; i < 60; i++)
    await op.call("b-init", "GET", () => Promise.resolve({ status: 200 }));
  await expect(
    op.call("b-init", "GET", () => Promise.resolve({ status: 200 })),
  ).rejects.toThrow();
  await op.cleanup();
  for (let i = 0; i < 16; i++)
    await op.call("b-access", "GET", () => Promise.resolve({ status: 200 }));
  await expect(
    op.call("b-access", "GET", () => Promise.resolve({ status: 200 })),
  ).rejects.toThrow();
  expect(op.maximumWindow).toBeLessThanOrEqual(50);
  expect(time).toBeLessThanOrEqual(2_080_000);
});
it("TestBR467_v5_direct_call_pacing_and_budget_bounds shared finalizer", async () => {
  let time = 0;
  const clock = {
    now: () => time,
    sleep: (ms: number) => {
      time += ms;
      return Promise.resolve();
    },
  };
  const op = new Operator(clock);
  op.enableB();
  op.bPhase();
  await op.call("b-init", "GET", () => Promise.resolve({ status: 429 }));
  const start = time;
  await op.cleanup();
  expect(time - start).toBe(60_000);
  for (let i = 0; i < 10; i++)
    await op.call("b-access", "GET", () => Promise.resolve({ status: 200 }));
  const finalizer = new Operator(clock);
  finalizer.restore(structuredClone(op.snapshot()));
  await finalizer.cleanup();
  for (let i = 0; i < 6; i++)
    await finalizer.call("b-access", "GET", () =>
      Promise.resolve({ status: 200 }),
    );
  let dispatched = false;
  await expect(
    finalizer.call("b-access", "GET", () => {
      dispatched = true;
      return Promise.resolve({ status: 200 });
    }),
  ).rejects.toThrow();
  expect(dispatched).toBe(false);
  expect(time - start).toBeLessThanOrEqual(160_000);
  expect(finalizer.snapshot().bCleanupCount).toBe(16);
});

import { bComposition } from "./b-double.ts";
it("TestBR467_v5_direct_call_pacing_and_budget_bounds bounded B scripts", async () => {
  const c = bComposition();
  c.items.set(2, { ...c.items.get(3), id: 2, parent_id: 1, name: "Private" });
  c.items.get(3)!.parent_id = 2;
  const pages = new Map<number, number>();
  let shares = 0;
  c.before.push((x) => {
    if (x.route === "b-children" && [1, 2].includes(x.params.id!)) {
      const page = (pages.get(x.params.id!) ?? 0) + 1;
      pages.set(x.params.id!, page);
      return {
        status: 200,
        data: page === 8 ? [c.items.get(x.params.id === 1 ? 2 : 3)] : [],
        has_more: page !== 8,
        ...(page !== 8 ? { cursor: `synthetic-${page}` } : {}),
      };
    }
    if (x.route === "shared-with-me") {
      shares++;
      return {
        status: 200,
        data:
          shares === 8 ? [{ id: c.folder(), drive_id: 202, type: "dir" }] : [],
        has_more: shares % 4 !== 0,
        ...(shares % 4 ? { cursor: `synthetic-${shares}` } : {}),
      };
    }
    return undefined;
  });
  let denialReads = 0;
  c.before.push((x) => {
    if (
      x.route === "b-item" &&
      x.token === c.setup.token &&
      c.writes.some((w) => w.route === "b-access-delete") &&
      !c.writes.some((w) => w.route === "b-trash") &&
      ++denialReads < 12
    )
      return {
        status: 200,
        data: { id: c.folder(), drive_id: 202, type: "dir" },
      };
    return undefined;
  });
  const summary = await c.summary();
  expect(summary.results.B).toBe("qualified");
  expect(denialReads).toBe(12);
  expect(c.operator.snapshot().elapsed).toBeLessThanOrEqual(2_080_000);
  expect(
    (c.operator.snapshot().bProbeCount + 1) * 6200 + 60_000,
  ).toBeLessThanOrEqual(382_400);
  // The conservative table also allocates the single lost-create reconciliation.
  // BR-467 v6 adds one separate post-grant A init (6,200 ms).
  expect(c.operator.snapshot().bProbeCount + 1).toBe(52);
  expect(c.operator.snapshot().bCleanupCount).toBe(11);
  const cleanup = bComposition();
  let listings = 0,
    cleanupShares = 0;
  cleanup.before.push((x) => {
    if (x.route === "b-access" && ++listings <= 2)
      return {
        status: 200,
        data: [
          {
            id: 19,
            access: "user",
            right: "manage",
            status: "active",
            email: cleanup.email,
          },
          {
            id: 9,
            access: "user",
            right: "write",
            status: "active",
            email: cleanup.email,
          },
        ],
      };
    if (x.route === "shared-with-me") {
      cleanupShares++;
      return {
        status: 200,
        data: [],
        has_more: cleanupShares % 4 !== 0,
        ...(cleanupShares % 4 ? { cursor: `synthetic-${cleanupShares}` } : {}),
      };
    }
    return undefined;
  });
  const result = await cleanup.summary();
  expect(result.bQualification.cleanup).toBe("clean");
  expect(cleanup.operator.snapshot().bCleanupCount).toBe(11);
  expect(cleanup.operator.snapshot().elapsed).toBeLessThanOrEqual(2_080_000);
});

it.each([200, 401])(
  "TestBR468_A_latency_excludes_B_state_persistence status=%s",
  async (status) => {
    let time = 0;
    const operator = new Operator({
      now: () => time,
      sleep: (ms) => {
        time += ms;
        return Promise.resolve();
      },
    });
    operator.onChange = () => {
      time += 37;
    };
    await operator.call("init", "GET", () => {
      time += 11;
      return Promise.resolve({ status });
    });
    expect(
      operator.metrics().find((row) => row.route === "init")?.distribution,
    ).toMatchObject({ mean: 11, min: 11, max: 11 });
  },
);

it("TestBR467_v5_direct_call_pacing_and_budget_bounds full-timeout two-pass reserve", async () => {
  let time = 0;
  const clock = {
    now: () => time,
    sleep: (ms: number) => {
      time += ms;
      return Promise.resolve();
    },
  };
  const op = new Operator(clock);
  op.enableB();
  op.bPhase();
  await op.call("b-init", "GET", () => Promise.resolve({ status: 429 }));
  await op.cleanup();
  const begin = time - 60_000;
  for (let count = 0; count < 10; count++)
    await op.call("b-access", "GET", () => {
      time += 5000;
      return Promise.resolve({ status: 200 });
    });
  const resumed = new Operator(clock);
  resumed.restore(op.snapshot());
  await resumed.cleanup();
  for (let count = 0; count < 6; count++)
    await resumed.call("b-access", "GET", () => {
      time += 5000;
      return Promise.resolve({ status: 200 });
    });
  expect(time - begin).toBeLessThanOrEqual(159_200);
  const remaining = 160_000 - resumed.snapshot().bCleanupElapsed;
  expect(remaining).toBeGreaterThanOrEqual(800);
  await expect(
    resumed.call("b-access", "GET", () => Promise.resolve({ status: 200 })),
  ).rejects.toThrow();
});
