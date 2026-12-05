import { object, array } from "../real-acceptance/admission.ts";
import { Session, RateLimitBound, type Target } from "./session.ts";
export interface View {
  firstSeenSeconds: number | "never";
  firstAbsentSeconds: number | "never";
  statusClasses: string[];
  matchedDriveRelation?: "owner-drive" | "other";
}
export function newViews(): Record<"V1" | "V2" | "V3", View> {
  const view = (): View => ({
    firstSeenSeconds: "never",
    firstAbsentSeconds: "never",
    statusClasses: [],
  });
  return { V1: view(), V2: view(), V3: view() };
}
export interface AccessSummary {
  present: "yes" | "no" | "unknown";
  status: string;
  statusClasses: string[];
}
function add(values: string[], status: string) {
  if (!values.includes(status)) values.push(status);
}
export async function accessSummary(
  s: Session,
  b: Target,
  user: number,
  summary: AccessSummary,
) {
  try {
    const reply = await s.call(
      "B",
      "access",
      { drive: b.drive, id: b.file },
      undefined,
      (status) => {
        add(summary.statusClasses, status);
      },
    );
    if (reply.status !== 200 || reply.data === undefined) return;
    const data = reply.data;
    const entries = Array.isArray(data)
      ? (data as unknown[])
      : array(object(data).users);
    const matches = entries
      .map(object)
      .filter(
        (entry) =>
          Number(entry.id) === user &&
          (entry.access === undefined || entry.access === "user"),
      );
    summary.present = matches.length > 0 ? "yes" : "no";
    const value = matches[0]?.status;
    // Enum-like values only; no identifiers, arbitrary labels or account data.
    summary.status =
      typeof value === "string" &&
      /^[a-z][a-z_-]{0,23}$/u.test(value) &&
      !s.client.sensitiveValues?.some((secret) => value.includes(secret))
        ? value
        : "other";
  } catch (error) {
    if (error instanceof RateLimitBound) throw error;
  }
}
export interface PollOptions {
  phase: "appearance" | "revocation";
  started: number;
  tick(): void;
  access?(): Promise<void>;
}
export async function poll(
  s: Session,
  a: Target,
  b: Target,
  views: ReturnType<typeof newViews>,
  options: PollOptions,
) {
  const { phase, started } = options;
  let consecutive = 0;
  for (
    let count = 0;
    count <= 36 && s.clock.now() - started <= 180000;
    count++
  ) {
    options.tick();
    if (count === 0) await options.access?.();
    const states: (boolean | undefined)[] = [];
    for (const key of ["V1", "V2", "V3"] as const) {
      const view = views[key];
      const seen = await sample(s, a, b, key, view);
      const seconds = Math.round((s.clock.now() - started) / 1000);
      recordTime(view, phase, seen, seconds);
      states.push(seen);
    }
    const desired = phase === "appearance";
    consecutive = states.every((state) => state === desired)
      ? consecutive + 1
      : 0;
    if (consecutive >= 2) return;
    const remaining = 180000 - (s.clock.now() - started);
    if (remaining <= 0) return;
    await s.clock.sleep(Math.min(5000, remaining));
  }
}

async function sample(
  s: Session,
  a: Target,
  b: Target,
  key: "V1" | "V2" | "V3",
  view: View,
): Promise<boolean | undefined> {
  let lastStatus = "";
  const observe = (status: string) => {
    lastStatus = status;
    add(view.statusClasses, status);
  };
  try {
    return key === "V3"
      ? await sampleDirect(s, b, observe)
      : await sampleListing(s, a, b, key, view, observe);
  } catch (error) {
    if (error instanceof RateLimitBound) throw error;
    // A listing-route error never proves absence; only the direct read does.
    if (key === "V3" && (lastStatus === "403" || lastStatus === "404"))
      return false;
    return undefined;
  }
}
async function sampleDirect(
  s: Session,
  b: Target,
  observe: (status: string) => void,
): Promise<boolean | undefined> {
  const reply = await s.call(
    "A",
    "item",
    { drive: b.drive, id: b.file },
    undefined,
    observe,
  );
  if (reply.status === 403 || reply.status === 404) return false;
  if (reply.status !== 200) return;
  const item = object(reply.data);
  return item.id === b.file && item.drive_id === b.drive ? true : undefined;
}
async function sampleListing(
  s: Session,
  a: Target,
  b: Target,
  key: "V1" | "V2",
  view: View,
  observe: (status: string) => void,
) {
  const items = await s.list(
    "A",
    key === "V1" ? "unscoped" : "scoped",
    { drive: a.drive },
    observe,
  );
  const matches = items.filter((item) => item.id === b.file);
  const seen = matches.some((item) => item.drive_id === b.drive);
  if (seen) view.matchedDriveRelation = "owner-drive";
  else if (matches.length && view.matchedDriveRelation === undefined)
    view.matchedDriveRelation = "other";
  return seen;
}
function recordTime(
  view: View,
  phase: "appearance" | "revocation",
  seen: boolean | undefined,
  seconds: number,
) {
  if (
    phase === "appearance" &&
    seen === true &&
    view.firstSeenSeconds === "never"
  )
    view.firstSeenSeconds = seconds;
  if (
    phase === "revocation" &&
    seen === false &&
    view.firstAbsentSeconds === "never"
  )
    view.firstAbsentSeconds = seconds;
}
