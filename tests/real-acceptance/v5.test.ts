import { expect, it, vi } from "vitest";
import { bComposition } from "./b-double.ts";
import {
  BProbe,
  newBState,
  validateBMutation,
  type BState,
} from "../../scripts/real-acceptance/b-probe.ts";
import {
  Operator,
  OperatorBound,
} from "../../scripts/real-acceptance/operator.ts";
import { Journal } from "../../scripts/real-acceptance/probe.ts";
import { B_ENUMS } from "../../scripts/real-acceptance/b-protocol.ts";
import { validateSummary } from "../../scripts/real-acceptance/evidence-schema.ts";
import { publish } from "../../scripts/real-acceptance/evidence.ts";
import { githubDouble } from "./support.ts";

function revocationRead(c: ReturnType<typeof bComposition>) {
  return (
    c.writes.some((x) => x.route === "b-access-delete") &&
    !c.operator.snapshot().bFinalizing
  );
}

it.each([200, 401, 403, 404, 503, 429, 302, "transport", "timeout"])(
  "TestBR461_v5_two_secret_admission_and_b_setup post-denial init %s",
  async (fault) => {
    const c = bComposition();
    const reads: number[] = [],
      inits: number[] = [];
    c.before.push((x) => {
      if (
        x.route === "b-item" &&
        x.token === c.setup.token &&
        revocationRead(c)
      )
        reads.push(c.operator.time.now());
    });
    c.a.before.push((x) => {
      if (x.route !== "init") return;
      inits.push(c.operator.time.now());
      if (!revocationRead(c)) return;
      if (fault === "timeout") {
        void c.operator.time.sleep(5000);
        throw new Error("synthetic-init-timeout");
      }
      if (fault === "transport") throw new Error("synthetic-init-transport");
      return { status: Number(fault) };
    });
    const summary = await c.summary();
    expect(summary.bQualification).toMatchObject({
      revocation: fault === 200 ? "proven" : "not-proven",
      denialClass: "401",
      aListing: "listed",
    });
    expect(summary.tokenLostAccount).toBe(fault === 401 ? "A" : "none");
    expect(reads).toHaveLength(1);
    // BR-467 v6: discovery, separate post-grant role read, post-denial liveness.
    expect(inits).toHaveLength(3);
    expect(inits[2]! - reads[0]!).toBe(1200);
  },
);

it.each(["429", "wrong-id", "wrong-drive", "wrong-type"])(
  "TestBR478_v4_b_revocation_and_cleanup_proof no denial retry %s",
  async (fault) => {
    const c = bComposition();
    const reads: number[] = [];
    let revokedAt = 0;
    c.before.push((x) => {
      if (x.route === "b-access-delete" && !c.operator.snapshot().bFinalizing)
        revokedAt = c.operator.time.now();
      if (
        x.route !== "b-item" ||
        x.token !== c.setup.token ||
        !revocationRead(c)
      )
        return;
      reads.push(c.operator.time.now());
      return fault === "429"
        ? { status: 429 }
        : {
            status: 200,
            data: {
              id: fault === "wrong-id" ? 89 : c.folder(),
              drive_id: fault === "wrong-drive" ? 303 : 202,
              type: fault === "wrong-type" ? "file" : "dir",
            },
          };
    });
    const summary = await c.summary();
    expect(reads).toEqual([revokedAt + 2400]);
    // BR-467 v6 adds one separate post-grant init.
    expect(c.a.calls.filter((x) => x.route === "init")).toHaveLength(2);
    expect(summary.bQualification).toMatchObject({
      revocation: "not-proven",
      denialClass: "none",
      aListing: "listed",
    });
    expect(summary.tokenLostAccount).toBe("none");
  },
);

it.each(["timeout", "transport", "503"])(
  "TestBR478_v4_b_revocation_and_cleanup_proof slow failure window before read cap %s",
  async (fault) => {
    const c = bComposition();
    const reads: number[] = [],
      durations: number[] = [];
    let revokedAt = 0;
    c.before.push((x) => {
      if (x.route === "b-access-delete" && !c.operator.snapshot().bFinalizing)
        revokedAt = c.operator.time.now();
      if (
        x.route !== "b-item" ||
        x.token !== c.setup.token ||
        !revocationRead(c)
      )
        return;
      reads.push(c.operator.time.now() - revokedAt);
      const duration = Math.min(
        5000,
        revokedAt + 60_000 - c.operator.time.now(),
      );
      durations.push(duration);
      void c.operator.time.sleep(duration);
      if (fault === "503") return { status: 503 };
      throw new Error(`synthetic-denial-${fault}`);
    });
    const summary = await c.summary();
    expect(reads).toEqual(
      Array.from({ length: 10 }, (_, i) => 2400 + i * 6200),
    );
    expect(durations).toEqual([...Array<number>(9).fill(5000), 1800]);
    // BR-467 v6 adds one separate post-grant init.
    expect(c.a.calls.filter((x) => x.route === "init")).toHaveLength(2);
    expect(summary.bQualification).toMatchObject({
      revocation: "not-proven",
      denialClass: "none",
      aListing: "listed",
    });
    expect(summary.tokenLostAccount).toBe("none");
  },
);

it.each(["other-item", "wrong-type", "incomplete", "later-failure"])(
  "TestBR477_v4_b_share_and_a_visibility listing proof %s",
  async (fault) => {
    const c = bComposition();
    let pages = 0;
    c.before.push((x) => {
      if (x.route !== "shared-with-me" || !c.folder()) return;
      pages++;
      if (x.params.cursor) return { status: 503 };
      return {
        status: 200,
        data: [
          {
            id:
              fault === "other-item" || fault === "later-failure"
                ? 89
                : c.folder(),
            drive_id: 202,
            type: fault === "wrong-type" ? "file" : "dir",
          },
        ],
        has_more: fault === "incomplete" || fault === "later-failure",
        cursor: "synthetic-next",
      };
    });
    const summary = await c.summary();
    expect(summary.bQualification).toMatchObject({
      aListing: fault === "incomplete" ? "unverified" : "contradiction",
      aVisibility: fault === "incomplete" ? "visible-write" : "contradiction",
    });
    // A known contradiction stops before the failing later page can mask it.
    expect(pages).toBe(fault === "incomplete" ? 2 : 1);
  },
);

it.each(["same-page", "later-page"])(
  "TestBR477_v4_b_share_and_a_visibility duplicate after malformed %s",
  async (fault) => {
    const c = bComposition();
    let pages = 0;
    c.before.push((x) => {
      if (x.route !== "shared-with-me" || !c.folder()) return;
      pages++;
      const exact = { id: c.folder(), drive_id: 202, type: "dir" };
      const first = fault === "later-page" && !x.params.cursor;
      return {
        status: 200,
        data: first
          ? [exact]
          : fault === "same-page"
            ? [exact, null, exact]
            : [null, exact],
        has_more: first,
        cursor: "synthetic-next",
      };
    });
    const summary = await c.summary();
    expect(pages).toBe(fault === "same-page" ? 1 : 2);
    expect(summary.bQualification).toMatchObject({
      aListing: "contradiction",
      aVisibility: "contradiction",
    });
  },
);

it("TestBR478_v4_b_revocation_and_cleanup_proof unsent budget refusal stops polling", async () => {
  const c = bComposition();
  const reserve = c.operator.reserve.bind(c.operator);
  const refusals: number[] = [];
  const spy = vi
    .spyOn(c.operator, "reserve")
    .mockImplementation((attempts, cleanup) => {
      if (revocationRead(c)) {
        refusals.push(c.operator.time.now());
        throw new OperatorBound("synthetic-probe-budget");
      }
      reserve(attempts, cleanup);
    });
  const summary = await c.summary().finally(() => {
    spy.mockRestore();
  });
  // The access-listing refusal precedes the single denied polling reservation.
  expect(refusals).toHaveLength(2);
  expect(refusals[1]).toBe(refusals[0]);
  expect(
    c.calls.filter((x) => x.route === "b-item" && x.token === c.setup.token),
  ).toHaveLength(2);
  // BR-467 v6 adds one separate post-grant init.
  expect(c.a.calls.filter((x) => x.route === "init")).toHaveLength(2);
  expect(summary.bQualification).toMatchObject({
    revocation: "not-proven",
    denialClass: "none",
    aListing: "listed",
  });
  expect(summary.tokenLostAccount).toBe("none");
});

it.each([200, 401, 403, 503, 302])(
  "TestBR477_v4_b_share_and_a_visibility informational listing %s",
  async (status) => {
    const c = bComposition();
    c.before.push((x) =>
      x.route === "shared-with-me" && c.folder()
        ? { status, data: [], has_more: false }
        : undefined,
    );
    const summary = await c.summary();
    expect(summary.results.B).toBe("qualified");
    expect(summary.bQualification).toMatchObject({
      aListing: status === 200 ? "not-listed" : "unverified",
      aVisibility: "visible-write",
      denialClass: "401",
      disposal: "purged",
      cleanupBlocker: "none",
    });
    expect(summary.tokenLostAccount).toBe("none");
  },
);
it.each(["throw", "duplicate", "conflict", "unrelated"])(
  "TestBR478_v4_m9_cleanup_regression control %s",
  async (fault) => {
    const c = bComposition();
    c.faults.push((x, reply) => {
      if (x.route !== "b-trash-read" || x.params.id !== undefined) return;
      if (fault === "throw") throw new Error("private-control-canary");
      const target = { ...c.items.get(c.folder()) };
      const data =
        fault === "duplicate"
          ? [target, target]
          : fault === "conflict"
            ? [{ ...target, drive_id: 303 }]
            : [target, { id: 89 }];
      return { ...reply, data };
    });
    const summary = await c.summary();
    expect(c.writes.filter((x) => x.route === "b-trash-purge")).toHaveLength(1);
    expect(c.items.has(c.folder())).toBe(false);
    expect(summary.bQualification).toMatchObject({
      disposal: "purged",
      cleanup: fault === "unrelated" ? "clean" : "unresolved",
      cleanupBlocker: fault === "unrelated" ? "none" : "trash-control",
    });
    expect(JSON.stringify(summary)).not.toContain("private-control-canary");
    expect(
      c.calls.filter(
        (x) => x.route === "b-trash-read" && x.params.id === undefined,
      ),
    ).toHaveLength(2);
  },
);
it.each([
  "other-id",
  "other-parent",
  "has-more",
  "missing-has-more",
  "cursor",
  "unsupported-filter",
  "missing-metadata",
  "missing-target",
])(
  "TestBR478_v4_m9_cleanup_regression diagnostic permits clean %s",
  async (fault) => {
    const c = bComposition();
    c.faults.push((x, reply) => {
      if (x.route !== "b-trash-read" || x.params.id !== undefined) return;
      const target = { ...c.items.get(c.folder()) };
      switch (fault) {
        case "other-id":
          return {
            ...reply,
            data: [{ ...target, id: 89, name: "unrelated" }],
          };
        case "other-parent":
          return {
            ...reply,
            data: [target, { ...target, id: 89, parent_id: 90 }],
          };
        case "has-more":
          return { ...reply, has_more: true };
        case "missing-has-more":
          return { ...reply, has_more: undefined };
        case "cursor":
          return { ...reply, cursor: "synthetic-next" };
        case "unsupported-filter":
          return x.params.parent === undefined
            ? { ...reply, data: [{ id: c.folder() }] }
            : { status: 405 };
        case "missing-metadata":
          return { ...reply, data: [{ id: c.folder() }] };
        case "missing-target":
          return { ...reply, data: [] };
      }
    });
    const summary = await c.summary();
    expect(summary.results.B).toBe("qualified");
    expect(summary.bQualification).toMatchObject({
      cleanup: "clean",
      cleanupBlocker: "none",
      disposal: "purged",
    });
    expect(
      c.writes
        .filter((x) => x.route === "b-trash-purge")
        .map((x) => x.params.id),
    ).toEqual([c.folder()]);
    expect(c.items.has(c.folder())).toBe(false);
  },
);
it.each([
  { id: 89, name: "qualification-other-run" },
  { id: 89, name: `qualification-${"a".repeat(32)}` },
])(
  "TestBR478_v4_b_revocation_and_cleanup_proof run residue $name",
  async (residue) => {
    const c = bComposition();
    c.faults.push((x, reply) =>
      x.route === "b-trash-read" && x.params.id === undefined
        ? { ...reply, has_more: true, data: [{ ...residue, parent_id: 3 }] }
        : undefined,
    );
    const summary = await c.summary();
    expect(summary.bQualification).toMatchObject({
      cleanup: "unresolved",
      cleanupBlocker: "trash-control",
      disposal: "purged",
    });
    expect(
      c.writes
        .filter((x) => x.route === "b-trash-purge")
        .map((x) => x.params.id),
    ).toEqual([c.folder()]);
  },
);
it.each([
  { drive_id: 303 },
  { parent_id: 90 },
  { name: "unrelated" },
  { type: "file" },
  { status: "ok" },
  { created_by: 20 },
])(
  "TestBR478_v4_b_revocation_and_cleanup_proof incomplete control contradiction %j",
  async (conflict) => {
    const c = bComposition();
    c.faults.push((x, reply) =>
      x.route === "b-trash-read" && x.params.id === undefined
        ? {
            ...reply,
            has_more: true,
            data: [{ id: c.folder(), ...conflict }],
          }
        : undefined,
    );
    const summary = await c.summary();
    expect(summary.bQualification).toMatchObject({
      cleanup: "unresolved",
      cleanupBlocker: "trash-control",
      disposal: "purged",
    });
    expect(
      c.writes
        .filter((x) => x.route === "b-trash-purge")
        .map((x) => x.params.id),
    ).toEqual([c.folder()]);
  },
);
it("TestBR478_v4_m9_cleanup_regression access failure cannot mask exact contradiction", async () => {
  const c = bComposition();
  let access = 0;
  c.before.push((x) =>
    x.route === "b-access" && ++access > 2 ? { status: 403 } : undefined,
  );
  c.faults.push((x, reply) =>
    x.route === "b-trash-read" &&
    x.params.id === c.folder() &&
    reply.status === 200
      ? { ...reply, data: { ...(reply.data as object), drive_id: 303 } }
      : undefined,
  );
  const summary = await c.summary();
  expect(summary.bQualification).toMatchObject({
    cleanupBlocker: "access-check",
    disposal: "not-sent:trash-identity",
  });
  expect(c.writes.some((x) => x.route === "b-trash-purge")).toBe(false);
});
it.each([401, 403, 404])(
  "TestBR478_v4_b_revocation_and_cleanup_proof denial %s",
  async (status) => {
    const c = bComposition();
    c.faults.push((x, reply) =>
      x.route === "b-item" && x.token === c.setup.token && reply.status === 401
        ? { status }
        : undefined,
    );
    const summary = await c.summary();
    expect(summary.bQualification).toMatchObject({
      revocation: "proven",
      denialClass: String(status),
    });
    // BR-467 v6 adds one separate post-grant init.
    expect(c.a.calls.filter((x) => x.route === "init")).toHaveLength(3);
  },
);
it("TestBR461_v5_two_secret_admission_and_b_setup denial needs live A token", async () => {
  const c = bComposition();
  c.a.before.push((x) =>
    // The added role read is separate from the post-denial liveness fault.
    x.route === "init" && revocationRead(c) ? { status: 401 } : undefined,
  );
  const summary = await c.summary();
  expect(summary.tokenLostAccount).toBe("A");
  expect(
    c.calls.filter((x) => x.route === "b-item" && x.token === c.setup.token),
  ).toHaveLength(2);
  expect(summary.bQualification).toMatchObject({
    revocation: "not-proven",
    denialClass: "401",
    disposal: "purged",
    cleanupBlocker: "a-denial",
  });
});
it.each(["transport", "timeout", "503", "visible", "exhaustion"])(
  "TestBR478_v4_b_revocation_and_cleanup_proof bounded retry %s",
  async (fault) => {
    const c = bComposition();
    let denialReads = 0;
    const times: number[] = [];
    c.before.push((x) => {
      if (
        x.route !== "b-item" ||
        x.token !== c.setup.token ||
        !c.writes.some((w) => w.route === "b-access-delete") ||
        c.writes.some((w) => w.route === "b-trash")
      )
        return;
      denialReads++;
      times.push(c.operator.time.now());
      if (denialReads > (fault === "exhaustion" ? 12 : 2)) return;
      if (fault === "transport") throw new Error("private-transport");
      if (fault === "timeout") {
        void c.operator.time.sleep(5000);
        throw new Error("private-timeout");
      }
      if (fault === "503") return { status: 503 };
      return {
        status: 200,
        data: { id: c.folder(), drive_id: 202, type: "dir" },
      };
    });
    const summary = await c.summary();
    expect(denialReads).toBe(fault === "exhaustion" ? 12 : 3);
    expect(summary.bQualification.revocation).toBe(
      fault === "exhaustion" ? "not-proven" : "proven",
    );
    expect(times.map((time) => time - times[0]!)).toEqual(
      Array.from(
        { length: fault === "exhaustion" ? 12 : 3 },
        (_, i) => i * (fault === "timeout" ? 6200 : 5000),
      ),
    );
    expect(summary.bQualification).toMatchObject({
      denialClass: fault === "exhaustion" ? "none" : "401",
      aListing: "listed",
    });
    expect(summary.tokenLostAccount).toBe("none");
    expect(c.a.calls.filter((x) => x.route === "init")).toHaveLength(
      // BR-467 v6 adds one separate post-grant init.
      fault === "exhaustion" ? 2 : 3,
    );
  },
);
it("TestBR472_v6_b_schema_and_canaries independent invariants at publication", async () => {
  const summary = await bComposition().summary();
  expect(summary.version).toBe(7);
  const publisher = githubDouble(summary);
  for (const change of [
    { cleanupBlocker: "access-check" },
    { disposal: "uncertain" },
    { denialClass: "none" },
    { aListing: "contradiction" },
  ]) {
    const invalid = {
      ...summary,
      bQualification: { ...summary.bQualification, ...change },
    };
    expect(() => validateSummary(invalid)).toThrow();
    await expect(publish(invalid, publisher)).rejects.toThrow();
  }
  for (const key of ["aListing", "cleanupBlocker", "disposal", "denialClass"]) {
    const q: Record<string, unknown> = { ...summary.bQualification };
    delete q[key];
    expect(() => validateSummary({ ...summary, bQualification: q })).toThrow();
  }
  for (const version of [3, 4, 5])
    expect(() => validateSummary({ ...summary, version })).toThrow();
});
it.each([false, true])(
  "TestBR467_v5_direct_call_pacing_and_budget_bounds resume before purge recovery=%s",
  async (uncertain) => {
    const c = bComposition();
    if (uncertain)
      c.faults.push((x) =>
        x.route === "b-directory" ? { status: 503 } : undefined,
      );
    let saved:
      | {
          b: BState;
          allocation: ReturnType<Operator["snapshot"]>;
          store: ReturnType<typeof c.snapshot>;
        }
      | undefined;
    c.deps.persistB = (b, allocation) => {
      if (!saved && b.trashProven && !b.attempted.includes("b-trash-purge"))
        saved = structuredClone({ b, allocation, store: c.snapshot() });
    };
    await c.summary();
    expect(saved).toBeDefined();
    const value = saved!;
    c.restore(value.store);
    c.calls.splice(0);
    c.writes.splice(0);
    const op = new Operator(c.operator.time);
    op.restore(value.allocation);
    const b = new BProbe(c.setup, c.provider, op, new Journal(), value.b);
    await b.cleanup();
    expect(c.calls.map((x) => x.route)).toEqual([
      "b-trash-read",
      "b-trash-purge",
      "b-trash-read",
      "b-invitations",
      "b-item",
    ]);
    expect(b.state.qualification.disposal).toBe("purged");
    expect(op.snapshot().bCleanupCount).toBeLessThanOrEqual(
      uncertain ? 16 : 14,
    );
    expect(op.snapshot().bProbeCount * 6200 + 60_000).toBeLessThanOrEqual(
      376_200,
    );
    expect(op.snapshot().bCleanupCount * 6200 + 60_000).toBeLessThanOrEqual(
      159_200,
    );
  },
);

it.each([
  "accessFirst",
  "accessFourth",
  "trashProof",
  "filteredControl",
  "unfilteredControl",
  "validation",
  "purgeProof",
  "invitations",
  "aDenial",
])(
  "TestBR467_v5_direct_call_pacing_and_budget_bounds persisted step %s",
  async (step) => {
    const c = bComposition({ invitation: "pending" });
    let saved:
      | {
          b: BState;
          allocation: ReturnType<Operator["snapshot"]>;
          store: ReturnType<typeof c.snapshot>;
        }
      | undefined;
    c.deps.persistB = (b, allocation) => {
      if (!saved && b.cleanupSteps[step] !== undefined)
        saved = structuredClone({ b, allocation, store: c.snapshot() });
    };
    await c.summary();
    expect(saved).toBeDefined();
    const value = saved!;
    c.restore(value.store);
    c.calls.splice(0);
    c.writes.splice(0);
    const op = new Operator(c.operator.time);
    op.restore(value.allocation);
    const completed = { ...value.b.cleanupSteps };
    const b = new BProbe(c.setup, c.provider, op, new Journal(), value.b);
    await b.cleanup();
    expect(b.state.qualification).toMatchObject({
      cleanup: "clean",
      disposal: "purged",
    });
    expect(op.snapshot().bCleanupCount).toBeLessThanOrEqual(14);
    if (completed.accessFourth)
      expect(c.calls.some((x) => x.route === "b-access")).toBe(false);
    if (completed.invitations)
      expect(c.calls.some((x) => x.route === "b-invitations")).toBe(false);
    if (completed.aDenial)
      expect(c.calls.some((x) => x.route === "b-item")).toBe(false);
    const count = c.calls.length;
    await new BProbe(c.setup, c.provider, op, new Journal(), b.state).cleanup();
    expect(c.calls).toHaveLength(count);
  },
);
it.each(["b-access", "b-trash-read", "b-invitations", "b-item"] as const)(
  "TestBR467_v5_direct_call_pacing_and_budget_bounds interrupted read %s",
  async (route) => {
    const c = bComposition({ invitation: "pending" });
    let saved:
      | {
          b: BState;
          allocation: ReturnType<Operator["snapshot"]>;
          store: ReturnType<typeof c.snapshot>;
        }
      | undefined;
    c.deps.persistB = (b, allocation) => {
      if (
        !saved &&
        allocation.bFinalizing &&
        allocation.inFlight?.route === route
      )
        saved = structuredClone({ b, allocation, store: c.snapshot() });
    };
    await c.summary();
    expect(saved).toBeDefined();
    const value = saved!;
    c.restore(value.store);
    c.calls.splice(0);
    c.writes.splice(0);
    const op = new Operator(c.operator.time);
    op.restore(value.allocation);
    const b = new BProbe(c.setup, c.provider, op, new Journal(), value.b);
    await b.cleanup();
    expect(b.state.qualification).toMatchObject({
      cleanup: "clean",
      disposal: "purged",
    });
    expect(op.snapshot().bCleanupCount).toBeLessThanOrEqual(14);
  },
);
it.each([
  { route: "b-access-delete", applied: false, disposal: "purged" },
  { route: "b-access-delete", applied: true, disposal: "purged" },
  { route: "b-trash", applied: true, disposal: "purged" },
  { route: "b-trash-purge", applied: false, disposal: "uncertain" },
  { route: "b-trash-purge", applied: true, disposal: "purged" },
] as const)(
  "TestBR467_v5_direct_call_pacing_and_budget_bounds dispatched mutation $route applied $applied",
  async ({ route, applied, disposal }) => {
    const c = bComposition({ invitation: "pending" });
    let saved:
      | {
          b: BState;
          allocation: ReturnType<Operator["snapshot"]>;
          store: ReturnType<typeof c.snapshot>;
        }
      | undefined;
    c.deps.persistB = (b, allocation) => {
      if (
        !saved &&
        allocation.bFinalizing &&
        allocation.inFlight?.route === route &&
        b.intents.at(-1)?.state === "dispatched"
      )
        saved = structuredClone({ b, allocation, store: c.snapshot() });
    };
    c.faults.push((x) => {
      if (applied && saved && x.route === route) saved.store = c.snapshot();
      return undefined;
    });
    await c.summary();
    expect(saved).toBeDefined();
    const value = saved!;
    expect(value.b.intents.at(-1)).toMatchObject({
      route,
      state: "dispatched",
    });
    expect(value.b.qualification).toMatchObject({
      cleanup: "unresolved",
      cleanupBlocker: route === "b-trash-purge" ? "purge-proof" : "purge-send",
      disposal: route === "b-trash-purge" ? "uncertain" : "not-sent:purge-send",
    });
    c.restore(value.store);
    c.calls.splice(0);
    c.writes.splice(0);
    const op = new Operator(c.operator.time);
    op.restore(value.allocation);
    const b = new BProbe(c.setup, c.provider, op, new Journal(), value.b);
    await b.cleanup();
    expect(c.writes.filter((x) => x.route === route)).toHaveLength(0);
    expect(b.state.qualification.disposal).toBe(disposal);
    expect(op.snapshot().bCleanupCount).toBeLessThanOrEqual(14);
  },
);

it.each(["purge-proof", "missing-user", "wrong-user", "invalid-user"])(
  "TestBR464_v4_b_write_confinement boundary refuses %s",
  (fault) => {
    const state = newBState();
    Object.assign(state, { drive: 202, marker: 3, folder: 44 });
    state.intents.push({
      operation: "b-share",
      route: "b-share",
      params: { drive: 202, id: 44 },
      expected: { user_ids: fault === "missing-user" ? [] : [9] },
      state: "dispatched",
    });
    const route = fault === "purge-proof" ? "b-trash-purge" : "b-access-delete";
    const params = {
      drive: 202,
      id: 44,
      access: fault === "wrong-user" ? 10 : fault === "invalid-user" ? 0 : 9,
    };
    expect(() => {
      validateBMutation(route, params, state);
    }).toThrow();
    state.trashProven = true;
    state.intents[0]!.expected = { user_ids: [9] };
    expect(() => {
      validateBMutation(route, { ...params, access: 9 }, state);
    }).not.toThrow();
  },
);
it.each(["filteredControl", "unfilteredControl"])(
  "TestBR478_v4_m9_cleanup_regression saved failure %s",
  async (step) => {
    const c = bComposition();
    c.before.push((x) =>
      x.route === "b-trash-read" && x.params.id === undefined
        ? { status: 503 }
        : undefined,
    );
    let saved:
      | {
          b: BState;
          allocation: ReturnType<Operator["snapshot"]>;
          store: ReturnType<typeof c.snapshot>;
        }
      | undefined;
    c.deps.persistB = (b, allocation) => {
      if (!saved && b.cleanupSteps[step] === false)
        saved = structuredClone({ b, allocation, store: c.snapshot() });
    };
    await c.summary();
    expect(saved).toBeDefined();
    const value = saved!;
    c.restore(value.store);
    c.calls.splice(0);
    c.before.splice(0);
    const op = new Operator(c.operator.time);
    op.restore(value.allocation);
    const b = new BProbe(c.setup, c.provider, op, new Journal(), value.b);
    await b.cleanup();
    expect(b.state.qualification).toMatchObject({
      cleanupBlocker: "trash-control",
      disposal: "purged",
      cleanup: "unresolved",
    });
    expect(
      c.calls.filter(
        (x) => x.route === "b-trash-read" && x.params.id === undefined,
      ),
    ).toHaveLength(step === "filteredControl" ? 1 : 0);
  },
);

it.each([
  { route: "b-access", blocker: "access-check", disposal: "purged" },
  { route: "b-access-delete", blocker: "access-check", disposal: "purged" },
  { route: "b-invitations", blocker: "invitation-check", disposal: "purged" },
  { route: "b-item", blocker: "a-denial", disposal: "purged" },
  { route: "b-trash-purge", blocker: "purge-proof", disposal: "uncertain" },
] as const)(
  "TestBR478_v4_b_revocation_and_cleanup_proof step throw $route",
  async ({ route, blocker, disposal }) => {
    const c = bComposition({ invitation: "pending" });
    let injected = false;
    c.before.push((x) => {
      if (!injected && c.operator.snapshot().bFinalizing && x.route === route) {
        injected = true;
        throw new Error("private-step-canary");
      }
    });
    const summary = await c.summary();
    expect(injected).toBe(true);
    expect(summary.bQualification).toMatchObject({
      cleanup: "unresolved",
      cleanupBlocker: blocker,
      disposal,
    });
    expect(
      c.calls.some(
        (x) =>
          x.route === "b-invitations" &&
          c.calls.indexOf(x) >
            c.calls.findIndex((call) => call.route === "b-trash-purge"),
      ),
    ).toBe(true);
    expect(JSON.stringify(summary)).not.toContain("private-step-canary");
  },
);
it("TestBR478_v4_b_revocation_and_cleanup_proof exact identity alone forbids purge", async () => {
  const c = bComposition();
  c.faults.push((x, reply) =>
    x.route === "b-trash-read" &&
    x.params.id === c.folder() &&
    reply.status === 200
      ? { ...reply, data: { ...(reply.data as object), parent_id: 89 } }
      : undefined,
  );
  const summary = await c.summary();
  expect(summary.bQualification).toMatchObject({
    cleanupBlocker: "trash-identity",
    disposal: "not-sent:trash-identity",
  });
  expect(c.writes.some((x) => x.route === "b-trash-purge")).toBe(false);
});
it.each(["trashProof", "validation"])(
  "TestBR478_v4_b_revocation_and_cleanup_proof exact throw %s",
  async (step) => {
    const c = bComposition();
    let exact = 0;
    c.before.push((x) => {
      if (
        x.route === "b-trash-read" &&
        x.params.id === c.folder() &&
        ++exact === (step === "trashProof" ? 1 : 2)
      )
        throw new Error("private-exact-canary");
    });
    const summary = await c.summary();
    expect(summary.bQualification).toMatchObject({
      cleanupBlocker: "trash-proof",
      disposal: "not-sent:trash-proof",
    });
    expect(c.writes.some((x) => x.route === "b-trash-purge")).toBe(false);
    expect(c.calls.some((x) => x.route === "b-invitations")).toBe(true);
  },
);

it("TestBR478_v4_m9_cleanup_regression missing access journal cannot mask disposal identity", async () => {
  const c = bComposition({ invitation: "pending" });
  c.deps.persistB = (b) => {
    if (b.cleanupStarted)
      for (const intent of b.intents)
        if (intent.route === "b-share") intent.expected = {};
  };
  c.faults.push((x, reply) =>
    x.route === "b-trash-read" &&
    x.params.id === c.folder() &&
    reply.status === 200
      ? { ...reply, data: { ...(reply.data as object), drive_id: 303 } }
      : undefined,
  );
  const summary = await c.summary();
  expect(summary.bQualification).toMatchObject({
    cleanupBlocker: "journal",
    disposal: "not-sent:trash-identity",
  });
});

it("TestBR467_v5_direct_call_pacing_and_budget_bounds clipped pacing deadline", async () => {
  const c = bComposition();
  c.operator.enableB();
  c.operator.bPhase();
  const deadline = c.operator.time.now() + 100;
  let sent = false;
  await expect(
    c.operator.call(
      "b-item",
      "GET",
      () => {
        sent = true;
        return Promise.resolve({ status: 200 });
      },
      false,
      "A",
      deadline,
    ),
  ).rejects.toThrow();
  expect(sent).toBe(false);
  expect(c.operator.time.now()).toBe(deadline);
});

it("TestBR472_v6_b_schema_and_canaries frozen enum sets", () => {
  expect(B_ENUMS.aListing).toEqual([
    "not-run",
    "listed",
    "not-listed",
    "contradiction",
    "unverified",
  ]);
  expect(B_ENUMS.denialClass).toEqual(["none", "401", "403", "404"]);
  expect(B_ENUMS.cleanupBlocker).toEqual([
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
  ]);
  expect(B_ENUMS.disposal).toEqual([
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
  ]);
});
