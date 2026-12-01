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
  | "qualified"
  | "not qualified"
  | "pending setup"
  | "deferred in v1"
  | "failed"
  | "not run";
export interface Setup {
  token: string;
  identity: { account: string; user: string };
  drives: number[];
  drive: number;
  prefix: number;
  anchor: number;
  anchorName: string;
  initial: string;
  modified: number;
  B?: Omit<Setup, "B">;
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
export interface ProbeResult {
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
  setup: Setup,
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
  expectedAccess = method === "GET" || !exploratory(route),
) {
  operator.reserve(route === "download" ? 2 : 1, 24);
  const reply = await operator.call(
    route,
    method,
    (signal) =>
      provider.request(
        route,
        method,
        { drive: setup.drive, ...params },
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
function identityField(raw: unknown) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const value = object(raw).id;
  return typeof value === "string" || typeof value === "number"
    ? identity(value)
    : undefined;
}
function qualifyIdentity(data: Record<string, unknown>, setup: Setup) {
  return qualifyIdentityValues(
    identityField(data.account),
    identityField(data.user),
    setup.identity,
  );
}
export function qualifyIdentityValues(
  account: string | undefined,
  user: string | undefined,
  expected: Setup["identity"],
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
function verifyCursor(
  reply: Reply,
  seen: Set<string>,
): asserts reply is Reply & { cursor: string } {
  if (
    reply.has_more !== true ||
    typeof reply.cursor !== "string" ||
    !reply.cursor ||
    reply.cursor.length > 1024 ||
    seen.has(reply.cursor)
  ) {
    throw new Error("inventory not qualified");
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
/** Fixed init route; explicit terminal-page proof, duplicate/cursor bounds, exact set equality. */
export async function boundary(
  setup: Setup,
  provider: Provider,
  operator: Operator,
) {
  const found = new Set<number>(),
    cursors = new Set<string>();
  let cursor: string | undefined;
  let qualifiedIdentity = false;
  for (let page = 0; page < 8; page++) {
    const reply = good(
      await call(
        setup,
        provider,
        operator,
        "init",
        "GET",
        cursor ? { cursor } : {},
      ),
    );
    const data = object(reply.data);
    if (qualifyIdentity(data, setup)) qualifiedIdentity = true;
    collectDrives(data, found);
    if (reply.has_more === false) {
      verifyInventory(found, setup.drives);
      return {
        identity: qualifiedIdentity
          ? ("qualified" as const)
          : ("not qualified" as const),
        inventory: "qualified" as const,
      };
    }
    verifyCursor(reply, cursors);
    cursor = reply.cursor;
    cursors.add(cursor);
  }
  throw new Error("inventory not qualified");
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
export type ProbeChecks = typeof providerChecks;
export async function children(
  setup: Setup,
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
