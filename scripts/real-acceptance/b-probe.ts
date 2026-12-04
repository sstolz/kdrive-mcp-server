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
  invitationReply,
  sameEmail,
  type BQualification,
  type Access,
} from "./b-protocol.ts";
class VisibilityContradiction extends Error {}
const MARKER = "kdrive-mcp-acceptance-marker";
export interface BState {
  qualification: BQualification;
  drive: number;
  marker: number;
  actor: string;
  folder: number;
  name: string;
  init: { user?: { id: unknown } };
  dispatched: boolean;
  accessClean: boolean;
  trashProven: boolean;
  attempted: string[];
  failures: MutationFailures;
  presence: ReturnType<Presence["snapshot"]>;
}
export function newBState(): BState {
  return {
    qualification: emptyB(),
    drive: 0,
    marker: 0,
    actor: "",
    folder: 0,
    name: "",
    init: {},
    dispatched: false,
    accessClean: false,
    trashProven: false,
    attempted: [],
    failures: {},
    presence: new Presence().snapshot(),
  };
}
export interface BBoundary {
  drive: number;
  marker: number;
  folder: number;
  name: string;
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
    ![
      "b-invitation",
      "b-access-delete",
      "b-invitation-delete",
      "b-trash",
      "b-trash-purge",
    ].includes(route)
  )
    throw new Error("B target refused");
  if (["b-access-delete", "b-invitation-delete"].includes(route))
    numeric(params.access);
  if (route === "b-invitation") {
    const value = object(body);
    if (
      Object.keys(value).length !== 2 ||
      value.right !== "write" ||
      !Array.isArray(value.emails) ||
      value.emails.length !== 1 ||
      typeof value.emails[0] !== "string"
    )
      throw new Error("B invitation refused");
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
  private readonly save: () => void | Promise<void>;
  constructor(
    setup: Setup,
    provider: Provider,
    operator: Operator,
    journal: Journal,
    state = newBState(),
    save: () => void | Promise<void> = () => undefined,
  ) {
    this.setup = setup;
    this.provider = provider;
    this.operator = operator;
    this.journal = journal;
    this.state = state;
    this.save = save;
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
    const method: Method = ["b-directory", "b-invitation"].includes(route)
      ? "POST"
      : "DELETE";
    const intent: Intent = {
      operation: key,
      route,
      params: coordinates,
      expected: route === "b-invitation" ? undefined : body,
      state: "intent",
    };
    this.journal.record(intent);
    const dispatch = { sent: false };
    let reply: Reply | undefined;
    try {
      reply = await this.operator.call(route, method, async (signal) => {
        this.state.dispatched = true;
        this.state.attempted.push(key);
        this.q.cleanup = "unresolved";
        intent.state = "dispatched";
        this.journal.record(intent);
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
    } catch {
      return undefined;
    } finally {
      if (dispatch.sent) {
        recordFailure(
          this.state.failures,
          route as keyof MutationFailures,
          reply,
        );
        intent.state = reply ? "ack" : "unresolved";
        this.journal.record(intent);
        await this.save();
      }
    }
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
      throw new Error("B item contradiction");
    return item;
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
  private async shared(visibility = false): Promise<Record<string, unknown>[]> {
    const items: Record<string, unknown>[] = [],
      ids = new Set<number>(),
      cursors = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 4; page++) {
      const reply = good(
        await this.read("shared-with-me", cursor ? { cursor } : {}, "A"),
      );
      for (const value of array(reply.data)) {
        const item = object(value),
          id = numeric(item.id);
        numeric(item.drive_id);
        if (ids.has(id) && visibility && item.drive_id === this.state.drive)
          throw new VisibilityContradiction();
        if (
          ids.has(id) ||
          !["dir", "file"].includes(String(item.type)) ||
          items.length >= 400
        )
          throw new Error("shared listing contradiction");
        ids.add(id);
        items.push(item);
      }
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
  private recipient(entry: Access | undefined): entry is Access {
    return (
      entry !== undefined &&
      entry.access !== "team" &&
      entry.email !== undefined &&
      sameEmail(entry.email, this.setup.aEmail ?? "") &&
      entry.right === "write"
    );
  }
  private pendingInvitation(entries: Access[]) {
    if (entries.length === 0) return;
    const entry = entries[0];
    this.q.invitation =
      entries.length === 1 &&
      entry?.email !== undefined &&
      sameEmail(entry.email, this.setup.aEmail ?? "") &&
      entry.status === "pending"
        ? "pending"
        : "contradiction";
  }
  private mapInvitation(
    listing: ReturnType<typeof accessListing>,
    diagnostic: BQualification["invitationResult"],
  ) {
    if (listing.diagnosis !== "qualified") {
      if (diagnostic === "success" || this.q.invitation === "uncertain")
        this.q.invitation = "uncertain";
      return;
    }
    const entries = listing.others,
      entry = entries[0];
    if (["refused", "already-exists"].includes(this.q.invitation)) {
      if (entries.length) this.q.invitation = "contradiction";
      return;
    }
    if (diagnostic !== "success") {
      this.pendingInvitation(entries);
      return;
    }
    if (entries.length !== 1 || !this.recipient(entry)) {
      this.q.invitation = "contradiction";
      return;
    }
    if (
      entry.access === "user" &&
      ["accepted", "active"].includes(entry.status)
    )
      this.q.invitation = "accepted";
    else if (["pending", "rejected", "cancelled"].includes(entry.status))
      this.q.invitation = entry.status as "pending" | "rejected" | "cancelled";
    else this.q.invitation = "contradiction";
  }
  private async visibility() {
    try {
      const entries = (await this.shared(true)).filter(
        (item) => item.drive_id === this.state.drive,
      );
      if (!entries.length) {
        this.q.aVisibility = "absent";
        return;
      }
      if (
        entries.length !== 1 ||
        entries[0]?.id !== this.state.folder ||
        entries[0].type !== "dir"
      ) {
        this.q.aVisibility = "contradiction";
        return;
      }
      const reply = await this.read(
        "b-item",
        { id: this.state.folder },
        "A",
        false,
      );
      if ([401, 403, 404].includes(reply.status)) {
        this.q.aVisibility = "absent";
        return;
      }
      good(reply);
      const item = object(reply.data);
      if (
        !Number.isSafeInteger(item.id) ||
        !Number.isSafeInteger(item.drive_id) ||
        typeof item.type !== "string"
      ) {
        this.q.aVisibility = "unverified";
        return;
      }
      if (
        item.id !== this.state.folder ||
        item.drive_id !== this.state.drive ||
        item.type !== "dir"
      ) {
        this.q.aVisibility = "contradiction";
        return;
      }
      const caps = item.capabilities;
      const canWrite =
        caps !== null &&
        typeof caps === "object" &&
        !Array.isArray(caps) &&
        object(caps).can_write === true;
      this.q.aVisibility = canWrite ? "visible-write" : "visible-no-write";
    } catch (error) {
      this.q.aVisibility =
        error instanceof VisibilityContradiction
          ? "contradiction"
          : "unverified";
    }
  }
  private async revoke(entry: Access) {
    this.q.revocation = "not-proven";
    await this.write(
      "b-access-delete",
      { id: this.state.folder, access: entry.id },
      undefined,
      "revoke",
    );
    try {
      const listing = await this.listing();
      const shares = await this.shared();
      const denial = await this.read(
        "b-item",
        { id: this.state.folder },
        "A",
        false,
      );
      const init = good(await this.read("init", {}, "A"));
      const data = object(init.data),
        drives = array(data.drives);
      snapshot(
        init.raw ?? (init as unknown as Record<string, unknown>),
        drives.length,
      );
      snapshot(data, drives.length);
      if (
        listing.diagnosis === "qualified" &&
        listing.others.length === 0 &&
        !shares.some((item) => item.drive_id === this.state.drive) &&
        [401, 403, 404].includes(denial.status) &&
        drives.every(
          (drive) =>
            typeof object(drive).role === "string" &&
            object(drive).role !== "external",
        )
      )
        this.q.revocation = "proven";
    } catch {
      /* The unproven class is retained. */
    }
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
  private checkFailed(stage: "marker-check-failed" | "share-check-failed") {
    if (
      !this.operator.tokenLost &&
      !this.operator.bTokenLost &&
      !this.operator.rateLimited
    ) {
      this.q.preconditions = stage;
      this.q.boundary = "refused";
    }
  }
  private async preconditions() {
    try {
      if ((await this.children(this.state.marker, 1)).length !== 0)
        throw new Error("B marker not empty");
    } catch {
      this.checkFailed("marker-check-failed");
      return false;
    }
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
  private async invite(aActor: string) {
    const reply = await this.write(
      "b-invitation",
      { id: this.state.folder },
      { emails: [this.setup.aEmail], right: "write" },
    );
    if (!this.state.attempted.includes("b-invitation")) return;
    const mapped = invitationReply(reply);
    this.q.invitation = mapped.invitation;
    this.q.invitationResult = mapped.diagnostic;
    if (this.operator.rateLimited) return;
    const listing = await this.listing();
    this.mapInvitation(listing, mapped.diagnostic);
    if (this.q.invitation !== "accepted") return;
    const entry = listing.others[0];
    this.q.actorMatch = String(entry?.id) === aActor ? "yes" : "no";
    if (this.q.actorMatch !== "yes" || !entry) return;
    await this.visibility();
    if (this.q.aVisibility === "visible-write" && !this.operator.stopped)
      await this.revoke(entry);
  }
  async run(a: { drive: number; actor: string; result: ProbeResult }) {
    this.operator.bPhase();
    try {
      if (!this.canStart(a.result)) return;
      try {
        await this.marker();
      } catch {
        if (!this.operator.rateLimited) this.q.boundary = "refused";
        return;
      }
      if (a.drive === this.state.drive) {
        this.q.distinctAccounts = "no";
        return;
      }
      if (!(await this.preconditions()) || !(await this.createFolder())) return;
      if (this.state.actor === a.actor) {
        this.q.distinctAccounts = "no";
        return;
      }
      this.q.distinctAccounts = "yes";
      await this.invite(a.actor);
    } catch {
      /* Closed states preserve the partial observation. */
    } finally {
      try {
        await this.cleanup();
      } catch {
        if (this.state.dispatched) this.q.cleanup = "unresolved";
      }
      await this.save();
    }
  }
  private async confirmTrash(
    item: Record<string, unknown>,
    id: number,
    confirmed: Set<number>,
  ) {
    if (
      item.type !== "dir" ||
      item.status !== "trashed" ||
      typeof item.name !== "string" ||
      !/^qualification-[a-f0-9]{32}$/u.test(item.name) ||
      actor(item.created_by) !== this.state.actor
    )
      throw new Error("B trash residual");
    if (!confirmed.has(id)) {
      await this.exact(id, this.state.marker, item.name, true, true);
      confirmed.add(id);
    }
    if (
      confirmed.size > 8 ||
      (id === this.state.folder && item.name !== this.state.name)
    )
      throw new Error("B trash capacity");
  }
  private async validateTrash(
    reply: Reply,
    scoped: boolean,
    confirmed: Set<number>,
  ) {
    good(reply);
    if (
      reply.has_more !== false ||
      (reply.cursor !== undefined &&
        reply.cursor !== null &&
        reply.cursor !== "")
    )
      throw new Error("B trash incomplete");
    const values = array(reply.data),
      ids = new Set<number>();
    if (values.length > 400) throw new Error("B trash bound");
    for (const value of values) {
      const item = object(value),
        id = numeric(item.id);
      if (
        ids.has(id) ||
        item.drive_id !== this.state.drive ||
        !Number.isSafeInteger(item.parent_id) ||
        typeof item.name !== "string" ||
        typeof item.status !== "string" ||
        !["dir", "file"].includes(String(item.type))
      )
        throw new Error("B trash malformed");
      ids.add(id);
      if (item.parent_id === this.state.marker)
        await this.confirmTrash(item, id, confirmed);
      if (scoped && item.parent_id !== this.state.marker)
        throw new Error("B filter contradiction");
    }
    return values.some(
      (value) =>
        object(value).id === this.state.folder &&
        object(value).parent_id === this.state.marker,
    );
  }
  private async trashControl() {
    const filtered = await this.read("b-trash-read", {
      parent: this.state.marker,
    });
    const fallback =
      filtered.status >= 400 &&
      filtered.status < 500 &&
      filtered.status !== 401 &&
      filtered.status !== 429;
    const unfiltered = await this.read("b-trash-read");
    const confirmed = new Set([this.state.folder]);
    const validate = (reply: Reply, scoped: boolean) =>
      this.validateTrash(reply, scoped, confirmed);
    const all = await validate(unfiltered, false);
    const selected = fallback ? all : await validate(filtered, true);
    if (!all || !selected) throw new Error("B trash positive control failed");
  }
  private async dispose() {
    const s = this.state;
    if (s.attempted.includes("b-trash-purge") && s.trashProven) {
      if ((await this.read("b-trash-read", { id: s.folder })).status !== 404)
        throw new Error("B purge unproven");
      return;
    }
    if (!s.attempted.includes("b-trash"))
      await this.write("b-trash", { id: s.folder });
    await this.exact(s.folder, s.marker, s.name, true, true);
    await this.trashControl();
    await this.exact(s.folder, s.marker, s.name, true, true);
    s.trashProven = true;
    await this.save();
    if (!s.attempted.includes("b-trash-purge"))
      await this.write("b-trash-purge", { id: s.folder });
    if ((await this.read("b-trash-read", { id: s.folder })).status !== 404)
      throw new Error("B purge unproven");
  }
  private async recoverFolder() {
    if (this.state.folder || !this.state.name || this.operator.bTokenLost)
      return;
    try {
      const matches = (await this.children(this.state.marker, 1)).filter(
        (item) =>
          item.name === this.state.name &&
          item.type === "dir" &&
          actor(item.created_by) === this.state.actor,
      );
      if (matches.length !== 1) return;
      const id = numeric(matches[0]?.id);
      await this.exact(id, this.state.marker, this.state.name, true);
      this.state.folder = id;
      await this.save();
    } catch {
      /* No unproven reference is adopted. */
    }
  }
  private async removeAccess(others: Access[], kind: "user" | "invitation") {
    const entries = others.filter((entry) => entry.access === kind);
    const entry = entries[0];
    const route = kind === "user" ? "b-access-delete" : "b-invitation-delete";
    const key = `cleanup-${kind}`;
    if (entries.length !== 1 || !entry || this.state.attempted.includes(key))
      return;
    try {
      await this.write(
        route,
        { id: this.state.folder, access: entry.id },
        undefined,
        key,
      );
    } catch {
      /* An unusable access reference never authorizes another target. */
    }
  }
  private tokensAvailable() {
    return !this.operator.tokenLost && !this.operator.bTokenLost;
  }
  private async cleanupAccess() {
    if (
      this.state.attempted.includes("b-trash-purge") &&
      this.state.trashProven
    )
      return this.state.accessClean;
    const first = await this.listing();
    if (first.diagnosis === "qualified") {
      for (const kind of ["user", "invitation"] as const)
        await this.removeAccess(first.others, kind);
    }
    const fourth = await this.listing();
    this.state.accessClean =
      fourth.diagnosis === "qualified" && fourth.others.length === 0;
    await this.save();
    return this.state.accessClean;
  }
  async cleanup() {
    if (!this.state.dispatched || this.q.cleanup === "clean") return;
    this.q.cleanup = "unresolved";
    if (this.operator.bTokenLost) return;
    await this.operator.cleanup();
    await this.recoverFolder();
    let accessClean = false,
      disposed = false,
      invisible = false;
    if (this.state.folder) {
      accessClean = await this.cleanupAccess();
      try {
        await this.dispose();
        disposed = true;
      } catch {
        /* The folder remains unresolved. */
      }
    }
    if (this.tokensAvailable()) {
      try {
        invisible = !(await this.shared()).some(
          (item) => item.drive_id === this.state.drive,
        );
      } catch {
        /* Absence remains unproven. */
      }
    }
    if (accessClean && disposed && invisible && this.tokensAvailable())
      this.q.cleanup = "clean";
    await this.save();
  }
  result(a: ProbeResult): import("./probe-protocol.ts").Status {
    if (
      (this.operator.bPersistenceFailed && this.state.dispatched) ||
      this.operator.bTokenLost ||
      (this.state.dispatched && this.operator.tokenLost) ||
      this.q.cleanup === "unresolved" ||
      this.q.distinctAccounts === "no" ||
      (this.state.dispatched && this.q.identityBinding === "contradiction") ||
      this.q.invitation === "contradiction" ||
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
      (this.operator.rateLimited && !this.state.dispatched)
    )
      return "not run";
    return "not qualified";
  }
}
