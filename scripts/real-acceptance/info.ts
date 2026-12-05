import { object } from "./admission.ts";
import type { Reply } from "./probe-protocol.ts";
import type { Operator } from "./operator.ts";
import { snapshotBridge, INFO_TOKEN } from "./info-bridge.ts";
import { withinDeadline } from "../deadline.ts";

export type InfoStatus = "qualified" | "mismatch" | "unsupported" | "not-run";
export interface InfoOutcomes {
  file: InfoStatus;
  folder: InfoStatus;
  received: InfoStatus | "unavailable" | "role-unattainable";
}
export function emptyInfo(): InfoOutcomes {
  return { file: "not-run", folder: "not-run", received: "not-run" };
}
export interface InfoSample {
  ref: { driveId: number; id: number };
  type: "file" | "dir";
  raw: Record<string, unknown>;
  clock: number;
}
function sizeOracle(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value + 0
    : null;
}
/** Independent Gregorian oracle; no production converter supplies expectations. */
function dateOracle(value: unknown): string | null {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < 0 ||
    value > 253402300799
  )
    return null;
  const date = new Date(value * 1000);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${String(date.getUTCFullYear()).padStart(4, "0")}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}T${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())}Z`;
}
function identityMismatch(
  item: Record<string, unknown>,
  sample: InfoSample,
  converted = false,
) {
  return (
    item.id !== sample.ref.id ||
    item[converted ? "driveId" : "drive_id"] !== sample.ref.driveId ||
    item.type !== sample.type
  );
}
function fixtureMismatch(sample: InfoSample) {
  if (sample.type !== "file") return false;
  const raw = object(sample.raw.data);
  const size = sizeOracle(raw.size);
  const date = dateOracle(raw.last_modified_at);
  return (
    (size !== null && size !== 23) ||
    (date !== null && date !== "2023-11-14T22:13:21Z")
  );
}
function compare(
  sample: InfoSample,
  output: Record<string, unknown>,
  folderWindow: boolean,
): InfoStatus {
  const raw = object(sample.raw.data);
  const size = sample.type === "file" ? sizeOracle(raw.size) : null;
  const date = dateOracle(raw.last_modified_at);
  if (
    identityMismatch(raw, sample) ||
    identityMismatch(output, sample, true) ||
    output.size_bytes !== size ||
    output.modified_at !== date ||
    fixtureMismatch(sample)
  )
    return "mismatch";
  if (date === null || (sample.type === "file" && size === null))
    return "unsupported";
  if (
    folderWindow &&
    !(
      typeof raw.last_modified_at === "number" &&
      raw.last_modified_at >= 1700000002 &&
      raw.last_modified_at <= sample.clock + 86400
    )
  )
    return "unsupported";
  return "qualified";
}
function roles(reply: Reply | undefined): Map<number, string> | undefined {
  if (
    !reply ||
    reply.status < 200 ||
    reply.status >= 300 ||
    reply.raw?.result !== "success"
  )
    return;
  if (
    !reply.raw.data ||
    typeof reply.raw.data !== "object" ||
    Array.isArray(reply.raw.data)
  )
    return;
  const data = object(reply.raw.data);
  if (!Array.isArray(data.drives)) return;
  const known = new Map<number, string>();
  for (const raw of data.drives) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
    const entry = object(raw);
    if (
      typeof entry.id !== "number" ||
      !Number.isSafeInteger(entry.id) ||
      entry.id <= 0 ||
      known.has(entry.id) ||
      typeof entry.role !== "string"
    )
      return;
    known.set(entry.id, entry.role);
  }
  return known;
}

/** Raw samples live only in this execution, never in durable B state. */
export class InfoObservation {
  readonly outcomes = emptyInfo();
  file: InfoSample | undefined;
  folder: InfoSample | undefined;
  received: InfoSample | undefined;
  private started = false;
  checkpoint: (() => Promise<void>) | undefined;
  private readonly operator: Operator;
  constructor(operator: Operator) {
    this.operator = operator;
  }
  async run(init?: () => Promise<Reply>, unavailable = false) {
    if (this.started) return;
    this.started = true;
    if (unavailable && !this.operator.stopped)
      this.outcomes.received = "unavailable";
    try {
      this.operator.reserveInfo(init !== undefined);
      let reply: Reply | undefined;
      if (init) {
        try {
          reply = await init();
        } catch {
          /* No retry or role inference. */
        }
      }
      if (this.operator.stopped) return;
      await this.inspectAll(reply);
    } catch {
      /* Do-not-start leaves comparisons not-run. */
    } finally {
      this.file = undefined;
      this.folder = undefined;
      this.received = undefined;
      try {
        await this.checkpoint?.();
      } catch {
        /* Cleanup policy remains independent. */
      }
    }
  }
  private async inspectAll(init: Reply | undefined) {
    const started = performance.now();
    const operatorStart = this.operator.time.now();
    const expired = () =>
      performance.now() - started >= 5000 ||
      this.operator.time.now() - operatorStart >= 5000;
    await withinDeadline(5000, async (signal) => {
      const interrupted = () => signal.aborted;
      for (const kind of ["file", "folder", "received"] as const) {
        if (interrupted() || expired() || this.operator.stopped) break;
        const sample = this[kind];
        if (!sample) continue;
        const inspected = await this.inspect(sample, kind, init, signal);
        const outcome = interrupted() || expired() ? "not-run" : inspected;
        if (kind === "received") this.outcomes.received = outcome;
        else
          this.outcomes[kind] =
            outcome === "role-unattainable" ? "unsupported" : outcome;
        if (interrupted()) break;
        await this.checkpoint?.();
      }
    }).catch(() => undefined);
  }
  private async inspect(
    sample: InfoSample,
    kind: "file" | "folder" | "received",
    init: Reply | undefined,
    signal: AbortSignal,
  ): Promise<InfoStatus | "role-unattainable"> {
    const received = kind === "received";
    const interrupted = () => signal.aborted;
    const raw = object(sample.raw.data);
    if (identityMismatch(raw, sample)) return "mismatch";
    const known = received ? roles(init) : undefined;
    const responses = new Map<string, unknown>([
      [
        `/3/drive/${String(sample.ref.driveId)}/files/${String(sample.ref.id)}?with=path%2Cparents%2Ccapabilities`,
        sample.raw,
      ],
    ]);
    if (received && init?.raw)
      responses.set("/2/drive/init?with=drives", init.raw);
    const bridge = snapshotBridge(responses);
    const abort = () => {
      bridge.close();
    };
    signal.addEventListener("abort", abort, { once: true });
    try {
      const module = (await import(
        new URL("../../dist/kdrive/adapter.js", import.meta.url).href
      )) as typeof import("../../src/kdrive/adapter.ts");
      if (interrupted()) return "not-run";
      const adapter = module.createKdriveAdapter({
        token: INFO_TOKEN,
        lookup: bridge.lookup,
        connect: bridge.connect,
      });
      const dependency = received
        ? adapter.dependencies.received
        : adapter.dependencies;
      const output = object(await dependency.inspect(sample.ref, "live"));
      if (interrupted()) return "not-run";
      if (output.status === "complete") {
        const outcome = compare(sample, output, kind === "folder");
        return received && !known && outcome !== "mismatch"
          ? "unsupported"
          : outcome;
      }
      return await this.refusal(
        sample,
        known,
        bridge.refused || output.status !== "incomplete",
      );
    } catch {
      return this.failedInspection(sample, signal.aborted);
    } finally {
      signal.removeEventListener("abort", abort);
      bridge.close();
    }
  }
  private failedInspection(
    sample: InfoSample,
    interrupted: boolean,
  ): InfoStatus {
    if (interrupted) return "not-run";
    return fixtureMismatch(sample) ? "mismatch" : "unsupported";
  }
  private async refusal(
    sample: InfoSample,
    known: Map<number, string> | undefined,
    bridgeRefused: boolean,
  ): Promise<InfoStatus | "role-unattainable"> {
    if (fixtureMismatch(sample)) return "mismatch";
    if (known && !bridgeRefused && (await this.unattainable(sample, known)))
      return "role-unattainable";
    return "unsupported";
  }
  private async unattainable(sample: InfoSample, known: Map<number, string>) {
    if (known.get(sample.ref.driveId) !== "external") return true;
    const module = (await import(
      new URL("../../dist/kdrive/normalize.js", import.meta.url).href
    )) as typeof import("../../src/kdrive/normalize.ts");
    // Validate unrelated evidence separately; this predicate never skips inspect.
    const values = (await import(
      new URL("../../dist/policy/values.js", import.meta.url).href
    )) as typeof import("../../src/policy/values.ts");
    const raw = object(sample.raw.data);
    try {
      module.identity(raw, sample.ref.driveId);
      values.name(raw.name);
    } catch {
      return false;
    }
    try {
      module.receivedItem(raw, sample.ref.driveId, "external");
      return false;
    } catch (error) {
      return error instanceof module.Incomplete;
    }
  }
}
