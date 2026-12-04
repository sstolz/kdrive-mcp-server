import type { Reply } from "./probe-protocol.ts";

export const MUTATIONS = [
  "b-directory",
  "b-share",
  "b-access-delete",
  "b-trash",
  "b-trash-purge",
  "directory",
  "create",
  "upload",
  "timestamp",
  "share",
  "share-delete",
  "version-delete",
  "trash",
  "trash-purge",
] as const;
export const FAILURE_CLASSES = [
  "400",
  "401",
  "403",
  "404",
  "405",
  "409",
  "413",
  "415",
  "422",
  "429",
  "5xx",
  "other",
  "none",
] as const;
export type MutationFailures = Partial<
  Record<(typeof MUTATIONS)[number], (typeof FAILURE_CLASSES)[number]>
>;
export const ABSENCE_FORMS = [
  "not-run",
  "http-404",
  "null-data",
  "http-4xx",
  "http-5xx",
  "object-data",
  "other-2xx",
  "other-status",
  "none",
] as const;
export type ShareAbsence = (typeof ABSENCE_FORMS)[number];
export const CLEANUP_ABSENCE_FORMS = [
  "not-run",
  "http-404",
  "null-data",
  "not-proven",
] as const;
export type CleanupAbsence = (typeof CLEANUP_ABSENCE_FORMS)[number];
export const SHARE_BODY = Object.freeze({
  right: "public",
  can_download: true,
  can_edit: false,
  can_see_stats: null,
});
export function envelope(reply: Reply) {
  return (reply.raw?.result ?? reply.result) === "success";
}
export function definite(reply: Reply) {
  return reply.status >= 200 && reply.status < 300 && envelope(reply);
}
export function linkId(reply: Reply): string | undefined {
  const data = reply.data;
  if (!data || typeof data !== "object" || Array.isArray(data))
    return undefined;
  const value = (data as Record<string, unknown>).file_id;
  if (
    (Number.isSafeInteger(value) && Number(value) > 0) ||
    (typeof value === "string" && /^\d+$/u.test(value))
  )
    return String(value);
  return undefined;
}
export function shareAbsence(reply?: Reply): ShareAbsence {
  if (!reply) return "none";
  if (reply.status === 404) return "http-404";
  if (reply.status >= 400 && reply.status < 500) return "http-4xx";
  if (reply.status >= 500 && reply.status < 600) return "http-5xx";
  if (reply.status >= 200 && reply.status < 300) {
    if (envelope(reply) && reply.data === null) return "null-data";
    if (
      envelope(reply) &&
      reply.data &&
      typeof reply.data === "object" &&
      !Array.isArray(reply.data)
    )
      return "object-data";
    return "other-2xx";
  }
  return "other-status";
}
export const absent = (form: ShareAbsence): form is "http-404" | "null-data" =>
  form === "http-404" || form === "null-data";

function mutationSucceeded(alias: (typeof MUTATIONS)[number], reply: Reply) {
  if (alias !== "b-share") return definite(reply);
  const data = reply.raw ? reply.raw.data : reply.data;
  return (
    reply.status >= 200 &&
    reply.status < 300 &&
    Array.isArray(data) &&
    data.length === 1 &&
    (data[0] as Record<string, unknown> | null | undefined)?.result === true
  );
}
export function recordFailure(
  failures: MutationFailures,
  alias: (typeof MUTATIONS)[number],
  reply?: Reply,
) {
  const emptyDelete =
    alias.endsWith("delete") ||
    alias === "trash" ||
    alias === "trash-purge" ||
    alias === "b-trash" ||
    alias === "b-trash-purge";
  if (
    reply &&
    (mutationSucceeded(alias, reply) ||
      (emptyDelete &&
        reply.status >= 200 &&
        reply.status < 300 &&
        reply.raw === undefined &&
        reply.result === undefined &&
        reply.data === undefined &&
        reply.emptyBody !== false))
  )
    return;
  if (failures[alias] !== undefined) return;
  const status = reply?.status;
  if (status === undefined) failures[alias] = "none";
  else if (status >= 500 && status < 600) failures[alias] = "5xx";
  else {
    const fixed = FAILURE_CLASSES.find((value) => value === String(status));
    failures[alias] = fixed ?? "other";
  }
}
/** D14: reserve every action before its first read, including reconciliation. */
export const ACTION_ATTEMPTS = {
  prefix: 86,
  child: 58,
  directory: 13,
  create: 18,
  timestamp: 8,
  upload: 7,
  share: 6,
  "version-delete": 6,
  reconcile: 11,
  shareAction: 7,
  shareCleanup: 7,
  "share-delete": 6,
  trash: 6,
  control: 10,
  "trash-purge": 6,
  restore: 10,
  listing: 8,
} as const;
