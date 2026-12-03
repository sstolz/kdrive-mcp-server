import { withinDeadline } from "../deadline.ts";

export const ROUTES = [
  "init",
  "item",
  "children",
  "download",
  "storage",
  "upload",
  "create",
  "directory",
  "versions",
  "version-delete",
  "share",
  "share-delete",
  "trash",
  "trash-read",
  "trash-purge",
  "timestamp",
] as const;
export type Alias = (typeof ROUTES)[number];
/** BR-461 v2: fixed repository-observed method/route classification.
 * Trash collection reads are candidates; exact trash reads are selected in call(). */
export function exploratory(route: Alias, method?: Method) {
  const observed: Partial<Record<Alias, Method>> = {
    init: "GET",
    item: "GET",
    children: "GET",
    download: "GET",
    directory: "POST",
    create: "POST",
    upload: "POST",
    trash: "DELETE",
  };
  return (
    observed[route] === undefined ||
    (method !== undefined && observed[route] !== method)
  );
}
export type Method = "GET" | "POST" | "DELETE";
export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
}
export const clock: Clock = {
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
};
export type Terminal = "success" | "timeout" | "error" | "rateLimited";
interface Samples {
  route: Alias;
  method: Method;
  values: number[];
  success: number;
  timeout: number;
  error: number;
  rateLimited: number;
}
export function distribution(values: number[]) {
  if (!values.length) return { status: "not measured" as const };
  const sorted = [...values].sort((a, b) => a - b);
  const ranks = [0.5, 0.95, 0.99].map((p) => Math.ceil(p * sorted.length));
  const at = (index: number) => sorted[index] ?? 0;
  return {
    status: "measured" as const,
    mean: values.reduce((a, b) => a + b, 0) / values.length,
    min: at(0),
    p50: at((ranks[0] ?? 1) - 1),
    p95: at((ranks[1] ?? 1) - 1),
    p99: at((ranks[2] ?? 1) - 1),
    max: at(sorted.length - 1),
    buckets: [100, 500, 1000, 2500, 5000, Infinity].map(
      (upper, i, edges) =>
        values.filter(
          (n) => n >= (i === 0 ? 0 : (edges[i - 1] ?? 0)) && n < upper,
        ).length,
    ),
    lowSample: ranks.map((rank) => rank === sorted.length),
  };
}
/** BR-467: one process owns every token/hop and the complete ledger. */
export class Operator {
  private readonly start: number;
  private end: number;
  private probeCount = 0;
  private cleanupCount = 0;
  private finalizing = false;
  private cleanupStart = 0;
  private readonly starts: number[] = [];
  private readonly samples = new Map<string, Samples>();
  stopped = false;
  rateLimited = false;
  tokenLost = false;
  maximumWindow = 0;
  pacingWait = 0;
  readonly time: Clock;
  constructor(time: Clock = clock) {
    this.time = time;
    this.start = time.now();
    this.end = this.start + 58_800;
  }
  reserve(attempts: number, cleanup: number) {
    const elapsed = this.time.now() - this.start;
    const cleanupReserve = this.finalizing ? 0 : cleanup;
    if (
      this.tokenLost ||
      !Number.isSafeInteger(attempts) ||
      attempts < 1 ||
      !Number.isSafeInteger(cleanup) ||
      cleanup < 0 ||
      (this.finalizing
        ? this.cleanupCount + attempts > 48 ||
          this.time.now() - this.cleanupStart + attempts * 6200 > 600_000
        : this.stopped ||
          this.probeCount + attempts > 128 ||
          elapsed + attempts * 6200 > 900_000) ||
      this.cleanupCount + cleanupReserve > 48 ||
      elapsed +
        (attempts + cleanupReserve) * 6200 +
        (this.rateLimited ? 60_000 : 0) >
        1_500_000
    )
      throw new Error("operator bound");
  }
  async cleanup() {
    if (this.finalizing) return;
    this.finalizing = true;
    this.cleanupStart = this.time.now();
    if (this.rateLimited) await this.wait(60_000);
  }
  private async wait(ms: number) {
    if (ms > 0) {
      this.pacingWait += ms;
      await this.time.sleep(ms);
    }
  }
  async call<T extends { status: number }>(
    route: Alias,
    method: Method,
    send: (signal: AbortSignal) => Promise<T>,
    expectedAccess = !exploratory(route, method),
  ): Promise<T> {
    this.reserve(1, this.finalizing ? 0 : 47);
    const now = this.time.now();
    const recent = this.starts.filter((t) => t > now - 60_000);
    const windowWait =
      recent.length >= 50
        ? (recent[recent.length - 50] ?? now) + 60_000 - now
        : 0;
    await this.wait(Math.max(0, this.end + 1200 - now, windowWait));
    this.reserve(1, this.finalizing ? 0 : 47);
    if (this.finalizing) this.cleanupCount++;
    else this.probeCount++;
    const start = this.time.now();
    this.starts.push(start);
    this.maximumWindow = Math.max(
      this.maximumWindow,
      this.starts.filter((t) => t > start - 60_000).length,
    );
    let terminal: Terminal = "error";
    try {
      const result = await withinDeadline(5000, send);
      if (result.status === 401 && expectedAccess) {
        this.tokenLost = true;
        this.stopped = true;
      }
      if (result.status === 429) {
        terminal = "rateLimited";
        this.stopped = true;
        this.rateLimited = true;
      } else if (result.status >= 200 && result.status < 400)
        terminal = "success";
      return result;
    } catch (error) {
      if (this.time.now() - start >= 5000) terminal = "timeout";
      throw error;
    } finally {
      this.end = this.time.now();
      const key = `${method}:${route}`;
      const sample: Samples = this.samples.get(key) ?? {
        route,
        method,
        values: [],
        success: 0,
        timeout: 0,
        error: 0,
        rateLimited: 0,
      };
      sample.values.push(Math.max(0, this.end - start));
      sample[terminal]++;
      this.samples.set(key, sample);
    }
  }
  metrics() {
    const methods: Record<Alias, Method[]> = {
      init: ["GET"],
      item: ["GET"],
      children: ["GET"],
      download: ["GET"],
      storage: ["GET"],
      upload: ["POST"],
      create: ["POST"],
      directory: ["POST"],
      versions: ["GET"],
      "version-delete": ["DELETE"],
      share: ["GET", "POST"],
      "share-delete": ["DELETE"],
      trash: ["DELETE"],
      "trash-read": ["GET"],
      "trash-purge": ["DELETE"],
      timestamp: ["POST"],
    };
    return ROUTES.flatMap((route) =>
      methods[route].map((method) => {
        const sample: Samples = this.samples.get(`${method}:${route}`) ?? {
          route,
          method,
          values: [],
          success: 0,
          timeout: 0,
          error: 0,
          rateLimited: 0,
        };
        const { values, ...counts } = sample;
        return {
          ...counts,
          count: values.length,
          distribution: distribution(values),
          censored: sample.timeout,
        };
      }),
    );
  }
}
