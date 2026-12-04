import { expect, it } from "vitest";
import { bComposition } from "./b-double.ts";
import type { Reply } from "../../scripts/real-acceptance/probe.ts";

const admin = { id: 19, role: "admin", status: "active" };
const external = { id: 9, role: "external", status: "deleted_removed" };
const users = (data: unknown, paging = {}): Reply => ({
  status: 200,
  raw: { data, ...paging },
  data,
});
it.each([
  [[], "membership-count"],
  [[admin, external, external], "membership-count"],
  [[admin, { ...external, role: "user" }], "membership-role-status"],
  [[admin, admin], "membership-role-status"],
  [[{ ...admin, status: "pending" }], "membership-role-status"],
  [[{ ...admin, id: 29 }], "membership-admin-id"],
  [[{ id: 19, status: "active" }], "entry-field"],
] as const)(
  "TestBR476_v3_b_sequencing_and_preconditions users %j",
  async (data, diagnosis) => {
    const c = bComposition();
    c.before.push((x) => (x.route === "b-users" ? users(data) : undefined));
    const summary = await c.summary();
    expect(summary.bQualification).toMatchObject({
      preconditions: "user-check-failed",
      userListing: diagnosis,
      aListed: "not-run",
      invitationListing: "qualified",
      actorMatch: "not-run",
      boundary: "refused",
    });
    expect(c.writes).toEqual([]);
    expect(c.calls.filter((x) => x.route === "b-invitations")).toHaveLength(1);
    expect(c.calls.filter((x) => x.route === "shared-with-me")).toHaveLength(0);
  },
);
it.each([
  {},
  { pages: 2 },
  { total: 2 },
  { items_per_page: 1 },
  { has_more: true },
  { cursor: null },
])("TestBR476_v3_b_sequencing_and_preconditions paging %j", async (paging) => {
  const c = bComposition();
  c.before.push((x) =>
    x.route === "b-users" ? users([admin], paging) : undefined,
  );
  const summary = await c.summary();
  expect(summary.bQualification.userListing).toBe(
    Object.keys(paging).length ? "paging" : "qualified",
  );
});
it.each([401, 403, 429, 503, 302])(
  "TestBR476_v3_b_sequencing_and_preconditions HTTP %s",
  async (status) => {
    for (const route of ["b-users", "b-invitations"]) {
      const c = bComposition();
      c.before.push((x) => (x.route === route ? { status } : undefined));
      const summary = await c.summary();
      expect(
        summary.bQualification[
          route === "b-users" ? "userListing" : "invitationListing"
        ],
      ).toBe(
        status < 400 ? "transport" : status < 500 ? "http-4xx" : "http-5xx",
      );
      expect(summary.tokenLostAccount).toBe("none");
      expect(c.writes).toEqual([]);
      expect(summary.bQualification.preconditions).toBe(
        status === 429
          ? "not-run"
          : route === "b-users"
            ? "user-check-failed"
            : "invitation-check-failed",
      );
    }
  },
);
it.each([1, 3])(
  "TestBR476_v3_b_sequencing_and_preconditions invitation subtree %s",
  async (file_id) => {
    for (const status of ["pending", "cancelled"]) {
      const c = bComposition();
      c.before.push((x) =>
        x.route === "b-invitations" ? users([{ status, file_id }]) : undefined,
      );
      const summary = await c.summary();
      expect(summary.bQualification).toMatchObject({
        preconditions: "invitation-check-failed",
        invitationListing: "subtree",
      });
      expect(c.writes).toEqual([]);
    }
  },
);
it.each([undefined, "3"])(
  "TestBR476_v3_b_sequencing_and_preconditions invitation file field %s",
  async (file_id) => {
    const c = bComposition();
    c.before.push((x) =>
      x.route === "b-invitations"
        ? users([{ status: "pending", file_id }])
        : undefined,
    );
    expect((await c.summary()).bQualification.invitationListing).toBe(
      "entry-field",
    );
    expect(c.writes).toEqual([]);
  },
);
it.each([false, true])(
  "TestBR477_v3_b_share_and_a_visibility A listed %s",
  async (listed) => {
    const c = bComposition();
    c.before.push((x) =>
      x.route === "b-users"
        ? users(listed ? [admin, external] : [admin])
        : undefined,
    );
    const summary = await c.summary();
    expect(summary.results.B).toBe("qualified");
    expect(summary.bQualification.aListed).toBe(
      listed ? "listed" : "not-listed",
    );
    expect(c.writes.find((x) => x.route === "b-share")?.body).toEqual({
      user_ids: [9],
      right: "write",
    });
    expect(
      c.journal.entries.find((x) => x.route === "b-share")?.expected,
    ).toEqual({ user_ids: [9], right: "write" });
    expect(c.calls.filter((x) => x.route === "b-users")).toHaveLength(1);
  },
);
it("TestBR476_v3_b_sequencing_and_preconditions diagnostic 429 retains user failure", async () => {
  const c = bComposition();
  c.before.push((x) =>
    x.route === "b-users"
      ? users([])
      : x.route === "b-invitations"
        ? { status: 429 }
        : undefined,
  );
  const summary = await c.summary();
  expect(summary.bQualification).toMatchObject({
    preconditions: "user-check-failed",
    userListing: "membership-count",
    invitationListing: "http-4xx",
  });
  expect(summary.results.B).toBe("not qualified");
  expect(c.writes).toEqual([]);
});
it.each(["accepted", "cancelled", "pending"])(
  "TestBR478_v3_b_revocation_and_cleanup_proof invitation %s",
  async (status) => {
    const c = bComposition();
    c.before.push((x) =>
      x.route === "b-invitations"
        ? users([{ status, file_id: c.folder() || 89 }])
        : undefined,
    );
    const summary = await c.summary();
    expect(summary.bQualification).toMatchObject({
      cleanup: "unresolved",
      invitationListing: "subtree",
    });
    expect(c.writes.some((x) => x.route === "b-trash-purge")).toBe(true);
  },
);
it.each(["9", "042", "9007199254740993", "<ACTOR>"])(
  "TestBR476_v3_b_sequencing_and_preconditions actor integer %s",
  async (actor) => {
    const c = bComposition();
    c.a.before.push(() => {
      for (const item of c.a.items.values()) item.created_by = actor;
      return undefined;
    });
    const summary = await c.summary();
    if (actor === "9") {
      expect(summary.results.B).toBe("qualified");
      expect(c.writes.find((x) => x.route === "b-share")?.body).toEqual({
        user_ids: [9],
        right: "write",
      });
    } else {
      expect(summary.bQualification).toMatchObject({
        preconditions: "user-check-failed",
        userListing: "qualified",
        actorMatch: "not-run",
        boundary: "refused",
      });
      expect(summary.results.B).toBe("not qualified");
      expect(c.writes).toEqual([]);
    }
  },
);
it("TestBR476_v3_b_sequencing_and_preconditions mismatching External", async () => {
  const c = bComposition();
  c.before.push((x) =>
    x.route === "b-users" ? users([admin, { ...external, id: 29 }]) : undefined,
  );
  const summary = await c.summary();
  expect(summary.bQualification).toMatchObject({
    userListing: "qualified",
    actorMatch: "no",
    aListed: "not-run",
    preconditions: "user-check-failed",
    invitationListing: "qualified",
  });
  expect(summary.results.B).toBe("failed");
  expect(c.writes).toEqual([]);
});
it("TestBR476_v3_b_sequencing_and_preconditions Private invitation", async () => {
  const c = bComposition();
  c.items.set(2, { ...c.items.get(3), id: 2, parent_id: 1, name: "Private" });
  c.before.push((x) =>
    x.route === "b-invitations"
      ? users([{ status: "unknown", file_id: 2 }])
      : undefined,
  );
  expect((await c.summary()).bQualification.invitationListing).toBe("subtree");
  expect(c.writes).toEqual([]);
});
it.each(["b-users", "b-invitations"] as const)(
  "TestBR476_v3_b_sequencing_and_preconditions malformed %s",
  async (route) => {
    for (const reply of [
      users({}),
      users(Array.from({ length: 100 }, () => admin)),
      { status: 200 },
      users([], { pages: 2 }),
    ]) {
      const c = bComposition();
      c.before.push((x) => (x.route === route ? reply : undefined));
      expect((await c.summary()).results.B).toBe("not qualified");
      expect(c.writes).toEqual([]);
    }
  },
);
it.each(["pending", "accepted", "<STATUS>"])(
  "TestBR478_v3_b_revocation_and_cleanup_proof other invitation %s",
  async (status) => {
    const c = bComposition();
    c.before.push((x) =>
      x.route === "b-invitations"
        ? users([{ status, file_id: 89 }])
        : undefined,
    );
    const summary = await c.summary();
    expect(summary.bQualification.invitationListing).toBe("qualified");
    expect(summary.results.B).toBe("qualified");
  },
);

import { BProbe, type BState } from "../../scripts/real-acceptance/b-probe.ts";
import { Operator } from "../../scripts/real-acceptance/operator.ts";
import { Journal } from "../../scripts/real-acceptance/probe.ts";
async function capturedB(stage: "folder" | "share") {
  const c = bComposition({ invitation: "pending" });
  let captured:
    | {
        state: BState;
        allocation: ReturnType<Operator["snapshot"]>;
        store: ReturnType<typeof c.snapshot>;
      }
    | undefined;
  c.deps.persistB = (state, allocation) => {
    const reached =
      stage === "folder"
        ? state.folder !== 0
        : allocation.samples.some(
            ([, row]) => row.route === "b-share" && row.success === 1,
          );
    if (!captured && reached)
      captured = structuredClone({ state, allocation, store: c.snapshot() });
  };
  await c.summary();
  expect(captured).toBeDefined();
  const saved = captured!;
  c.restore(saved.store);
  c.calls.splice(0);
  c.writes.splice(0);
  const operator = new Operator(c.operator.time);
  operator.restore(saved.allocation);
  return { c, saved, operator };
}
it.each(["folder", "share", "missing-id"] as const)(
  "TestBR478_v3_b_revocation_and_cleanup_proof journal recovery %s",
  async (stage) => {
    const { c, saved, operator } = await capturedB(
      stage === "folder" ? "folder" : "share",
    );
    if (stage === "missing-id") {
      for (const intent of saved.state.intents)
        if (intent.route === "b-share") intent.expected = {};
    }
    const finalizer = new BProbe(
      c.setup,
      c.provider,
      operator,
      new Journal(),
      saved.state,
    );
    await finalizer.cleanup();
    expect(finalizer.state.qualification.cleanup).toBe(
      stage === "missing-id" ? "unresolved" : "clean",
    );
    expect(c.calls.some((x) => x.route === "b-users")).toBe(false);
    expect(c.writes.filter((x) => x.route === "b-access-delete")).toHaveLength(
      stage === "share" ? 1 : 0,
    );
    expect(
      c.writes.every((x) =>
        ["b-access-delete", "b-trash", "b-trash-purge"].includes(x.route),
      ),
    ).toBe(true);
    if (stage === "share") expect(c.writes[0]?.params.access).toBe(9);
  },
);
it("TestBR478_v3_b_revocation_and_cleanup_proof invitation entry has no delete route", async () => {
  const c = bComposition({ invitation: "pending" });
  c.faults.push((x, reply) => {
    if (x.route !== "b-access") return;
    const data = structuredClone(reply.data) as Record<string, unknown>[];
    if (data[1]) data[1].access = "invitation";
    return { status: 200, data };
  });
  const summary = await c.summary();
  expect(summary.bQualification.cleanup).toBe("unresolved");
  expect(c.writes.some((x) => x.route === "b-access-delete")).toBe(false);
  expect(c.writes.some((x) => x.route === "b-trash-purge")).toBe(true);
  expect(c.calls.some((x) => x.route === "b-invitations")).toBe(true);
});
