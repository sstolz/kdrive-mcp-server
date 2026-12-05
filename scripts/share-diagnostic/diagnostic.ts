import { shareReply } from "../real-acceptance/b-protocol.ts";
import {
  Session,
  realClock,
  requireSuccess,
  type Clock,
  type Target,
} from "./session.ts";
import { Cleaner } from "./cleanup.ts";
import { newViews, poll, accessSummary, type AccessSummary } from "./poll.ts";
import { validateMetadata, type Client, type Metadata } from "./protocol.ts";
export async function runDiagnostic(
  client: Client,
  metadata: Metadata,
  clock: Clock = realClock,
  journal?: (event: unknown) => void,
) {
  validateMetadata(metadata);
  const session = new Session(client, clock, journal),
    cleaner = new Cleaner(session);
  const result = {
    schemaVersion: 1,
    ...metadata,
    date: clock.date().toISOString(),
    preconditions: "not-run" as "not-run" | "met" | "refused",
    failureReason: "none",
    stepStatusClasses: session.steps,
    shareResult: "not-run" as string,
    access: {
      present: "unknown",
      status: "other",
      statusClasses: [],
    } as AccessSummary,
    views: newViews(),
    rateLimitCount: 0,
    appearancePolls: 0,
    revocationPolls: 0,
    cleanup: cleaner.result,
  };
  let a: Target | undefined,
    b: Target | undefined,
    user = 0;
  let shareAttempted = false,
    revoked = false;
  try {
    const name = `diag-${metadata.runId}-${metadata.attempt}`;
    a = await session.discover("A", name + "-a");
    b = await session.discover("B", name);
    if (a.drive === b.drive || a.actor === b.actor)
      throw new Error("distinct accounts required");
    if (
      (await session.list("B", "children", { drive: b.drive, id: b.marker }))
        .length
    )
      throw new Error("marker not empty");
    if (
      (await session.list("A", "unscoped", {})).some(
        (item) => item.drive_id === b?.drive,
      )
    )
      throw new Error("existing received share");
    if (
      (
        await session.list("A", "children", { drive: a.drive, id: a.marker })
      ).some((item) => item.name === a?.name)
    )
      throw new Error("name collision");
    result.preconditions = "met";
    user = await session.create(a);
    await cleaner.dispose(a);
    if (!a.disposed) throw new Error("identity temporary cleanup failed");
    await session.create(b);
    shareAttempted = true;
    const reply = await session.call(
      "B",
      "share",
      { drive: b.drive, id: b.file },
      { user_ids: [user], right: "write" },
    );
    const sharedAt = clock.now();
    result.shareResult = shareReply(reply).diagnostic;
    requireSuccess(reply);
    const sharer = b;
    await poll(session, a, b, result.views, {
      phase: "appearance",
      started: sharedAt,
      tick: () => {
        result.appearancePolls++;
      },
      access: () => accessSummary(session, sharer, user, result.access),
    });
    const success = await cleaner.step("b-revoke", async () => {
      requireSuccess(
        await session.call("B", "revoke", {
          drive: sharer.drive,
          id: sharer.file,
          user,
        }),
      );
    });
    revoked = success;
    if (success)
      await poll(session, a, b, result.views, {
        phase: "revocation",
        started: clock.now(),
        tick: () => {
          result.revocationPolls++;
        },
      });
  } catch (error) {
    result.failureReason = failureReason(error);
    if (result.preconditions !== "met") result.preconditions = "refused";
    session.record("diagnostic", "incomplete");
  } finally {
    session.cleanup = true;
    if (shareAttempted && !revoked && b) {
      const target = b;
      await cleaner.step("b-revoke", async () => {
        requireSuccess(
          await session.call("B", "revoke", {
            drive: target.drive,
            id: target.file,
            user,
          }),
        );
      });
    }
    if (b) await cleaner.dispose(b);
    if (a) await cleaner.dispose(a);
    result.rateLimitCount = session.rateLimits;
  }
  return result;
}
export type Summary = Awaited<ReturnType<typeof runDiagnostic>>;
/** Output consists only of constructed metadata, numeric measurements and classes. */
export function renderSummary(summary: Summary) {
  return JSON.stringify(summary, null, 2) + "\n";
}

/** Constant, identifier-free error messages; anything else is reported as `other`. */
const REASONS = new Set([
  "children contradiction",
  "create identity contradiction",
  "creation unresolved",
  "distinct accounts required",
  "drive refused",
  "existing received share",
  "identity contradiction",
  "identity refused",
  "init refused",
  "item contradiction",
  "listing bound",
  "listing contradiction",
  "listing incomplete",
  "marker ambiguous",
  "marker not empty",
  "name collision",
  "owner contradiction",
  "Private ambiguous",
  "request failed",
  "request refused",
  "time bound",
  "transport failed",
  "two tokens required",
  "write rate limited",
]);
function failureReason(error: unknown) {
  return error instanceof Error && REASONS.has(error.message)
    ? error.message
    : "other";
}
