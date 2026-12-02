export { Presence } from "./presence.ts";
import { appendFileSync, fsyncSync, openSync, closeSync } from "node:fs";
import { object, array } from "./admission.ts";
import {
  exploratory,
  type Operator,
  type Alias,
  type Method,
} from "./operator.ts";
export const TOKEN_FAILURE =
  "ACCEPTANCE_TOKEN_INVALID_OR_ACCESS_LOST: token invalid or access lost; verify test-drive access or replace the affected account token in the protected real-acceptance environment and update its expiry setup record";
export type Status =
  "qualified" | "not qualified" | "pending setup" | "failed" | "not run";
export type Setup = { token: string } | ResolvedSetup;
export interface ResolvedSetup {
  token: string;
  identity: { account: string; user: string };
  drives: number[];
  drive: number;
  prefix: number;
  anchor: number;
  anchorName: string;
  initial: string;
  modified: number;
  B?: Omit<ResolvedSetup, "B">;
}
export interface Params {
  drive: number;
  id?: number;
  parent?: number;
  name?: string;
  cursor?: string;
  size?: number;
  conflict?: "error" | "version";
  version?: number;
}
export interface Reply {
  status: number;
  raw?: Record<string, unknown>;
  headers?: Record<string, string>;
  result?: unknown;
  data?: unknown;
  has_more?: unknown;
  cursor?: unknown;
  content?: string;
  location?: string;
}
export interface Provider {
  request(
    route: Alias,
    method: Method,
    params: Params,
    body: unknown,
    signal: AbortSignal,
    token: string,
  ): Promise<Reply>;
  storage?(location: string, signal: AbortSignal): Promise<Reply>;
}
export interface Intent {
  route: Alias;
  params: Params;
  expected: unknown;
  state: "intent" | "dispatched" | "ack" | "unresolved";
}
export class Journal {
  readonly entries: Intent[] = [];
  unresolved = false;
  readonly targets = new Set<number>();
  readonly anchors = new Set<number>();
  readonly versions = new Set<number>();
  legacy = false;
  private readonly file: string | undefined;
  constructor(file?: string) {
    this.file = file;
  }
  record(entry: Intent) {
    if (this.entries.length >= 176) throw new Error("journal bound");
    this.entries.push(structuredClone(entry));
    if (this.file) {
      const fileDescriptor = openSync(this.file, "a", 0o600);
      try {
        appendFileSync(fileDescriptor, `${JSON.stringify(entry)}\n`);
        fsyncSync(fileDescriptor);
      } finally {
        closeSync(fileDescriptor);
      }
    }
  }
}
export type IdentityBinding =
  | "init-match"
  | "first-create-bound"
  | "contradiction"
  | "unresolved"
  | "not-attempted";
export interface ProbeResult {
  fieldPresence?: import("./presence.ts").FieldPresence;
  identityBinding?: IdentityBinding;
  success: boolean;
  results: Record<string, Status>;
  cleanup: "clean" | "retained trash/history" | "unresolved" | "not needed";
  failure: "none" | "token invalid or access lost" | "refused" | "probe failed";
}
export const unsupported = (reply: Reply) =>
  [401, 403, 404, 405, 422, 501].includes(reply.status);
export function good(reply: Reply) {
  if (reply.status === 401) throw new Error(TOKEN_FAILURE);
  if (reply.status < 200 || reply.status >= 300)
    throw new Error("probe failed");
  return reply;
}
export function numeric(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 1)
    throw new Error("invalid id");
  return Number(value);
}
export function identity(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number")
    throw new Error("identity unavailable");
  return String(value);
}
export function owned(
  item: unknown,
  setup: ResolvedSetup,
  id: number,
  parent?: number,
) {
  const reply = object(item);
  if (
    numeric(reply.id) !== id ||
    identity(reply.created_by) !== setup.identity.user ||
    (parent !== undefined && reply.parent_id !== parent)
  )
    throw new Error("ownership contradiction");
  return reply;
}
export async function call(
  setup: Setup,
  provider: Provider,
  operator: Operator,
  route: Alias,
  method: Method = "GET",
  params: Partial<Params> = {},
  body?: unknown,
  expectedAccess = route === "trash-read"
    ? params.id !== undefined
    : !exploratory(route, method),
) {
  operator.reserve(route === "download" ? 2 : 1, 24);
  const reply = await operator.call(
    route,
    method,
    (signal) =>
      provider.request(
        route,
        method,
        { drive: "drive" in setup ? setup.drive : 0, ...params },
        body,
        signal,
        setup.token,
      ),
    expectedAccess,
  );
  if (route === "download" && reply.status === 302) {
    const storage = provider.storage?.bind(provider);
    const location = reply.location;
    if (!storage || !location) throw new Error("redirect refused");
    return operator.call("storage", "GET", (signal) =>
      storage(location, signal),
    );
  }
  return reply;
}
export function qualifyIdentityValues(
  account: string | undefined,
  user: string | undefined,
  expected: ResolvedSetup["identity"],
) {
  if (
    (account !== undefined && account !== expected.account) ||
    (user !== undefined && user !== expected.user)
  ) {
    throw new Error("identity contradiction");
  }
  return account !== undefined && user !== undefined;
}
export function verifyInventory(found: Set<number>, expected: number[]) {
  if (
    found.size !== expected.length ||
    expected.some((id) => !found.has(id)) ||
    new Set(expected).size !== expected.length
  ) {
    throw new Error("inventory contradiction");
  }
}
export function collectDrives(
  data: Record<string, unknown>,
  found: Set<number>,
) {
  for (const raw of array(data.drives)) {
    const id = numeric(object(raw).id);
    if (found.has(id)) throw new Error("inventory contradiction");
    found.add(id);
  }
}
function verifySnapshotEnvelope(
  envelope: Record<string, unknown>,
  length: number,
) {
  for (const key of ["cursor", "next", "next_cursor", "next_page"])
    if (
      envelope[key] !== undefined &&
      envelope[key] !== null &&
      envelope[key] !== ""
    )
      throw new Error("inventory not qualified");
  for (const key of ["has_more", "truncated", "incomplete"])
    if (Object.hasOwn(envelope, key) && envelope[key] !== false)
      throw new Error("inventory not qualified");
  for (const key of ["total", "total_count"])
    if (
      Object.hasOwn(envelope, key) &&
      (!Number.isSafeInteger(envelope[key]) || envelope[key] !== length)
    )
      throw new Error("inventory not qualified");
}
function verifySnapshot(
  raw: Record<string, unknown>,
  data: Record<string, unknown>,
  length: number,
) {
  verifySnapshotEnvelope(raw, length);
  verifySnapshotEnvelope(data, length);
}
/** Fixed non-paginated init snapshot; discovery binds identity through the marker. */
export async function boundary(
  setup: ResolvedSetup,
  provider: Provider,
  operator: Operator,
) {
  const reply = good(await call(setup, provider, operator, "init"));
  const data = object(reply.data),
    drives = array(data.drives);
  if (reply.status !== 200 || drives.length > 32)
    throw new Error("inventory not qualified");
  const raw =
    reply.raw ??
    Object.fromEntries(
      Object.entries(reply).filter(
        ([key]) => !["status", "headers"].includes(key),
      ),
    );
  verifySnapshot(raw, data, drives.length);
  const found = new Set<number>();
  for (const value of drives) {
    const drive = object(value),
      id = numeric(drive.id);
    if (found.has(id) || typeof drive.role !== "string" || !drive.role)
      throw new Error("inventory not qualified");
    found.add(id);
  }
  if (found.size !== 1) throw new Error("sole drive required");
  return {
    identity: "not qualified" as const,
    inventory: "qualified" as const,
  };
}
/** Injectable protocol decisions keep synthetic state-machine tests separate from
 * observed provider response shapes. Production always uses these fail-closed checks. */
export const providerChecks = {
  boundary,
  share(reply: Reply): boolean | undefined {
    const enabled = object(reply.data).enabled;
    return typeof enabled === "boolean" ? enabled : undefined;
  },
  versions(reply: Reply): number[] | undefined {
    if (!Array.isArray(reply.data)) return undefined;
    return reply.data.map((value) => numeric(object(value).id));
  },
};
export type ProbeChecks = Omit<typeof providerChecks, "boundary"> & {
  boundary(
    setup: ResolvedSetup,
    provider: Provider,
    operator: Operator,
  ): Promise<{
    identity: "qualified" | "not qualified";
    inventory: "qualified";
  }>;
};
export async function children(
  setup: ResolvedSetup,
  provider: Provider,
  operator: Operator,
) {
  const items: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (let i = 0; i < 4; i++) {
    const reply = good(
      await call(setup, provider, operator, "children", "GET", {
        id: setup.prefix,
        ...(cursor ? { cursor } : {}),
      }),
    );
    items.push(...array(reply.data).map(object));
    if (items.length > 50) throw new Error("prefix bound");
    if (reply.has_more === false) return items;
    if (
      reply.has_more !== true ||
      typeof reply.cursor !== "string" ||
      !reply.cursor ||
      seen.has(reply.cursor)
    )
      throw new Error("prefix incomplete");
    cursor = reply.cursor;
    seen.add(cursor);
  }
  throw new Error("prefix incomplete");
}
function verifyWriteTarget(
  setup: ResolvedSetup,
  journal: Journal,
  route: Alias,
  params: Partial<Params>,
) {
  if (!journal.legacy) {
    const child = params.id !== undefined && journal.targets.has(params.id);
    const anchor =
      params.id === setup.anchor && journal.anchors.has(setup.anchor);
    if (
      !((route === "upload" || route === "timestamp") && (child || anchor)) &&
      !(
        [
          "share",
          "share-delete",
          "trash",
          "trash-purge",
          "version-delete",
        ].includes(route) && child
      )
    )
      throw new Error("mutation target refused");
    if (
      route === "version-delete" &&
      !journal.versions.has(params.version ?? 0)
    )
      throw new Error("version target refused");
  }
}
/** Every mutation is journalled before dispatch. No automatic replay. */
export async function write(
  setup: Setup,
  provider: Provider,
  operator: Operator,
  journal: Journal,
  route: Alias,
  params: Partial<Params>,
  expected: unknown,
  verify: (reply: Reply) => Promise<void>,
  expectedAccess = !exploratory(route),
) {
  if (!("drive" in setup)) throw new Error("undiscovered target");
  verifyWriteTarget(setup, journal, route, params);
  operator.reserve(12, 24);
  const intent: Intent = {
    route,
    params: { drive: setup.drive, ...params },
    expected,
    state: "intent",
  };
  const target = params.id ?? setup.prefix;
  owned(
    good(
      await call(
        setup,
        provider,
        operator,
        route === "trash-purge" ? "trash-read" : "item",
        "GET",
        { id: target },
      ),
    ).data,
    setup,
    target,
    target === setup.prefix ? undefined : setup.prefix,
  );
  journal.record(intent);
  intent.state = "dispatched";
  journal.record(intent);
  try {
    const reply = await call(
      setup,
      provider,
      operator,
      route,
      ["trash", "share-delete", "version-delete", "trash-purge"].includes(route)
        ? "DELETE"
        : "POST",
      params,
      expected,
      expectedAccess,
    );
    if (reply.status === 401 && expectedAccess) good(reply);
    if (reply.status === 429 || unsupported(reply)) {
      intent.state = "ack";
      journal.record(intent);
      return reply;
    }
    good(reply);
    await verify(reply);
    intent.state = "ack";
    journal.record(intent);
    return reply;
  } catch (error) {
    intent.state = "unresolved";
    journal.unresolved = true;
    journal.record(intent);
    throw error;
  }
}
