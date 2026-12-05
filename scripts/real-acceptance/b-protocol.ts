import { object } from "./admission.ts";
import type { Reply, IdentityBinding } from "./probe-protocol.ts";
export const IDENTITY_BINDINGS = [
  "init-match",
  "first-create-bound",
  "contradiction",
  "unresolved",
  "not-attempted",
] as const;
export const B_ENUMS = {
  boundary: ["not-run", "qualified", "refused"],
  identityBinding: IDENTITY_BINDINGS,
  distinctAccounts: ["not-run", "yes", "no"],
  share: [
    "not-run",
    "granted",
    "pending",
    "refused",
    "uncertain",
    "contradiction",
  ],
  actorMatch: ["not-run", "yes", "no"],
  aVisibility: [
    "not-run",
    "visible-write",
    "visible-no-write",
    "absent",
    "unverified",
    "contradiction",
  ],
  aListing: ["not-run", "listed", "not-listed", "contradiction", "unverified"],
  denialClass: ["none", "401", "403", "404"],
  cleanupBlocker: [
    "none",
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
  ],
  disposal: [
    "not-run",
    "purged",
    "uncertain",
    "not-sent:b-token",
    "not-sent:journal",
    "not-sent:folder-proof",
    "not-sent:trash-identity",
    "not-sent:trash-proof",
    "not-sent:purge-send",
    "not-sent:budget",
  ],
  revocation: ["not-run", "proven", "not-proven"],
  cleanup: ["not-run", "clean", "unresolved"],
  preconditions: [
    "not-run",
    "met",
    "marker-check-failed",
    "user-check-failed",
    "invitation-check-failed",
    "share-check-failed",
  ],
  shareResult: ["not-run", "success", "failure", "other", "missing"],
  userListing: [
    "not-run",
    "qualified",
    "transport",
    "http-4xx",
    "http-5xx",
    "shape",
    "paging",
    "entry-field",
    "membership-count",
    "membership-role-status",
    "membership-admin-id",
  ],
  aListed: ["not-run", "listed", "not-listed"],
  invitationListing: [
    "not-run",
    "qualified",
    "transport",
    "http-4xx",
    "http-5xx",
    "shape",
    "paging",
    "entry-field",
    "subtree",
  ],
  accessListing: [
    "not-run",
    "qualified",
    "transport",
    "http-4xx",
    "http-5xx",
    "shape",
    "paging",
    "entry-field",
    "own-access-missing",
    "own-access-multiple",
  ],
  listingForm: ["not-run", "array", "keyed", "other"],
} as const;
export type BQualification = {
  -readonly [K in keyof typeof B_ENUMS]: (typeof B_ENUMS)[K][number];
};
export type BSetup = "absent" | "present";
export function bSetup(token?: string): BSetup {
  return token ? "present" : "absent";
}
export function emptyB(): BQualification {
  return {
    boundary: "not-run",
    identityBinding: "not-attempted",
    distinctAccounts: "not-run",
    share: "not-run",
    actorMatch: "not-run",
    aVisibility: "not-run",
    aListing: "not-run",
    denialClass: "none",
    cleanupBlocker: "none",
    disposal: "not-run",
    revocation: "not-run",
    cleanup: "not-run",
    preconditions: "not-run",
    shareResult: "not-run",
    accessListing: "not-run",
    listingForm: "not-run",
    userListing: "not-run",
    invitationListing: "not-run",
    aListed: "not-run",
  };
}
export function bQualified(
  q: BQualification,
  lost: string,
  rateLimited: boolean,
) {
  return (
    q.boundary === "qualified" &&
    q.distinctAccounts === "yes" &&
    q.preconditions === "met" &&
    q.share === "granted" &&
    q.actorMatch === "yes" &&
    q.aVisibility === "visible-write" &&
    q.revocation === "proven" &&
    q.cleanup === "clean" &&
    q.cleanupBlocker === "none" &&
    q.disposal === "purged" &&
    q.denialClass !== "none" &&
    ["listed", "not-listed", "unverified"].includes(q.aListing) &&
    lost === "none" &&
    !rateLimited
  );
}
export const bound = (binding?: IdentityBinding) =>
  binding === "init-match" || binding === "first-create-bound";
export interface Access {
  id: number;
  access: "user" | "invitation" | "team";
  right: string;
  status: string;
  email?: string;
}
const ok = (reply: Reply) => reply.status >= 200 && reply.status < 300;
const paging = (value: Record<string, unknown>) =>
  (Object.hasOwn(value, "has_more") && value.has_more !== false) ||
  ["cursor", "next", "page", "pages", "total"].some((key) =>
    Object.hasOwn(value, key),
  );
function listingShape(data: unknown): "array" | "keyed" | "other" {
  if (Array.isArray(data)) return "array";
  if (
    data &&
    typeof data === "object" &&
    Object.entries(data).every(
      ([key, value]) =>
        ["users", "invitations", "teams"].includes(key) && Array.isArray(value),
    )
  )
    return "keyed";
  return "other";
}
interface Listing {
  diagnosis: BQualification["accessListing"];
  form: BQualification["listingForm"];
  others: Access[];
}
function projectEntry(value: unknown, kind?: string): Access | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const entry = object(value),
    access = kind ?? entry.access;
  if (
    !Number.isSafeInteger(entry.id) ||
    !["user", "invitation", "team"].includes(String(access))
  )
    return undefined;
  if (kind !== undefined && entry.access !== undefined && entry.access !== kind)
    return undefined;
  if (typeof entry.right !== "string" || typeof entry.status !== "string")
    return undefined;
  if (access !== "team" && typeof entry.email !== "string") return undefined;
  return {
    id: Number(entry.id),
    access: access as Access["access"],
    right: entry.right,
    status: entry.status,
    ...(typeof entry.email === "string" ? { email: entry.email } : {}),
  };
}
function projectEntries(data: unknown): Access[] | undefined {
  const kinds: Record<string, string> = {
    users: "user",
    invitations: "invitation",
    teams: "team",
  };
  const entries: { value: unknown; kind?: string | undefined }[] =
    Array.isArray(data)
      ? (data as unknown[]).map((value) => ({ value }))
      : Object.entries(object(data)).flatMap(([key, values]) =>
          (values as unknown[]).map((value) => ({ value, kind: kinds[key] })),
        );
  const projected: Access[] = [];
  for (const { value, kind } of entries) {
    const entry = projectEntry(value, kind);
    if (!entry) return undefined;
    projected.push(entry);
  }
  return projected;
}
function httpDiagnosis(
  reply: Reply | undefined,
): "transport" | "http-4xx" | "http-5xx" {
  if (reply && reply.status >= 400 && reply.status < 500) return "http-4xx";
  if (reply && reply.status >= 500 && reply.status < 600) return "http-5xx";
  return "transport";
}
/** BR-477: projection is private; only the two diagnostic enums leave it. */
export function accessListing(
  reply: Reply | undefined,
  actor: string,
): Listing {
  const result: Listing = {
    diagnosis: "transport",
    form: "not-run",
    others: [],
  };
  if (!reply || !ok(reply)) {
    result.diagnosis = httpDiagnosis(reply);
    return result;
  }
  const data = reply.raw ? reply.raw.data : reply.data;
  result.form = listingShape(data);
  if (result.form === "other") {
    result.diagnosis = "shape";
    return result;
  }
  if (
    paging(reply.raw ?? (reply as unknown as Record<string, unknown>)) ||
    (!Array.isArray(data) && paging(object(data)))
  ) {
    result.diagnosis = "paging";
    return result;
  }
  const projected = projectEntries(data);
  if (!projected) {
    result.diagnosis = "entry-field";
    return result;
  }
  const own = projected.filter(
    (entry) => entry.access === "user" && String(entry.id) === actor,
  );
  if (own.length === 0) result.diagnosis = "own-access-missing";
  else if (own.length > 1) result.diagnosis = "own-access-multiple";
  else {
    result.diagnosis = "qualified";
    result.others = projected.filter((entry) => entry !== own[0]);
  }
  return result;
}
export function shareReply(reply?: Reply): {
  share: BQualification["share"];
  diagnostic: BQualification["shareResult"];
} {
  if (!reply || !ok(reply))
    return {
      share:
        reply &&
        reply.status >= 400 &&
        reply.status < 500 &&
        reply.status !== 429
          ? "refused"
          : "uncertain",
      diagnostic: "not-run",
    };
  const data = reply.raw ? reply.raw.data : reply.data;
  const value: unknown =
    Array.isArray(data) && data.length === 1 ? data[0] : undefined;
  const item =
    value && typeof value === "object" && !Array.isArray(value)
      ? object(value)
      : {};
  if (!Object.hasOwn(item, "result"))
    return { share: "uncertain", diagnostic: "missing" };
  if (item.result === true)
    return { share: "uncertain", diagnostic: "success" };
  if (item.result === false) return { share: "refused", diagnostic: "failure" };
  return { share: "uncertain", diagnostic: "other" };
}
export function integerActor(value: unknown): number | undefined {
  if (typeof value === "string" && !/^[1-9]\d*$/u.test(value)) return;
  if (typeof value !== "string" && typeof value !== "number") return;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : undefined;
}
type DriveDiagnosis =
  BQualification["userListing"] | BQualification["invitationListing"];
function drivePaging(raw: Record<string, unknown>, count: number) {
  const invalid = (key: string, predicate: (value: unknown) => boolean) =>
    Object.hasOwn(raw, key) && !predicate(raw[key]);
  return (
    count >= 100 ||
    Object.hasOwn(raw, "cursor") ||
    Object.hasOwn(raw, "next") ||
    invalid("has_more", (value) => value === false) ||
    invalid("page", (value) => value === 1) ||
    invalid("pages", (value) => value === 0 || value === 1) ||
    invalid("total", (value) => value === count) ||
    invalid(
      "items_per_page",
      (value) => typeof value === "number" && value > count,
    )
  );
}
function driveEntry(
  value: unknown,
  kind: "users" | "invitations",
): Record<string, unknown> | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return;
  const entry = object(value);
  if (typeof entry.status !== "string") return;
  if (kind === "users") {
    if (!Number.isInteger(entry.id) || typeof entry.role !== "string") return;
    return { id: entry.id, role: entry.role, status: entry.status };
  }
  if (!Number.isInteger(entry.file_id)) return;
  return { status: entry.status, file_id: entry.file_id };
}
export function driveListing(
  reply: Reply | undefined,
  kind: "users" | "invitations",
): { diagnosis: DriveDiagnosis; entries: Record<string, unknown>[] } {
  if (!reply || !ok(reply))
    return { diagnosis: httpDiagnosis(reply), entries: [] };
  const raw = reply.raw ?? (reply as unknown as Record<string, unknown>);
  if (!Array.isArray(raw.data)) return { diagnosis: "shape", entries: [] };
  if (drivePaging(raw, raw.data.length))
    return { diagnosis: "paging", entries: [] };
  const entries: Record<string, unknown>[] = [];
  for (const value of raw.data) {
    const entry = driveEntry(value, kind);
    if (!entry) return { diagnosis: "entry-field", entries: [] };
    entries.push(entry);
  }
  return { diagnosis: "qualified", entries };
}
export function userMembership(
  entries: Record<string, unknown>[],
  actor: string,
): BQualification["userListing"] {
  if (entries.length === 0 || entries.length > 2) return "membership-count";
  const admins = entries.filter((entry) => entry.role === "admin");
  if (
    admins.length !== 1 ||
    admins[0]?.status !== "active" ||
    entries.some((entry) => entry.role !== "admin" && entry.role !== "external")
  )
    return "membership-role-status";
  return String(admins[0].id) === actor ? "qualified" : "membership-admin-id";
}
