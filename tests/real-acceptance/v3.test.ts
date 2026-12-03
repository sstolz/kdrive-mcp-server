import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  v2Composition,
  jsonReply,
  canonical,
  canonicalTime,
} from "./v2-double.ts";
import {
  validateSummary,
  render,
} from "../../scripts/real-acceptance/evidence.ts";

it("TestBR464_v3_A_only_route_qualification exact body and confined timestamp", async () => {
  const c = v2Composition({ bootstrap: true });
  const summary = await c.summary();
  expect(summary.success).toBe(true);
  expect(summary.results).toMatchObject({
    share: "qualified",
    timestamp: "qualified",
    anchor: "qualified",
    B: "pending setup",
  });
  const post = c.calls.findIndex(
    (x) => x.route === "share" && x.method === "POST",
  );
  expect(JSON.stringify(c.calls[post]!.body)).toBe(
    '{"right":"public","can_download":true,"can_edit":false,"can_see_stats":null}',
  );
  expect(
    c.calls
      .slice(0, post)
      .filter((x) => x.route === "share")
      .map((x) => x.method),
  ).toEqual(["GET"]);
  const stamps = c.writes.filter((x) => x.route === "timestamp");
  expect(stamps.map((x) => x.body)).toEqual([
    "qualification-timestamp",
    canonical,
    canonical,
  ]);
  expect(stamps.map((x) => x.params.modified)).toEqual([
    1700000001,
    canonicalTime,
    canonicalTime,
  ]);
  const prefix = [...c.items.values()].find(
    (x) => x.name === "kdrive-mcp-acceptance-probe",
  )!;
  for (const x of stamps)
    expect(x.params).toMatchObject({ parent: prefix.id, conflict: "version" });
  expect(
    JSON.stringify(summary) +
      render(summary) +
      JSON.stringify(c.journal.entries),
  ).not.toContain("private-link-canary");
});

it.each([
  { reply: { status: 404 }, form: "http-404", allowed: true },
  {
    reply: jsonReply({ result: "success", data: null }),
    form: "null-data",
    allowed: true,
  },
  ...[400, 401, 403, 405, 429].map((status) => ({
    reply: { status },
    form: "http-4xx",
    allowed: false,
  })),
  { reply: { status: 503 }, form: "http-5xx", allowed: false },
  {
    reply: jsonReply({ result: "success", data: {} }),
    form: "object-data",
    allowed: false,
  },
  ...[undefined, false, [], "canary"].map((data) => ({
    reply: jsonReply({ result: "success", data }),
    form: "other-2xx",
    allowed: false,
  })),
  { reply: { status: 302 }, form: "other-status", allowed: false },
])(
  "TestBR464_v3_A_only_route_qualification absence $form",
  async ({ reply, form, allowed }) => {
    const c = v2Composition();
    let first = true;
    c.before.push((x) => {
      if (first && x.route === "share" && x.method === "GET") {
        first = false;
        return reply;
      }
      return undefined;
    });
    const summary = await c.summary();
    expect(summary.shareAbsence).toBe(form);
    expect(c.writes.some((x) => x.route === "share")).toBe(allowed);
  },
);

it.each(["http-404", "null-data"])(
  "TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation cleanup %s",
  async (form) => {
    const c = v2Composition({ bootstrap: true });
    let deleted = false;
    c.faults.push((x, reply) => {
      if (x.route === "share-delete") {
        deleted = true;
        return { status: 204 };
      }
      if (deleted && x.route === "share")
        return form === "http-404"
          ? { status: 404 }
          : jsonReply({ result: "success", data: null });
      return reply;
    });
    const summary = await c.summary();
    expect(summary.shareCleanupAbsence).toBe(form);
    expect(summary.cleanup).toBe("clean");
    expect(summary.mutationFailureStatus).toEqual({});
    const create = c.writes.find(
      (x) =>
        x.route === "create" &&
        x.params.name === "kdrive-mcp-acceptance-anchor.txt",
    );
    expect(create?.body).toBe("kdrive-mcp-acceptance-anchor-placeholder\n");
    const anchor = [...c.items.values()].find(
      (x) => x.name === "kdrive-mcp-acceptance-anchor.txt",
    )!;
    expect(c.content.get(Number(anchor.id))).toBe(canonical);
    expect(anchor.last_modified_at).toBe(canonicalTime);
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

it("TestBR472_v2_presence_and_schema v2 refusal and closed enums", async () => {
  const c = v2Composition();
  const summary = await c.summary();
  expect(summary.version).toBe(3);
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

it("TestBR471_v3_records_and_result_status residual link recovery", () => {
  const docs = readFileSync("docs/real-acceptance.md", "utf8");
  for (const phrase of [
    "shareCleanupAbsence: not-proven",
    "live or trashed",
    "permanently delete",
    "no summary",
  ])
    expect(docs).toContain(phrase);
});

import { counterComposition } from "./counter-double.ts";
import {
  ACTION_ATTEMPTS,
  MUTATIONS,
  recordFailure,
} from "../../scripts/real-acceptance/v3-protocol.ts";
import { Operator } from "../../scripts/real-acceptance/operator.ts";
import { timestampRoute } from "../../scripts/real-acceptance/timestamp-route.ts";

it("TestBR467_v2_direct_call_pacing_and_budget_bounds D14 maximum", async () => {
  const c = counterComposition();
  const summary = await c.summary();
  expect(summary.success).toBe(true);
  expect(c.counts()).toEqual({ probe: 113, cleanup: 47, total: 160 });
});

const reservationCases = [
  { action: "prefix", attempts: 86 },
  { action: "child", attempts: 58 },
  { action: "directory", attempts: 13 },
  { action: "create", attempts: 18 },
  { action: "timestamp", attempts: 8 },
  { action: "upload", attempts: 7 },
  { action: "share", attempts: 6 },
  { action: "version-delete", attempts: 6 },
  { action: "reconcile", attempts: 11 },
  { action: "shareAction", attempts: 7 },
  { action: "shareCleanup", attempts: 7 },
  { action: "share-delete", attempts: 6 },
  { action: "trash", attempts: 6 },
  { action: "control", attempts: 10 },
  { action: "trash-purge", attempts: 6 },
  { action: "restore", attempts: 10 },
  { action: "listing", attempts: 8 },
] as const;
it.each(
  reservationCases.flatMap((entry) =>
    [0, 1].map((short) => ({ ...entry, short })),
  ),
)(
  "TestBR467_v2_direct_call_pacing_and_budget_bounds $action short $short",
  async ({ action, attempts, short }) => {
    expect(ACTION_ATTEMPTS[action]).toBe(attempts);
    let time = 0;
    const op = new Operator({
      now: () => time,
      sleep: (ms) => {
        time += ms;
        return Promise.resolve();
      },
    });
    const cleanup = [
      "reconcile",
      "shareCleanup",
      "share-delete",
      "trash",
      "control",
      "trash-purge",
      "restore",
      "listing",
    ].includes(action);
    if (cleanup) await op.cleanup();
    const cap = cleanup ? 48 : 128;
    for (let i = 0; i < cap - attempts + short; i++)
      await op.call("item", "GET", () => Promise.resolve({ status: 200 }));
    if (short)
      expect(() => {
        op.reserve(attempts, action === "shareAction" ? 7 : 47);
      }).toThrow();
    else
      expect(() => {
        op.reserve(attempts, action === "shareAction" ? 7 : 47);
      }).not.toThrow();
  },
);

it.each([6, 7])(
  "TestBR464_v3_A_only_route_qualification share reservation remaining %s",
  async (remaining) => {
    const c = v2Composition({ privateMarker: true });
    const request = c.provider.request.bind(c.provider);
    let padded = false;
    c.provider.request = async (...args) => {
      const reply = await request(...args);
      if (!padded && args[0] === "versions" && args[1] === "GET") {
        padded = true;
        // The in-flight versions attempt is recorded on return.
        while (
          c.operator.metrics().reduce((n, row) => n + row.count, 0) <
          128 - remaining - 1
        )
          await c.operator.call("item", "GET", () =>
            Promise.resolve({ status: 200 }),
          );
      }
      return reply;
    };
    const summary = await c.summary();
    expect(c.calls.filter((x) => x.route === "share").length > 0).toBe(
      remaining === 7,
    );
    expect(summary.results.share).toBe(
      remaining === 7 ? "qualified" : "not qualified",
    );
  },
);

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
    const c = v2Composition({ bootstrap: true });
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
      return jsonReply(
        {
          result: "failure",
          data: "private-body-canary",
          error: "private-error-canary",
        },
        status,
      );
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

it.each(["share-delete", "version-delete", "trash", "trash-purge"] as const)(
  "TestBR474_mutation_failure_status_class empty DELETE %s",
  (alias) => {
    for (const status of [200, 204]) {
      const failures = {};
      recordFailure(failures, alias, { status, emptyBody: true });
      expect(failures).toEqual({});
    }
  },
);

it("TestBR464_v3_A_only_route_qualification timestamp route is probe only", () => {
  const base = {
    template: "/3/drive/{d}/upload",
    target:
      "/3/drive/101/upload?directory_id=10&file_name=synthetic&total_size=23&conflict=version",
  };
  expect(timestampRoute(base, 1700000001).target).toBe(
    `${base.target}&last_modified_at=1700000001`,
  );
  for (const suffix of [
    "&created_at=1",
    "&last_modified_at=1700000001",
    "&conflict=error",
  ])
    expect(() =>
      timestampRoute({ ...base, target: base.target + suffix }, 1700000001),
    ).toThrow();
  for (const seconds of [0, 1700000002, 1700000000.5])
    expect(() => timestampRoute(base, seconds)).toThrow();
  expect(readFileSync("src/kdrive/routes.ts", "utf8")).not.toContain(
    "last_modified_at",
  );
});

it.each([
  {
    data: { file_id: "20", right: "public", enabled: false },
    qualified: true,
    failed: false,
  },
  { data: { file_id: 20, right: "public" }, qualified: true, failed: false },
  { data: { file_id: 20, right: "inherit" }, qualified: false, failed: true },
  { data: { file_id: 99, right: "public" }, qualified: false, failed: true },
  { data: null, qualified: false, failed: true },
  ...[undefined, null, {}, -1, 1.5, "invalid"].map((file_id) => ({
    data: { file_id, right: "public" },
    qualified: false,
    failed: false,
  })),
])(
  "TestBR464_v3_A_only_route_qualification share read-back $data",
  async ({ data, qualified, failed }) => {
    const c = v2Composition();
    let reads = 0;
    c.before.push((x) =>
      x.route === "share" && x.method === "GET" && ++reads === 2
        ? jsonReply({ result: "success", data })
        : undefined,
    );
    const summary = await c.summary();
    expect(summary.results.share).toBe(
      qualified ? "qualified" : "not qualified",
    );
    expect(summary.failure).toBe(failed ? "probe failed" : "none");
  },
);

it.each(["absent", "invalid", "different", "timeout", "status", "wrong-right"])(
  "TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation leading cleanup $kind",
  async (kind) => {
    const c = v2Composition();
    let reads = 0;
    c.before.push((x) => {
      if (x.route !== "share" || x.method !== "GET" || ++reads !== 3)
        return undefined;
      if (kind === "timeout") throw new Error("private-read-canary");
      if (kind === "status") return { status: 503 };
      return jsonReply({
        result: "success",
        data:
          kind === "absent"
            ? {}
            : {
                file_id:
                  kind === "different" ? 99 : kind === "invalid" ? null : 20,
                right: "inherit",
              },
      });
    });
    const summary = await c.summary();
    expect(c.writes.filter((x) => x.route === "share-delete")).toHaveLength(
      kind === "different" ? 0 : 1,
    );
    expect(summary.shareCleanupAbsence).toBe(
      kind === "different" ? "not-proven" : "null-data",
    );
    expect(summary.cleanup).toBe(kind === "different" ? "unresolved" : "clean");
    expect(c.writes.some((x) => x.route === "trash")).toBe(true);
    expect(c.writes.some((x) => x.route === "trash-purge")).toBe(true);
    expect(summary.mutationFailureStatus).toEqual({});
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

it("TestBR472_v2_presence_and_schema token loss before link cleanup", async () => {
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

it("TestBR467_v2_direct_call_pacing_and_budget_bounds lost anchor cleanup", async () => {
  const c = counterComposition();
  c.faults.push((x) => {
    if (
      x.route === "create" &&
      x.params.name === "kdrive-mcp-acceptance-anchor.txt"
    )
      throw new Error("lost anchor response");
    return undefined;
  });
  const summary = await c.summary();
  expect(summary.success).toBe(false);
  expect(c.counts().cleanup).toBeLessThanOrEqual(48);
  expect(
    c.writes.filter(
      (x) =>
        x.route === "create" &&
        x.params.name === "kdrive-mcp-acceptance-anchor.txt",
    ),
  ).toHaveLength(1);
});

it("TestBR471_v3_records_and_result_status pending version histories", () => {
  for (const [id, version] of [
    [464, 3],
    [466, 3],
    [471, 3],
    [472, 2],
    [474, 1],
  ]) {
    const record = readFileSync(`business-rules/BR-${id}.md`, "utf8");
    expect(record).toContain(`version: ${version}`);
    expect(record).toContain("status: pending acceptance");
    expect(record).toContain("source: F-057 v3");
    expect(record).toContain(`v${version} — 2026-12-03 — F-057 v3 —`);
  }
});

it.each(["timeout", "malformed", "non-success", "informational"])(
  "TestBR464_v3_A_only_route_qualification pre-create $kind",
  async (kind) => {
    const c = v2Composition();
    c.before.push((x) => {
      if (x.route !== "share" || x.method !== "GET") return undefined;
      if (kind === "timeout") throw new Error("private-read-canary");
      if (kind === "informational") return { status: 101 };
      if (kind === "malformed") return { status: 200, emptyBody: false };
      return jsonReply({ result: "failure", data: null });
    });
    const summary = await c.summary();
    expect(summary.shareAbsence).toBe(
      kind === "timeout"
        ? "none"
        : kind === "informational"
          ? "other-status"
          : "other-2xx",
    );
    expect(summary.results.share).toBe("not qualified");
    expect(c.writes.filter((x) => x.route === "share")).toHaveLength(0);
    expect(summary.shareCleanupAbsence).toBe("not-run");
    expect(summary.mutationFailureStatus).toEqual({});
  },
);

it.each(["id", "content", "ignored-time"])(
  "TestBR464_v3_A_only_route_qualification timestamp $kind",
  async (kind) => {
    const c = v2Composition();
    c.faults.push((x, reply) => {
      if (x.route !== "timestamp") return undefined;
      if (kind === "id")
        return jsonReply({ result: "success", data: { id: 99 } });
      if (kind === "content") c.content.set(x.params.id!, "wrong-content");
      else c.items.get(x.params.id!)!.last_modified_at = 0;
      return reply;
    });
    const summary = await c.summary();
    expect(summary.results.anchor).toBe("not run");
    expect(summary.failure).toBe(
      kind === "ignored-time" ? "none" : "probe failed",
    );
    if (kind === "ignored-time")
      expect(summary.results.timestamp).toBe("not qualified");
    expect(c.writes.filter((x) => x.params.id === 11)).toHaveLength(0);
    expect(summary.mutationFailureStatus).toEqual({});
  },
);

it.each(["shareAbsence", "shareCleanupAbsence"] as const)(
  "TestBR472_v2_presence_and_schema required closed $key",
  async (key) => {
    const summary = await v2Composition().summary();
    for (const value of [undefined, null, 0, {}, "private-enum-canary"])
      expect(() => validateSummary({ ...summary, [key]: value })).toThrow();
  },
);
