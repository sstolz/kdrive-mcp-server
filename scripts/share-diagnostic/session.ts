import { object, array } from "../real-acceptance/admission.ts";
import { integerActor } from "../real-acceptance/b-protocol.ts";
import { snapshot } from "../real-acceptance/probe-discovery.ts";
import { numeric } from "../real-acceptance/probe-protocol.ts";
import {
  statusClass,
  type Client,
  type Operation,
  type Coordinates,
  type Reply,
} from "./protocol.ts";
export class RateLimitBound extends Error {}
export interface Clock {
  now(): number;
  sleep(ms: number): Promise<void>;
  date(): Date;
}
export const realClock: Clock = {
  now: () => performance.now(),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  date: () => new Date(),
};
export interface Target {
  account: "A" | "B";
  drive: number;
  marker: number;
  actor: number;
  initActor?: unknown;
  file: number;
  name: string;
  attempted: boolean;
  disposed: boolean;
}
export function actorId(value: unknown): number {
  const id = integerActor(value);
  if (id === undefined) throw new Error("identity refused");
  return id;
}
export function requireSuccess(reply: Reply) {
  if (reply.status < 200 || reply.status >= 300)
    throw new Error("request refused");
  return reply;
}
export function exact(
  value: unknown,
  target: Target,
  id: number,
  parent: number,
  name: string,
  status = "ok",
  owner = true,
) {
  const item = object(value);
  if (
    item.id !== id ||
    item.drive_id !== target.drive ||
    item.parent_id !== parent ||
    item.name !== name ||
    item.type !== "dir" ||
    item.status !== status
  )
    throw new Error("item contradiction");
  // System folders such as Private carry no user creator.
  if (owner) actorId(item.created_by);
  return item;
}
export class Session {
  rateLimits = 0;
  cleanup = false;
  readonly started: number;
  readonly steps: Record<string, string[]> = {};
  readonly client: Client;
  readonly clock: Clock;
  readonly journal: (event: unknown) => void;
  constructor(
    client: Client,
    clock: Clock,
    journal: (event: unknown) => void = () => undefined,
  ) {
    this.client = client;
    this.clock = clock;
    this.journal = journal;
    this.started = clock.now();
  }
  async call(
    account: "A" | "B",
    op: Operation,
    p: Coordinates = {},
    body?: unknown,
    observe: (status: string) => void = () => undefined,
  ): Promise<Reply> {
    const write = ["create", "share", "revoke", "trash", "purge"].includes(op);
    for (let attempt = 0; attempt < 3; attempt++) {
      if (this.clock.now() - this.started > (this.cleanup ? 800000 : 650000))
        throw new Error("time bound");
      const reply = await this.dispatch(account, op, p, body, observe);
      if (reply.status !== 429) return reply;
      this.rateLimits++;
      await this.clock.sleep(retryDelay(reply.retryAfter, this.clock.date()));
      if (write) throw new Error("write rate limited");
    }
    throw new RateLimitBound("rate limit bound");
  }
  private async dispatch(
    account: "A" | "B",
    op: Operation,
    p: Coordinates,
    body: unknown,
    observe: (status: string) => void,
  ) {
    const write = ["create", "share", "revoke", "trash", "purge"].includes(op);
    const key = `${account.toLowerCase()}-${op}`;
    if (write) this.journal({ state: "intent", account, op, params: p, body });
    let reply: Reply;
    try {
      reply = await this.client.request(account, op, p, body);
    } catch {
      observe("transport");
      this.record(key, "transport");
      if (write) this.journal({ state: "unresolved", account, op, params: p });
      throw new Error("transport failed");
    }
    const status = statusClass(reply.status);
    observe(status);
    this.record(key, status);
    if (write)
      this.journal({
        state: "ack",
        account,
        op,
        params: p,
        status: reply.status,
        file: createdFile(op, reply),
      });
    return reply;
  }
  record(key: string, status: string) {
    const values = (this.steps[key] ??= []);
    if (!values.includes(status)) values.push(status);
  }
  async list(
    account: "A" | "B",
    op: "children" | "unscoped" | "scoped",
    p: Coordinates,
    observe?: (status: string) => void,
  ) {
    const items: Record<string, unknown>[] = [],
      cursors = new Set<string>(),
      ids = new Set<string>();
    let cursor: string | undefined;
    const max = op === "children" ? 8 : 4;
    for (let page = 0; page < max; page++) {
      const reply = await this.call(
        account,
        op,
        { ...p, ...(cursor ? { cursor } : {}) },
        undefined,
        observe,
      );
      requireSuccess(reply);
      for (const value of array(reply.data)) {
        appendItem(value, op, p, items, ids);
      }
      if (reply.has_more === false) return items;
      cursor = nextCursor(reply, cursors);
    }
    throw new Error("listing bound");
  }
  async discover(account: "A" | "B", name: string): Promise<Target> {
    const reply = requireSuccess(await this.call(account, "init"));
    if (reply.status !== 200) throw new Error("init refused");
    const data = object(reply.data),
      drives = array(data.drives);
    snapshot(reply.raw ?? {}, drives.length);
    snapshot(data, drives.length);
    // External drives may coexist; exactly one own drive is required.
    const own = drives.map(object).filter((entry) => entry.role !== "external");
    if (own.length !== 1 || typeof own[0]?.role !== "string" || !own[0].role)
      throw new Error("drive refused");
    const target: Target = {
      account,
      drive: numeric(own[0].id),
      marker: 0,
      actor: 0,
      file: 0,
      name,
      attempted: false,
      disposed: false,
    };
    await this.bindMarker(target, data);
    return target;
  }
  private async bindMarker(target: Target, data: Record<string, unknown>) {
    const account = target.account;
    const root = await this.list(account, "children", {
      drive: target.drive,
      id: 1,
    });
    const privateFolders = root.filter((item) => item.name === "Private");
    if (privateFolders.length > 1) throw new Error("Private ambiguous");
    let personal: Record<string, unknown>[] = [];
    if (privateFolders[0]) {
      const id = numeric(privateFolders[0].id);
      exact(
        requireSuccess(
          await this.call(account, "item", { drive: target.drive, id }),
        ).data,
        target,
        id,
        1,
        "Private",
        "ok",
        false,
      );
      personal = await this.list(account, "children", {
        drive: target.drive,
        id,
      });
    }
    const markers = [...root, ...personal].filter(
      (item) => item.name === "kdrive-mcp-acceptance-marker",
    );
    if (markers.length !== 1) throw new Error("marker ambiguous");
    const marker = object(markers[0]);
    target.marker = numeric(marker.id);
    const item = exact(
      requireSuccess(
        await this.call(account, "item", {
          drive: target.drive,
          id: target.marker,
        }),
      ).data,
      target,
      target.marker,
      numeric(marker.parent_id),
      "kdrive-mcp-acceptance-marker",
    );
    target.actor = actorId(item.created_by);
    if (data.user !== undefined && Object.hasOwn(object(data.user), "id")) {
      target.initActor = object(data.user).id;
      if (actorId(target.initActor) !== target.actor)
        throw new Error("identity contradiction");
    }
  }
  async create(target: Target) {
    target.attempted = true;
    const reply = requireSuccess(
      await this.call(
        target.account,
        "create",
        { drive: target.drive, id: target.marker },
        { name: target.name },
      ),
    );
    const item = object(reply.data);
    target.file = numeric(item.id);
    exact(item, target, target.file, target.marker, target.name);
    if (actorId(item.created_by) !== target.actor)
      throw new Error("create identity contradiction");
    return actorId(item.created_by);
  }
}

function retryDelay(value: string | undefined, date: Date) {
  const text = value ?? "5";
  const parsed = /^\d+(?:\.\d+)?$/u.test(text)
    ? Number(text) * 1000
    : Date.parse(text) - date.getTime();
  return Math.min(30000, Math.max(0, Number.isFinite(parsed) ? parsed : 5000));
}
function createdFile(op: Operation, reply: Reply) {
  if (
    op !== "create" ||
    !reply.data ||
    typeof reply.data !== "object" ||
    Array.isArray(reply.data)
  )
    return;
  return object(reply.data).id;
}
function nextCursor(reply: Reply, cursors: Set<string>) {
  if (
    reply.has_more !== true ||
    typeof reply.cursor !== "string" ||
    !reply.cursor ||
    reply.cursor.length > 1024 ||
    cursors.has(reply.cursor)
  )
    throw new Error("listing incomplete");
  cursors.add(reply.cursor);
  return reply.cursor;
}
function appendItem(
  value: unknown,
  op: Operation,
  p: Coordinates,
  items: Record<string, unknown>[],
  ids: Set<string>,
) {
  const item = object(value);
  const key = `${String(numeric(item.drive_id))}:${String(numeric(item.id))}`;
  if (
    ids.has(key) ||
    items.length >= 400 ||
    !["dir", "file"].includes(String(item.type))
  )
    throw new Error("listing contradiction");
  if (
    op === "children" &&
    (item.id === p.id ||
      item.drive_id !== p.drive ||
      item.parent_id !== p.id ||
      item.status !== "ok" ||
      typeof item.name !== "string" ||
      !item.name)
  )
    throw new Error("children contradiction");
  ids.add(key);
  items.push(item);
}
