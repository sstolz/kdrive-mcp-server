// F-061 AC-01: actual transport hops with script-local monotonic timing.
import { afterEach, expect, it, vi } from "vitest";
import { createAcceptanceTiming } from "../../scripts/kdrive-acceptance.ts";
import {
  createTransport,
  type LookupAddress,
} from "../../src/kdrive/transport.js";
import { createKdriveAdapter } from "../../src/kdrive/adapter.js";
import { routes } from "../../src/kdrive/routes.js";
import { flushIO, memoryUpstream } from "../helpers/read-deadline.js";
import {
  DRIVE,
  PUBLIC_ADDRESS,
  driveHandler,
  fakeDrive,
} from "../helpers/kdrive.js";

const addresses = [{ address: PUBLIC_ADDRESS, family: 4 }];
afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
});

it("TestBR215_v3_timing_is_correlated_per_attempt", async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  let now = 0;
  const timing = createAcceptanceTiming({ now: () => now });
  const upstream = memoryUpstream(() => ({ stall: "headers" }));
  const pendingLookups: {
    host: string;
    resolve: (value: readonly LookupAddress[]) => void;
    reject: (error: Error) => void;
  }[] = [];
  const production = {
    productionLookup: (host: string) =>
      new Promise<readonly LookupAddress[]>((resolve, reject) => {
        pendingLookups.push({ host, resolve, reject });
      }),
    productionConnect: upstream.connect,
  };
  const transports = [
    timing.composition.session(production),
    timing.composition.paths(production),
    timing.composition.simulated(production),
  ].map((site) => createTransport({ token: "SYNTHETIC", ...site }));
  const begin = async (
    route: ReturnType<typeof routes.init>,
    at: number,
    site = 0,
  ) => {
    now = at;
    const pending = transports[site]!.record(route).catch(() => undefined);
    await flushIO();
    return { pending, lookup: pendingLookups.at(-1)! };
  };
  try {
    const abandoned = await begin(routes.init(), 0);
    await vi.advanceTimersByTimeAsync(5000);
    await abandoned.pending;
    const refused = await begin(routes.recents(1), 10, 1);
    refused.lookup.resolve([{ address: "127.0.0.1", family: 4 }]);
    await refused.pending;
    const rejected = await begin(routes.myShared(1), 20, 2);
    rejected.lookup.reject(new Error("SYNTHETIC_LOOKUP"));
    await rejected.pending;
    const a = await begin(routes.item(1, 2), 30, 1);
    const b = await begin(routes.children(1, 2), 40, 2);
    expect(a.lookup.host).toBe(b.lookup.host);
    // B connects first; a late abandoned lookup must not label either socket.
    b.lookup.resolve(addresses);
    await flushIO();
    abandoned.lookup.resolve(addresses);
    await flushIO();
    a.lookup.resolve(addresses);
    await flushIO();
    expect(upstream.sockets).toHaveLength(2);
    now = 100;
    upstream.sockets[1]!.destroy();
    await a.pending;
    await flushIO();
    now = 150;
    upstream.sockets[0]!.destroy();
    await b.pending;
    await flushIO();
    expect([...timing.maxRequestMs]).toEqual([
      [routes.item(1, 2).template, 70],
      [routes.children(1, 2).template, 110],
    ]);
    const shorter = await begin(routes.item(1, 2), 160);
    shorter.lookup.resolve(addresses);
    await flushIO();
    now = 190;
    upstream.sockets[2]!.destroy();
    await shorter.pending;
    await flushIO();
    expect(timing.maxRequestMs.get(routes.item(1, 2).template)).toBe(70);
    expect(timing.total).toBe(6);
    expect([...timing.counts.values()]).toEqual([1, 1, 1, 2, 1]);

    // Exercise the same three bindings the ordinary runner composes, including
    // the factory's actual budget guard, with no network or copied guard.
    const bounded = createAcceptanceTiming({ now: () => now });
    const lookup = vi.fn(() => Promise.reject(new Error("SYNTHETIC_DNS")));
    const p = { ...production, productionLookup: lookup };
    const sites = [
      bounded.composition.session(p),
      bounded.composition.paths(p),
      bounded.composition.simulated(p),
    ];
    const runners = sites.map((site) =>
      createTransport({ token: "SYNTHETIC", ...site }),
    );
    for (let index = 0; index < 399; index++)
      await runners[0]!.record(routes.init()).catch(() => undefined);
    await runners[1]!.record(routes.item(1, 2)).catch(() => undefined);
    for (const runner of runners)
      await runner.record(routes.children(1, 2)).catch(() => undefined);
    expect(lookup).toHaveBeenCalledTimes(400);
    expect(bounded.total).toBe(403);
    expect(bounded.counts.get(routes.children(1, 2).template)).toBe(3);
    expect(bounded.maxRequestMs.size).toBe(0);
    expect(timing.total).toBe(6);
    const fresh = createAcceptanceTiming({ now: () => now });
    expect(fresh.total).toBe(0);
    expect(fresh.counts.size).toBe(0);
    expect(fresh.maxRequestMs.size).toBe(0);
    // Also compose the wrappers through the real adapter, rather than a
    // wrapper-only simulation of an upstream call.
    const answer = driveHandler(fakeDrive());
    const adapterUpstream = memoryUpstream((request) => {
      now += 7;
      return answer(request);
    });
    try {
      const adapter = createKdriveAdapter({
        token: "SYNTHETIC",
        ...timing.composition.session({
          productionLookup: adapterUpstream.lookup,
          productionConnect: adapterUpstream.connect,
        }),
      });
      expect(
        await adapter.dependencies.inspect({ driveId: DRIVE, id: 12 }, "live"),
      ).toMatchObject({ status: "complete" });
      await flushIO();
      expect(timing.total).toBe(7);
      expect(timing.maxRequestMs.get(routes.item(1, 2).template)).toBe(70);
    } finally {
      adapterUpstream.close();
    }
  } finally {
    upstream.close();
  }
});
