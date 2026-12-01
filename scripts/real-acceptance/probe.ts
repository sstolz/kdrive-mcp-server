import { randomBytes } from "node:crypto";
import { appendFileSync, fsyncSync, openSync, closeSync } from "node:fs";
import { object, array } from "./admission.ts";
import { Operator, type Alias, type Method } from "./operator.ts";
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
    p: Params,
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
      const fd = openSync(this.file, "a", 0o600);
      try {
        appendFileSync(fd, `${JSON.stringify(entry)}\n`);
        fsyncSync(fd);
      } finally {
        closeSync(fd);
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
const unsupported = (r: Reply) => [403, 404, 405, 422, 501].includes(r.status);
function good(r: Reply) {
  if (r.status === 401) throw new Error(TOKEN_FAILURE);
  if (r.status < 200 || r.status >= 300) throw new Error("probe failed");
  return r;
}
function numeric(value: unknown): number {
  if (!Number.isSafeInteger(value) || Number(value) < 1)
    throw new Error("invalid id");
  return Number(value);
}
function identity(value: unknown): string {
  if (typeof value !== "string" && typeof value !== "number")
    throw new Error("identity unavailable");
  return String(value);
}
function owned(item: unknown, s: Setup, id: number, parent?: number) {
  const r = object(item);
  if (
    numeric(r.id) !== id ||
    identity(r.user_id) !== s.identity.user ||
    (parent !== undefined && r.parent_id !== parent)
  )
    throw new Error("ownership contradiction");
  return r;
}
async function call(
  s: Setup,
  p: Provider,
  op: Operator,
  route: Alias,
  method: Method = "GET",
  params: Partial<Params> = {},
  body?: unknown,
) {
  op.reserve(route === "download" ? 2 : 1, 24);
  const r = await op.call(route, method, (signal) =>
    p.request(
      route,
      method,
      { drive: s.drive, ...params },
      body,
      signal,
      s.token,
    ),
  );
  if (route === "download" && r.status === 302) {
    const storage = p.storage,
      location = r.location;
    if (!storage || !location) throw new Error("redirect refused");
    return op.call("storage", "GET", (signal) => storage(location, signal));
  }
  return r;
}
/** Fixed init route; explicit terminal-page proof, duplicate/cursor bounds, exact set equality. */
export async function boundary(s: Setup, p: Provider, op: Operator) {
  const found = new Set<number>(),
    cursors = new Set<string>();
  let cursor: string | undefined;
  let qualifiedIdentity = false;
  for (let page = 0; page < 8; page++) {
    const reply = good(
      await call(s, p, op, "init", "GET", cursor ? { cursor } : {}),
    );
    const data = object(reply.data);
    const field = (raw: unknown) => {
      if (!raw || typeof raw !== "object" || Array.isArray(raw))
        return undefined;
      const value = object(raw).id;
      return typeof value === "string" || typeof value === "number"
        ? identity(value)
        : undefined;
    };
    const account = field(data.account),
      user = field(data.user);
    if (
      (account !== undefined && account !== s.identity.account) ||
      (user !== undefined && user !== s.identity.user)
    )
      throw new Error("identity contradiction");
    if (account !== undefined && user !== undefined) qualifiedIdentity = true;
    for (const raw of array(data.drives)) {
      const id = numeric(object(raw).id);
      if (found.has(id)) throw new Error("inventory contradiction");
      found.add(id);
    }
    if (reply.has_more === false) {
      if (
        found.size !== s.drives.length ||
        s.drives.some((id) => !found.has(id)) ||
        new Set(s.drives).size !== s.drives.length
      )
        throw new Error("inventory contradiction");
      return {
        identity: qualifiedIdentity
          ? ("qualified" as const)
          : ("not qualified" as const),
        inventory: "qualified" as const,
      };
    }
    if (
      reply.has_more !== true ||
      typeof reply.cursor !== "string" ||
      !reply.cursor ||
      reply.cursor.length > 1024 ||
      cursors.has(reply.cursor)
    )
      throw new Error("inventory not qualified");
    cursor = reply.cursor;
    cursors.add(cursor);
  }
  throw new Error("inventory not qualified");
}
async function children(s: Setup, p: Provider, op: Operator) {
  const items: Record<string, unknown>[] = [];
  const seen = new Set<string>();
  let cursor: string | undefined;
  for (let i = 0; i < 4; i++) {
    const r = good(
      await call(s, p, op, "children", "GET", {
        id: s.prefix,
        ...(cursor ? { cursor } : {}),
      }),
    );
    items.push(...array(r.data).map(object));
    if (items.length > 50) throw new Error("prefix bound");
    if (r.has_more === false) return items;
    if (
      r.has_more !== true ||
      typeof r.cursor !== "string" ||
      !r.cursor ||
      seen.has(r.cursor)
    )
      throw new Error("prefix incomplete");
    cursor = r.cursor;
    seen.add(cursor);
  }
  throw new Error("prefix incomplete");
}
/** Every mutation is journalled before dispatch. No automatic replay. */
async function write(
  s: Setup,
  p: Provider,
  op: Operator,
  j: Journal,
  route: Alias,
  params: Partial<Params>,
  expected: unknown,
  verify: (r: Reply) => Promise<void>,
) {
  op.reserve(12, 24);
  const intent: Intent = {
    route,
    params: { drive: s.drive, ...params },
    expected,
    state: "intent",
  };
  const target = params.id ?? s.prefix;
  owned(
    good(
      await call(
        s,
        p,
        op,
        route === "trash-purge" ? "trash-read" : "item",
        "GET",
        { id: target },
      ),
    ).data,
    s,
    target,
    target === s.prefix ? undefined : s.prefix,
  );
  j.record(intent);
  intent.state = "dispatched";
  j.record(intent);
  try {
    const reply = await call(
      s,
      p,
      op,
      route,
      route === "trash" ||
        route === "share-delete" ||
        route === "version-delete" ||
        route === "trash-purge"
        ? "DELETE"
        : "POST",
      params,
      expected,
    );
    if (reply.status === 429 || unsupported(reply)) {
      intent.state = "ack";
      j.record(intent);
      return reply;
    }
    good(reply);
    await verify(reply);
    intent.state = "ack";
    j.record(intent);
    return reply;
  } catch (error) {
    intent.state = "unresolved";
    j.unresolved = true;
    j.record(intent);
    throw error;
  }
}
export async function qualify(
  s: Setup,
  p: Provider,
  op: Operator,
  j: Journal,
): Promise<ProbeResult> {
  const result: ProbeResult = {
    success: false,
    results: {
      identity: "not run",
      inventory: "not run",
      anchor: "not run",
      versions: "not run",
      share: "not run",
      trash: "not run",
      timestamp: "not run",
      versionDelete: "not run",
      trashPurge: "not run",
      B: s.B ? "deferred in v1" : "pending setup",
    },
    cleanup: "not needed",
    failure: "none",
  };
  let child: number | undefined,
    anchorChanged = false,
    writesAllowed = false;
  let anchorExpected = s.initial;
  const runName = `qualification-${randomBytes(16).toString("hex")}`;
  const verifyItem = async (id: number, parent: number) =>
    owned(
      good(await call(s, p, op, "item", "GET", { id })).data,
      s,
      id,
      parent,
    );
  const readAnchor = async () =>
    good(await call(s, p, op, "download", "GET", { id: s.anchor }));
  const verifyAnchor = async (text: string) => {
    const item = await verifyItem(s.anchor, s.prefix);
    if (item.name !== s.anchorName || (await readAnchor()).content !== text)
      throw new Error("anchor contradiction");
  };
  try {
    result.results.identity = "not qualified";
    result.results.inventory = "not qualified";
    Object.assign(result.results, await boundary(s, p, op));
    if (s.B) await boundary(s.B, p, op);
    const root = good(await call(s, p, op, "item", "GET", { id: s.prefix }));
    const anchor = good(await call(s, p, op, "item", "GET", { id: s.anchor }));
    // Missing owner is read-only, before any intent, including finalization.
    if (
      result.results.identity === "not qualified" &&
      (object(root.data).user_id !== s.identity.user ||
        object(anchor.data).user_id !== s.identity.user)
    )
      throw new Error("owner unavailable");
    owned(root.data, s, s.prefix);
    const initial = owned(anchor.data, s, s.anchor, s.prefix);
    if (
      initial.name !== s.anchorName ||
      initial.last_modified_at !== s.modified ||
      (await readAnchor()).content !== s.initial
    )
      throw new Error("anchor residual");
    const live = await children(s, p, op);
    if (live.length !== 1 || live[0]?.id !== s.anchor || j.unresolved)
      throw new Error("restart refused");
    // Scoped trash must be explicitly complete and every residual must be proven disposed.
    const trash = good(
      await call(s, p, op, "trash-read", "GET", { parent: s.prefix }),
    );
    const residualTrash = array(trash.data);
    if (trash.has_more !== false || residualTrash.length > 8)
      throw new Error("trash unresolved");
    for (const raw of residualTrash) {
      const item = owned(raw, s, numeric(object(raw).id), s.prefix);
      if (
        item.is_trashed !== true ||
        typeof item.name !== "string" ||
        !/^qualification-[a-f0-9]{32}$/u.test(item.name)
      )
        throw new Error("trash unresolved");
      const exact = owned(
        good(
          await call(s, p, op, "trash-read", "GET", { id: numeric(item.id) }),
        ).data,
        s,
        numeric(item.id),
        s.prefix,
      );
      if (exact.is_trashed !== true || exact.name !== item.name)
        throw new Error("trash unresolved");
    }
    writesAllowed = true;
    op.reserve(64, 32);
    // Journal slot uses exact upload target; no name-only recreation.
    anchorChanged = true;
    const marker = `${s.initial}\n${runName}`;
    anchorExpected = marker;
    const anchorWrite = await write(
      s,
      p,
      op,
      j,
      "upload",
      {
        parent: s.prefix,
        id: s.anchor,
        name: s.anchorName,
        conflict: "version",
      },
      marker,
      async () => verifyAnchor(marker),
    );
    result.results.anchor = unsupported(anchorWrite)
      ? "not qualified"
      : "qualified";
    if (unsupported(anchorWrite) || anchorWrite.status === 429) {
      anchorChanged = false;
      throw new Error("anchor unavailable");
    }
    // A lost create may only be reconciled by parent plus the intent's unique name.
    try {
      const created = await write(
        s,
        p,
        op,
        j,
        "create",
        { parent: s.prefix, name: runName },
        { name: runName },
        async (r) => {
          child = numeric(object(r.data).id);
          await verifyItem(child, s.prefix);
        },
      );
      if (unsupported(created)) {
        result.results.versions = "not qualified";
        result.results.share = "not qualified";
      }
    } catch (error) {
      const matches = (await children(s, p, op)).filter(
        (i) => i.name === runName && i.parent_id === s.prefix,
      );
      if (matches.length === 1) {
        child = numeric(matches[0]?.id);
        owned(matches[0], s, child, s.prefix);
      }
      throw error;
    }
    if (child === undefined) throw new Error("child not qualified");
    const childId = child;
    await verifyItem(childId, s.prefix);
    // Probe routes are deliberately independent; an unsupported candidate is measured, not inferred.
    const childItem = await verifyItem(childId, s.prefix);
    if (typeof childItem.name !== "string")
      throw new Error("child name contradiction");
    const versionWrite = await write(
      s,
      p,
      op,
      j,
      "upload",
      {
        parent: s.prefix,
        id: childId,
        name: childItem.name,
        conflict: "version",
      },
      "qualification-version",
      async (r) => {
        if (numeric(object(r.data).id) !== childId)
          throw new Error("version target contradiction");
        if (
          good(await call(s, p, op, "download", "GET", { id: childId }))
            .content !== "qualification-version"
        )
          throw new Error("version readback contradiction");
      },
    );
    if (versionWrite.status === 429) throw new Error("rate limited");
    const version = await call(s, p, op, "versions", "GET", { id: childId });
    if (version.status === 401) throw new Error(TOKEN_FAILURE);
    if (!unsupported(version)) good(version);
    result.results.versions =
      !unsupported(version) && Array.isArray(version.data)
        ? "qualified"
        : "not qualified";
    const stamp = s.modified + 1;
    const setter = await write(
      s,
      p,
      op,
      j,
      "timestamp",
      { id: childId },
      { last_modified_at: stamp },
      async () => {
        if ((await verifyItem(childId, s.prefix)).last_modified_at !== stamp)
          throw new Error("timestamp contradiction");
      },
    );
    if (setter.status === 429) throw new Error("rate limited");
    result.results.timestamp = unsupported(setter)
      ? "not qualified"
      : "qualified";
    const share = await write(
      s,
      p,
      op,
      j,
      "share",
      { id: childId },
      { enabled: true },
      async () => {
        const r = good(await call(s, p, op, "share", "GET", { id: childId }));
        if (object(r.data).enabled !== true)
          throw new Error("share contradiction");
      },
    );
    if (share.status === 429) throw new Error("rate limited");
    result.results.share = unsupported(share) ? "not qualified" : "qualified";
    if (
      result.results.versions === "qualified" &&
      Array.isArray(version.data) &&
      version.data.length
    ) {
      const versionId = numeric(object(version.data[0]).id);
      const removal = await write(
        s,
        p,
        op,
        j,
        "version-delete",
        { id: childId, version: versionId },
        undefined,
        async () => {
          const check = good(
            await call(s, p, op, "versions", "GET", { id: childId }),
          );
          if (array(check.data).some((v) => object(v).id === versionId))
            throw new Error("version deletion contradiction");
        },
      );
      if (removal.status === 429) throw new Error("rate limited");
      result.results.versionDelete = unsupported(removal)
        ? "not qualified"
        : "qualified";
    } else result.results.versionDelete = "not qualified";
    result.failure = "none";
  } catch (error) {
    result.failure =
      error instanceof Error && error.message === TOKEN_FAILURE
        ? "token invalid or access lost"
        : "probe failed";
  } finally {
    await op.cleanup();
    if (writesAllowed && (child !== undefined || anchorChanged)) {
      result.cleanup = "unresolved";
      try {
        if (child !== undefined) {
          const childId = child;
          await verifyItem(childId, s.prefix);
          // Newly probed deletion/purge is not required for safe observed trash disposal.
          if (result.results.versionDelete === "not run")
            result.results.versionDelete = "not qualified";
          if (result.results.share === "qualified") {
            const removal = await write(
              s,
              p,
              op,
              j,
              "share-delete",
              { id: childId },
              undefined,
              async () => {
                const check = await call(s, p, op, "share", "GET", {
                  id: childId,
                });
                if (
                  check.status !== 404 &&
                  object(good(check).data).enabled !== false
                )
                  throw new Error("share removal contradiction");
              },
            );
            if (removal.status === 429) throw new Error("cleanup not executed");
          }
          result.results.trashPurge = "not qualified";
          const r = await write(
            s,
            p,
            op,
            j,
            "trash",
            { id: childId },
            undefined,
            async () => {
              const trashed = good(
                await call(s, p, op, "trash-read", "GET", { id: childId }),
              );
              owned(trashed.data, s, childId, s.prefix);
              if (object(trashed.data).is_trashed !== true)
                throw new Error("trash contradiction");
            },
          );
          if (unsupported(r) || r.status === 429)
            throw new Error("cleanup not executed");
          result.results.trash = "qualified";
          const purge = await write(
            s,
            p,
            op,
            j,
            "trash-purge",
            { id: childId },
            undefined,
            async () => {
              const absent = await call(s, p, op, "trash-read", "GET", {
                id: childId,
              });
              if (absent.status !== 404) throw new Error("purge contradiction");
            },
          );
          if (purge.status === 429) throw new Error("cleanup not executed");
          result.results.trashPurge = unsupported(purge)
            ? "not qualified"
            : "qualified";
        }
        if (anchorChanged && child === undefined && j.unresolved)
          throw new Error("unresolved create or anchor");
        if (
          anchorChanged &&
          j.entries.some(
            (e) =>
              e.route === "upload" &&
              e.params.id === s.anchor &&
              e.state !== "intent",
          )
        ) {
          await verifyItem(s.anchor, s.prefix);
          const current = (await readAnchor()).content;
          if (current !== anchorExpected && current !== s.initial)
            throw new Error("anchor unresolved");
          const restore = await write(
            s,
            p,
            op,
            j,
            "upload",
            {
              parent: s.prefix,
              id: s.anchor,
              name: s.anchorName,
              conflict: "version",
            },
            s.initial,
            async () => verifyAnchor(s.initial),
          );
          if (unsupported(restore) || restore.status === 429)
            throw new Error("restore failed");
          const stamp = await write(
            s,
            p,
            op,
            j,
            "timestamp",
            { id: s.anchor },
            { last_modified_at: s.modified },
            async () => {
              if (
                (await verifyItem(s.anchor, s.prefix)).last_modified_at !==
                s.modified
              )
                throw new Error("restore mismatch");
            },
          );
          if (unsupported(stamp) || stamp.status === 429)
            throw new Error("restore failed");
        }
        const remaining = await children(s, p, op);
        if (remaining.length !== 1 || remaining[0]?.id !== s.anchor)
          throw new Error("live cleanup residual");
        await verifyAnchor(s.initial);
        if (
          (await verifyItem(s.anchor, s.prefix)).last_modified_at !== s.modified
        )
          throw new Error("metadata cleanup residual");
        result.cleanup =
          child === undefined ? "clean" : "retained trash/history";
        j.unresolved = false;
      } catch {
        j.unresolved = true;
        result.failure = "probe failed";
      }
    }
  }
  result.success =
    result.failure === "none" &&
    !op.rateLimited &&
    result.cleanup !== "unresolved" &&
    !j.unresolved;
  return result;
}
