import { providerChecks } from "../../scripts/real-acceptance/probe-protocol.ts";
import { mkdtempSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadSetup } from "../../scripts/real-acceptance/entry.ts";
import { expect, it } from "vitest";
import { qualify } from "../../scripts/real-acceptance/probe.ts";
import { composition } from "./support.ts";
import {
  candidateRoutes,
  routeComposition,
  type Candidate,
} from "./route-double.ts";
it("TestBR464_A_only_route_qualification", async () => {
  const c = composition();
  const result = await qualify(c.setup, c.provider, c.operator, c.journal);
  expect(result.results).toEqual({
    identity: "qualified",
    inventory: "qualified",
    anchor: "qualified",
    versions: "qualified",
    share: "qualified",
    trash: "qualified",
    timestamp: "qualified",
    versionDelete: "not qualified",
    trashPurge: "not qualified",
    B: "pending setup",
  });
  expect(result.success).toBe(true);
  expect(result.failure).toBe("none");
  expect(result.cleanup).toBe("retained trash/history");
  expect(
    c.provider.writes
      .filter((w) => w.id === c.setup.anchor)
      .map((w) => w.route),
  ).toEqual(["upload", "timestamp"]);
});
it("TestBR465 single discovered drive replaces protected allowlist equality", async () => {
  const c = v2Composition();
  expect(Object.keys(c.setup)).not.toContain("drives");
  expect(await c.summary()).toMatchObject({
    success: true,
    results: { inventory: "qualified", identity: "qualified" },
  });
});

const qualifiedResults = {
  identity: "qualified",
  inventory: "qualified",
  anchor: "qualified",
  versions: "qualified",
  share: "qualified",
  trash: "qualified",
  timestamp: "qualified",
  versionDelete: "qualified",
  trashPurge: "qualified",
  B: "pending setup",
};
const candidates: Candidate[] = [
  "anchor",
  "versions",
  "timestamp",
  "share",
  "versionDelete",
  "trash",
  "trashPurge",
];
it.each(candidates)(
  "BR-464 unsupported %s is measured independently",
  async (candidate) => {
    const c = routeComposition(candidate, "unsupported");
    const result = await qualify(c.setup, c.provider, c.operator, c.journal);
    const expected = { ...qualifiedResults, [candidate]: "not qualified" };
    if (candidate === "versions") expected.versionDelete = "not qualified";
    if (candidate === "timestamp") expected.anchor = "not run";
    if (candidate === "trash") expected.trashPurge = "not qualified";
    if (candidate === "anchor") {
      Object.assign(expected, {
        versions: "not run",
        timestamp: "qualified",
        share: "not run",
        versionDelete: "not run",
        trash: "qualified",
        trashPurge: "qualified",
      });
    }
    expect(result).toEqual({
      shareAbsence: expect.any(String) as unknown,
      shareCleanupAbsence: expect.any(String) as unknown,
      mutationFailureStatus: expect.any(Object) as unknown,
      identityBinding: "init-match",
      fieldPresence: expect.any(Object) as unknown,
      success: !["anchor", "trash"].includes(candidate),
      results: expected,
      failure: ["anchor", "trash"].includes(candidate)
        ? "probe failed"
        : "none",
      cleanup:
        candidate === "anchor"
          ? "clean"
          : candidate === "trash"
            ? "unresolved"
            : candidate === "trashPurge"
              ? "retained trash/history"
              : "clean",
    });
    const method =
      candidate === "versions"
        ? "GET"
        : ["versionDelete", "trash", "trashPurge"].includes(candidate)
          ? "DELETE"
          : "POST";
    expect(
      c.attempted.filter(
        (call) => call === `${candidateRoutes[candidate]}:${method}`,
      ),
    ).toHaveLength(1);
  },
);
const contradictions = [
  {
    candidate: "anchor",
    cleanup: "unresolved",
    changes: {
      anchor: "not qualified",
      versions: "not run",
      share: "not run",
      versionDelete: "not run",
    },
  },
  {
    candidate: "versions",
    cleanup: "clean",
    changes: {
      versions: "not run",
      share: "not run",
      versionDelete: "not run",
    },
  },
  {
    candidate: "timestamp",
    cleanup: "clean",
    changes: {
      anchor: "not run",
      timestamp: "not qualified",
    },
  },
  {
    candidate: "share",
    cleanup: "clean",
    changes: { share: "not qualified", versionDelete: "not run" },
  },
  {
    candidate: "versionDelete",
    cleanup: "clean",
    changes: { versionDelete: "not qualified" },
  },
  {
    candidate: "trash",
    cleanup: "unresolved",
    changes: { trash: "not run", trashPurge: "not qualified" },
  },
  {
    candidate: "trashPurge",
    cleanup: "retained trash/history",
    changes: { trashPurge: "not qualified" },
  },
] as const;
it.each(contradictions)(
  "BR-464 $candidate read-back contradiction prevents qualification",
  async ({ candidate, cleanup, changes }) => {
    const c = routeComposition(candidate, "contradiction");
    const result = await qualify(c.setup, c.provider, c.operator, c.journal);
    expect(result).toEqual({
      shareAbsence: expect.any(String) as unknown,
      shareCleanupAbsence: expect.any(String) as unknown,
      mutationFailureStatus: expect.any(Object) as unknown,
      identityBinding: "init-match",
      fieldPresence: expect.any(Object) as unknown,
      success: candidate === "timestamp",
      results: { ...qualifiedResults, ...changes },
      failure: candidate === "timestamp" ? "none" : "probe failed",
      cleanup,
    });
    expect(c.journal.unresolved).toBe(cleanup === "unresolved");
  },
);

it.each(["routes", "predicates"])(
  "BR-464 protected probe secrets cannot supply %s",
  (key) => {
    const directory = mkdtempSync(
      join(tmpdir(), "qualification-secret-shape-"),
    );
    const c = composition();
    const probe = {
      drive: c.setup.drive,
      prefix: c.setup.prefix,
      anchor: c.setup.anchor,
      anchorName: c.setup.anchorName,
      initial: c.setup.initial,
      modified: c.setup.modified,
    };
    const files = {
      "a-token": c.setup.token,
      "a-identity": JSON.stringify(c.setup.identity),
      "a-drives": JSON.stringify(c.setup.drives),
      probe: JSON.stringify(probe),
      "b-token": "",
    };
    for (const [name, content] of Object.entries(files)) {
      writeFileSync(join(directory, name), content, { mode: 0o600 });
    }
    expect(() => loadSetup(directory)).toThrow();
    writeFileSync(
      join(directory, "probe"),
      JSON.stringify({
        ...probe,
        [key]: { upload: "private-route-or-predicate" },
      }),
    );
    expect(() => loadSetup(directory)).toThrow();
    expect(c.provider.calls).toEqual([]);
    expect(c.provider.writes).toEqual([]);
  },
);

it("BR-467 all candidate routes and 302 downloads finish in 28 v3 cleanup attempts", async () => {
  const c = routeComposition("anchor", "none");
  const request = c.provider.request.bind(c.provider);
  let content = "";
  c.provider.request = async (...parameters) => {
    const reply = await request(...parameters);
    if (parameters[0] !== "download") return reply;
    content = reply.content ?? "";
    return { status: 302, location: "https://storage.invalid/exact" };
  };
  c.provider.storage = (location) => {
    expect(location).toBe("https://storage.invalid/exact");
    return Promise.resolve({ status: 200, content });
  };
  let cleanupStarts = 0;
  const cleanup = c.operator.cleanup.bind(c.operator);
  c.operator.cleanup = async () => {
    cleanupStarts = c.operator
      .metrics()
      .reduce((sum, row) => sum + row.count, 0);
    await cleanup();
  };
  const result = await qualify(c.setup, c.provider, c.operator, c.journal);
  const attempts = c.operator
    .metrics()
    .reduce((sum, row) => sum + row.count, 0);
  // Includes target revalidation and three downloads with their storage hops.
  expect(attempts - cleanupStarts).toBe(28);
  expect(attempts - cleanupStarts).toBeLessThanOrEqual(48);
  expect(result).toEqual({
    shareAbsence: expect.any(String) as unknown,
    shareCleanupAbsence: expect.any(String) as unknown,
    mutationFailureStatus: expect.any(Object) as unknown,
    identityBinding: "init-match",
    fieldPresence: expect.any(Object) as unknown,
    success: true,
    failure: "none",
    cleanup: "clean",
    results: qualifiedResults,
  });
  expect(c.journal.unresolved).toBe(false);
});

it.each(["unsupported", "contradiction"] as const)(
  "BR-466 timestamp %s makes zero anchor writes",
  async (fault) => {
    const c = routeComposition("timestamp", fault);
    const result = await qualify(c.setup, c.provider, c.operator, c.journal);
    expect(result.results.anchor).toBe("not run");
    expect(result.results.timestamp).toBe("not qualified");
    expect(result.cleanup).toBe("clean");
    expect(result.failure).toBe("none");
    expect(
      c.provider.writes.filter((write) => write.id === c.setup.anchor),
    ).toEqual([]);
    expect(c.attempted.filter((call) => call === "timestamp:POST")).toEqual([
      "timestamp:POST",
    ]);
    expect(
      c.journal.entries.filter((entry) => entry.params.id === c.setup.anchor),
    ).toEqual([]);
  },
);

it("BR-466 unsupported setter double rejects both child and anchor ids", async () => {
  const c = composition({ unsupported: true });
  const result = await qualify(c.setup, c.provider, c.operator, c.journal);
  expect(result.results.anchor).toBe("not run");
  expect(result.results.timestamp).toBe("not qualified");
  expect(result.cleanup).toBe("retained trash/history");
  expect(c.provider.writes.filter((write) => write.id === 11)).toEqual([]);
  for (const id of [11, 12]) {
    const reply = await c.provider.request(
      "timestamp",
      "POST",
      { drive: 101, id },
      { last_modified_at: 1001 },
      new AbortController().signal,
      c.setup.token,
    );
    expect(reply).toEqual({ status: 405 });
  }
});

it("TestBR465 recorded init is a snapshot and refuses its multiple-drive boundary", async () => {
  const c = v2Composition();
  c.faults.push((request) =>
    request.route === "init" ? jsonReply(recordedInit()) : undefined,
  );
  expect(await c.run()).toMatchObject({ success: false });
  expect(c.calls.map((request) => request.route)).toEqual(["init"]);
  expect(c.writes).toEqual([]);
  expect(c.journal.entries).toEqual([]);
});

it("TestBR464 unobserved candidate bodies cannot qualify production checks", () => {
  expect(() => providerChecks.share({ status: 200 })).toThrow();
  expect(providerChecks.share({ status: 200, data: {} })).toBeUndefined();
  expect(providerChecks.versions({ status: 200 })).toBeUndefined();
});

// v2 exercises production discovery, never the injected v1 boundary decisions.
import {
  v2Composition,
  recordedInit,
  jsonReply,
  anchorName,
  retained,
  canonical,
  canonicalTime,
} from "./v2-double.ts";
import { productionProvider } from "../../scripts/real-acceptance/provider.ts";
import { startUpstream, transport } from "../helpers/kdrive.ts";

it("TestBR465_v2_snapshot_marker_and_identity", async () => {
  const raw = recordedInit();
  const serialized = JSON.stringify(raw);
  const upstream = await startUpstream(() => ({
    body: serialized,
    headers: {
      "content-type": "application/json",
      "content-length": String(Buffer.byteLength(serialized)),
    },
  }));
  try {
    const provider = await productionProvider(transport(upstream));
    const reply = await provider.request(
      "init",
      "GET",
      { drive: 101 },
      undefined,
      new AbortController().signal,
      "private-canary",
    );
    expect(reply.data).toEqual(raw.data);
    const c = v2Composition();
    c.faults.push((call) => (call.route === "init" ? reply : undefined));
    const result = await c.run();
    expect(result.success).toBe(false); // Snapshot is complete, but has four drives.
    expect(c.calls.map((call) => call.route)).toEqual(["init"]);
    expect(c.writes).toEqual([]);
  } finally {
    await upstream.close();
  }
});

it.each([
  { privateMarker: false },
  { privateMarker: true },
  { initUser: 9 },
  { initUser: "9" },
  { bootstrap: true },
])("TestBR465_v2_snapshot_marker_and_identity", async (options) => {
  const c = v2Composition(options);
  const result = await c.summary();
  expect(result).toMatchObject({
    success: true,
    identityBinding:
      "initUser" in options ? "init-match" : "first-create-bound",
    results: {
      inventory: "qualified",
      identity: "qualified",
      B: "pending setup",
    },
  });
  expect(c.calls.filter((call) => call.route === "init")).toHaveLength(1);
  expect(
    c.calls.find((call) => call.route === "init")?.params.cursor,
  ).toBeUndefined();
  expect(result.fieldPresence.initUserId).toBe("initUser" in options);
  expect(
    c.calls.some((call) => call.route === "children" && call.params.id === 1),
  ).toBe(true);
  if (options.privateMarker) {
    const exact = c.calls.findIndex(
      (call) => call.route === "item" && call.params.id === 2,
    );
    const listing = c.calls.findIndex(
      (call) => call.route === "children" && call.params.id === 2,
    );
    expect(exact).toBeGreaterThan(-1);
    expect(listing).toBeGreaterThan(exact);
  }
  expect(c.items.get(1)?.parent_id).toBe(1);
  expect(
    c.calls.filter((call) => call.route === "item" && call.params.id === 1)
      .length,
  ).toBeLessThan(12);
});

const unsafeSnapshots: {
  label: string;
  mutate(c: ReturnType<typeof v2Composition>): void;
}[] = [
  {
    label: "zero drives",
    mutate: (c) => {
      (c.init.data as Record<string, unknown>).drives = [];
    },
  },
  {
    label: "multiple drives",
    mutate: (c) => {
      c.init.data = recordedInit().data;
    },
  },
  ...[
    [
      { id: 101, role: "admin" },
      { id: 101, role: "admin" },
    ],
    [{ id: 0, role: "admin" }],
    [{ id: 1.5, role: "admin" }],
    [{ id: 101, role: "" }],
    [{ id: 101 }],
    Array.from({ length: 33 }, (_, i) => ({ id: i + 1, role: "admin" })),
  ].map((drives, i) => ({
    label: `invalid drives ${i}`,
    mutate(c: ReturnType<typeof v2Composition>) {
      (c.init.data as Record<string, unknown>).drives = drives;
    },
  })),
  ...[
    "cursor",
    "next",
    "next_cursor",
    "next_page",
    "has_more",
    "truncated",
    "incomplete",
    "total",
    "total_count",
  ].flatMap((key) =>
    [false, true].map((nested) => ({
      label: `${nested ? "data" : "envelope"} ${key}`,
      mutate(c: ReturnType<typeof v2Composition>) {
        const target = nested
          ? (c.init.data as Record<string, unknown>)
          : c.init;
        target[key] = ["has_more", "truncated", "incomplete"].includes(key)
          ? true
          : key.startsWith("total")
            ? 2
            : "private-cursor-canary";
      },
    })),
  ),
  {
    label: "missing marker",
    mutate: (c) => {
      c.items.delete(3);
    },
  },
  {
    label: "marker file",
    mutate: (c) => {
      c.items.get(3)!.type = "file";
    },
  },
  {
    label: "dead marker",
    mutate: (c) => {
      c.items.get(3)!.status = "trashed";
    },
  },
  {
    label: "foreign drive",
    mutate: (c) => {
      c.items.get(3)!.drive_id = 102;
    },
  },
  {
    label: "both locations",
    mutate: (c) => {
      c.items.set(2, {
        ...c.items.get(3)!,
        id: 2,
        parent_id: 1,
        name: "Private",
      });
      c.items.set(4, { ...c.items.get(3)!, id: 4, parent_id: 2 });
    },
  },
  {
    label: "duplicate Private",
    mutate: (c) => {
      for (const id of [2, 4])
        c.items.set(id, { ...c.items.get(3)!, id, name: "Private" });
    },
  },
  {
    label: "Private file",
    mutate: (c) => {
      c.items.set(2, {
        ...c.items.get(3)!,
        id: 2,
        name: "Private",
        type: "file",
      });
    },
  },
  {
    label: "Private exact mismatch",
    mutate: (c) => {
      c.items.set(2, { ...c.items.get(3)!, id: 2, name: "Private" });
      c.faults.push((call, reply) =>
        call.route === "item" && call.params.id === 2
          ? { ...reply, data: { ...(reply.data as object), parent_id: 99 } }
          : undefined,
      );
    },
  },
  ...[undefined, null, {}, "", 0, -1].map((owner, index) => ({
    label: `invalid marker owner ${index}`,
    mutate(c: ReturnType<typeof v2Composition>) {
      c.items.get(3)!.created_by = owner;
    },
  })),
  ...[null, {}, "", 0, -1, "other"].map((id, index) => ({
    label: `invalid init identity ${index}`,
    mutate(c: ReturnType<typeof v2Composition>) {
      (c.init.data as Record<string, unknown>).user = { id };
    },
  })),
];
it.each(unsafeSnapshots)(
  "TestBR465_v2_snapshot_marker_and_identity",
  async (snapshot) => {
    const { label } = snapshot;
    const c = v2Composition({ bootstrap: true });
    snapshot.mutate(c);
    const result = await c.run();
    expect(result.success, label).toBe(false);
    expect(c.writes, label).toEqual([]); // Includes bootstrap and finalization.
    expect(
      c.calls.some((call) => call.route === "download"),
      label,
    ).toBe(false);
  },
);

it.each(["later", "missing-terminal", "repeated", "overflow", "pages"])(
  "TestBR465_v2_snapshot_marker_and_identity",
  async (variant) => {
    const c = v2Composition();
    c.pages.set("1:", {
      result: "success",
      data: [],
      has_more: true,
      cursor: "page-2",
    });
    c.pages.set("1:page-2", {
      result: "success",
      data: [c.items.get(3)],
      has_more: false,
    });
    if (variant === "missing-terminal")
      c.pages.get("1:page-2")!.has_more = undefined;
    if (variant === "repeated")
      Object.assign(c.pages.get("1:page-2")!, {
        has_more: true,
        cursor: "page-2",
      });
    if (variant === "overflow")
      c.pages.get("1:page-2")!.data = Array.from({ length: 1000 }, (_, i) => ({
        ...c.items.get(3),
        id: i + 100,
      }));
    if (variant === "pages")
      for (let i = 2; i < 20; i++)
        c.pages.set(`1:page-${i}`, {
          result: "success",
          data: [],
          has_more: true,
          cursor: `page-${i + 1}`,
        });
    const result = await c.run();
    expect(result.success).toBe(variant === "later");
    if (variant !== "later") expect(c.writes).toEqual([]);
  },
);

it.each([
  "supported",
  "bootstrap",
  "setter",
  "versions",
  "share",
  "trash-purge",
])("TestBR464_v3_A_only_route_qualification", async (variant) => {
  const c = v2Composition({ bootstrap: variant === "bootstrap" });
  c.before.push((call) =>
    call.route === variant ||
    (variant === "setter" && call.route === "timestamp")
      ? { status: 405 }
      : undefined,
  );
  const result = await c.run();
  expect(result.success).toBe(true);
  expect(result.results.B).toBe("pending setup");
  expect(result.results.anchor).toBe(
    variant === "setter" ? "not run" : "qualified",
  );
  if (!["supported", "bootstrap"].includes(variant))
    expect(
      result.results[
        variant === "setter"
          ? "timestamp"
          : variant === "trash-purge"
            ? "trashPurge"
            : variant
      ],
    ).toBe("not qualified");
  const creates = c.writes.filter(
    (call) => call.route === "create" && call.params.name !== anchorName,
  );
  expect(creates).toHaveLength(1);
  const child = c.journal.entries.find((entry) => entry.route === "timestamp")
    ?.params.id;
  expect(child).toBeDefined();
  for (const call of c.writes.filter((entry) =>
    [
      "share",
      "share-delete",
      "version-delete",
      "trash",
      "trash-purge",
    ].includes(entry.route),
  ))
    expect(call.params.id).toBe(child);
  expect(
    c.writes.filter(
      (call) =>
        call.route !== "directory" &&
        (call.params.id === 3 || call.params.id === 10),
    ),
  ).toEqual([]);
  if (variant === "setter")
    expect(c.writes.filter((call) => call.params.id === 11)).toEqual([]);
});

it("TestBR473_product_headers_and_bodyless_delete", async () => {
  const seen: {
    method: string;
    path: string;
    headers: Record<string, unknown>;
    body: string;
  }[] = [];
  const upstream = await startUpstream(async (request) => {
    const chunks: Buffer[] = [];
    if (request.raw)
      for await (const chunk of request.raw.req)
        chunks.push(Buffer.from(chunk as Uint8Array));
    seen.push({
      method: request.method,
      path: request.path,
      headers: request.headers,
      body: Buffer.concat(chunks).toString(),
    });
    return { json: { result: "success", data: { id: 20 } } };
  });
  try {
    const provider = await productionProvider(transport(upstream));
    for (const route of [
      "trash",
      "share-delete",
      "version-delete",
      "trash-purge",
    ] as const) {
      await provider.request(
        route,
        "DELETE",
        { drive: 101, id: 20, version: 1 },
        undefined,
        new AbortController().signal,
        "private-canary",
      );
    }
    await provider.request(
      "item",
      "GET",
      { drive: 101, id: 20 },
      undefined,
      new AbortController().signal,
      "private-canary",
    );
    expect(seen.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "DELETE /2/drive/101/files/20",
      "DELETE /2/drive/101/files/20/link",
      "DELETE /2/drive/101/files/20/versions/1",
      "DELETE /2/drive/101/trash/20",
      "GET /3/drive/101/files/20",
    ]);
    for (const request of seen) {
      expect(request.headers.authorization).toBe("Bearer private-canary");
      expect(request.headers.cookie).toBeUndefined();
      expect(request.headers["user-agent"]).toBe(
        `kdrive-mcp-server/${(JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version}`,
      );
      expect(request.headers["accept-encoding"]).toBe("identity");
      expect(request.headers.accept).toBe("application/json");
      if (request.method === "DELETE") {
        expect(request.body).toBe("");
        expect(request.headers["content-type"]).toBeUndefined();
      }
    }
  } finally {
    await upstream.close();
  }
});

it.each([
  { route: "timestamp", method: "DELETE" },
  { route: "share", method: "DELETE" },
  { route: "share-delete", method: "POST" },
  { route: "version-delete", method: "POST" },
  { route: "trash", method: "POST" },
  { route: "trash-purge", method: "POST" },
  { route: "create", method: "DELETE" },
  { route: "upload", method: "DELETE" },
  { route: "directory", method: "DELETE" },
] as const)(
  "TestBR464_v3_A_only_route_qualification",
  async ({ route, method }) => {
    let requests = 0;
    const provider = await productionProvider({
      lookup: () => {
        requests++;
        throw new Error("must refuse before network");
      },
    });
    await expect(
      provider.request(
        route,
        method,
        {
          drive: 101,
          id: 20,
          parent: 10,
          name: "qualification-child",
          version: 1,
        },
        undefined,
        new AbortController().signal,
        "private-canary",
      ),
    ).rejects.toThrow();
    expect(requests).toBe(0);
  },
);

it.each([
  ...["trash-purge", "version-delete", "trash"].flatMap((route) =>
    [1, 3, 10, 11, 99].map((id) => ({ route, id })),
  ),
  { route: "timestamp", id: 3 },
  { route: "upload", id: 99 },
  { route: "share", id: 11 },
  { route: "share-delete", id: 11 },
])("TestBR464_v3_A_only_route_qualification", async ({ route, id }) => {
  const c = v2Composition();
  // Valid discovered ancestors and a distinct current-run child ensure these
  // targets are refused by the v2 boundary before any provider dispatch.
  c.items.set(99, { ...c.items.get(11)!, id: 99, name: "prior-run-child" });
  const dispatch = async () => {
    const params = {
      drive: 101,
      id,
      parent: 10,
      version: 1,
      name: anchorName,
    };
    try {
      validateMutationAlias(route as Alias, params, {
        marker: 3,
        prefix: 10,
        child: 20,
        childName: "current-run-child",
        childCreateAttempted: true,
        anchor: 11,
        setterQualified: true,
      });
    } catch (error) {
      // Tag the v2 validator's refusal: a provider-side refusal must not pass.
      throw new Error(`validator: ${(error as Error).message}`);
    }
    await c.provider.request(
      route as Alias,
      ["trash-purge", "version-delete", "trash", "share-delete"].includes(route)
        ? "DELETE"
        : "POST",
      params,
      "private-value-canary",
      new AbortController().signal,
      c.setup.token,
    );
  };
  await expect(dispatch()).rejects.toThrow(/^validator: .*refused$/);
  expect(c.calls).toEqual([]);
  expect(c.writes).toEqual([]);
  expect(c.journal.entries).toEqual([]);
});

it.each([null, "", false])(
  "TestBR465_v2_snapshot_marker_and_identity",
  async (empty) => {
    const c = v2Composition();
    for (const target of [c.init, c.init.data as Record<string, unknown>]) {
      for (const key of ["cursor", "next", "next_cursor", "next_page"])
        target[key] = empty === false ? null : empty;
      for (const key of ["has_more", "truncated", "incomplete"])
        target[key] = false;
      for (const key of ["total", "total_count"]) target[key] = 1;
    }
    c.init.privateUnknown = null;
    const summary = await c.summary();
    expect(summary.success).toBe(true);
    expect(summary.fieldPresence.initUnknownKeys).toBe(true);
  },
);

it.each(["invalid-json", "envelope", "oversized"])(
  "TestBR465_v2_snapshot_marker_and_identity",
  async (variant) => {
    const body =
      variant === "invalid-json"
        ? "{"
        : variant === "envelope"
          ? JSON.stringify({
              result: "failed",
              data: { drives: [{ id: 101, role: "admin" }] },
            })
          : JSON.stringify({
              result: "success",
              data: { drives: [{ id: 101, role: "admin" }] },
              unknown: "x".repeat(4_194_305),
            });
    const upstream = await startUpstream(() => ({
      body,
      headers: {
        "content-type": "application/json",
        "content-length": String(Buffer.byteLength(body)),
      },
    }));
    try {
      const provider = await productionProvider(transport(upstream));
      const c = v2Composition({ bootstrap: true });
      const result = await qualify(c.setup, provider, c.operator, c.journal);
      expect(result.success).toBe(false);
      expect(upstream.seen.map((request) => request.method)).toEqual(["GET"]);
    } finally {
      await upstream.close();
    }
  },
);

import {
  validateMutationAlias,
  type MutationBoundary,
} from "../../scripts/real-acceptance/probe-discovery.ts";
import type { Alias } from "../../scripts/real-acceptance/operator.ts";
import type { Params } from "../../scripts/real-acceptance/probe.ts";
const validBoundary: MutationBoundary = {
  marker: 3,
  prefix: 10,
  child: 20,
  childName: "child",
  anchor: 11,
  setterQualified: true,
  childCreateAttempted: false,
};
const refusedMutations: {
  reason: string;
  route: Alias;
  params: Partial<Params>;
  boundary?: Partial<MutationBoundary>;
}[] = [
  {
    reason: "upload parent",
    route: "upload",
    params: { id: 20, parent: 3, name: "child" },
  },
  {
    reason: "upload name",
    route: "upload",
    params: { id: 20, parent: 10, name: anchorName },
  },
  {
    reason: "anchor upload parent",
    route: "upload",
    params: { id: 11, parent: 3, name: anchorName },
  },
  {
    reason: "anchor upload name",
    route: "upload",
    params: { id: 11, parent: 10, name: "child" },
  },
  {
    reason: "anchor create before setter",
    route: "create",
    params: { parent: 10, name: anchorName },
    boundary: { anchor: 0, setterQualified: false },
  },
  {
    reason: "anchor timestamp before setter",
    route: "timestamp",
    params: {
      id: 11,
      parent: 10,
      name: anchorName,
      conflict: "version",
      modified: 1700000000,
    },
    boundary: { setterQualified: false },
  },
  ...[
    {
      id: 20,
      name: "child",
      valid: 1700000001,
      invalid: [1700000000, 1700000002],
    },
    { id: 11, name: anchorName, valid: 1700000000, invalid: [1700000001] },
  ].flatMap(({ id, name, valid, invalid }) => {
    const params = {
      id,
      parent: 10,
      name,
      conflict: "version" as const,
      modified: valid,
    };
    return [
      ...invalid.map((modified) => ({
        reason: `timestamp ${id} off-set ${modified}`,
        route: "timestamp" as const,
        params: { ...params, modified },
      })),
      ...["created_at", "extra"].map((key) => ({
        reason: `timestamp ${id} forbidden ${key}`,
        route: "timestamp" as const,
        params: { ...params, [key]: 1 },
      })),
      {
        reason: `timestamp ${id} conflict`,
        route: "timestamp" as const,
        params: { ...params, conflict: "error" as const },
      },
    ];
  }),
  {
    reason: "second child create",
    route: "create",
    params: { parent: 10, name: "child" },
  },
  {
    reason: "second attempted child create",
    route: "create",
    params: { parent: 10, name: "child" },
    boundary: { child: 0, childCreateAttempted: true },
  },
  {
    reason: "empty child name create",
    route: "create",
    params: { parent: 10, name: "" },
    boundary: { child: 0, childName: "" },
  },
  {
    reason: "empty child name upload",
    route: "upload",
    params: { id: 20, parent: 10, name: "" },
    boundary: { childName: "" },
  },
];
it.each(refusedMutations)(
  "BR-464 v2 $reason refuses before dispatch",
  async ({ route, params, boundary }) => {
    const c = v2Composition();
    const dispatch = async () => {
      try {
        validateMutationAlias(route, params, {
          ...validBoundary,
          ...boundary,
        });
      } catch (error) {
        throw new Error(`validator: ${(error as Error).message}`);
      }
      await c.provider.request(
        route,
        "POST",
        { drive: 101, ...params },
        undefined,
        new AbortController().signal,
        c.setup.token,
      );
    };
    await expect(dispatch()).rejects.toThrow(/^validator: .*refused$/);
    expect(c.calls).toEqual([]);
    expect(c.writes).toEqual([]);
    expect(c.journal.entries).toEqual([]);
  },
);
it.each([
  { id: 20, name: "child", modified: 1700000001 },
  { id: 11, name: anchorName, modified: 1700000000 },
])(
  "BR-464 v3 timestamp starting params $id pass the validator",
  ({ id, name, modified }) => {
    expect(() => {
      validateMutationAlias(
        "timestamp",
        { id, parent: 10, name, conflict: "version", modified },
        validBoundary,
      );
    }).not.toThrow();
  },
);
it.each([null, 0, ""])(
  "BR-465 v2 diagnostic account ID %s records presence without refusing",
  async (id) => {
    const c = v2Composition();
    (c.init.data as Record<string, unknown>).account = { id };
    expect(await c.summary()).toMatchObject({
      success: true,
      identityBinding: "first-create-bound",
      fieldPresence: { initAccountId: true },
    });
  },
);

it("BR-467 v2 eighth fallback run verifies cleanup in 38 attempts", async () => {
  const c = v2Composition({ privateMarker: true, initUser: 9, purge: 405 });
  for (let id = 100; id < 107; id++) c.items.set(id, retained(id));
  c.before.push((call) =>
    call.route === "trash-read" && call.params.parent !== undefined
      ? { status: 400 }
      : undefined,
  );
  let content = "";
  c.faults.push((call, reply) => {
    if (call.route !== "download") return undefined;
    content = reply.content ?? "";
    return { status: 302, location: "https://storage.invalid/exact" };
  });
  c.provider.storage = (location) => {
    expect(location).toBe("https://storage.invalid/exact");
    return Promise.resolve({ status: 200, content });
  };
  let cleanupStarts = 0;
  const cleanup = c.operator.cleanup.bind(c.operator);
  c.operator.cleanup = async () => {
    cleanupStarts = c.operator
      .metrics()
      .reduce((sum, row) => sum + row.count, 0);
    await cleanup();
  };
  const result = await c.summary();
  const attempts = c.operator
    .metrics()
    .reduce((sum, row) => sum + row.count, 0);
  expect(attempts - cleanupStarts).toBe(38);
  expect(attempts - cleanupStarts).toBeLessThanOrEqual(48);
  expect(result).toMatchObject({
    success: true,
    failure: "none",
    cleanup: "retained trash/history",
    results: {
      share: "qualified",
      timestamp: "qualified",
      trash: "qualified",
      trashPurge: "not qualified",
    },
    fieldPresence: { scopedTrashHasMore: false },
  });
  expect(c.journal.unresolved).toBe(false);
  expect(c.content.get(11)).toBe(canonical);
  expect(c.items.get(11)?.last_modified_at).toBe(canonicalTime);
  expect(
    [...c.items.values()].filter((item) => item.status === "trashed"),
  ).toHaveLength(8);
});

it("TestBR473_product_headers_and_bodyless_delete v3 share and timestamp wire", async () => {
  const captured: {
    path: string;
    query: [string, string][];
    type: unknown;
    body: string;
  }[] = [];
  const upstream = await startUpstream(async (request) => {
    const chunks: Buffer[] = [];
    if (request.raw)
      for await (const chunk of request.raw.req)
        chunks.push(Buffer.from(chunk as Uint8Array));
    captured.push({
      path: request.path,
      query: [...request.query.entries()],
      type: request.headers["content-type"],
      body: Buffer.concat(chunks).toString("utf8"),
    });
    return { json: { result: "success", data: { id: 20 } } };
  });
  try {
    const provider = await productionProvider(transport(upstream));
    const signal = new AbortController().signal;
    await provider.request(
      "share",
      "POST",
      { drive: 101, id: 20 },
      {
        right: "public",
        can_download: true,
        can_edit: false,
        can_see_stats: null,
      },
      signal,
      "private-canary",
    );
    await provider.request(
      "timestamp",
      "POST",
      {
        drive: 101,
        id: 20,
        parent: 10,
        name: "synthetic",
        conflict: "version",
        modified: 1700000001,
      },
      "qualification-timestamp",
      signal,
      "private-canary",
    );
    expect(captured).toEqual([
      {
        path: "/2/drive/101/files/20/link",
        query: [],
        type: "application/json",
        body: '{"right":"public","can_download":true,"can_edit":false,"can_see_stats":null}',
      },
      {
        path: "/3/drive/101/upload",
        query: [
          ["directory_id", "10"],
          ["file_name", "synthetic"],
          ["total_size", "23"],
          ["conflict", "version"],
          ["last_modified_at", "1700000001"],
        ],
        type: "application/octet-stream",
        body: "qualification-timestamp",
      },
    ]);
  } finally {
    await upstream.close();
  }
});
