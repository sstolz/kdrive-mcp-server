import { object } from "./admission.ts";
import { type Operator } from "./operator.ts";
import {
  call,
  good,
  numeric,
  owned,
  unsupported,
  write,
  TOKEN_FAILURE,
  type Setup,
  type Provider,
  type Journal,
  type Reply,
  type ProbeResult,
  type ProbeChecks,
} from "./probe-protocol.ts";
export function childProbes(
  setup: Setup,
  provider: Provider,
  operator: Operator,
  journal: Journal,
  result: ProbeResult,
  verifyItem: (id: number, parent: number) => Promise<Record<string, unknown>>,
  checks: ProbeChecks,
) {
  async function probeVersionDeletion(childId: number, version: Reply) {
    const versions = checks.versions(version);
    const versionId = versions?.[0];
    if (result.results.versions === "qualified" && versionId !== undefined) {
      const removal = await write(
        setup,
        provider,
        operator,
        journal,
        "version-delete",
        { id: childId, version: versionId },
        undefined,
        async () => {
          const check = good(
            await call(setup, provider, operator, "versions", "GET", {
              id: childId,
            }),
          );
          const remaining = checks.versions(check);
          if (!remaining || remaining.includes(versionId))
            throw new Error("version deletion contradiction");
        },
      );
      if (removal.status === 429) throw new Error("rate limited");
      result.results.versionDelete = unsupported(removal)
        ? "not qualified"
        : "qualified";
    } else result.results.versionDelete = "not qualified";
  }
  async function probeTimestamp(childId: number) {
    const stamp = setup.modified + 1;
    const setter = await write(
      setup,
      provider,
      operator,
      journal,
      "timestamp",
      { id: childId },
      { last_modified_at: stamp },
      async () => {
        if (
          (await verifyItem(childId, setup.prefix)).last_modified_at !== stamp
        )
          throw new Error("timestamp contradiction");
      },
    );
    if (setter.status === 429) throw new Error("rate limited");
    result.results.timestamp = unsupported(setter)
      ? "not qualified"
      : "qualified";
  }
  async function probeShare(childId: number) {
    const share = await write(
      setup,
      provider,
      operator,
      journal,
      "share",
      { id: childId },
      { enabled: true },
      async () => {
        const reply = good(
          await call(setup, provider, operator, "share", "GET", {
            id: childId,
          }),
        );
        if (checks.share(reply) !== true)
          throw new Error("share contradiction");
      },
    );
    if (share.status === 429) throw new Error("rate limited");
    result.results.share = unsupported(share) ? "not qualified" : "qualified";
  }
  async function probeChild(childId: number) {
    await verifyItem(childId, setup.prefix);
    // Probe routes are deliberately independent; an unsupported candidate is measured, not inferred.
    const childItem = await verifyItem(childId, setup.prefix);
    if (typeof childItem.name !== "string")
      throw new Error("child name contradiction");
    const versionWrite = await write(
      setup,
      provider,
      operator,
      journal,
      "upload",
      {
        parent: setup.prefix,
        id: childId,
        name: childItem.name,
        conflict: "version",
      },
      "qualification-version",
      async (reply) => {
        if (numeric(object(reply.data).id) !== childId)
          throw new Error("version target contradiction");
        if (
          good(
            await call(setup, provider, operator, "download", "GET", {
              id: childId,
            }),
          ).content !== "qualification-version"
        )
          throw new Error("version readback contradiction");
      },
    );
    if (versionWrite.status === 429) throw new Error("rate limited");
    const version = await call(setup, provider, operator, "versions", "GET", {
      id: childId,
    });
    if (version.status === 401) throw new Error(TOKEN_FAILURE);
    if (!unsupported(version)) good(version);
    result.results.versions =
      !unsupported(version) && checks.versions(version) !== undefined
        ? "qualified"
        : "not qualified";
    await probeShare(childId);
    await probeVersionDeletion(childId, version);
  }
  async function removeChildShare(childId: number) {
    const intent = journal.entries
      .filter((entry) => entry.route === "share" && entry.params.id === childId)
      .at(-1);
    if (!intent || intent.state === "intent") return;
    // An acknowledged unsupported/rate-limited POST is definite non-execution.
    if (intent.state === "ack" && result.results.share !== "qualified") return;
    const existing = await call(setup, provider, operator, "share", "GET", {
      id: childId,
    });
    if (existing.status === 404) return;
    if (checks.share(good(existing)) === false) return;
    const removal = await write(
      setup,
      provider,
      operator,
      journal,
      "share-delete",
      { id: childId },
      undefined,
      async () => {
        const check = await call(setup, provider, operator, "share", "GET", {
          id: childId,
        });
        if (check.status !== 404 && checks.share(good(check)) !== false)
          throw new Error("share removal contradiction");
      },
    );
    if (unsupported(removal)) {
      result.results.share = "not qualified";
      throw new Error("cleanup not executed");
    }
    if (removal.status === 429) throw new Error("cleanup not executed");
  }

  let disposed = false;
  async function disposeChild(childId: number) {
    result.results.trashPurge = "not qualified";
    const reply = await write(
      setup,
      provider,
      operator,
      journal,
      "trash",
      { id: childId },
      undefined,
      async () => {
        const trashed = good(
          await call(setup, provider, operator, "trash-read", "GET", {
            id: childId,
          }),
        );
        owned(trashed.data, setup, childId, setup.prefix);
        if (object(trashed.data).status !== "trashed")
          throw new Error("trash contradiction");
      },
    );
    if (unsupported(reply)) {
      result.results.trash = "not qualified";
      throw new Error("cleanup not executed");
    }
    if (reply.status === 429) throw new Error("cleanup not executed");
    result.results.trash = "qualified";
    disposed = true;
    const purge = await write(
      setup,
      provider,
      operator,
      journal,
      "trash-purge",
      { id: childId },
      undefined,
      async () => {
        const absent = await call(
          setup,
          provider,
          operator,
          "trash-read",
          "GET",
          {
            id: childId,
          },
        );
        if (absent.status !== 404) throw new Error("purge contradiction");
      },
    );
    if (purge.status === 429) throw new Error("cleanup not executed");
    result.results.trashPurge = unsupported(purge)
      ? "not qualified"
      : "qualified";
  }
  return {
    probeChild,
    probeTimestamp,
    removeChildShare,
    disposeChild,
    isDisposed: () => disposed,
  };
}
