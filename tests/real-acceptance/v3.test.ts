import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import {
  v2Composition,
  jsonReply,
  canonical,
  canonicalTime,
} from "./v2-double.ts";
import { render } from "../../scripts/real-acceptance/evidence.ts";
import { timestampRoute } from "../../scripts/real-acceptance/timestamp-route.ts";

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

it("TestBR471_v3_records_and_result_status accepted version histories", () => {
  // [BR id, accepted version, current version, current status, current source]
  const records: [number, number, number, string, string][] = [
    [464, 3, 5, "status: active", "source: F-059 v1"],
    [466, 3, 3, "status: active", "source: F-057 v3"],
    [471, 3, 6, "status: active", "source: F-058 v3"],
    [472, 2, 7, "status: active", "source: F-059 v1"],
    [474, 1, 3, "status: active", "source: F-058 v2"],
  ];
  for (const [id, accepted, current, status, source] of records) {
    const record = readFileSync(`business-rules/BR-${id}.md`, "utf8");
    expect(record).toContain(`version: ${current}`);
    expect(record).toContain(status);
    expect(record).toContain(source);
    expect(record).toContain(`v${accepted} — 2026-12-03 — F-057 v3 —`);
    expect(record).toContain(
      `v${accepted} accepted — 2026-12-03 — [#87 acceptance]`,
    );
    if (source === "source: F-059 v1")
      expect(record).toContain(
        `v${current} accepted — 2026-12-05 — [#75 acceptance]`,
      );
    if (source.startsWith("source: F-058"))
      expect(record).toContain(
        `v${current} accepted — 2026-12-05 — [#87 acceptance]`,
      );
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

it("TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation placeholder on next run", async () => {
  const c = v2Composition();
  c.content.set(11, "kdrive-mcp-acceptance-anchor-placeholder\n");
  const summary = await c.summary();
  expect(summary.success).toBe(false);
  expect(summary.failure).toBe("probe failed");
  expect(
    c.calls.some((x) => x.route === "download" && x.params.id === 11),
  ).toBe(true);
  expect(c.writes).toEqual([]);
  expect(c.journal.entries).toEqual([]);
  expect(summary.mutationFailureStatus).toEqual({});
});
