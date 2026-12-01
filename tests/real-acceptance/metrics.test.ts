import { expect, it } from "vitest";
import {
  Operator,
  distribution,
} from "../../scripts/real-acceptance/operator.ts";

it("TestBR467_direct_call_pacing_and_budget_bounds", async () => {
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
