import { vi } from "vitest";
import type { KdriveAdapterOptions } from "../../src/kdrive/adapter.ts";

export { INFO_NOW, INFO_CANARY, infoComposition } from "./info-fixture.ts";
export const PLACEHOLDER = "info-snapshot-placeholder";
export type InfoStatus =
  | "qualified"
  | "mismatch"
  | "unsupported"
  | "not-run"
  | "unavailable"
  | "role-unattainable";
export interface InfoOutcomes {
  file: InfoStatus;
  folder: InfoStatus;
  received: InfoStatus;
}
export interface Inspection {
  received: boolean;
  ref: { driveId: number; id: number };
  output: unknown;
  at: number;
}

/** Observe the real compiled inspection and transport; never replace conversion. */
export async function observeInfo(
  now: () => number,
  change?: (output: unknown, received: boolean) => unknown,
  refuse?: (target: string) => boolean,
  before?: () => Promise<void>,
) {
  const adapterModule = (await import(
    new URL("../../dist/kdrive/adapter.js", import.meta.url).href
  )) as typeof import("../../src/kdrive/adapter.ts");
  const transportModule = (await import(
    new URL("../../dist/kdrive/transport.js", import.meta.url).href
  )) as typeof import("../../src/kdrive/transport.ts");
  const production = (await import(
    new URL("../../dist/kdrive/production.js", import.meta.url).href
  )) as typeof import("../../src/kdrive/production.ts");
  const fallbacks: string[] = [];
  vi.spyOn(production, "productionLookup").mockImplementation(() => {
    fallbacks.push("lookup");
    return Promise.reject(new Error("synthetic live network refused"));
  });
  vi.spyOn(production, "productionConnect").mockImplementation(() => {
    fallbacks.push("connect");
    throw new Error("synthetic live network refused");
  });
  const createAdapter = adapterModule.createKdriveAdapter;
  const createTransport = transportModule.createTransport;
  const options: KdriveAdapterOptions[] = [];
  const inspections: Inspection[] = [];
  const exchanges: { target: string; value: unknown; token: string }[] = [];
  vi.spyOn(transportModule, "createTransport").mockImplementation((input) => {
    const real = createTransport(input);
    return {
      ...real,
      async json(...args: Parameters<typeof real.json>) {
        if (refuse?.(args[0].target))
          throw new Error("synthetic snapshot unavailable");
        const answer = await real.json(...args);
        exchanges.push({
          target: args[0].target,
          value: structuredClone(answer),
          token: input.token,
        });
        return answer;
      },
    };
  });
  vi.spyOn(adapterModule, "createKdriveAdapter").mockImplementation((input) => {
    options.push(input);
    const real = createAdapter(input);
    const inspect =
      (received: boolean) =>
      async (
        ref: { driveId: number; id: number },
        location: "live" | "original-trash",
      ) => {
        await before?.();
        const dependency = received
          ? real.dependencies.received
          : real.dependencies;
        const original = await dependency.inspect(ref, location);
        const output = change ? await change(original, received) : original;
        inspections.push({ received, ref, output, at: now() });
        return output;
      };
    return {
      ...real,
      dependencies: {
        ...real.dependencies,
        inspect: inspect(false),
        received: { ...real.dependencies.received, inspect: inspect(true) },
      },
    };
  });
  return {
    options,
    inspections,
    exchanges,
    fallbacks,
    createAdapter,
    createTransport,
  };
}
