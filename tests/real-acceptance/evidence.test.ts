import { expect, it } from "vitest";
import { publish } from "../../scripts/real-acceptance/evidence.ts";
import { composition, runtimeDeps, githubDouble } from "./support.ts";
import { runQualification } from "../../scripts/real-acceptance/runtime.ts";
it("TestBR469_v2_publisher_provenance_and_fixed_destination", async () => {
  const summary = await runQualification(runtimeDeps(composition()));
  const good = githubDouble(summary);
  await publish(summary, good);
  expect(good.comments).toHaveLength(1);
  expect(good.comments[0]).toContain(
    "87-qualification-123.1-real-acceptance-workflow",
  );
  for (const [fault, error] of [
    ["repo", "provenance"],
    ["workflow", "provenance"],
    ["event", "provenance"],
    ["ref", "provenance"],
    ["sha", "provenance"],
    ["attempt", "provenance"],
    ["job", "missing runtime"],
    ["artifact", "provenance"],
    ["window", "artifact attempt"],
    ["ambiguous", "incomplete jobs"],
    ["unreadable", "unavailable"],
    ["publish", "publish failed"],
  ] as const) {
    const bad = githubDouble(summary, fault);
    await expect(publish(summary, bad)).rejects.toThrow(error);
    expect(bad.comments).toEqual([]);
    expect(bad.rendered).toHaveLength(fault === "publish" ? 1 : 0);
  }
  const closed = githubDouble(summary, "closed");
  await publish(summary, closed);
  expect(closed.comments).toEqual([]);
});

it.each([
  { fault: "overlapping-windows", error: "artifact attempt" },
  { fault: "earlier-window", error: "artifact attempt" },
] as const)(
  "BR-469 attempt 2 refuses $fault binding",
  async ({ fault, error }) => {
    const summary = {
      ...(await runQualification(runtimeDeps(composition()))),
      attempt: 2,
    };
    const bad = githubDouble(summary, fault);
    await expect(publish(summary, bad)).rejects.toThrow(error);
    expect(bad.comments).toEqual([]);
    expect(bad.rendered).toEqual([]);
  },
);
it("BR-469 attempt 2 publishes its uniquely bound artifact", async () => {
  const summary = {
    ...(await runQualification(runtimeDeps(composition()))),
    attempt: 2,
  };
  const good = githubDouble(summary);
  await publish(summary, good);
  expect(good.comments).toHaveLength(1);
  expect(good.rendered).toHaveLength(1);
  expect(good.comments[0]).toBe(JSON.stringify({ body: good.rendered[0] }));
  expect(good.rendered[0]).toContain(
    "87-qualification-123.2-real-acceptance-workflow",
  );
});

import { Presence } from "../../scripts/real-acceptance/probe-protocol.ts";
import {
  render,
  validateSummary,
} from "../../scripts/real-acceptance/evidence.ts";
import { v2Composition } from "./v2-double.ts";

const presenceFields = [
  "initDrives",
  "initDriveId",
  "initDriveRole",
  "initUserId",
  "initAccountId",
  "initHasMore",
  "initCursor",
  "initUnknownKeys",
  "childrenHasMore",
  "childrenCursor",
  "itemId",
  "itemDriveId",
  "itemParentId",
  "itemName",
  "itemType",
  "itemStatus",
  "itemCreatedBy",
  "itemLastModifiedAt",
  "shareUrl",
  "shareFileId",
  "shareRight",
  "shareValidUntil",
  "shareAccessBlocked",
  "versionId",
  "trashStatus",
  "trashParentId",
  "trashCreatedBy",
  "scopedTrashHasMore",
] as const;
export function v3Summary() {
  return {
    version: 3,
    shareAbsence: "not-run",
    shareCleanupAbsence: "not-run",
    mutationFailureStatus: {},
    mode: "qualification",
    sha: "a".repeat(40),
    run: "123",
    attempt: 1,
    date: "2026-12-02",
    success: false,
    results: { B: "pending setup" },
    failure: "probe failed",
    cleanup: "unresolved",
    policy: "qualified",
    localState: "removed",
    metrics: [],
    maximumWindow: 0,
    pacingWait: 0,
    identityBinding: "not-attempted",
    fieldPresence: Object.fromEntries(
      presenceFields.map((key) => [key, false]),
    ),
  };
}
const rawPresenceCases = [
  {
    route: "init",
    raw: {
      data: {
        drives: [{ id: null, role: {} }],
        user: { id: null },
        account: { id: "private-value-canary" },
      },
      has_more: null,
      cursor: "private-cursor-canary",
      privateUnknown: "private-unknown-canary",
    },
    keys: [
      "initDrives",
      "initDriveId",
      "initDriveRole",
      "initUserId",
      "initAccountId",
      "initHasMore",
      "initCursor",
      "initUnknownKeys",
    ],
  },
  {
    route: "children",
    raw: { has_more: null, cursor: [] },
    keys: ["childrenHasMore", "childrenCursor"],
  },
  {
    route: "item",
    raw: {
      data: {
        id: null,
        drive_id: null,
        parent_id: null,
        name: "private-name-canary",
        type: [],
        status: {},
        created_by: null,
        last_modified_at: false,
      },
    },
    keys: [
      "itemId",
      "itemDriveId",
      "itemParentId",
      "itemName",
      "itemType",
      "itemStatus",
      "itemCreatedBy",
      "itemLastModifiedAt",
    ],
  },
  { route: "share", raw: { data: { url: null } }, keys: ["shareUrl"] },
  { route: "versions", raw: { data: [{ id: null }] }, keys: ["versionId"] },
  {
    route: "trash-read",
    raw: {
      data: { status: null, parent_id: null, created_by: null },
      has_more: null,
    },
    keys: [
      "trashStatus",
      "trashParentId",
      "trashCreatedBy",
      "scopedTrashHasMore",
    ],
  },
] as const;
it.each(rawPresenceCases)(
  "TestBR472_v2_field_presence_schema_and_canaries",
  ({ route, raw, keys }) => {
    const presence = new Presence();
    expect(presence.snapshot()).toEqual(v3Summary().fieldPresence);
    presence.observe(route, raw, { parent: 10 });
    expect(presence.snapshot()).toEqual(
      Object.fromEntries(
        presenceFields.map((key) => [
          key,
          (keys as readonly string[]).includes(key),
        ]),
      ),
    );
    presence.observe(route, { data: [] });
    const summary = { ...v3Summary(), fieldPresence: presence.snapshot() };
    const rendered = render(validateSummary(summary));
    expect(rendered).not.toContain("private-");
    for (const key of presenceFields)
      expect(rendered).toContain(
        `${key}: ${(keys as readonly string[]).includes(key) ? "yes" : "no"}`,
      );
  },
);

it.each(["empty", "known", "unknown-null", "unknown-data"])(
  "TestBR472_v2_field_presence_schema_and_canaries",
  (variant) => {
    const presence = new Presence();
    presence.observe(
      "init",
      variant === "empty"
        ? { data: { drives: [] } }
        : variant === "known"
          ? {
              result: "success",
              response_at: null,
              data: { drives: [], ips: null },
              total: 0,
              has_more: false,
              next: null,
            }
          : variant === "unknown-null"
            ? { data: { drives: [] }, privateUnknown: null }
            : { data: { drives: [], privateUnknown: {} } },
    );
    const flags = presence.snapshot();
    expect(flags.initDriveId).toBe(false);
    expect(flags.initDriveRole).toBe(false);
    expect(flags.initUserId).toBe(false);
    expect(flags.initUnknownKeys).toBe(variant.startsWith("unknown"));
  },
);

it.each([
  "init-match",
  "first-create-bound",
  "contradiction",
  "unresolved",
  "not-attempted",
])(
  "TestBR472_v2_field_presence_schema_and_canaries",
  async (identityBinding) => {
    const summary = { ...v3Summary(), identityBinding };
    expect(validateSummary(summary)).toEqual(summary);
    expect(render(validateSummary(summary))).toContain(
      `identityBinding: ${identityBinding}`,
    );
    const publisher = githubDouble(summary);
    await publish(summary, publisher);
    expect(publisher.comments).toHaveLength(1);
    expect(publisher.rendered[0]).toContain(
      `identityBinding: ${identityBinding}`,
    );
  },
);

it("TestBR472_v2_field_presence_schema_and_canaries", async () => {
  const invalid: unknown[] = [];
  for (const field of presenceFields) {
    const missing = { ...v3Summary().fieldPresence };
    delete missing[field];
    invalid.push({ ...v3Summary(), fieldPresence: missing });
    for (const value of ["true", 1, null])
      invalid.push({
        ...v3Summary(),
        fieldPresence: { ...v3Summary().fieldPresence, [field]: value },
      });
  }
  for (const identityBinding of [
    undefined,
    null,
    1,
    {},
    "unknown",
    "private-binding-canary",
  ])
    invalid.push({ ...v3Summary(), identityBinding });
  invalid.push(
    {
      ...v3Summary(),
      fieldPresence: { ...v3Summary().fieldPresence, privateDynamic: true },
    },
    { ...v3Summary(), fieldPresence: undefined },
    { ...v3Summary(), oversized: "x".repeat(65_537) },
  );
  for (const summary of invalid) {
    expect(() => validateSummary(summary)).toThrow();
    const publisher = githubDouble(v3Summary());
    await expect(publish(summary, publisher)).rejects.toThrow();
    expect(publisher.comments).toEqual([]);
    expect(publisher.rendered).toEqual([]);
  }
});

it("TestBR472_v2_field_presence_schema_and_canaries unknown fields expose presence only", async () => {
  const c = v2Composition();
  c.init.privateUnknown = "private-envelope-canary";
  (c.init.data as Record<string, unknown>).privateUnknown = null;
  const checkpoints: unknown[] = [];
  c.deps.checkpoint = (summary) => {
    checkpoints.push(validateSummary(summary));
  };
  const summary = await c.summary();
  expect(summary.fieldPresence.initUnknownKeys).toBe(true);
  expect(summary.fieldPresence.initUserId).toBe(false);
  expect(summary.identityBinding).toBe("first-create-bound");
  expect(checkpoints.length).toBeGreaterThan(0);
  for (const checkpoint of checkpoints)
    expect(validateSummary(checkpoint)).toHaveProperty("fieldPresence");
  expect(JSON.stringify(validateSummary(summary))).not.toContain("private-");
});

it.each(["identical", "ahead", "behind", "diverged", "missing", "unavailable"])(
  "TestBR469_v2_publisher_provenance_and_fixed_destination",
  async (comparison) => {
    const summary = v3Summary();
    const publisher = githubDouble(summary);
    const api = publisher.api;
    const compared: string[] = [];
    publisher.api = (route, ...args) => {
      if (!route.includes("/compare/")) return api(route, ...args);
      compared.push(route);
      return comparison === "unavailable"
        ? Promise.reject(new Error("private-api-canary"))
        : Promise.resolve(
            comparison === "missing" ? {} : { status: comparison },
          );
    };
    if (["identical", "ahead"].includes(comparison)) {
      await publish(summary, publisher);
      expect(publisher.comments).toHaveLength(1);
      expect(publisher.rendered[0]).toContain("unsuccessful");
    } else {
      await expect(publish(summary, publisher)).rejects.toThrow();
      expect(publisher.comments).toEqual([]);
      expect(publisher.rendered).toEqual([]);
    }
    expect(compared).toEqual([
      `/repos/sstolz/kdrive-mcp-server/compare/${summary.sha}...main`,
    ]);
  },
);

const propertyPaths = [
  ["init", "initDrives", "data.drives"],
  ["init", "initDriveId", "data.drives.0.id"],
  ["init", "initDriveRole", "data.drives.0.role"],
  ["init", "initUserId", "data.user.id"],
  ["init", "initAccountId", "data.account.id"],
  ["init", "initHasMore", "has_more"],
  ["init", "initCursor", "cursor"],
  ["init", "initUnknownKeys", "privateUnknown"],
  ["children", "childrenHasMore", "has_more"],
  ["children", "childrenCursor", "cursor"],
  ...[
    ["itemId", "id"],
    ["itemDriveId", "drive_id"],
    ["itemParentId", "parent_id"],
    ["itemName", "name"],
    ["itemType", "type"],
    ["itemStatus", "status"],
    ["itemCreatedBy", "created_by"],
    ["itemLastModifiedAt", "last_modified_at"],
  ].map(([flag, key]) => ["item", flag!, `data.${key}`]),
  ["share", "shareUrl", "data.url"],
  ["share", "shareFileId", "data.file_id"],
  ["share", "shareRight", "data.right"],
  ["share", "shareValidUntil", "data.valid_until"],
  ["share", "shareAccessBlocked", "data.access_blocked"],
  ["versions", "versionId", "data.0.id"],
  ["trash-read", "trashStatus", "data.status"],
  ["trash-read", "trashParentId", "data.parent_id"],
  ["trash-read", "trashCreatedBy", "data.created_by"],
  ["trash-read", "scopedTrashHasMore", "has_more"],
].map(([route, flag, path]) => ({
  route: route as Parameters<Presence["observe"]>[0],
  flag: flag!,
  path: path!,
}));
it.each(propertyPaths)(
  "TestBR472_v2_field_presence_schema_and_canaries",
  ({ route, flag, path }) => {
    for (const value of [null, {}, "private-field-canary", false, 0]) {
      const presence = new Presence();
      const raw: Record<string, unknown> = {};
      const segments = path.split(".");
      let target: Record<string, unknown> = raw;
      segments.slice(0, -1).forEach((part, index) => {
        const next = segments[index + 1] === "0" ? [] : {};
        target[part] = next;
        target = next;
      });
      target[segments.at(-1)!] = value;
      presence.observe(route, raw, { parent: 10 });
      expect(
        presence.snapshot()[flag as keyof ReturnType<Presence["snapshot"]>],
      ).toBe(true);
      delete target[segments.at(-1)!];
      const absent = new Presence();
      absent.observe(route, raw, { parent: 10 });
      expect(
        absent.snapshot()[flag as keyof ReturnType<Presence["snapshot"]>],
      ).toBe(false);
      expect(JSON.stringify(presence.snapshot())).not.toContain("private-");
    }
  },
);

it.each([
  { label: "unfiltered fallback", params: {} },
  { label: "unfiltered cross-check", params: {} },
  { label: "exact trash GET", params: { id: 20 } },
  { label: "filtered collection", params: { parent: 10 } },
])(
  "BR-472 scoped trash presence uses only $label coordinates",
  ({ params }) => {
    const presence = new Presence();
    presence.observe("trash-read", { has_more: false }, params);
    expect(presence.snapshot().scopedTrashHasMore).toBe("parent" in params);
  },
);
