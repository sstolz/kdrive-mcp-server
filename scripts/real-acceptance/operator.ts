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
  "b-init",
  "b-item",
  "b-children",
  "b-access",
  "b-users",
  "b-invitations",
  "b-directory",
  "b-share",
  "b-access-delete",
  "b-trash",
  "b-trash-read",
  "b-trash-purge",
  "shared-with-me",
] as const;
export type Alias = (typeof ROUTES)[number];
/** BR-461 v2: fixed repository-observed method/route classification.
 * Trash collection reads are candidates; exact trash reads are selected in call(). */
export function exploratory(route: Alias, method?: Method) {
  const observed: Partial<Record<Alias, Method>> = {
    "b-init": "GET",
    "b-item": "GET",
    "b-children": "GET",
    "b-directory": "POST",
    "b-trash": "DELETE",
    "shared-with-me": "GET",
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
export class OperatorBound extends Error {}
/** BR-467: one process owns every token/hop and the complete ledger. */
export class Operator {
  private start: number;
  private end: number;
  private probeCount = 0;
  private cleanupCount = 0;
  private finalizing = false;
  private cleanupStart = 0;
  private readonly starts: number[] = [];
  private readonly samples = new Map<string, Samples>();
  private inFlight: { route: Alias; method: Method; start: number } | undefined;
  stopped = false;
  rateLimited = false;
  tokenLost = false;
  bTokenLost = false;
  bPersistenceFailed = false;
  private bEnabled = false;
  private bActive = false;
  private bProbeCount = 0;
  private bCleanupCount = 0;
  private bProbeStart = 0;
  private bCleanupStart = 0;
  private bFinalizing = false;
  private bQuietUntil = 0;
  onChange?: () => void;
  get tokenLostAccount(): "none" | "A" | "B" | "both" {
    if (this.tokenLost) return this.bTokenLost ? "both" : "A";
    return this.bTokenLost ? "B" : "none";
  }
  enableB() {
    this.bEnabled = true;
  }
  bPhase() {
    if (!this.bEnabled) throw new Error("B not admitted");
    this.bActive = true;
    this.bFinalizing = false;
    this.bProbeStart = this.time.now() - this.bProbeCount * 6200;
  }
  aPhase() {
    this.bActive = false;
  }
  /** Private durable allocation; the finalizer cannot obtain a fresh reserve. */
  snapshot() {
    return {
      wall: Date.now(),
      inFlight: this.inFlight
        ? { ...this.inFlight, start: this.inFlight.start - this.start }
        : undefined,
      elapsed: this.time.now() - this.start,
      end: this.end - this.start,
      starts: this.starts.map((value) => value - this.start),
      probeCount: this.probeCount,
      cleanupCount: this.cleanupCount,
      bProbeCount: this.bProbeCount,
      bCleanupCount: this.bCleanupCount,
      bCleanupElapsed: this.bFinalizing
        ? this.time.now() - this.bCleanupStart
        : 0,
      bFinalizing: this.bFinalizing,
      bQuietUntil: this.bQuietUntil ? this.bQuietUntil - this.start : 0,
      tokenLost: this.tokenLost,
      bTokenLost: this.bTokenLost,
      stopped: this.stopped,
      rateLimited: this.rateLimited,
      maximumWindow: this.maximumWindow,
      pacingWait: this.pacingWait,
      samples: [...this.samples.entries()],
    };
  }
  restore(state: ReturnType<Operator["snapshot"]>) {
    const gap = Math.max(0, Date.now() - state.wall);
    this.start = this.time.now() - state.elapsed - gap;
    this.end = this.start + state.end;
    this.starts.splice(
      0,
      this.starts.length,
      ...state.starts.map((value) => value + this.start),
    );
    this.probeCount = state.probeCount;
    this.cleanupCount = state.cleanupCount;
    this.bProbeCount = state.bProbeCount;
    this.bCleanupCount = state.bCleanupCount;
    this.bCleanupStart = this.time.now() - state.bCleanupElapsed - gap;
    this.bFinalizing = state.bFinalizing;
    this.bQuietUntil = state.bQuietUntil ? this.start + state.bQuietUntil : 0;
    this.tokenLost = state.tokenLost;
    this.bTokenLost = state.bTokenLost;
    this.stopped = state.stopped;
    this.rateLimited = state.rateLimited;
    this.maximumWindow = state.maximumWindow;
    this.pacingWait = state.pacingWait;
    this.samples.clear();
    for (const [key, value] of state.samples) this.samples.set(key, value);
    if (state.inFlight) {
      const { route, method, start } = state.inFlight;
      const key = `${method}:${route}`;
      const row = this.samples.get(key) ?? {
        route,
        method,
        values: [],
        success: 0,
        timeout: 0,
        error: 0,
        rateLimited: 0,
      };
      // An interrupted process has no terminal provider result. Keep only the
      // measured prefix duration and classify cancellation as an error.
      row.values.push(Math.max(0, Math.min(5000, state.elapsed - start)));
      row.error++;
      this.samples.set(key, row);
    }
    this.inFlight = undefined;
    this.bEnabled = true;
    this.bActive = true;
  }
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
    if (this.bActive) {
      this.reserveB(attempts, cleanup, elapsed);
      return;
    }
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
        (this.bEnabled ? 2_080_000 : 1_500_000)
    )
      throw new OperatorBound("operator bound");
  }
  /** BR-467 v6: reserve one shared local ceiling in the active probe row.
   * This is a feasibility check, never a request or a fresh cleanup budget. */
  reserveInfo(withInit: boolean) {
    const attempts = withInit ? 1 : 0;
    const local = 5000;
    const elapsed = this.time.now() - this.start;
    const rowElapsed = this.bActive
      ? this.time.now() - this.bProbeStart
      : elapsed;
    const count = this.bActive ? this.bProbeCount : this.probeCount;
    const cap = this.bActive ? 60 : 128;
    const limit = this.bActive ? 420_000 : 900_000;
    const cleanup = this.bActive ? 16 : 47;
    if (
      this.stopped ||
      this.tokenLost ||
      this.bPersistenceFailed ||
      (this.bActive && this.bTokenLost) ||
      count + attempts > cap ||
      rowElapsed + attempts * 6200 + local > limit ||
      elapsed + (attempts + cleanup) * 6200 + local >
        (this.bEnabled ? 2_080_000 : 1_500_000)
    )
      throw new OperatorBound("operator bound");
  }
  private reserveB(attempts: number, cleanup: number, elapsed: number) {
    const finalizing = this.bFinalizing;
    if (
      !this.bEnabled ||
      this.bPersistenceFailed ||
      this.bTokenLost ||
      (!finalizing && (this.tokenLost || this.stopped)) ||
      !Number.isSafeInteger(attempts) ||
      attempts < 1 ||
      !Number.isSafeInteger(cleanup) ||
      cleanup < 0 ||
      (finalizing
        ? this.bCleanupCount + attempts > 16 ||
          this.time.now() - this.bCleanupStart + attempts * 6200 > 160_000
        : this.bProbeCount + attempts > 60 ||
          this.time.now() - this.bProbeStart + attempts * 6200 > 420_000) ||
      this.bCleanupCount + (finalizing ? 0 : cleanup) > 16 ||
      elapsed + (attempts + (finalizing ? 0 : cleanup)) * 6200 > 2_080_000
    )
      throw new OperatorBound("operator bound");
  }
  private cleanupReserve() {
    if (this.bActive) return this.bFinalizing ? 0 : 16;
    return this.finalizing ? 0 : 47;
  }
  async cleanup() {
    if (this.bActive) {
      if (!this.bFinalizing) {
        this.bFinalizing = true;
        this.bCleanupStart = this.time.now();
        this.bQuietUntil = this.rateLimited ? this.time.now() + 60_000 : 0;
        this.onChange?.();
      }
      await this.wait(Math.max(0, this.bQuietUntil - this.time.now()));
      this.onChange?.();
      return;
    }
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
  private countCall(account: "A" | "B") {
    if (account === "B" && this.bTokenLost)
      throw new OperatorBound("operator bound");
    if (account === "A" && this.tokenLost)
      throw new OperatorBound("operator bound");
    if (this.bActive) {
      if (this.bFinalizing) this.bCleanupCount++;
      else this.bProbeCount++;
    } else if (this.finalizing) this.cleanupCount++;
    else this.probeCount++;
  }
  private terminalStatus(
    status: number,
    expectedAccess: boolean,
    account: "A" | "B",
  ): Terminal {
    if (status === 401 && expectedAccess) {
      if (account === "B") this.bTokenLost = true;
      else {
        this.tokenLost = true;
        this.stopped = true;
      }
    }
    if (status === 429) {
      this.stopped = true;
      this.rateLimited = true;
      return "rateLimited";
    }
    return status >= 200 && status < 400 ? "success" : "error";
  }
  private persistChange(account: "A" | "B") {
    try {
      this.onChange?.();
    } catch (error) {
      this.bPersistenceFailed = true;
      if (account === "B") throw error;
    }
  }
  async call<T extends { status: number }>(
    route: Alias,
    method: Method,
    send: (signal: AbortSignal) => Promise<T>,
    expectedAccess = !exploratory(route, method),
    account: "A" | "B" = route.startsWith("b-") ? "B" : "A",
    deadline = Infinity,
  ): Promise<T> {
    this.reserve(1, this.cleanupReserve());
    const now = this.time.now();
    const recent = this.starts.filter((t) => t > now - 60_000);
    const windowWait =
      recent.length >= 50
        ? (recent[recent.length - 50] ?? now) + 60_000 - now
        : 0;
    await this.wait(
      Math.min(
        Math.max(0, this.end + 1200 - now, windowWait),
        Math.max(0, deadline - now),
      ),
    );
    this.reserve(1, this.cleanupReserve());
    const remaining = deadline - this.time.now();
    if (remaining <= 0) throw new OperatorBound("operator deadline");
    this.countCall(account);
    this.inFlight = { route, method, start: this.time.now() };
    try {
      this.persistChange(account);
    } catch (error) {
      this.inFlight = undefined;
      throw error;
    }
    const start = this.time.now();
    this.starts.push(start);
    this.maximumWindow = Math.max(
      this.maximumWindow,
      this.starts.filter((t) => t > start - 60_000).length,
    );
    this.inFlight = { route, method, start };
    let terminal: Terminal = "error";
    try {
      const result = await withinDeadline(Math.min(5000, remaining), send);
      terminal = this.terminalStatus(result.status, expectedAccess, account);
      return result;
    } catch (error) {
      if (this.time.now() - start >= Math.min(5000, remaining))
        terminal = "timeout";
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
      this.inFlight = undefined;
      this.persistChange(account);
    }
  }
  metrics() {
    const methods: Record<Alias, Method[]> = {
      "b-init": ["GET"],
      "b-item": ["GET"],
      "b-children": ["GET"],
      "b-access": ["GET"],
      "b-users": ["GET"],
      "b-invitations": ["GET"],
      "b-directory": ["POST"],
      "b-share": ["POST"],
      "b-access-delete": ["DELETE"],
      "b-trash": ["DELETE"],
      "b-trash-read": ["GET"],
      "b-trash-purge": ["DELETE"],
      "shared-with-me": ["GET"],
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
