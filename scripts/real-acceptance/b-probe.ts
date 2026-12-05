import type { InfoObservation } from "./info.ts";
import { randomBytes } from "node:crypto";
import { object, array } from "./admission.ts";
import { actor, snapshot } from "./probe-discovery.ts";
import {
  good,
  numeric,
  type Provider,
  type Params,
  type Reply,
  type Intent,
  type Journal,
  type ProbeResult,
  type Setup,
} from "./probe-protocol.ts";
import {
  type Operator,
  type Alias,
  type Method,
  exploratory,
  OperatorBound,
} from "./operator.ts";
import { Presence } from "./presence.ts";
import {
  definite,
  recordFailure,
  type MutationFailures,
} from "./v3-protocol.ts";
import {
  emptyB,
  bound,
  bQualified,
  accessListing,
  shareReply,
  integerActor,
  driveListing,
  userMembership,
  type BQualification,
  type Access,
} from "./b-protocol.ts";
class VisibilityContradiction extends Error {}
class TrashIdentity extends Error {}
type Blocker = BQualification["cleanupBlocker"];
type AccessListing = ReturnType<typeof accessListing>;
const MARKER = "kdrive-mcp-acceptance-marker";
export interface BState {
  qualification: BQualification;
  cleanupStarted: boolean;
  finalizerStarted: boolean;
  cleanupSteps: Record<string, boolean>;
  cleanupFailures: Blocker[];
  disposalFailures: Blocker[];
  cleanupFirst?: AccessListing;
  recoveryId?: number;
  drive: number;
  marker: number;
  actor: string;
  folder: number;
  name: string;
  init: { user?: { id: unknown } };
  dispatched: boolean;
  accessClean: boolean;
  trashProven: boolean;
  purgeUnsent: boolean;
  attempted: string[];
  failures: MutationFailures;
  intents: Intent[];
  privateFolder: number;
  presence: ReturnType<Presence["snapshot"]>;
}
export function newBState(): BState {
  return {
    qualification: emptyB(),
    cleanupStarted: false,
    finalizerStarted: false,
    cleanupSteps: {},
    cleanupFailures: [],
    disposalFailures: [],
    drive: 0,
    marker: 0,
    actor: "",
    folder: 0,
    name: "",
    init: {},
    dispatched: false,
    accessClean: false,
    trashProven: false,
    purgeUnsent: false,
    attempted: [],
    intents: [],
    privateFolder: 0,
    failures: {},
    presence: new Presence().snapshot(),
  };
}
export interface BBoundary {
  drive: number;
  marker: number;
  folder: number;
  name: string;
  trashProven: boolean;
  intents: Intent[];
}
function journalUserId(intents: Intent[]) {
  const intent = intents.find((entry) => entry.route === "b-share");
  if (
    !intent?.expected ||
    typeof intent.expected !== "object" ||
    Array.isArray(intent.expected)
  )
    return;
  const ids = object(intent.expected).user_ids;
  return Array.isArray(ids) && ids.length === 1
    ? integerActor(ids[0])
    : undefined;
}
function validateBDisposal(route: Alias, params: Params, target: BBoundary) {
  if (route === "b-trash-purge" && !target.trashProven)
    throw new Error("B trash proof refused");
  if (
    route === "b-access-delete" &&
    numeric(params.access) !== journalUserId(target.intents)
  )
    throw new Error("B access user refused");
}
/** BR-464 v4: the only B mutation coordinates; no A mutation uses this table. */
export function validateBMutation(
  route: Alias,
  params: Params,
  target: BBoundary,
  body?: unknown,
) {
  if (params.drive !== target.drive || !target.drive || !target.marker)
    throw new Error("B target refused");
  if (route === "b-directory") {
    if (
      target.folder ||
      params.parent !== target.marker ||
      params.id !== target.marker ||
      !/^qualification-[a-f0-9]{32}$/u.test(target.name) ||
      params.name !== target.name ||
      JSON.stringify(body) !== JSON.stringify({ name: target.name })
    )
      throw new Error("B directory refused");
    return;
  }
  if (
    !target.folder ||
    params.id !== target.folder ||
    !["b-share", "b-access-delete", "b-trash", "b-trash-purge"].includes(route)
  )
    throw new Error("B target refused");
  validateBDisposal(route, params, target);
  if (route === "b-share") {
    const value = object(body);
    if (
      Object.keys(value).length !== 2 ||
      value.right !== "write" ||
      !Array.isArray(value.user_ids) ||
      value.user_ids.length !== 1 ||
      typeof value.user_ids[0] !== "number" ||
      integerActor(value.user_ids[0]) === undefined
    )
      throw new Error("B share refused");
  }
}
/** The B phase shares the existing provider, operator, journal and discovery predicates. */
export class BProbe {
  readonly state: BState;
  private readonly presence = new Presence();
  private readonly setup: Setup;
  private readonly provider: Provider;
  private readonly operator: Operator;
  private readonly journal: Journal;
  private readonly resuming: boolean;
  private readonly info: InfoObservation | undefined;
  private finished = false;
  private readonly save: () => void | Promise<void>;
  constructor(
    setup: Setup,
    provider: Provider,
    operator: Operator,
    journal: Journal,
    state?: BState,
    save: () => void | Promise<void> = () => undefined,
    info?: InfoObservation,
  ) {
    this.info = info;
    this.setup = setup;
    this.provider = provider;
    this.operator = operator;
    this.journal = journal;
    this.state = state ?? newBState();
    this.resuming = state !== undefined;
    this.save = async () => {
      try {
        await save();
      } catch {
        this.operator.bPersistenceFailed = true;
        throw new Error("B journal refused");
      }
    };
  }
  private get q() {
    return this.state.qualification;
  }
  private async read(
    route: Alias,
    params: Partial<Params> = {},
    account: "A" | "B" = "B",
    expected?: boolean,
    onDispatch?: () => void,
    deadline = Infinity,
  ): Promise<Reply> {
    const coordinates = {
      drive: route === "init" ? 0 : this.state.drive,
      ...params,
    };
    const reply = await this.operator.call(
      route,
      "GET",
      (signal) => {
        onDispatch?.();
        return this.provider.request(
          route,
          "GET",
          coordinates,
          undefined,
          signal,
          account === "A" ? this.setup.token : (this.setup.bToken ?? ""),
        );
      },
      expected ??
        (route === "b-trash-read"
          ? params.id !== undefined
          : !exploratory(route, "GET")),
      account,
      deadline,
    );
    this.presence.observe(route, reply.raw ?? reply, params);
    const flags = this.presence.snapshot();
    for (const key of Object.keys(flags) as (keyof typeof flags)[])
      this.state.presence[key] ||= flags[key];
    await this.save();
    return reply;
  }
  private async attemptRead(route: Alias, params: Partial<Params> = {}) {
    let sent = false;
    let reply: Reply | undefined;
    try {
      reply = await this.read(route, params, "B", undefined, () => {
        sent = true;
      });
    } catch {
      /* A dispatched transport failure has no reply. */
    }
    return { sent, reply };
  }
  private async write(
    route: Alias,
    params: Partial<Params>,
    body?: unknown,
    key: string = route,
  ) {
    const coordinates = { drive: this.state.drive, ...params };
    validateBMutation(route, coordinates, this.state, body);
    if (this.state.attempted.includes(key))
      throw new Error("B write already dispatched");
    const method: Method = ["b-directory", "b-share"].includes(route)
      ? "POST"
      : "DELETE";
    const intent: Intent = {
      operation: key,
      route,
      params: coordinates,
      expected: body,
      state: "intent",
    };
    this.recordIntent(intent);
    const dispatch = { sent: false };
    let reply: Reply | undefined;
    try {
      reply = await this.operator.call(route, method, async (signal) => {
        this.state.dispatched = true;
        this.state.attempted.push(key);
        this.q.cleanup = "unresolved";
        this.q.cleanupBlocker =
          route === "b-trash-purge" ? "purge-proof" : "purge-send";
        this.q.disposal =
          route === "b-trash-purge" ? "uncertain" : "not-sent:purge-send";
        intent.state = "dispatched";
        this.recordIntent(intent);
        await this.save();
        dispatch.sent = true;
        return this.provider.request(
          route,
          method,
          coordinates,
          body,
          signal,
          this.setup.bToken ?? "",
        );
      });
      this.presence.observe(route, reply.raw ?? reply, params);
      const flags = this.presence.snapshot();
      for (const key of Object.keys(flags) as (keyof typeof flags)[])
        this.state.presence[key] ||= flags[key];
      return reply;
    } catch (error) {
      if (route === "b-trash-purge" && !dispatch.sent)
        this.state.purgeUnsent = true;
      if (this.state.cleanupStarted && !dispatch.sent) throw error;
      return undefined;
    } finally {
      if (dispatch.sent) {
        recordFailure(
          this.state.failures,
          route as keyof MutationFailures,
          reply,
        );
        intent.state = reply ? "ack" : "unresolved";
        this.recordIntent(intent);
        await this.save();
      }
    }
  }
  private recordIntent(intent: Intent) {
    try {
      this.journal.record(intent);
      this.state.intents.push(structuredClone(intent));
    } catch {
      this.operator.bPersistenceFailed = true;
      throw new Error("B journal refused");
    }
  }
  private cleanupUserId() {
    return journalUserId(this.state.intents);
  }
  async init() {
    this.operator.enableB();
    this.operator.bPhase();
    try {
      const reply = good(await this.read("b-init"));
      if (reply.status !== 200) throw new Error("B snapshot refused");
      const data = object(reply.data),
        drives = array(data.drives);
      snapshot(
        reply.raw ?? (reply as unknown as Record<string, unknown>),
        drives.length,
      );
      snapshot(data, drives.length);
      if (
        drives.length !== 1 ||
        typeof object(drives[0]).role !== "string" ||
        !object(drives[0]).role ||
        object(drives[0]).role === "external"
      )
        throw new Error("B inventory refused");
      this.state.drive = numeric(object(drives[0]).id);
      const user = data.user;
      this.state.init =
        user !== null && typeof user === "object" && Object.hasOwn(user, "id")
          ? { user: { id: object(user).id } }
          : {};
    } catch {
      if (!this.operator.rateLimited) this.q.boundary = "refused";
    } finally {
      await this.save();
      this.operator.aPhase();
    }
  }
  private async exact(
    id: number,
    parent: number,
    name: string,
    owner = false,
    trashed = false,
  ) {
    const reply = good(
      await this.read(trashed ? "b-trash-read" : "b-item", { id }),
    );
    const item = object(reply.data);
    if (
      item.id !== id ||
      item.drive_id !== this.state.drive ||
      item.parent_id !== parent ||
      item.name !== name ||
      item.type !== "dir" ||
      item.status !== (trashed ? "trashed" : "ok") ||
      (owner && actor(item.created_by) !== this.state.actor)
    )
      throw trashed && this.trashConflict(item)
        ? new TrashIdentity("B trash identity")
        : new Error("B item contradiction");
    return item;
  }
  private validActor(value: unknown) {
    return (
      (typeof value === "string" && value.length > 0) ||
      (Number.isSafeInteger(value) && Number(value) > 0)
    );
  }
  private trashConflict(item: Record<string, unknown>) {
    const s = this.state;
    return (
      [
        [item.id, s.folder],
        [item.drive_id, s.drive],
        [item.parent_id, s.marker],
      ].some(
        ([value, expected]) =>
          Number.isSafeInteger(value) && value !== expected,
      ) ||
      (typeof item.name === "string" && item.name !== s.name) ||
      (typeof item.type === "string" && item.type !== "dir") ||
      (typeof item.status === "string" && item.status !== "trashed") ||
      (this.validActor(item.created_by) && String(item.created_by) !== s.actor)
    );
  }
  private async children(id: number, maximum = 8) {
    this.operator.reserve(maximum, 16);
    const items: Record<string, unknown>[] = [],
      ids = new Set<number>(),
      cursors = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < maximum; page++) {
      const reply = good(
        await this.read("b-children", { id, ...(cursor ? { cursor } : {}) }),
      );
      for (const value of array(reply.data)) {
        const item = object(value),
          entryId = numeric(item.id);
        if (
          ids.has(entryId) ||
          entryId === id ||
          item.drive_id !== this.state.drive ||
          item.parent_id !== id ||
          typeof item.name !== "string" ||
          !item.name ||
          !["dir", "file"].includes(String(item.type)) ||
          item.status !== "ok" ||
          items.length >= 400
        )
          throw new Error("B children contradiction");
        ids.add(entryId);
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
        throw new Error("B children incomplete");
      cursor = reply.cursor;
      cursors.add(cursor);
    }
    throw new Error("B children bound");
  }
  private async marker() {
    const root = await this.children(1),
      privateFolders = root.filter((item) => item.name === "Private");
    if (privateFolders.length > 1) throw new Error("B Private ambiguous");
    let personal: Record<string, unknown>[] = [];
    if (privateFolders[0]) {
      const id = numeric(privateFolders[0].id);
      this.state.privateFolder = id;
      await this.exact(id, 1, "Private");
      personal = await this.children(id);
    }
    const markers = [...root, ...personal].filter(
      (item) => item.name === MARKER,
    );
    if (markers.length !== 1) throw new Error("B marker ambiguous");
    const marker = object(markers[0]);
    this.state.marker = numeric(marker.id);
    const item = await this.exact(
      this.state.marker,
      numeric(marker.parent_id),
      MARKER,
    );
    this.state.actor = actor(item.created_by);
    const user = this.state.init.user;
    if (user !== undefined) {
      if (actor(user.id) !== this.state.actor) {
        this.q.identityBinding = "contradiction";
        throw new Error("B identity contradiction");
      }
      this.q.identityBinding = "init-match";
    }
    this.q.boundary = "qualified";
  }
  private sharedCursor(reply: Reply, cursors: Set<string>) {
    if (
      reply.has_more !== true ||
      typeof reply.cursor !== "string" ||
      !reply.cursor ||
      reply.cursor.length > 1024 ||
      cursors.has(reply.cursor)
    )
      throw new Error("shared listing incomplete");
    return reply.cursor;
  }
  private sharedContradictions(values: unknown[], ids: Set<number>) {
    const seen = new Set(ids);
    for (const value of values) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const item = object(value);
      if (
        item.drive_id !== this.state.drive ||
        !Number.isSafeInteger(item.id) ||
        typeof item.type !== "string"
      )
        continue;
      if (
        item.id !== this.state.folder ||
        item.type !== "dir" ||
        seen.has(item.id)
      )
        throw new VisibilityContradiction();
      seen.add(item.id);
    }
  }
  private sharedEntries(
    values: unknown[],
    items: Record<string, unknown>[],
    ids: Set<number>,
    visibility: boolean,
  ) {
    if (visibility) this.sharedContradictions(values, ids);
    for (const value of values) {
      const item = object(value),
        id = numeric(item.id);
      numeric(item.drive_id);
      if (
        ids.has(id) ||
        !["dir", "file"].includes(String(item.type)) ||
        items.length >= 400
      )
        throw new Error("shared listing contradiction");
      ids.add(id);
      items.push(item);
    }
  }
  private async shared(visibility = false): Promise<Record<string, unknown>[]> {
    const items: Record<string, unknown>[] = [],
      ids = new Set<number>(),
      cursors = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 4; page++) {
      const reply = good(
        await this.read(
          "shared-with-me",
          cursor ? { cursor } : {},
          "A",
          !visibility,
        ),
      );
      this.sharedEntries(array(reply.data), items, ids, visibility);
      if (reply.has_more === false) return items;
      cursor = this.sharedCursor(reply, cursors);
      cursors.add(cursor);
    }
    throw new Error("shared listing bound");
  }
  private async listing() {
    const attempt = await this.attemptRead("b-access", {
      id: this.state.folder,
    });
    const listing = accessListing(attempt.reply, this.state.actor);
    if (!attempt.sent) return listing;
    if (
      this.q.accessListing === "not-run" ||
      (this.q.accessListing === "qualified" &&
        listing.diagnosis !== "qualified")
    ) {
      this.q.accessListing = listing.diagnosis;
      this.q.listingForm = listing.form;
    }
    await this.save();
    return listing;
  }
  private async createFolder() {
    this.operator.reserve(3, 16);
    this.state.name = `qualification-${randomBytes(16).toString("hex")}`;
    this.q.identityBinding =
      this.q.identityBinding === "init-match" ? "init-match" : "unresolved";
    const reply = await this.write(
      "b-directory",
      {
        id: this.state.marker,
        parent: this.state.marker,
        name: this.state.name,
      },
      { name: this.state.name },
    );
    if (
      this.operator.bTokenLost ||
      this.operator.rateLimited ||
      !this.state.dispatched
    )
      return false;
    let id: number;
    const acknowledged = reply !== undefined && definite(reply);
    if (acknowledged) id = numeric(object(reply.data).id);
    else {
      const matches = (await this.children(this.state.marker, 1)).filter(
        (item) =>
          item.name === this.state.name &&
          item.type === "dir" &&
          actor(item.created_by) === this.state.actor,
      );
      if (matches.length !== 1) throw new Error("B create unresolved");
      id = numeric(matches[0]?.id);
    }
    const item = await this.exact(id, this.state.marker, this.state.name);
    this.state.folder = id;
    this.journal.targets.add(id);
    await this.save();
    if (actor(item.created_by) !== this.state.actor) {
      this.q.identityBinding = "contradiction";
      return false;
    }
    if (!acknowledged) return false;
    if (this.q.identityBinding !== "init-match")
      this.q.identityBinding = "first-create-bound";
    return true;
  }
  private recipient(
    entry: Access | undefined,
    userId: number,
  ): entry is Access {
    return (
      entry !== undefined &&
      entry.access === "user" &&
      entry.id === userId &&
      entry.right === "write"
    );
  }
  private compareActor(entry: Access | undefined, userId: number) {
    if (entry?.access !== "user") return;
    if (String(entry.id) !== String(userId)) this.q.actorMatch = "no";
    else if (this.q.actorMatch !== "no") this.q.actorMatch = "yes";
  }
  private projectedShare(
    entries: Access[],
    diagnostic: BQualification["shareResult"],
    userId: number,
  ) {
    const entry = entries[0];
    if (diagnostic !== "success" && entries.length === 0) return;
    if (entries.length !== 1 || !this.recipient(entry, userId)) {
      this.q.share = "contradiction";
      return;
    }
    if (entry.status === "pending") this.q.share = "pending";
    else if (
      diagnostic === "success" &&
      ["accepted", "active"].includes(entry.status)
    )
      this.q.share = "granted";
    else this.q.share = "contradiction";
  }
  private mapShare(
    listing: ReturnType<typeof accessListing>,
    diagnostic: BQualification["shareResult"],
    userId: number,
  ) {
    if (listing.diagnosis !== "qualified") {
      if (diagnostic === "success" || this.q.share === "uncertain")
        this.q.share = "uncertain";
      return;
    }
    const entries = listing.others;
    if (entries.length === 1) this.compareActor(entries[0], userId);
    if (this.q.share === "refused") {
      if (entries.length) this.q.share = "contradiction";
      return;
    }
    this.projectedShare(entries, diagnostic, userId);
  }
  private directVisibility(reply: Reply): BQualification["aVisibility"] {
    if ([401, 403, 404].includes(reply.status)) return "absent";
    good(reply);
    const item = object(reply.data);
    if (
      !Number.isSafeInteger(item.id) ||
      !Number.isSafeInteger(item.drive_id) ||
      typeof item.type !== "string"
    )
      return "unverified";
    if (
      item.id !== this.state.folder ||
      item.drive_id !== this.state.drive ||
      item.type !== "dir"
    )
      return "contradiction";
    const caps = item.capabilities;
    return caps &&
      typeof caps === "object" &&
      !Array.isArray(caps) &&
      object(caps).can_write === true
      ? "visible-write"
      : "visible-no-write";
  }
  private async visibility() {
    this.q.aListing = this.operator.stopped ? "not-run" : "unverified";
    try {
      const entries = (await this.shared(true)).filter(
        (item) => item.drive_id === this.state.drive,
      );
      this.q.aListing = entries.length ? "listed" : "not-listed";
    } catch (error) {
      if (error instanceof VisibilityContradiction)
        this.q.aListing = "contradiction";
    }
    this.q.aVisibility = "unverified";
    let direct: Reply | undefined;
    try {
      direct = await this.read("b-item", { id: this.state.folder }, "A", false);
      this.q.aVisibility = this.directVisibility(direct);
    } catch {
      /* Direct proof stays unverified. */
    }
    if (this.q.aListing === "contradiction")
      this.q.aVisibility = "contradiction";
    if (this.q.aVisibility === "visible-write" && direct?.raw && this.info)
      this.info.received = {
        ref: { driveId: this.state.drive, id: this.state.folder },
        type: "dir",
        raw: structuredClone(direct.raw),
        clock: Math.floor(Date.now() / 1000),
      };
    await this.save();
  }
  private async denial(deadline: number, dispatched: () => void) {
    let reply: Reply;
    try {
      reply = await this.read(
        "b-item",
        { id: this.state.folder },
        "A",
        false,
        dispatched,
        deadline,
      );
    } catch (error) {
      return error instanceof OperatorBound || this.operator.stopped
        ? "stop"
        : "retry";
    }
    if ([401, 403, 404].includes(reply.status))
      return String(reply.status) as "401" | "403" | "404";
    if (reply.status >= 500 && reply.status < 600) return "retry";
    try {
      const visibility = this.directVisibility(reply);
      return visibility === "visible-write" || visibility === "visible-no-write"
        ? "retry"
        : "stop";
    } catch {
      return "stop";
    }
  }
  private async pollDenial(deadline: number) {
    for (let count = 0; count < 12 && !this.operator.stopped; count++) {
      if (this.operator.time.now() >= deadline) break;
      let start = this.operator.time.now();
      const denial = await this.denial(deadline, () => {
        start = this.operator.time.now();
      });
      if (denial === "stop") break;
      if (denial !== "retry") return denial;
      if (count < 11)
        await this.operator.time.sleep(
          Math.max(
            0,
            Math.min(start + 5000, deadline) - this.operator.time.now(),
          ),
        );
    }
    return "none" as const;
  }
  private async revoke(entry: Access) {
    this.q.revocation = "not-proven";
    await this.write(
      "b-access-delete",
      { id: this.state.folder, access: entry.id },
      undefined,
      "revoke",
    );
    const deadline = this.operator.time.now() + 60_000;
    let listing: AccessListing | undefined;
    try {
      listing = await this.listing();
    } catch {
      /* Retain failed proof. */
    }
    this.q.denialClass = await this.pollDenial(deadline);
    await this.save();
    if (this.q.denialClass === "none") return;
    try {
      const live = await this.read("init", {}, "A", true);
      if (
        live.status >= 200 &&
        live.status < 300 &&
        listing?.diagnosis === "qualified" &&
        listing.others.length === 0
      )
        this.q.revocation = "proven";
    } catch {
      /* Liveness is not proven. */
    }
    await this.save();
  }
  private canStart(a: ProbeResult) {
    return (
      !this.operator.bPersistenceFailed &&
      !this.operator.bTokenLost &&
      !this.operator.tokenLost &&
      !this.operator.rateLimited &&
      bound(a.identityBinding) &&
      a.failure === "none" &&
      this.q.boundary !== "refused"
    );
  }
  private checkFailed(
    stage:
      | "marker-check-failed"
      | "user-check-failed"
      | "invitation-check-failed"
      | "share-check-failed",
  ) {
    if (
      !this.operator.tokenLost &&
      !this.operator.bTokenLost &&
      !this.operator.rateLimited
    ) {
      this.q.preconditions = stage;
      this.q.boundary = "refused";
    }
  }
  private async userCheck(userId: number | undefined) {
    const attempt = await this.attemptRead("b-users");
    const listing = driveListing(attempt.reply, "users");
    if (listing.diagnosis === "qualified")
      listing.diagnosis = userMembership(listing.entries, this.state.actor);
    if (attempt.sent)
      this.q.userListing = listing.diagnosis as BQualification["userListing"];
    if (listing.diagnosis !== "qualified" || userId === undefined) return false;
    const external = listing.entries.find((entry) => entry.role === "external");
    if (external)
      this.q.actorMatch = String(external.id) === String(userId) ? "yes" : "no";
    if (this.q.actorMatch === "no") return false;
    this.q.aListed = external ? "listed" : "not-listed";
    return true;
  }
  private async invitationCheck(cleanup = false) {
    const attempt = await this.attemptRead("b-invitations");
    const listing = driveListing(attempt.reply, "invitations");
    const forbidden = cleanup
      ? [this.state.folder].filter(Boolean)
      : [1, this.state.marker, this.state.privateFolder].filter(Boolean);
    if (
      listing.diagnosis === "qualified" &&
      listing.entries.some((entry) => forbidden.includes(Number(entry.file_id)))
    )
      listing.diagnosis = "subtree";
    if (
      attempt.sent &&
      (this.q.invitationListing === "not-run" ||
        this.q.invitationListing === "qualified")
    )
      this.q.invitationListing =
        listing.diagnosis as BQualification["invitationListing"];
    await this.save();
    return listing.diagnosis === "qualified";
  }
  private async membershipChecks(userId: number | undefined) {
    const users = await this.userCheck(userId);
    if (!users) {
      this.checkFailed("user-check-failed");
      if (
        !this.operator.rateLimited &&
        !this.operator.bTokenLost &&
        !this.operator.tokenLost
      )
        await this.invitationCheck();
      return false;
    }
    if (!(await this.invitationCheck())) {
      this.checkFailed("invitation-check-failed");
      return false;
    }
    return true;
  }
  private async preconditions(userId: number | undefined) {
    try {
      if ((await this.children(this.state.marker, 1)).length !== 0)
        throw new Error("B marker not empty");
    } catch {
      this.checkFailed("marker-check-failed");
      return false;
    }
    if (!(await this.membershipChecks(userId))) return false;
    try {
      if (
        (await this.shared()).some((item) => item.drive_id === this.state.drive)
      )
        throw new Error("B share already present");
    } catch {
      this.checkFailed("share-check-failed");
      return false;
    }
    this.q.preconditions = "met";
    return true;
  }
  private async share(userId: number) {
    const reply = await this.write(
      "b-share",
      { id: this.state.folder },
      { user_ids: [userId], right: "write" },
    );
    if (!this.state.attempted.includes("b-share")) return;
    const mapped = shareReply(reply);
    this.q.share = mapped.share;
    this.q.shareResult = mapped.diagnostic;
    if (this.operator.rateLimited) return;
    const listing = await this.listing();
    this.mapShare(listing, mapped.diagnostic, userId);
    if (this.q.share !== "granted") return;
    const entry = listing.others[0];
    if (this.q.actorMatch !== "yes" || !entry) return;
    await this.visibility();
    if (this.q.aVisibility === "visible-write")
      await this.info?.run(() => this.read("init", {}, "A", true));
    if (this.q.aVisibility === "visible-write" && !this.operator.stopped)
      await this.revoke(entry);
  }
  private async discoverMarker() {
    try {
      await this.marker();
      return true;
    } catch {
      if (!this.operator.rateLimited) this.q.boundary = "refused";
      return false;
    }
  }
  async run(a: { drive: number; actor: string; result: ProbeResult }) {
    this.operator.bPhase();
    let unavailable = false;
    try {
      if (!this.canStart(a.result)) return;
      if (!(await this.discoverMarker())) return;
      if (a.drive === this.state.drive) {
        this.q.distinctAccounts = "no";
        return;
      }
      const userId = integerActor(a.actor);
      if (
        !(await this.preconditions(userId)) ||
        userId === undefined ||
        !(await this.createFolder())
      )
        return;
      if (this.state.actor === a.actor) {
        this.q.distinctAccounts = "no";
        return;
      }
      this.q.distinctAccounts = "yes";
      await this.share(userId);
      unavailable =
        this.q.share !== "granted" ||
        this.q.aVisibility === "absent" ||
        this.q.aVisibility === "visible-no-write";
    } catch {
      /* Closed states preserve the partial observation. */
    } finally {
      // Late schedule covers shares not granted/ineligible and stopped probes.
      // The observation's single-start guard prevents a second reservation.
      await this.info?.run(undefined, unavailable);
      try {
        await this.cleanup();
      } catch (error) {
        if (this.state.dispatched) {
          this.stepFailure("purgeSend", this.failureClass(error, "journal"));
          this.cleanupOutcome();
        }
      }
      await this.save();
    }
  }
  private failure(blocker: Blocker) {
    if (!this.state.cleanupFailures.includes(blocker))
      this.state.cleanupFailures.push(blocker);
  }
  private stepFailure(key: string, blocker: Blocker) {
    this.failure(blocker);
    if (
      [
        "recoveryChild",
        "recoveryExact",
        "trashSend",
        "trashProof",
        "validation",
        "resumeValidation",
        "purgeSend",
      ].includes(key)
    )
      this.state.disposalFailures.push(blocker);
  }
  private failureClass(error: unknown, fallback: Blocker): Blocker {
    if (this.operator.bTokenLost) return "b-token";
    if (this.operator.bPersistenceFailed) return "journal";
    if (error instanceof OperatorBound) return "budget";
    if (error instanceof TrashIdentity) return "trash-identity";
    return fallback;
  }
  /** Capacity for mandatory disposal is reserved before any missing diagnostic. */
  private purgeReserve() {
    const s = this.state;
    if (s.cleanupSteps.purgeProof) return 0;
    if (s.attempted.includes("b-trash-purge")) return 1;
    return (
      (s.folder ? 0 : 2) +
      (s.attempted.includes("b-trash") ? 0 : 1) +
      (s.cleanupSteps.trashProof ? 0 : 1) +
      3
    );
  }
  private async cleanupStep(
    key: string,
    blocker: Blocker,
    action: () => Promise<boolean>,
    diagnostic = false,
  ) {
    const previous = this.state.cleanupSteps[key];
    if (previous !== undefined) return previous;
    let passed = false;
    try {
      if (diagnostic && this.resuming)
        this.operator.reserve(this.purgeReserve() + 1, 0);
      passed = await action();
      if (!passed) this.stepFailure(key, blocker);
    } catch (error) {
      this.stepFailure(key, this.failureClass(error, blocker));
    }
    this.state.cleanupSteps[key] = passed;
    await this.save();
    return passed;
  }
  private cleanupListingUsable(listing: AccessListing) {
    if (listing.diagnosis !== "qualified") return false;
    if (listing.others.length === 0) return true;
    const entry = listing.others[0];
    return (
      listing.others.length === 1 &&
      entry?.access === "user" &&
      entry.id === this.cleanupUserId()
    );
  }
  private async cleanupAccess() {
    const s = this.state;
    await this.cleanupStep(
      "accessFirst",
      "access-check",
      async () => {
        s.cleanupFirst = await this.listing();
        // Private durable projection keeps only coordinates needed for step 2.
        s.cleanupFirst.others = s.cleanupFirst.others.map(
          ({ id, access, right, status }) => ({ id, access, right, status }),
        );
        return this.cleanupListingUsable(s.cleanupFirst);
      },
      true,
    );
    const entry = s.cleanupFirst?.others[0];
    if (
      s.cleanupSteps.accessFirst &&
      entry &&
      !s.attempted.includes("cleanup-user")
    ) {
      await this.cleanupStep("accessDelete", "access-check", async () => {
        if (this.resuming) this.operator.reserve(this.purgeReserve() + 1, 0);
        const reply = await this.write(
          "b-access-delete",
          { id: s.folder, access: entry.id },
          undefined,
          "cleanup-user",
        );
        if (this.operator.bPersistenceFailed) throw new Error("B journal");
        return reply !== undefined && reply.status >= 200 && reply.status < 300;
      });
    }
    await this.cleanupStep(
      "accessFourth",
      "access-check",
      async () => {
        const fourth = await this.listing();
        return fourth.diagnosis === "qualified" && fourth.others.length === 0;
      },
      true,
    );
    if (
      s.intents.some((entry) => entry.route === "b-share") &&
      this.cleanupUserId() === undefined
    )
      this.failure("journal");
    s.accessClean =
      s.cleanupSteps.accessFirst === true &&
      s.cleanupSteps.accessFourth === true;
  }
  private controlEntry(item: Record<string, unknown>) {
    if (item.id === this.state.folder) return !this.trashConflict(item);
    return !(
      item.parent_id === this.state.marker &&
      typeof item.name === "string" &&
      item.name.startsWith("qualification-")
    );
  }
  private validateTrash(reply: Reply) {
    good(reply);
    const values = array(reply.data);
    if (values.length > 400) return false;
    let found = 0;
    for (const value of values) {
      const item = object(value);
      if (!this.controlEntry(item)) return false;
      if (item.id === this.state.folder) found++;
    }
    // Exact reads supply proof; missing control metadata/pages are diagnostics.
    return found <= 1;
  }
  private async trashControl() {
    await this.cleanupStep(
      "filteredControl",
      "trash-control",
      async () => {
        const reply = await this.read("b-trash-read", {
          parent: this.state.marker,
        });
        const fallback =
          reply.status >= 400 &&
          reply.status < 500 &&
          reply.status !== 401 &&
          reply.status !== 429;
        return fallback || this.validateTrash(reply);
      },
      true,
    );
    await this.cleanupStep(
      "unfilteredControl",
      "trash-control",
      async () => this.validateTrash(await this.read("b-trash-read")),
      true,
    );
  }
  private async dispose() {
    const s = this.state;
    if (!s.attempted.includes("b-trash-purge")) {
      if (!s.attempted.includes("b-trash")) {
        await this.cleanupStep("trashSend", "trash-proof", async () => {
          await this.write("b-trash", { id: s.folder });
          return s.attempted.includes("b-trash");
        });
      }
      const proof = await this.cleanupStep(
        "trashProof",
        "trash-proof",
        async () => {
          await this.exact(s.folder, s.marker, s.name, true, true);
          return true;
        },
      );
      // Controls are diagnostics; neither parsing nor transport may veto exact proof.
      await this.trashControl();
      if (proof) {
        const validation = this.resuming ? "resumeValidation" : "validation";
        const valid = await this.cleanupStep(
          validation,
          "trash-proof",
          async () => {
            await this.exact(s.folder, s.marker, s.name, true, true);
            s.trashProven = true;
            return true;
          },
        );
        if (valid && !s.cleanupFailures.includes("trash-identity")) {
          await this.cleanupStep("purgeSend", "purge-send", async () => {
            await this.write("b-trash-purge", { id: s.folder });
            return s.attempted.includes("b-trash-purge");
          });
        }
      }
    }
    if (s.attempted.includes("b-trash-purge") && s.trashProven) {
      await this.cleanupStep(
        "purgeProof",
        "purge-proof",
        async () =>
          (await this.read("b-trash-read", { id: s.folder })).status === 404,
      );
    }
  }
  private async recoverFolder() {
    if (this.state.folder) return true;
    const s = this.state;
    const child = await this.cleanupStep(
      "recoveryChild",
      "folder-proof",
      async () => {
        const matches = (await this.children(s.marker, 1)).filter(
          (item) =>
            item.name === s.name &&
            item.type === "dir" &&
            actor(item.created_by) === s.actor,
        );
        if (matches.length !== 1) return false;
        s.recoveryId = numeric(matches[0]?.id);
        return true;
      },
    );
    const id = s.recoveryId;
    if (!child || id === undefined) return false;
    return this.cleanupStep("recoveryExact", "folder-proof", async () => {
      await this.exact(id, s.marker, s.name, true);
      s.folder = id;
      return true;
    });
  }
  private cleanupOutcome() {
    const s = this.state;
    if (this.operator.bTokenLost) this.stepFailure("purgeSend", "b-token");
    if (this.operator.bPersistenceFailed)
      this.stepFailure("purgeSend", "journal");
    const order: Blocker[] = [
      "b-token",
      "journal",
      "folder-proof",
      "access-check",
      "trash-identity",
      "trash-proof",
      "trash-control",
      "purge-send",
      "purge-proof",
      "invitation-check",
      "a-denial",
      "budget",
    ];
    this.q.cleanupBlocker =
      order.find((value) => s.cleanupFailures.includes(value)) ?? "none";
    if (s.cleanupSteps.purgeProof) this.q.disposal = "purged";
    else if (s.attempted.includes("b-trash-purge") && !s.purgeUnsent)
      this.q.disposal = "uncertain";
    else {
      const causes = [
        "b-token",
        "journal",
        "folder-proof",
        "trash-identity",
        "trash-proof",
        "purge-send",
        "budget",
      ] as const;
      const cause =
        causes.find((value) => s.disposalFailures.includes(value)) ??
        "purge-send";
      this.q.disposal = `not-sent:${cause}`;
    }
    this.q.cleanup =
      this.q.cleanupBlocker === "none" && this.q.disposal === "purged"
        ? "clean"
        : "unresolved";
    if (this.q.cleanup === "unresolved" && this.q.cleanupBlocker === "none")
      this.q.cleanupBlocker = "purge-proof";
  }
  private cleanupCapacity() {
    if (!this.resuming || this.purgeReserve() === 0) return true;
    try {
      this.operator.reserve(this.purgeReserve(), 0);
      return true;
    } catch (error) {
      this.stepFailure("purgeSend", this.failureClass(error, "budget"));
      return false;
    }
  }
  async cleanup() {
    const s = this.state;
    if (
      !s.dispatched ||
      this.q.cleanup === "clean" ||
      this.finished ||
      (this.resuming && s.finalizerStarted)
    )
      return;
    this.finished = true;
    s.cleanupStarted = true;
    if (this.resuming) s.finalizerStarted = true;
    this.q.cleanup = "unresolved";
    await this.save();
    try {
      if (!this.operator.bTokenLost) {
        await this.operator.cleanup();
        if (this.cleanupCapacity() && (await this.recoverFolder())) {
          await this.cleanupAccess();
          await this.dispose();
        }
        await this.cleanupStep(
          "invitations",
          "invitation-check",
          () => this.invitationCheck(true),
          true,
        );
        await this.cleanupStep(
          "aDenial",
          "a-denial",
          async () => {
            if (this.operator.tokenLost || !s.folder) return false;
            return [401, 403, 404].includes(
              (await this.read("b-item", { id: s.folder }, "A", false)).status,
            );
          },
          true,
        );
      }
    } finally {
      this.cleanupOutcome();
      await this.save();
    }
  }
  result(a: ProbeResult): import("./probe-protocol.ts").Status {
    if (
      (this.operator.bPersistenceFailed && this.state.dispatched) ||
      this.operator.bTokenLost ||
      (this.state.dispatched && this.operator.tokenLost) ||
      this.q.cleanup === "unresolved" ||
      this.q.distinctAccounts === "no" ||
      (this.state.dispatched && this.q.identityBinding === "contradiction") ||
      this.q.share === "contradiction" ||
      this.q.actorMatch === "no" ||
      this.q.aVisibility === "contradiction" ||
      this.q.revocation === "not-proven"
    )
      return "failed";
    if (
      bQualified(
        this.q,
        this.operator.tokenLostAccount,
        this.operator.rateLimited,
      )
    )
      return "qualified";
    if (
      this.operator.tokenLost ||
      !bound(a.identityBinding) ||
      a.failure !== "none" ||
      (this.operator.rateLimited &&
        !this.state.dispatched &&
        this.q.preconditions !== "user-check-failed")
    )
      return "not run";
    return "not qualified";
  }
}
