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
  invitation: [
    "not-run",
    "accepted",
    "pending",
    "rejected",
    "cancelled",
    "already-exists",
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
  revocation: ["not-run", "proven", "not-proven"],
  cleanup: ["not-run", "clean", "unresolved"],
  preconditions: [
    "not-run",
    "met",
    "marker-check-failed",
    "share-check-failed",
  ],
  invitationResult: [
    "not-run",
    "success",
    "already-exists",
    "asynchronous",
    "other",
    "missing",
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
export type BSetup = "absent" | "partial" | "invalid" | "present";
export function bSetup(token?: string, email?: string): BSetup {
  if (!token && !email) return "absent";
  if (!token || !email) return "partial";
  return email.length >= 3 &&
    email.length <= 254 &&
    email.split("@").length === 2 &&
    !/[\s\p{Cc}]/u.test(email)
    ? "present"
    : "invalid";
}
export function emptyB(): BQualification {
  return {
    boundary: "not-run",
    identityBinding: "not-attempted",
    distinctAccounts: "not-run",
    invitation: "not-run",
    actorMatch: "not-run",
    aVisibility: "not-run",
    revocation: "not-run",
    cleanup: "not-run",
    preconditions: "not-run",
    invitationResult: "not-run",
    accessListing: "not-run",
    listingForm: "not-run",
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
    q.invitation === "accepted" &&
    q.actorMatch === "yes" &&
    q.aVisibility === "visible-write" &&
    q.revocation === "proven" &&
    q.cleanup === "clean" &&
    lost === "none" &&
    !rateLimited
  );
}
export const bound = (binding?: IdentityBinding) =>
  binding === "init-match" || binding === "first-create-bound";
function asciiEmail(value: string) {
  let start = 0,
    end = value.length;
  const whitespace = (code: number) => code === 32 || (code >= 9 && code <= 13);
  while (start < end && whitespace(value.charCodeAt(start))) start++;
  while (end > start && whitespace(value.charCodeAt(end - 1))) end--;
  return value
    .slice(start, end)
    .replaceAll(/[A-Z]/gu, (letter) => letter.toLowerCase());
}
export const sameEmail = (left: string, right: string) =>
  asciiEmail(left) === asciiEmail(right);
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
function httpDiagnosis(reply: Reply | undefined): Listing["diagnosis"] {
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
export function invitationReply(reply?: Reply): {
  invitation: BQualification["invitation"];
  diagnostic: BQualification["invitationResult"];
} {
  if (!reply || !ok(reply))
    return {
      invitation:
        reply &&
        reply.status >= 400 &&
        reply.status < 500 &&
        reply.status !== 429
          ? "refused"
          : "uncertain",
      diagnostic: "not-run",
    };
  const data = reply.raw ? reply.raw.data : reply.data;
  const value =
    Array.isArray(data) && data.length === 1
      ? (data as unknown[])[0]
      : undefined;
  const item =
    value && typeof value === "object" && !Array.isArray(value)
      ? object(value)
      : {};
  return invitationDiagnostic(item);
}
function invitationDiagnostic(
  item: Record<string, unknown>,
): ReturnType<typeof invitationReply> {
  if (typeof item.result !== "string")
    return { invitation: "uncertain", diagnostic: "missing" };
  if (item.result === "success")
    return { invitation: "uncertain", diagnostic: "success" };
  if (item.result === "error" && item.message === "error_already_exist")
    return { invitation: "already-exists", diagnostic: "already-exists" };
  if (item.result === "asynchronous")
    return { invitation: "uncertain", diagnostic: "asynchronous" };
  return { invitation: "refused", diagnostic: "other" };
}
