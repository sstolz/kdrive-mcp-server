import type { InfoObservation, InfoSample } from "./info.ts";
import {
  ACTION_ATTEMPTS,
  SHARE_BODY,
  definite,
  linkId,
  shareAbsence,
  absent,
  recordFailure,
  type MutationFailures,
} from "./v3-protocol.ts";
import { randomBytes } from "node:crypto";
import { array, object } from "./admission.ts";
import { Presence } from "./presence.ts";
import { type Operator, type Alias, type Method } from "./operator.ts";
import {
  call,
  good,
  numeric,
  unsupported,
  providerChecks,
  type Setup,
  type ResolvedSetup,
  type Provider,
  type Params,
  type Reply,
  type Journal,
  type Intent,
  type ProbeResult,
  type IdentityBinding,
} from "./probe-protocol.ts";
const MARKER = "kdrive-mcp-acceptance-marker";
const PREFIX = "kdrive-mcp-acceptance-probe";
const ANCHOR = "kdrive-mcp-acceptance-anchor.txt";
const CONTENT = "kdrive-mcp-acceptance-anchor-v2\n";
const MODIFIED = 1700000000;
const runName = () => `qualification-${randomBytes(16).toString("hex")}`;
export function actor(value: unknown): string {
  if (
    (typeof value === "string" && value.length > 0) ||
    (Number.isSafeInteger(value) && Number(value) > 0)
  )
    return String(value);
  throw new Error("identity contradiction");
}
function terminal(reply: Reply) {
  if (
    reply.has_more !== false ||
    (reply.cursor !== undefined && reply.cursor !== null && reply.cursor !== "")
  )
    throw new Error("incomplete trash");
}
export function snapshot(raw: Record<string, unknown>, length: number) {
  for (const key of ["cursor", "next", "next_cursor", "next_page"])
    if (raw[key] !== undefined && raw[key] !== null && raw[key] !== "")
      throw new Error("incomplete snapshot");
  for (const key of ["has_more", "truncated", "incomplete"])
    if (Object.hasOwn(raw, key) && raw[key] !== false)
      throw new Error("incomplete snapshot");
  for (const key of ["total", "total_count"])
    if (
      Object.hasOwn(raw, key) &&
      (!Number.isSafeInteger(raw[key]) || raw[key] !== length)
    )
      throw new Error("incomplete snapshot");
}
const DELETE_ALIASES = new Set([
  "trash",
  "share-delete",
  "version-delete",
  "trash-purge",
]);
const mutationMethod = (route: string): "DELETE" | "POST" =>
  DELETE_ALIASES.has(route) ? "DELETE" : "POST";

export interface MutationBoundary {
  marker: number;
  prefix: number;
  child: number;
  childName: string;
  childCreateAttempted: boolean;
  anchor: number;
  setterQualified: boolean;
}
function validateCreate(params: Partial<Params>, target: MutationBoundary) {
  if (params.parent !== target.prefix || target.prefix === 0)
    throw new Error("create target refused");
  if (params.name === ANCHOR) {
    if (!target.setterQualified || target.anchor !== 0)
      throw new Error("anchor create refused");
  } else if (
    !target.childName ||
    params.name !== target.childName ||
    target.child !== 0 ||
    target.childCreateAttempted
  )
    throw new Error("child create refused");
}
function validateDirectory(params: Partial<Params>, target: MutationBoundary) {
  if (
    params.parent !== target.marker ||
    params.id !== target.marker ||
    params.name !== PREFIX ||
    target.prefix !== 0
  )
    throw new Error("directory target refused");
}
function validateUpload(
  params: Partial<Params>,
  target: MutationBoundary,
  child: boolean,
  anchor: boolean,
) {
  if (
    !(child || anchor) ||
    params.parent !== target.prefix ||
    params.name !== (child ? target.childName : ANCHOR)
  )
    throw new Error("upload target refused");
}
function isCreateAlias(route: Alias) {
  return route === "directory" || route === "create";
}
function validateUploadOptions(
  route: Alias,
  params: Partial<Params>,
  target: MutationBoundary,
  child: boolean,
  anchor: boolean,
) {
  if (
    route === "timestamp" &&
    Object.keys(params).some(
      (key) =>
        ![
          "drive",
          "id",
          "parent",
          "name",
          "size",
          "conflict",
          "modified",
        ].includes(key),
    )
  )
    throw new Error("timestamp query refused");
  if (params.conflict !== "version") throw new Error("upload conflict refused");
  if (
    route === "timestamp" &&
    (params.modified !== (child ? 1700000001 : 1700000000) ||
      (anchor && !target.setterQualified))
  )
    throw new Error("timestamp target refused");
}
/** BR-464 v3: validate provider write coordinates before dispatch. */
export function validateMutationAlias(
  route: Alias,
  params: Partial<Params>,
  target: MutationBoundary,
) {
  if (route === "directory") {
    validateDirectory(params, target);
    return;
  }
  if (route === "create") {
    validateCreate(params, target);
    return;
  }
  const child =
    target.childName !== "" && target.child !== 0 && params.id === target.child;
  const anchor = target.anchor !== 0 && params.id === target.anchor;
  if (route === "upload" || route === "timestamp") {
    validateUpload(params, target, child, anchor);
    validateUploadOptions(route, params, target, child, anchor);
    return;
  }
  if (
    ![
      "share",
      "share-delete",
      "version-delete",
      "trash",
      "trash-purge",
    ].includes(route) ||
    !child
  )
    throw new Error("target refused");
}
/** BR-464/466 v3: all writable references are obtained in this execution. */
export async function qualifyDiscovered(
  input: Setup,
  provider: Provider,
  operator: Operator,
  journal: Journal,
  context: {
    info?: InfoObservation;
    bPresent?: boolean;
    bDrive?: number;
    resolved?(drive: number, actor: string): void;
  } = {},
): Promise<ProbeResult> {
  const presence = new Presence();
  let binding = "not-attempted" as IdentityBinding;
  const result: ProbeResult = {
    shareAbsence: "not-run",
    shareCleanupAbsence: "not-run",
    mutationFailureStatus: {},
    success: false,
    results: {
      identity: "not qualified",
      inventory: "not qualified",
      anchor: "not run",
      versions: "not run",
      share: "not run",
      trash: "not run",
      timestamp: "not run",
      versionDelete: "not run",
      trashPurge: "not run",
      B: "pending setup",
    },
    cleanup: "not needed",
    failure: "none",
  };
  const setup: ResolvedSetup = {
    token: input.token,
    identity: { account: "", user: "" },
    drives: [],
    drive: 0,
    prefix: 0,
    anchor: 0,
    anchorName: ANCHOR,
    initial: CONTENT,
    modified: MODIFIED,
  };
  let marker = 0,
    markerParent = 1,
    child = 0,
    childName = "",
    childCreateAttempted = false,
    anchorChanged = false;
  let shareAttempted = false,
    disposed = false,
    complete = false,
    safe = false;
  let pending = undefined as
    | {
        intent: Intent;
        parent: number;
        name: string;
        type: string;
        content?: string;
      }
    | undefined;
  let trashFallback = false as boolean;
  const hasPending = () => pending !== undefined;
  let anchorExpected = CONTENT;
  const read = async (
    route: Alias,
    params: Partial<Params> = {},
    method: Method = "GET",
    body?: unknown,
    onDispatch?: () => void,
  ) => {
    const reply = await call(
      setup,
      provider,
      operator,
      route,
      method,
      params,
      body,
      undefined,
      onDispatch,
    );
    // Production preserves the parsed envelope. Doubles can supply its projection.
    const raw =
      reply.raw ??
      Object.fromEntries(
        Object.entries(reply).filter(
          ([key]) =>
            !["status", "headers", "content", "location"].includes(key),
        ),
      );
    presence.observe(route, raw, params);
    return reply;
  };
  let lastExact: InfoSample | undefined;
  const exact = async (
    id: number,
    parent: number,
    name: string,
    type: string,
    owner = true,
  ) => {
    const reply = good(await read("item", { id }));
    const item = object(reply.data);
    if (
      item.id !== id ||
      item.drive_id !== setup.drive ||
      item.parent_id !== parent ||
      item.name !== name ||
      item.type !== type ||
      item.status !== "ok"
    )
      throw new Error("item contradiction");
    if (owner && actor(item.created_by) !== setup.identity.user)
      throw new Error("owner contradiction");
    lastExact =
      reply.raw && (type === "file" || type === "dir")
        ? {
            ref: { driveId: setup.drive, id },
            type,
            raw: structuredClone(reply.raw),
            clock: Math.floor(Date.now() / 1000),
          }
        : undefined;
    return item;
  };
  const list = async (id: number) => {
    operator.reserve(ACTION_ATTEMPTS.listing, 47);
    const items: Record<string, unknown>[] = [],
      ids = new Set<number>(),
      cursors = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 8; page++) {
      const reply = good(
        await read("children", { id, ...(cursor ? { cursor } : {}) }),
      );
      const values = array(reply.data);
      if (items.length + values.length > 400) throw new Error("list bound");
      for (const value of values) {
        const item = object(value),
          itemId = numeric(item.id);
        if (
          ids.has(itemId) ||
          itemId === id ||
          item.drive_id !== setup.drive ||
          item.parent_id !== id ||
          typeof item.name !== "string" ||
          !item.name ||
          !["dir", "file"].includes(String(item.type)) ||
          item.status !== "ok"
        )
          throw new Error("list contradiction");
        ids.add(itemId);
        items.push(item);
      }
      if (reply.has_more === false) return items;
      if (
        reply.has_more !== true ||
        typeof reply.cursor !== "string" ||
        !reply.cursor ||
        reply.cursor.length > 1024 ||
        cursors.has(reply.cursor)
      )
        throw new Error("list incomplete");
      cursor = reply.cursor;
      cursors.add(cursor);
    }
    throw new Error("list bound");
  };
  const find = async (parent: number, name: string, type: string) => {
    const matches = (await list(parent)).filter((item) => item.name === name);
    if (matches.length > 1) throw new Error("ambiguous name");
    const match = matches[0];
    if (!match) return 0;
    return Number((await exact(numeric(match.id), parent, name, type)).id);
  };
  // Every mutation rechecks the complete known chain, ending at root 1.
  let timestampFolder: InfoSample | undefined;
  const ancestry = async () => {
    const ids = [
      setup.prefix,
      marker,
      ...(markerParent === 1 ? [] : [markerParent]),
      1,
    ].filter((id) => id !== 0);
    if (new Set(ids).size !== ids.length) throw new Error("ancestry cycle");
    await exact(marker, markerParent, MARKER, "dir");
    if (markerParent !== 1)
      await exact(markerParent, 1, "Private", "dir", false);
    if (setup.prefix) {
      await exact(setup.prefix, marker, PREFIX, "dir");
      timestampFolder = lastExact;
    }
    // Root is an ancestry boundary: its self-parent is never followed.
  };
  const verifyMutationTarget = async (
    route: Alias,
    params: Partial<Params>,
    bootstrap: boolean,
  ) => {
    const childTarget = params.id === child && child !== 0;
    const create = route === "directory" || route === "create";
    validateMutationAlias(route, params, {
      marker,
      prefix: setup.prefix,
      child,
      childName,
      childCreateAttempted,
      anchor: setup.anchor,
      setterQualified: result.results.timestamp === "qualified",
    });
    if (
      !bootstrap &&
      !["init-match", "first-create-bound"].includes(binding) &&
      route !== "trash"
    )
      throw new Error("identity unbound");
    if (!create) {
      if (route === "trash-purge") await trashExact(child);
      else
        await exact(
          numeric(params.id),
          setup.prefix,
          childTarget ? childName : ANCHOR,
          "file",
          !(route === "trash" && childTarget && binding === "contradiction"),
        );
    }
  };
  const settleUnavailable = (
    reply: Reply,
    route: Alias,
    params: Partial<Params>,
    intent: Intent,
  ) => {
    if (reply.status === 429) {
      if (route === "upload" && params.id === setup.anchor) {
        anchorChanged = false;
      }
      intent.state = "ack";
      journal.record(intent);
      throw new Error("rate limited");
    }
    if (unsupported(reply)) {
      if (operator.tokenLost) good(reply);
      intent.state = "ack";
      journal.record(intent);
      pending = undefined;
      return true;
    }
    return false;
  };
  const dispatchMutation = async (
    route: Alias,
    params: Partial<Params>,
    body: unknown,
    intent: Intent,
  ): Promise<{ reply: Reply; unresolved: boolean }> => {
    const dispatch = { completed: false };
    let reply: Reply;
    try {
      reply = await read(route, params, mutationMethod(route), body, () => {
        dispatch.completed = true;
        if (route === "share") {
          shareAttempted = true;
          result.shareCleanupAbsence = "not-proven";
        }
      });
    } catch (error) {
      if (dispatch.completed)
        recordFailure(
          result.mutationFailureStatus,
          route as keyof MutationFailures,
        );
      if (route === "share" || route === "timestamp") {
        intent.state = "unresolved";
        journal.record(intent);
        return { reply: { status: 0 }, unresolved: true };
      }
      throw error;
    }
    recordFailure(
      result.mutationFailureStatus,
      route as keyof MutationFailures,
      reply,
    );
    return { reply, unresolved: false };
  };
  const pendingCreate = (
    route: Alias,
    params: Partial<Params>,
    body: unknown,
    intent: Intent,
  ) => ({
    intent,
    parent: numeric(params.parent),
    name: String(params.name),
    type: route === "directory" ? ("dir" as const) : ("file" as const),
    ...(typeof body === "string" ? { content: body } : {}),
  });
  const mutate = async (
    route: Alias,
    params: Partial<Params>,
    body: unknown,
    verify: (reply: Reply) => Promise<void>,
    bootstrap = false,
  ) => {
    const create = isCreateAlias(route);
    operator.reserve(
      ACTION_ATTEMPTS[route as keyof typeof ACTION_ATTEMPTS],
      47,
    );
    await ancestry();
    if (route === "timestamp" && params.id === child && context.info)
      context.info.folder = timestampFolder;
    if (!safe) throw new Error("boundary unavailable");
    await verifyMutationTarget(route, params, bootstrap);
    if (route === "create" && params.name === childName)
      childCreateAttempted = true;
    const intent: Intent = {
      route,
      params: { drive: setup.drive, ...params },
      expected: body,
      state: "intent",
    };
    journal.record(intent);
    if (create) pending = pendingCreate(route, params, body, intent);
    intent.state = "dispatched";
    journal.record(intent);
    if (bootstrap && binding !== "init-match") {
      binding = "unresolved";
    }
    try {
      const dispatched = await dispatchMutation(route, params, body, intent);
      if (dispatched.unresolved) return dispatched.reply;
      const reply = dispatched.reply;
      if ((route === "share" || route === "timestamp") && !definite(reply)) {
        intent.state = "unresolved";
        journal.record(intent);
        return reply;
      }
      if (settleUnavailable(reply, route, params, intent)) return reply;
      good(reply);
      await verify(reply);
      intent.state = "ack";
      journal.record(intent);
      pending = undefined;
      return reply;
    } catch (error) {
      if (intent.state !== "ack") {
        intent.state = "unresolved";
        journal.unresolved = true;
        journal.record(intent);
      }
      throw error;
    }
  };
  const content = async (id: number) =>
    good(await read("download", { id })).content;
  const verifyAnchor = async (expected: string, timestamp = false) => {
    const item = await exact(setup.anchor, setup.prefix, ANCHOR, "file");
    if (
      (await content(setup.anchor)) !== expected ||
      (timestamp && item.last_modified_at !== MODIFIED)
    )
      throw new Error("anchor contradiction");
  };
  const bind = (item: Record<string, unknown>) => {
    try {
      if (actor(item.created_by) !== setup.identity.user)
        throw new Error("identity contradiction");
    } catch (error) {
      binding = "contradiction";
      throw error;
    }
    if (binding !== "init-match") binding = "first-create-bound";
    result.results.identity = "qualified";
  };
  const create = async (
    directory: boolean,
    parent: number,
    name: string,
    bytes: string,
    bootstrap: boolean,
  ) => {
    let created = 0;
    await mutate(
      directory ? "directory" : "create",
      { parent, ...(directory ? { id: parent } : {}), name },
      directory ? { name } : bytes,
      async (reply) => {
        const id = numeric(object(reply.data).id);
        const item = await exact(
          id,
          parent,
          name,
          directory ? "dir" : "file",
          false,
        );
        // Preserve the geometrically proven child even if binding contradicts.
        if (!directory && name === childName) {
          child = id;
          journal.targets.add(id);
        }
        if (bootstrap || name === childName) bind(item);
        else if (actor(item.created_by) !== setup.identity.user)
          throw new Error("owner contradiction");
        if (!directory && (await content(id)) !== bytes)
          throw new Error("create content contradiction");
        created = id;
      },
      bootstrap,
    );
    if (!created) throw new Error("create unavailable");
    return created;
  };
  const reconcile = async () => {
    if (!pending) return;
    operator.reserve(ACTION_ATTEMPTS.reconcile, 47);
    const intent = pending;
    const matches = (await list(intent.parent)).filter(
      (item) => item.name === intent.name,
    );
    if (matches.length !== 1) throw new Error("create unresolved");
    const match = matches[0];
    if (
      !match ||
      actor(match.created_by) !== setup.identity.user ||
      match.type !== intent.type
    )
      throw new Error("create unresolved");
    const id = numeric(match.id);
    await exact(id, intent.parent, intent.name, intent.type);
    if (intent.content !== undefined && (await content(id)) !== intent.content)
      throw new Error("create unresolved");
    if (intent.name === childName) {
      child = id;
      journal.targets.add(id);
    }
    // A reference can be recovered; identity cannot be bound by reconciliation.
    pending = undefined;
  };
  const trashExact = async (id: number) => {
    const reply = await read("trash-read", { id });
    if (unsupported(reply)) throw new Error("trash unavailable");
    const item = object(good(reply).data);
    if (
      item.id !== id ||
      item.drive_id !== setup.drive ||
      item.parent_id !== setup.prefix ||
      (!(binding === "contradiction" && id === child) &&
        actor(item.created_by) !== setup.identity.user) ||
      item.status !== "trashed" ||
      typeof item.name !== "string" ||
      !/^qualification-[a-f0-9]{32}$/u.test(item.name)
    )
      throw new Error("trash contradiction");
    return item;
  };
  const selectTrash = async (
    values: unknown[],
    ids: Set<number>,
    selected: Record<string, unknown>[],
  ) => {
    for (const value of values) {
      const item = object(value),
        id = numeric(item.id);
      if (
        ids.has(id) ||
        !Number.isSafeInteger(item.parent_id) ||
        typeof item.name !== "string" ||
        typeof item.status !== "string" ||
        !["file", "dir"].includes(String(item.type)) ||
        item.drive_id !== setup.drive
      )
        throw new Error("trash malformed");
      ids.add(id);
      if (item.parent_id !== setup.prefix) continue;
      if (
        selected.length >= 8 ||
        actor(item.created_by) !== setup.identity.user ||
        item.status !== "trashed" ||
        !/^qualification-[a-f0-9]{32}$/u.test(item.name)
      )
        throw new Error("trash residual");
      const exactItem = await trashExact(id);
      if (exactItem.name !== item.name) throw new Error("trash contradiction");
      selected.push(item);
    }
  };
  const trashPage = async (
    filtered: boolean,
    control = false,
  ): Promise<Record<string, unknown>[]> => {
    const reply = await read(
      "trash-read",
      filtered ? { parent: setup.prefix } : {},
    );
    if (reply.status === 401 || reply.status === 429) {
      throw new Error("trash unavailable");
    }
    if (filtered && reply.status >= 400 && reply.status < 500) {
      trashFallback = true;
      return trashPage(false, control);
    }
    good(reply);
    terminal(reply);
    const values = array(reply.data),
      ids = new Set<number>(),
      selected: Record<string, unknown>[] = [];
    if (values.length > 400) throw new Error("trash bound");
    if (
      control &&
      filtered &&
      !trashFallback &&
      !values.some((value) => object(value).id === child)
    ) {
      const fallback = await trashPage(false, true);
      if (fallback.some((item) => item.id === child && item.name === childName))
        disposed = true;
      throw new Error("filter contradiction");
    }
    await selectTrash(values, ids, selected);
    return selected;
  };
  const dispose = async (allowCandidates: boolean) => {
    if (!child) return;
    result.results.trashPurge = "not qualified";
    const removal = await mutate(
      "trash",
      { id: child },
      undefined,
      async () => {
        await trashExact(child);
      },
    );
    if (unsupported(removal)) {
      result.results.trash = "not qualified";
      throw new Error("trash unavailable");
    }
    // Unbound teardown ends at the observed item-to-trash route.
    if (binding === "contradiction") {
      disposed = true;
      return;
    }
    let selected: Record<string, unknown>[];
    try {
      operator.reserve(ACTION_ATTEMPTS.control, 47);
      selected = await trashPage(!trashFallback, true);
      if (!selected.some((item) => item.id === child) && !trashFallback) {
        selected = await trashPage(false);
        if (selected.some((item) => item.id === child)) disposed = true;
        throw new Error("filter contradiction");
      }
      if (
        selected.filter((item) => item.id === child && item.name === childName)
          .length !== 1
      )
        throw new Error("trash control contradiction");
    } catch (error) {
      result.results.trash = "not qualified";
      throw error;
    }
    disposed = true;
    result.results.trash = "qualified";
    if (!allowCandidates) return;
    const purge = await mutate(
      "trash-purge",
      { id: child },
      undefined,
      async () => {
        if ((await read("trash-read", { id: child })).status !== 404)
          throw new Error("purge contradiction");
      },
    );
    result.results.trashPurge = unsupported(purge)
      ? "not qualified"
      : "qualified";
  };
  const stamp = async (
    id: number,
    seconds: number,
    bytes: string,
  ): Promise<{ reply: Reply; qualified: boolean }> => {
    const timestampState = { matches: false };
    let sample: InfoSample | undefined;
    const reply = await mutate(
      "timestamp",
      {
        id,
        parent: setup.prefix,
        name: id === child ? childName : ANCHOR,
        conflict: "version",
        modified: seconds,
      },
      bytes,
      async (answer) => {
        if (numeric(object(answer.data).id) !== id)
          throw new Error("upload contradiction");
        const item = await exact(
          id,
          setup.prefix,
          id === child ? childName : ANCHOR,
          "file",
        );
        sample = lastExact;
        if ((await content(id)) !== bytes)
          throw new Error("upload contradiction");
        timestampState.matches = item.last_modified_at === seconds;
        if (!timestampState.matches && id !== child)
          throw new Error("anchor contradiction");
      },
    );
    if (id === child && definite(reply) && context.info) {
      // Identity, parent/type and the independently known content are verified.
      // A raw timestamp mismatch remains a sample for independent classification.
      context.info.file = sample;
    }
    return { reply, qualified: definite(reply) && timestampState.matches };
  };
  const upload = async (id: number, bytes: string) =>
    mutate(
      "upload",
      {
        id,
        parent: setup.prefix,
        name: id === child ? childName : ANCHOR,
        conflict: "version",
      },
      bytes,
      async (reply) => {
        if (
          numeric(object(reply.data).id) !== id ||
          (await content(id)) !== bytes
        )
          throw new Error("upload contradiction");
      },
    );
  const guard = async (action: () => Promise<void>) => {
    try {
      await action();
      return true;
    } catch {
      result.failure = operator.tokenLost
        ? "token invalid or access lost"
        : "probe failed";
      return false;
    }
  };
  const cleanupChild = async (bound: boolean) => {
    let shareClean = true;
    if (child) {
      result.cleanup = "unresolved";
      if (shareAttempted && bound)
        shareClean = await guard(async () => {
          operator.reserve(ACTION_ATTEMPTS.shareCleanup, 47);
          let check: Reply | undefined;
          try {
            check = await read("share", { id: child });
          } catch {
            /* Confined removal still follows. */
          }
          const form = shareAbsence(check);
          if (absent(form)) {
            result.shareCleanupAbsence = form;
            return;
          }
          const different = check && linkId(check);
          if (different !== undefined && different !== String(child))
            throw new Error("share unresolved");
          const removalState = { verified: false };
          const removal = await mutate(
            "share-delete",
            { id: child },
            undefined,
            async () => {
              const form = shareAbsence(await read("share", { id: child }));
              if (!absent(form)) throw new Error("share unresolved");
              result.shareCleanupAbsence = form;
              removalState.verified = true;
            },
          );
          if (
            !removalState.verified ||
            removal.status < 200 ||
            removal.status >= 300
          ) {
            result.results.share = "not qualified";
            throw new Error("share unresolved");
          }
        });
      await guard(() => dispose(bound));
    }
    return shareClean;
  };
  const restoreAnchor = async (bound: boolean) => {
    let restored = true;
    if (anchorChanged && bound)
      restored = await guard(async () => {
        operator.reserve(ACTION_ATTEMPTS.restore, 47);
        const current = await content(setup.anchor);
        if (current !== anchorExpected && current !== CONTENT)
          throw new Error("anchor unresolved");
        if (!(await stamp(setup.anchor, MODIFIED, CONTENT)).qualified)
          throw new Error("restore unavailable");
      });
    return restored;
  };
  const verifyFinalState = async (anchorVerified: boolean) => {
    const verified = await guard(async () => {
      const remaining = await list(setup.prefix);
      if (
        remaining.length !== (setup.anchor ? 1 : 0) ||
        (setup.anchor && remaining[0]?.id !== setup.anchor)
      )
        throw new Error("cleanup residual");
      if (setup.anchor && !anchorVerified) await verifyAnchor(CONTENT, true);
    });
    if (verified) {
      result.cleanup =
        result.results.trashPurge === "qualified"
          ? "clean"
          : "retained trash/history";
      journal.unresolved = false;
    }
  };
  const finalize = async () => {
    await operator.cleanup();
    if (pending && !operator.tokenLost) await guard(reconcile);
    const bound = binding === "init-match" || binding === "first-create-bound";
    const shareClean = await cleanupChild(bound);
    const restored = await restoreAnchor(bound);
    if (child && disposed && shareClean && restored && !hasPending())
      await verifyFinalState(anchorChanged && bound && restored);
    else if (pending) result.cleanup = "unresolved";
    if (operator.rateLimited) result.cleanup = "unresolved";
    if (result.cleanup === "unresolved") journal.unresolved = true;
    if (operator.tokenLost) result.failure = "token invalid or access lost";
    result.success =
      complete &&
      bound &&
      result.failure === "none" &&
      !operator.rateLimited &&
      !journal.unresolved &&
      result.cleanup !== "unresolved";
    result.fieldPresence = presence.snapshot();
    result.identityBinding = binding;
    context.resolved?.(setup.drive, setup.identity.user);
  };
  const discoverInventory = async () => {
    const init = good(await read("init"));
    if (init.status !== 200) throw new Error("snapshot unavailable");
    const data = object(init.data),
      drives = array(data.drives);
    if (drives.length > 32) throw new Error("drive bound");
    snapshot(
      init.raw ??
        Object.fromEntries(
          Object.entries(init).filter(
            ([key]) => !["status", "headers"].includes(key),
          ),
        ),
      drives.length,
    );
    snapshot(data, drives.length);
    const ids = drives.map((value) => {
      const drive = object(value);
      if (typeof drive.role !== "string" || !drive.role) {
        throw new Error("drive role unavailable");
      }
      return numeric(drive.id);
    });
    const own = drives.filter((value) => object(value).role !== "external");
    const external = drives.filter(
      (value) => object(value).role === "external",
    );
    if (
      new Set(ids).size !== ids.length ||
      own.length !== 1 ||
      (context.bPresent &&
        context.bDrive !== undefined &&
        (external.length > 1 ||
          external.some((value) => object(value).id !== context.bDrive)))
    )
      throw new Error("sole drive required");
    setup.drive = numeric(object(own[0]).id);
    setup.drives = ids;
    result.results.inventory = "qualified";
    return data;
  };
  const bindInitIdentity = (data: Record<string, unknown>) => {
    if (
      data.user !== undefined &&
      data.user !== null &&
      typeof data.user === "object" &&
      Object.hasOwn(data.user, "id")
    ) {
      try {
        if (actor(object(data.user).id) !== setup.identity.user)
          throw new Error("identity contradiction");
      } catch (error) {
        binding = "contradiction";
        throw error;
      }
      binding = "init-match";
      result.results.identity = "qualified";
    } else result.results.identity = "not qualified";
  };
  const discoverMarker = async (data: Record<string, unknown>) => {
    const root = await list(1),
      privateMatches = root.filter((item) => item.name === "Private");
    if (privateMatches.length > 1) throw new Error("Private ambiguous");
    let personal: Record<string, unknown>[] = [];
    if (privateMatches[0]) {
      markerParent = numeric(privateMatches[0].id);
      await exact(markerParent, 1, "Private", "dir", false);
      personal = await list(markerParent);
    }
    const markers = [...root, ...personal].filter(
      (item) => item.name === MARKER,
    );
    if (markers.length !== 1) throw new Error("marker ambiguous");
    const selectedMarker = object(markers[0]);
    marker = numeric(selectedMarker.id);
    markerParent = numeric(selectedMarker.parent_id);
    const markerItem = await exact(marker, markerParent, MARKER, "dir", false);
    setup.identity.user = actor(markerItem.created_by);
    bindInitIdentity(data);
  };
  const preparePrefix = async () => {
    safe = true;
    if (journal.unresolved) throw new Error("prior intent unresolved");
    setup.prefix = await find(marker, PREFIX, "dir");
    if (!setup.prefix) {
      // Reserve bootstrap, all dependent probes and cleanup before its first write.
      operator.reserve(ACTION_ATTEMPTS.prefix, 47);
      setup.prefix = await create(true, marker, PREFIX, "", true);
    }
    const live = await list(setup.prefix);
    const anchors = live.filter((item) => item.name === ANCHOR);
    if (anchors.length > 1 || live.length !== anchors.length)
      throw new Error("live residual");
    if (anchors[0]) {
      setup.anchor = numeric(anchors[0].id);
      await verifyAnchor(CONTENT, true);
    }
  };
  const prepareCapacity = async () => {
    let selected: Record<string, unknown>[];
    try {
      selected = await trashPage(true);
      const all = trashFallback ? selected : await trashPage(false);
      if (
        selected.some((item) => !all.some((entry) => entry.id === item.id)) ||
        all.length >= 8
      )
        throw new Error("trash capacity");
    } catch (error) {
      result.results.trash = "not qualified";
      throw error;
    }
  };
  const probeAnchor = async () => {
    const setter = await stamp(child, MODIFIED + 1, "qualification-timestamp");
    result.results.timestamp = setter.qualified ? "qualified" : "not qualified";
    if (setter.qualified) {
      if (!setup.anchor) {
        setup.anchor = await create(
          false,
          setup.prefix,
          ANCHOR,
          "kdrive-mcp-acceptance-anchor-placeholder\n",
          false,
        );
        if (!(await stamp(setup.anchor, MODIFIED, CONTENT)).qualified)
          throw new Error("anchor timestamp unavailable");
      }
      anchorExpected = `${CONTENT}${childName}`;
      anchorChanged = true;
      result.results.anchor = "not qualified";
      const answer = await upload(setup.anchor, anchorExpected);
      result.results.anchor = unsupported(answer)
        ? "not qualified"
        : "qualified";
      if (unsupported(answer)) {
        anchorChanged = false;
        throw new Error("anchor unavailable");
      }
    }
  };
  const probeShare = async () => {
    result.results.share = "not qualified";
    let reserved = false;
    try {
      operator.reserve(ACTION_ATTEMPTS.shareAction, 7);
      reserved = true;
    } catch {
      /* No share request on refusal. */
    }
    if (reserved) {
      let pre: Reply | undefined;
      const preDispatch = { completed: false };
      try {
        pre = await read("share", { id: child }, "GET", undefined, () => {
          preDispatch.completed = true;
        });
      } catch {
        /* Absence remains unproven. */
      }
      if (preDispatch.completed) result.shareAbsence = shareAbsence(pre);
      if (absent(result.shareAbsence)) {
        const share = await mutate(
          "share",
          { id: child },
          SHARE_BODY,
          async () => {
            let check: Reply;
            try {
              check = await read("share", { id: child });
            } catch {
              return;
            }
            const form = shareAbsence(check);
            const id = definite(check) ? linkId(check) : undefined;
            if (absent(form) || (id !== undefined && id !== String(child)))
              throw new Error("share contradiction");
            if (id === String(child)) {
              if (object(check.data).right !== "public")
                throw new Error("share contradiction");
              result.results.share = "qualified";
            }
          },
        );
        if (!definite(share)) result.results.share = "not qualified";
      }
    }
  };
  const probeVersionsAndShare = async () => {
    await upload(child, "qualification-version");
    const versionReply = await read("versions", { id: child });
    const versions = unsupported(versionReply)
      ? undefined
      : providerChecks.versions(good(versionReply));
    result.results.versions = versions ? "qualified" : "not qualified";
    await probeShare();
    result.results.versionDelete = "not qualified";
    if (versions?.[0] !== undefined) {
      const version = versions[0];
      const deletion = await mutate(
        "version-delete",
        { id: child, version },
        undefined,
        async () => {
          const remaining = providerChecks.versions(
            good(await read("versions", { id: child })),
          );
          if (!remaining || remaining.includes(version))
            throw new Error("version contradiction");
        },
      );
      result.results.versionDelete = unsupported(deletion)
        ? "not qualified"
        : "qualified";
    }
  };
  try {
    const data = await discoverInventory();
    await discoverMarker(data);
    await preparePrefix();
    await prepareCapacity();
    operator.reserve(ACTION_ATTEMPTS.child, 47);
    childName = runName();
    child = await create(
      false,
      setup.prefix,
      childName,
      "qualification",
      binding !== "init-match" && binding !== "first-create-bound",
    );
    await probeAnchor();
    await probeVersionsAndShare();
    complete = true;
  } catch {
    result.failure = operator.tokenLost
      ? "token invalid or access lost"
      : "probe failed";
    if (pending && !operator.tokenLost && !operator.rateLimited) {
      try {
        await reconcile();
      } catch {
        /* One final bounded pass remains. */
      }
    }
  } finally {
    await finalize();
  }
  return result;
}
