import { emptyB } from "../../scripts/real-acceptance/b-protocol.ts";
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

import { Presence } from "../../scripts/real-acceptance/presence.ts";
import {
  render,
  validateSummary,
} from "../../scripts/real-acceptance/evidence.ts";
import { v2Composition, jsonReply } from "./v2-double.ts";

const presenceFields = [
  "userRole",
  "userStatus",
  "invitationStatus",
  "invitationFileId",
  "accessId",
  "accessKind",
  "accessRight",
  "accessStatus",
  "sharedDriveId",
  "capCanWrite",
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
    version: 7,
    info: { file: "not-run", folder: "not-run", received: "unavailable" },
    bSetup: "absent",
    tokenLostAccount: "none",
    bQualification: emptyB(),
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

it.each([
  400, 401, 403, 404, 405, 409, 413, 415, 422, 429, 500, 599, 418, 302, 200,
])("TestBR474_mutation_failure_status_class %s", async (status) => {
  const c = v2Composition();
  c.before.push((x) =>
    x.route === "share" && x.method === "POST" ? { status } : undefined,
  );
  const summary = await c.summary();
  const expected = [400, 401, 403, 404, 405, 409, 413, 415, 422, 429].includes(
    status,
  )
    ? String(status)
    : status >= 500
      ? "5xx"
      : "other";
  expect(summary.mutationFailureStatus.share).toBe(expected);
  expect(summary.results.share).toBe("not qualified");
  expect(
    c.calls.filter((x) => x.route === "share" && x.method === "POST"),
  ).toHaveLength(1);
  expect(validateSummary(summary)).toEqual(summary);
});

it("TestBR472_v2_field_presence_schema_and_canaries v2 refusal and closed enums", async () => {
  const c = v2Composition();
  const summary = await c.summary();
  expect(summary.version).toBe(7);
  expect(summary.fieldPresence).toMatchObject({
    shareUrl: true,
    shareFileId: true,
    shareRight: true,
    shareValidUntil: true,
    shareAccessBlocked: true,
  });
  for (const change of [
    { version: 2 },
    { shareAbsence: "canary" },
    { shareCleanupAbsence: "canary" },
    { mutationFailureStatus: undefined },
    { mutationFailureStatus: { share: 400 } },
    { mutationFailureStatus: { item: "none" } },
    { mutationFailureStatus: { share: "503" } },
  ])
    expect(() => validateSummary({ ...summary, ...change })).toThrow();
});

const failureCases = [
  400,
  401,
  403,
  404,
  405,
  409,
  413,
  415,
  422,
  429,
  500,
  503,
  302,
  418,
  200,
  "timeout",
  "network",
] as const;
it.each(
  MUTATIONS.flatMap((alias) =>
    failureCases.map((status) => ({ alias, status })),
  ),
)(
  "TestBR474_mutation_failure_status_class $alias $status",
  async ({ alias, status }) => {
    const c = alias.startsWith("b-")
      ? bComposition({
          ...(alias === "b-access-delete"
            ? { invitation: "pending" as const }
            : {}),
        })
      : v2Composition({ bootstrap: true });
    const request = c.provider.request.bind(c.provider);
    c.provider.request = async (...args) => {
      if (status === "timeout" && args[0] === alias && args[1] !== "GET") {
        await c.operator.time.sleep(5000);
        throw new Error("private-timeout-canary");
      }
      return request(...args);
    };
    c.before.push((x) => {
      if (x.route !== alias || x.method === "GET") return undefined;
      if (typeof status === "string") throw new Error("private-status-canary");
      return {
        ...jsonReply(
          {
            result: "failure",
            data: "private-body-canary",
            error: "private-error-canary",
          },
          status,
        ),
        headers: { "x-private-canary": "private-header-canary" },
        statusText: "private-status-line-canary",
      };
    });
    const summary = await c.summary();
    const expected =
      typeof status === "string"
        ? "none"
        : [400, 401, 403, 404, 405, 409, 413, 415, 422, 429].includes(status)
          ? String(status)
          : status >= 500
            ? "5xx"
            : "other";
    expect(summary.mutationFailureStatus[alias]).toBe(expected);
    expect(
      JSON.stringify(validateSummary(summary)) + render(summary),
    ).not.toContain("private-");
  },
);

it.each(MUTATIONS)(
  "TestBR474_mutation_failure_status_class first failure %s",
  (alias) => {
    const failures = {};
    recordFailure(failures, alias, { status: 403 });
    recordFailure(failures, alias, { status: 503 });
    expect(failures).toEqual({ [alias]: "403" });
  },
);

it.each([
  "share-delete",
  "version-delete",
  "trash",
  "trash-purge",
  "b-trash",
  "b-trash-purge",
  "b-access-delete",
] as const)(
  "TestBR474_mutation_failure_status_class empty DELETE %s",
  (alias) => {
    for (const status of [200, 204]) {
      const failures = {};
      recordFailure(failures, alias, { status, emptyBody: true });
      expect(failures).toEqual({});
    }
  },
);

it.each(["pre-create", "read-back", "cleanup", "removal"])(
  "TestBR474_mutation_failure_status_class GET $phase sets no key",
  async (phase) => {
    const c = v2Composition();
    let reads = 0;
    const index =
      ["pre-create", "read-back", "cleanup", "removal"].indexOf(phase) + 1;
    c.before.push((x) =>
      x.route === "share" && x.method === "GET" && ++reads === index
        ? { status: 503 }
        : undefined,
    );
    const summary = await c.summary();
    expect(summary.mutationFailureStatus).toEqual({});
  },
);

it("TestBR472_v2_field_presence_schema_and_canaries token loss before link cleanup", async () => {
  const c = v2Composition();
  let shared = false;
  c.before.push((x) => {
    if (x.route === "share" && x.method === "POST") shared = true;
    if (shared && x.route === "item") return { status: 401 };
    return undefined;
  });
  const summary = await c.summary();
  expect(summary.shareCleanupAbsence).toBe("not-proven");
  expect(summary.cleanup).toBe("unresolved");
  expect(c.writes.filter((x) => x.route === "share-delete")).toHaveLength(0);
  expect(() =>
    validateSummary({
      ...summary,
      fieldPresence: { ...summary.fieldPresence, shareEnabled: true },
    }),
  ).toThrow();
});

it.each(["shareAbsence", "shareCleanupAbsence"] as const)(
  "TestBR472_v2_field_presence_schema_and_canaries required closed $key",
  async (key) => {
    const summary = await v2Composition().summary();
    for (const value of [undefined, null, 0, {}, "private-enum-canary"])
      expect(() => validateSummary({ ...summary, [key]: value })).toThrow();
  },
);

import {
  MUTATIONS,
  recordFailure,
} from "../../scripts/real-acceptance/v3-protocol.ts";

it.each(
  (["share-delete", "version-delete", "trash", "trash-purge"] as const).flatMap(
    (alias) => [200, 204].map((status) => ({ alias, status })),
  ),
)(
  "TestBR474_mutation_failure_status_class probe empty DELETE $alias $status",
  async ({ alias, status }) => {
    const c = v2Composition();
    const checkpoints: unknown[] = [];
    c.deps.checkpoint = (summary) => {
      checkpoints.push(validateSummary(summary));
    };
    c.faults.push((x) =>
      x.route === alias && x.method === "DELETE"
        ? {
            status,
            emptyBody: true,
            headers: { "x-private-canary": "private-header-canary" },
          }
        : undefined,
    );
    const summary = await c.summary();
    expect(c.writes.filter((x) => x.route === alias)).toHaveLength(1);
    expect(summary.success).toBe(true);
    expect(summary.cleanup).toBe("clean");
    expect(summary.mutationFailureStatus).toEqual({});
    expect(checkpoints.length).toBeGreaterThan(0);
    const publisher = githubDouble(summary);
    await publish(validateSummary(summary), publisher);
    expect(publisher.comments).toHaveLength(1);
    expect(
      JSON.stringify(checkpoints) +
        render(summary) +
        JSON.stringify(publisher.comments),
    ).not.toContain("private-");
  },
);

import { boundaryComposition } from "./boundary-double.ts";

it.each([
  "directory",
  "create",
  "timestamp",
  "upload",
  "share",
  "version-delete",
  "share-delete",
  "trash",
  "trash-purge",
] as const)(
  "TestBR474_mutation_failure_status_class refused probe $alias sets no key",
  async (alias) => {
    const c = await boundaryComposition(alias, 1);
    expect(c.entered).toBe(true);
    expect(c.actionCalls).toEqual([]);
    expect(c.laterWrites).toEqual([]);
    expect(c.summary.mutationFailureStatus).not.toHaveProperty(alias);
    const publisher = githubDouble(c.summary);
    await publish(validateSummary(c.summary), publisher);
    expect(publisher.comments).toHaveLength(1);
  },
);

import { bComposition } from "./b-double.ts";
import { B_ENUMS } from "../../scripts/real-acceptance/b-protocol.ts";
function compatibleBEnum(
  q: import("../../scripts/real-acceptance/b-protocol.ts").BQualification,
  key: string,
  value: string,
) {
  const b = { ...q, [key]: value };
  if (key === "cleanup") {
    b.cleanupBlocker = value === "unresolved" ? "access-check" : "none";
    b.disposal = value === "not-run" ? "not-run" : "purged";
  }
  if (key === "cleanupBlocker" && value !== "none") b.cleanup = "unresolved";
  if (key === "disposal" && value !== "purged") {
    b.cleanup = value === "not-run" ? "not-run" : "unresolved";
    b.cleanupBlocker = value === "not-run" ? "none" : "purge-proof";
  }
  if (key === "denialClass" && value === "none") b.revocation = "not-proven";
  return b;
}
it("TestBR472_v6_b_schema_and_canaries", async () => {
  const c = bComposition();
  const summary = await c.summary();
  expect(validateSummary(summary)).toEqual(summary);
  expect(summary.version).toBe(7);
  expect(() => validateSummary({ ...summary, version: 3 })).toThrow();
  for (const [key, values] of Object.entries(B_ENUMS)) {
    for (const value of values)
      expect(() =>
        validateSummary({
          ...summary,
          success: false,
          results: { ...summary.results, B: "not qualified" },
          bQualification: compatibleBEnum(summary.bQualification, key, value),
        }),
      ).not.toThrow();
    for (const value of ["unknown", undefined])
      expect(() =>
        validateSummary({
          ...summary,
          bQualification: { ...summary.bQualification, [key]: value },
        }),
      ).toThrow();
  }
  for (const key of [
    "boundary",
    "distinctAccounts",
    "preconditions",
    "share",
    "actorMatch",
    "aVisibility",
    "revocation",
    "cleanup",
  ] as const) {
    expect(() =>
      validateSummary({
        ...summary,
        bQualification: { ...summary.bQualification, [key]: B_ENUMS[key][0] },
      }),
    ).toThrow();
  }
  for (const canary of [
    c.email,
    c.email.trim().toLowerCase(),
    "private-B-canary",
    "synthetic-entry-name",
    "synthetic-provider-message",
  ])
    expect(JSON.stringify(summary)).not.toContain(canary);
});
it("TestBR474_v3_b_mutation_failure_status_class", async () => {
  const c = bComposition({ invitation: "pending" });
  c.before.push((x) => (x.route === "b-share" ? { status: 422 } : undefined));
  const summary = await c.summary();
  expect(summary.mutationFailureStatus["b-share"]).toBe("422");
  const clean = await bComposition().summary();
  for (const key of ["b-trash", "b-trash-purge", "b-access-delete"])
    expect(clean.mutationFailureStatus).not.toHaveProperty(key);
});
it("TestBR472_v6_b_schema_and_canaries qualification conjunction at every boundary", async () => {
  const summary = await bComposition().summary();
  const publisher = githubDouble(summary);
  for (const change of [
    { tokenLostAccount: "A" },
    { tokenLostAccount: "B" },
    { tokenLostAccount: "both" },
    { bQualification: { ...summary.bQualification, aVisibility: "not-run" } },
    {
      bQualification: { ...summary.bQualification, aVisibility: "unverified" },
    },
    { bQualification: { ...summary.bQualification, revocation: "not-run" } },
    {
      metrics: summary.metrics.map((row, index) =>
        index === 0
          ? { ...row, success: row.success - 1, rateLimited: 1 }
          : row,
      ),
    },
  ]) {
    const invalid = { ...summary, ...change };
    expect(() => validateSummary(invalid)).toThrow();
    await expect(publish(invalid, publisher)).rejects.toThrow();
  }
  expect(publisher.comments).toEqual([]);
  const aliases = summary.metrics
    .map((row) => row.route)
    .filter((route) => route.startsWith("b-") || route === "shared-with-me");
  expect(aliases).toEqual([
    "b-init",
    "b-item",
    "b-children",
    "b-access",
    "b-users",
    "b-invitations",
    "b-directory",
    "b-share",
    "b-access-delete",
    "b-trash",
    "b-trash-read",
    "b-trash-purge",
    "shared-with-me",
  ]);
  expect(() =>
    validateSummary({
      ...summary,
      metrics: [
        ...summary.metrics,
        { ...summary.metrics[0], route: "b-unknown" },
      ],
    }),
  ).toThrow();
});
it("TestBR472_v6_b_schema_and_canaries provider identifiers remain private", async () => {
  for (const field of ["actor", "drive", "folder", "invitation", "email"]) {
    const c = bComposition();
    const canary = 997000001;
    if (field === "actor")
      for (const item of c.items.values()) item.created_by = canary;
    if (field === "drive") {
      c.init.data = { drives: [{ id: canary, role: "admin" }] };
      for (const item of c.items.values()) item.drive_id = canary;
    }

    c.faults.push((x, reply) => {
      if (field === "folder" && x.route === "b-directory")
        return { status: 200, result: "success", data: { id: canary } };
      if (field === "invitation" && x.route === "b-share") {
        const data = structuredClone(reply.data) as Record<string, unknown>[];
        data[0]!.id = canary;
        return { status: 201, result: "success", data };
      }
      return undefined;
    });
    const checkpoints: unknown[] = [];
    c.deps.checkpoint = (summary) => {
      checkpoints.push(structuredClone(validateSummary(summary)));
    };
    const summary = await c.summary();
    const publisher = githubDouble(summary);
    await publish(summary, publisher);
    const publicText =
      JSON.stringify(checkpoints) +
      JSON.stringify(summary) +
      render(summary) +
      JSON.stringify(publisher.comments);
    const name = c.writes.find((x) => x.route === "b-directory")?.params.name;
    for (const value of [
      String(canary),
      c.email,
      c.email.toUpperCase(),
      "synthetic-entry-name",
      "synthetic-provider-message",
      name,
    ].filter((value): value is string => value !== undefined))
      expect(publicText).not.toContain(value);
  }
});
it("TestBR472_v6_b_schema_and_canaries rejects prior contracts", async () => {
  const summary = await bComposition().summary();
  for (const version of [3, 4, 5])
    expect(() => validateSummary({ ...summary, version })).toThrow();
  for (const bSetup of ["partial", "invalid"])
    expect(() => validateSummary({ ...summary, bSetup })).toThrow();
  for (const [key, value] of [
    ["invitation", "accepted"],
    ["invitationResult", "success"],
    ["userListing", "membership"],
    ["invitationListing", "pending"],
  ]) {
    expect(() =>
      validateSummary({
        ...summary,
        bQualification: { ...summary.bQualification, [key!]: value },
      }),
    ).toThrow();
  }
  for (const alias of ["b-invitation", "b-invitation-delete"])
    expect(() =>
      validateSummary({
        ...summary,
        mutationFailureStatus: { [alias]: "422" },
      }),
    ).toThrow();
});
it("TestBR472_v6_b_schema_and_canaries drive listing private fields", async () => {
  const c = bComposition();
  const email = "  " + c.email.toUpperCase() + "  ";
  const privateFields = {
    email,
    name: "<NAME>",
    display_name: "<DISPLAY_NAME>",
    first_name: "<FIRST_NAME>",
    last_name: "<LAST_NAME>",
    url: "<URL>",
    key: "<KEY>",
  };
  c.faults.push((x, reply) => {
    if (x.route === "b-users")
      return {
        status: 200,
        data: [{ id: 19, role: "admin", status: "active", ...privateFields }],
      };
    if (x.route === "b-invitations")
      return {
        status: 200,
        data: [
          {
            id: 997000003,
            status: "pending",
            file_id: 997000004,
            ...privateFields,
          },
        ],
      };
    return reply;
  });
  const checkpoints: unknown[] = [];
  c.deps.checkpoint = (summary) => {
    checkpoints.push(structuredClone(validateSummary(summary)));
  };
  const summary = await c.summary();
  expect(summary.results.B).toBe("qualified");
  expect(summary.fieldPresence).toMatchObject({
    userRole: true,
    userStatus: true,
    invitationStatus: true,
    invitationFileId: true,
  });
  const publisher = githubDouble(summary);
  await publish(summary, publisher);
  const text =
    JSON.stringify(checkpoints) +
    JSON.stringify(summary) +
    render(summary) +
    JSON.stringify(publisher.comments);
  for (const canary of [
    ...Object.values(privateFields),
    email.trim().toLowerCase(),
    "997000003",
    "997000004",
  ])
    expect(text).not.toContain(canary);
});
it.each([true, false, "success", undefined])(
  "TestBR474_v3_b_mutation_failure_status_class boolean result %s",
  (result) => {
    const failures = {};
    recordFailure(failures, "b-share", { status: 201, data: [{ result }] });
    expect(failures).toEqual(result === true ? {} : { "b-share": "other" });
  },
);
