import { v2Composition } from "./v2-double.ts";
import { ACTION_ATTEMPTS } from "../../scripts/real-acceptance/v3-protocol.ts";
import type { Alias } from "../../scripts/real-acceptance/operator.ts";

export type BoundaryAction =
  | "prefix"
  | "child"
  | "directory"
  | "create"
  | "timestamp"
  | "upload"
  | "share"
  | "version-delete"
  | "share-delete"
  | "trash"
  | "trash-purge";
const cleanupActions = new Set(["share-delete", "trash", "trash-purge"]);
const total = (c: ReturnType<typeof v2Composition>) =>
  c.operator.metrics().reduce((sum, row) => sum + row.count, 0);

/** Locate the real action entry on a clean run, then pad its allocation. */
export async function boundaryComposition(
  action: BoundaryAction,
  short: number,
) {
  const reference = v2Composition({ bootstrap: true, privateMarker: true });
  const reservations: {
    attempts: number;
    cleanup: number;
    index: number;
  }[] = [];
  const reserve = reference.operator.reserve.bind(reference.operator);
  reference.operator.reserve = (attempts, cleanup) => {
    if (attempts > 2)
      reservations.push({ attempts, cleanup, index: reference.calls.length });
    reserve(attempts, cleanup);
  };
  await reference.summary();
  const route: Alias =
    action === "prefix" ? "directory" : action === "child" ? "create" : action;
  const entry = reservations.find(({ attempts, index }) => {
    const nextWrite = reference.calls
      .slice(index)
      .find((x) => x.method !== "GET");
    return (
      attempts === ACTION_ATTEMPTS[action] &&
      nextWrite?.route === route &&
      reference.calls[index]?.route === "item"
    );
  });
  if (!entry || entry.index === 0) throw new Error("boundary not reached");
  const enclosing = reservations
    .slice(0, reservations.indexOf(entry))
    .filter(({ index }) => index === entry.index);
  const admitted: { attempts: number; cleanup: number }[] = [];
  const c = v2Composition({ bootstrap: true, privateMarker: true });
  const cleanupPhase = cleanupActions.has(action);
  const cap = cleanupPhase ? 48 : 128;
  const remaining = ACTION_ATTEMPTS[action] - short;
  let baseline = 0;
  let probe = 0;
  const cleanup = c.operator.cleanup.bind(c.operator);
  c.operator.cleanup = async () => {
    probe = total(c);
    if (cleanupPhase) baseline = probe;
    await cleanup();
  };
  let padded = false;
  const request = c.provider.request.bind(c.provider);
  c.provider.request = async (...args) => {
    const reply = await request(...args);
    if (!padded && c.calls.length === entry.index) {
      padded = true;
      // Bootstrap/child admission and their nested mutation share a call index.
      // Admit the enclosing phase before injecting artificial intervening spend,
      // so its larger reservation cannot mask the mutation's own boundary.
      for (const reservation of enclosing) {
        actualReserve(reservation.attempts, reservation.cleanup);
        admitted.push(reservation);
      }
      // Metrics omit the provider call still in flight; it settles after return.
      while (total(c) < baseline + cap - remaining - 1)
        await c.operator.call("init", "GET", () =>
          Promise.resolve({ status: 200 }),
        );
    }
    return reply;
  };
  const actualReserve = c.operator.reserve.bind(c.operator);
  let entered = false;
  const watch = { observing: false };
  let end = entry.index;
  let count = -1;
  const delegatedAttempts =
    action === "prefix"
      ? ACTION_ATTEMPTS.directory
      : action === "child"
        ? ACTION_ATTEMPTS.create
        : 0;
  c.operator.reserve = (attempts, reservedCleanup) => {
    const prepaid = admitted[0];
    if (
      c.calls.length === entry.index &&
      prepaid?.attempts === attempts &&
      prepaid.cleanup === reservedCleanup
    ) {
      admitted.shift();
      return;
    }
    if (
      watch.observing &&
      attempts > 2 &&
      !(c.calls.length === entry.index && attempts === delegatedAttempts)
    ) {
      end = c.calls.length;
      watch.observing = false;
    }
    if (
      !entered &&
      padded &&
      c.calls.length === entry.index &&
      attempts === entry.attempts
    ) {
      entered = true;
      watch.observing = true;
      count = total(c) - baseline;
    }
    actualReserve(attempts, reservedCleanup);
  };
  const summary = await c.summary();
  if (watch.observing) end = c.calls.length;
  return {
    ...c,
    summary,
    probe,
    count,
    remaining,
    entered,
    actionCalls: c.calls.slice(entry.index, end),
    laterWrites: c.writes.filter((x) => x.route === route),
  };
}
