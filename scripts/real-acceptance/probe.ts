import { randomBytes } from "node:crypto";
import { array, object } from "./admission.ts";
import type { Operator } from "./operator.ts";
import { childProbes } from "./probe-child.ts";
import {
  providerChecks,
  type ProbeChecks,
  call as requestProbe,
  children,
  good as requireSuccess,
  numeric,
  owned,
  unsupported,
  write,
  TOKEN_FAILURE,
  type ResolvedSetup as Setup,
  type Provider,
  type Journal,
  type ProbeResult,
} from "./probe-protocol.ts";
export { boundary, Journal, TOKEN_FAILURE } from "./probe-protocol.ts";
export type {
  Status,
  Setup,
  ResolvedSetup,
  Params,
  Reply,
  Provider,
  Intent,
  ProbeResult,
} from "./probe-protocol.ts";
async function qualifyLegacy(
  setup: Setup,
  provider: Provider,
  operator: Operator,
  journal: Journal,
  checks: ProbeChecks = providerChecks,
): Promise<ProbeResult> {
  journal.legacy = true;
  const result: ProbeResult = {
    success: false,
    results: {
      identity: "not run",
      inventory: "not run",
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
  let child: number | undefined,
    anchorChanged = false,
    writesAllowed = false,
    writesBlocked = false as boolean; // set inside prepareProbe(); widened so TS does not narrow it to `false`
  let anchorExpected = setup.initial;
  const runName = `qualification-${randomBytes(16).toString("hex")}`;
  const verifyItem = async (id: number, parent: number) =>
    owned(
      requireSuccess(
        await requestProbe(setup, provider, operator, "item", "GET", { id }),
      ).data,
      setup,
      id,
      parent,
    );
  const readAnchor = async () =>
    requireSuccess(
      await requestProbe(setup, provider, operator, "download", "GET", {
        id: setup.anchor,
      }),
    );
  const verifyAnchor = async (text: string) => {
    const item = await verifyItem(setup.anchor, setup.prefix);
    if (item.name !== setup.anchorName || (await readAnchor()).content !== text)
      throw new Error("anchor contradiction");
  };
  const {
    probeChild,
    probeTimestamp,
    removeChildShare,
    disposeChild,
    isDisposed,
  } = childProbes(
    setup,
    provider,
    operator,
    journal,
    result,
    verifyItem,
    checks,
  );
  async function verifyResidualTrash() {
    // Scoped trash must be explicitly complete and every residual must be proven disposed.
    const trash = requireSuccess(
      await requestProbe(setup, provider, operator, "trash-read", "GET", {
        parent: setup.prefix,
      }),
    );
    const residualTrash = array(trash.data);
    if (trash.has_more !== false || residualTrash.length >= 8)
      throw new Error("trash unresolved");
    for (const raw of residualTrash) {
      const item = owned(raw, setup, numeric(object(raw).id), setup.prefix);
      if (
        item.status !== "trashed" ||
        typeof item.name !== "string" ||
        !/^qualification-[a-f0-9]{32}$/u.test(item.name)
      )
        throw new Error("trash unresolved");
      const exact = owned(
        requireSuccess(
          await requestProbe(setup, provider, operator, "trash-read", "GET", {
            id: numeric(item.id),
          }),
        ).data,
        setup,
        numeric(item.id),
        setup.prefix,
      );
      if (exact.status !== "trashed" || exact.name !== item.name)
        throw new Error("trash unresolved");
    }
  }
  async function prepareProbe() {
    result.results.identity = "not qualified";
    result.results.inventory = "not qualified";
    const boundaryResult = await checks.boundary(setup, provider, operator);
    Object.assign(result.results, boundaryResult);

    const root = requireSuccess(
      await requestProbe(setup, provider, operator, "item", "GET", {
        id: setup.prefix,
      }),
    );
    const anchor = requireSuccess(
      await requestProbe(setup, provider, operator, "item", "GET", {
        id: setup.anchor,
      }),
    );
    const rootItem = object(root.data);
    const initial = object(anchor.data);
    const matchesOwner = (item: Record<string, unknown>) =>
      (typeof item.created_by === "string" ||
        typeof item.created_by === "number") &&
      String(item.created_by) === setup.identity.user;
    writesBlocked = !matchesOwner(rootItem) || !matchesOwner(initial);
    if (
      numeric(rootItem.id) !== setup.prefix ||
      numeric(initial.id) !== setup.anchor ||
      initial.parent_id !== setup.prefix
    )
      throw new Error("target contradiction");
    if (
      initial.name !== setup.anchorName ||
      initial.last_modified_at !== setup.modified ||
      (await readAnchor()).content !== setup.initial
    )
      throw new Error("anchor residual");
    const live = await children(setup, provider, operator);
    if (live.length !== 1 || live[0]?.id !== setup.anchor || journal.unresolved)
      throw new Error("restart refused");
  }
  async function createChild() {
    // A lost create may only be reconciled by parent plus the intent's unique name.
    try {
      const created = await write(
        setup,
        provider,
        operator,
        journal,
        "create",
        { parent: setup.prefix, name: runName },
        { name: runName },
        async (reply) => {
          const id = numeric(object(reply.data).id);
          const item = await verifyItem(id, setup.prefix);
          if (id === setup.anchor || item.name !== runName)
            throw new Error("child target contradiction");
          child = id;
          if (result.results.identity === "not qualified")
            result.results.identity = "qualified";
        },
      );
      if (unsupported(created)) {
        result.results.versions = "not qualified";
        result.results.share = "not qualified";
      }
    } catch (error) {
      const matches = (await children(setup, provider, operator)).filter(
        (item) => item.name === runName && item.parent_id === setup.prefix,
      );
      if (matches.length === 1) {
        const id = numeric(matches[0]?.id);
        owned(matches[0], setup, id, setup.prefix);
        if (id !== setup.anchor) child = id;
      }
      throw error;
    }
  }
  async function restoreAnchor() {
    if (
      anchorChanged &&
      journal.entries.some(
        (entry) =>
          entry.route === "upload" &&
          entry.params.id === setup.anchor &&
          entry.state !== "intent",
      )
    ) {
      await verifyItem(setup.anchor, setup.prefix);
      const current = (await readAnchor()).content;
      if (current !== anchorExpected && current !== setup.initial)
        throw new Error("anchor unresolved");
      const restore = await write(
        setup,
        provider,
        operator,
        journal,
        "upload",
        {
          parent: setup.prefix,
          id: setup.anchor,
          name: setup.anchorName,
          conflict: "version",
        },
        setup.initial,
        () => verifyAnchor(setup.initial),
      );
      if (unsupported(restore) || restore.status === 429)
        throw new Error("restore failed");
      const stamp = await write(
        setup,
        provider,
        operator,
        journal,
        "timestamp",
        { id: setup.anchor },
        { last_modified_at: setup.modified },
        async () => {
          if (
            (await verifyItem(setup.anchor, setup.prefix)).last_modified_at !==
            setup.modified
          )
            throw new Error("restore mismatch");
        },
        true,
      );
      if (unsupported(stamp) || stamp.status === 429)
        throw new Error("restore failed");
    }
  }
  async function verifyCleanup() {
    const remaining = await children(setup, provider, operator);
    if (remaining.length !== 1 || remaining[0]?.id !== setup.anchor)
      throw new Error("live cleanup residual");
    await verifyAnchor(setup.initial);
    if (
      (await verifyItem(setup.anchor, setup.prefix)).last_modified_at !==
      setup.modified
    )
      throw new Error("metadata cleanup residual");
  }
  async function probeAnchor() {
    result.results.anchor = "not qualified";
    anchorChanged = true;
    const marker = `${setup.initial}\n${runName}`;
    anchorExpected = marker;
    const anchorWrite = await write(
      setup,
      provider,
      operator,
      journal,
      "upload",
      {
        parent: setup.prefix,
        id: setup.anchor,
        name: setup.anchorName,
        conflict: "version",
      },
      marker,
      () => verifyAnchor(marker),
    );
    result.results.anchor = unsupported(anchorWrite)
      ? "not qualified"
      : "qualified";
    if (unsupported(anchorWrite) || anchorWrite.status === 429) {
      anchorChanged = false;
      throw new Error("anchor unavailable");
    }
  }

  async function guarded(step: () => Promise<void>) {
    try {
      await step();
      return true;
    } catch {
      result.failure = operator.tokenLost
        ? "token invalid or access lost"
        : "probe failed";
      return false;
    }
  }
  async function finalizeProbe() {
    if (!writesAllowed) return;
    if (child === undefined && !anchorChanged) {
      result.cleanup = journal.unresolved ? "unresolved" : "not needed";
      return;
    }
    result.cleanup = "unresolved";
    let shareResolved = true;
    if (child !== undefined) {
      const childId = child;
      if (result.results.versionDelete === "not run")
        result.results.versionDelete = "not qualified";
      shareResolved = await guarded(() => removeChildShare(childId));
      await guarded(() => disposeChild(childId));
    }
    const restored = await guarded(restoreAnchor);
    const verified = await guarded(verifyCleanup);
    const disposed = child === undefined || isDisposed();
    if (shareResolved && restored && verified && disposed) {
      result.cleanup =
        child === undefined || result.results.trashPurge === "qualified"
          ? "clean"
          : "retained trash/history";
      journal.unresolved = false;
    } else journal.unresolved = true;
  }

  try {
    await prepareProbe();
    await verifyResidualTrash();
    if (writesBlocked) {
      for (const probe of [
        "anchor",
        "versions",
        "share",
        "trash",
        "timestamp",
        "versionDelete",
        "trashPurge",
      ]) {
        result.results[probe] = "not qualified";
      }
      result.failure = "refused";
      return result;
    }
    writesAllowed = true;
    operator.reserve(64, 32);
    await createChild();
    if (child === undefined) throw new Error("child not qualified");
    result.results.anchor = "not run";
    await probeTimestamp(child);
    if (result.results.timestamp === "qualified") await probeAnchor();
    await probeChild(child);
    result.failure = "none";
  } catch (error) {
    result.failure =
      operator.tokenLost ||
      (error instanceof Error && error.message === TOKEN_FAILURE)
        ? "token invalid or access lost"
        : "probe failed";
  } finally {
    await operator.cleanup();
    await finalizeProbe();
  }
  if (operator.tokenLost) result.failure = "token invalid or access lost";
  result.success =
    result.failure === "none" &&
    !operator.rateLimited &&
    result.cleanup !== "unresolved" &&
    !journal.unresolved;
  return result;
}

import { qualifyDiscovered } from "./probe-discovery.ts";
export async function qualify(
  setup: import("./probe-protocol.ts").Setup,
  provider: Provider,
  operator: Operator,
  journal: Journal,
  checks?: ProbeChecks,
) {
  // Abstract protocol checks remain injectable for isolated state-machine rehearsals.
  // The actual launcher always uses discovered, token-only production checks.
  if (checks && "drive" in setup)
    return qualifyLegacy(setup, provider, operator, journal, checks);
  return qualifyDiscovered(setup, provider, operator, journal);
}
