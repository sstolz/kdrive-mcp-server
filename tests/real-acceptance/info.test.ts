import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BProbe, type BState } from "../../scripts/real-acceptance/b-probe.ts";
import {
  Operator,
  OperatorBound,
} from "../../scripts/real-acceptance/operator.ts";
import { Journal } from "../../scripts/real-acceptance/probe.ts";
import {
  validateSummary,
  render,
  publish,
} from "../../scripts/real-acceptance/evidence.ts";
import type { Summary } from "../../scripts/real-acceptance/runtime.ts";
import { githubDouble } from "./support.ts";
import { jsonReply, v2Composition } from "./v2-double.ts";
import { qualifiedAProtocol } from "./b-double.ts";
import { createPolicy, infoPolicy } from "../../src/policy/index.js";
import {
  CANARY,
  configuration,
  kdriveFixture,
  navigationClient,
  success,
} from "../helpers/kdrive.js";
import {
  INFO_CANARY,
  INFO_NOW,
  PLACEHOLDER,
  infoComposition,
  observeInfo,
  type InfoOutcomes,
} from "./info-double.ts";

beforeEach(() => {
  vi.setSystemTime(new Date(INFO_NOW * 1000));
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function info(summary: Summary): InfoOutcomes {
  expect(summary).toHaveProperty("info");
  return (summary as Summary & { info: InfoOutcomes }).info;
}
function data(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value))
    throw new Error("synthetic object required");
  return value as Record<string, unknown>;
}
function changeRaw(
  c: ReturnType<typeof infoComposition>,
  kind: "file" | "folder" | "received",
  changes: Record<string, unknown>,
) {
  const faults = kind === "received" ? c.b!.faults : c.a.faults;
  faults.push((call, reply) => {
    const raw = reply.raw;
    // F-059 AC-03/AC-04 mutate item metadata, never unrelated listing replies.
    if (!raw?.data || typeof raw.data !== "object" || Array.isArray(raw.data))
      return;
    const item = data(raw.data);
    const selected =
      kind === "received"
        ? call.route === "b-item" && call.token === c.a.setup.token
        : call.route === "item" &&
          (kind === "folder"
            ? item.id === 10
            : c.a.content.get(call.params.id!) === "qualification-timestamp");
    if (!selected) return;
    return jsonReply({ ...raw, data: { ...item, ...changes } }, reply.status);
  });
}

it("F-059 characterization: existing A mutation and cleanup protocol", async () => {
  const c = v2Composition();
  const summary = await c.summary();
  expect(c.calls.map((call) => call.route)).toEqual(qualifiedAProtocol);
  expect(summary).toMatchObject({ success: true, cleanup: "clean" });
});

it("TestBR479_v1_sample_identity_and_timing", async () => {
  const c = infoComposition(true);
  const observed = await observeInfo(() => c.a.operator.time.now());
  c.b!.before.push((call) =>
    call.route === "shared-with-me" && c.b!.folder()
      ? jsonReply({ result: "success", data: [], has_more: false })
      : undefined,
  );
  const summary = await c.summary();
  expect(info(summary)).toEqual({
    file: "qualified",
    folder: "qualified",
    received: "qualified",
  });
  expect(summary.bQualification.aListing).toBe("not-listed");
  expect(observed.inspections.map((entry) => entry.ref)).toEqual([
    { driveId: 101, id: 20 },
    { driveId: 101, id: 10 },
    { driveId: 202, id: 44 },
  ]);
  const file = observed.exchanges.find((entry) =>
    entry.target.startsWith("/3/drive/101/files/20"),
  );
  expect(file?.value).toMatchObject({
    kind: "success",
    value: {
      private_note: INFO_CANARY,
      data: { size: 23, last_modified_at: 1700000001 },
    },
  });
  const stamp = c.trace.findIndex(
    (entry) => entry.call.route === "timestamp" && entry.call.params.id === 20,
  );
  const nextUpload = c.trace.findIndex(
    (entry) => entry.call.route === "upload" && entry.call.params.id === 20,
  );
  const captured = c.trace
    .slice(stamp + 1, nextUpload)
    .find((entry) => entry.call.route === "item");
  expect(data(file?.value).value).toEqual(captured!.reply.raw);
  const folder = observed.exchanges.find((entry) =>
    entry.target.startsWith("/3/drive/101/files/10"),
  );
  const prefix = c.trace
    .slice(0, stamp)
    .findLast(
      (entry) => entry.call.route === "item" && entry.call.params.id === 10,
    );
  expect(data(folder?.value).value).toEqual(prefix!.reply.raw);
  expect(c.a.writes.map((entry) => entry.route)).toEqual([
    "create",
    "timestamp",
    "upload",
    "upload",
    "share",
    "version-delete",
    "share-delete",
    "trash",
    "trash-purge",
    "timestamp",
  ]);
  expect(c.b!.writes.map((entry) => entry.route)).toEqual([
    "b-directory",
    "b-share",
    "b-access-delete",
    "b-trash",
    "b-trash-purge",
  ]);
});

it("TestBR480_v1_adapter_same_response_and_tool_parity", async () => {
  const c = infoComposition(true);
  const observed = await observeInfo(() => c.a.operator.time.now());
  const summary = await c.summary();
  expect(info(summary)).toEqual({
    file: "qualified",
    folder: "qualified",
    received: "qualified",
  });
  expect(observed.inspections).toHaveLength(3);
  expect(observed.options.length).toBeGreaterThan(0);
  expect(
    observed.options.every((options) => options.token === PLACEHOLDER),
  ).toBe(true);
  expect(observed.exchanges).toHaveLength(4);
  expect(observed.exchanges.every((entry) => entry.token === PLACEHOLDER)).toBe(
    true,
  );
  expect(observed.inspections[0]?.output).toMatchObject({
    status: "complete",
    size_bytes: 23,
    modified_at: "2023-11-14T22:13:21Z",
  });
  expect(observed.inspections[1]?.output).toMatchObject({
    status: "complete",
    size_bytes: null,
  });
  // The parity tests below drive infoPolicy and the public MCP handler with
  // equivalent provider scalars; no synthetic listing enters this real probe.
  expect(
    c.trace.filter((entry) => entry.call.route === "shared-with-me"),
  ).toHaveLength(2);
});

it("TestBR480_v1_adapter_same_response_and_tool_parity seven fields through policy and MCP", async () => {
  const c = infoComposition(true);
  const observed = await observeInfo(() => c.a.operator.time.now());
  await c.summary();
  expect(observed.exchanges).toHaveLength(4);
  const snapshots = observed.exchanges.filter((entry) =>
    entry.target.startsWith("/3/drive/"),
  );
  const received = data(
    data(snapshots.find((entry) => entry.target.includes("/202/"))!.value)
      .value,
  ).data;
  const f = await kdriveFixture({
    drives: [
      { id: 101, role: "admin" },
      { id: 202, role: "external" },
    ],
    shared: [data(received)],
  });
  const items = new Map<string, Record<string, unknown>>();
  for (const snapshot of snapshots) {
    const item = data(data(snapshot.value).value).data;
    const raw = data(item);
    items.set(`/3/drive/${String(raw.drive_id)}/files/${String(raw.id)}`, raw);
    const parents = raw.parents as Record<string, unknown>[];
    for (const [index, parent] of parents.entries())
      items.set(`/3/drive/101/files/${String(parent.id)}`, {
        ...parent,
        path:
          "/" +
          parents
            .slice(0, index + 1)
            .map((entry) => entry.name)
            .join("/"),
        parents: parents.slice(0, index),
      });
  }
  f.drive.overrides.push((request) => {
    const item = items.get(request.path);
    return item ? success(item) : undefined;
  });
  const adapter = observed.createAdapter({
    token: CANARY,
    lookup: f.lookup,
    connect: f.connect,
  });
  const env = { KDRIVE_MCP_SHARED_WITH_ME: "1" };
  const policy = createPolicy(await configuration(env), adapter.dependencies);
  const client = await navigationClient(adapter.dependencies, env);
  try {
    for (const inspection of observed.inspections) {
      const actual = data(inspection.output);
      const expected = {
        drive_id: inspection.ref.driveId,
        id: inspection.ref.id,
        type: actual.type,
        name: actual.name,
        path: actual.path,
        size_bytes: actual.size_bytes,
        modified_at: actual.modified_at,
      };
      expect(await infoPolicy(policy, inspection.ref)).toEqual({
        ok: true,
        item: expected,
      });
      expect(
        await client.info(inspection.ref.id, inspection.ref.driveId),
      ).toEqual({ ok: { item: expected } });
    }
  } finally {
    await client.close();
    await f.close();
  }
});

it("TestBR480_v1_adapter_same_response_and_tool_parity shared local deadline", async () => {
  const c = infoComposition(true);
  let first = true;
  vi.spyOn(performance, "now").mockImplementation(() =>
    c.a.operator.time.now(),
  );
  const observed = await observeInfo(
    () => c.a.operator.time.now(),
    async (output) => {
      if (first) {
        first = false;
        await c.a.operator.time.sleep(5001);
        vi.setSystemTime(new Date(INFO_NOW * 1000 + 5001));
      }
      return output;
    },
  );
  const summary = await c.summary();
  expect(observed.inspections).toHaveLength(1);
  expect(info(summary).folder).toBe("not-run");
  expect(info(summary).received).toBe("not-run");
  expect(summary.bQualification.cleanup).toBe("clean");
});

it("TestBR481_v1_expired_orphan_cannot_overwrite_successful_final_summary", async () => {
  const c = infoComposition();
  let release!: () => void;
  let entered!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const inspecting = new Promise<void>((resolve) => {
    entered = resolve;
  });
  await observeInfo(
    () => c.a.operator.time.now(),
    async (output) => {
      entered();
      await held;
      return output;
    },
  );
  let durable: Summary | undefined;
  let checkpoints = 0;
  c.a.deps.checkpoint = (summary) => {
    durable = structuredClone(summary);
    checkpoints++;
  };
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
  const running = c.summary();
  try {
    await inspecting;
    await vi.advanceTimersByTimeAsync(5000);
    const summary = await running;
    expect(summary).toMatchObject({ success: true, cleanup: "clean" });
    expect(info(summary)).toEqual({
      file: "not-run",
      folder: "not-run",
      received: "unavailable",
    });
    // Same sink as entry.ts: the final summary follows runtime checkpoints.
    durable = structuredClone(summary);
    const before = checkpoints;
    release();
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(durable.success).toBe(true);
    expect(checkpoints).toBe(before);
  } finally {
    release();
  }
});

it.each([
  "duplicate",
  "other-target",
  "mutation",
  "download",
  "listing",
  "real-token",
])(
  "TestBR464_v5_scope_exception bridge refuses %s without provider forwarding",
  async (fault) => {
    const c = infoComposition();
    let attacked = false;
    let response: unknown;
    let forwarded = -1;
    const attack = async (): Promise<void> => {
      if (attacked) return;
      attacked = true;
      const options = observed.options[0]!;
      const before = c.trace.length;
      const transport = observed.createTransport({
        ...options,
        token: fault === "real-token" ? c.a.setup.token : PLACEHOLDER,
      });
      const targets: Record<string, string> = {
        duplicate: "/3/drive/101/files/20?with=path%2Cparents%2Ccapabilities",
        "other-target": "/3/drive/101/files/999",
        mutation: "/2/drive/101/files/20",
        download: "/3/drive/101/files/20/download",
        listing: "/3/drive/101/files/10/files",
        "real-token":
          "/3/drive/101/files/20?with=path%2Cparents%2Ccapabilities",
      };
      const route = {
        target: targets[fault]!,
        template: "/3/drive/{d}/files/{f}",
      };
      const answer =
        fault === "mutation"
          ? transport.mutate(
              { ...route, method: "DELETE" },
              undefined,
              new AbortController().signal,
            )
          : transport.json(route);
      response = await answer.catch(() => undefined);
      forwarded = c.trace.length - before;
    };
    const observed = await observeInfo(
      () => c.a.operator.time.now(),
      async (output) => {
        if (fault === "duplicate") await attack();
        return output;
      },
      undefined,
      async () => {
        if (fault !== "duplicate") await attack();
      },
    );
    await c.summary();
    expect(attacked).toBe(true);
    expect(forwarded).toBe(0);
    expect(observed.fallbacks).toEqual([]);
    expect(response).not.toMatchObject({ kind: "success" });
    if (response && typeof response === "object" && "status" in response) {
      const status = response.status;
      expect(typeof status === "number" && status >= 200 && status < 300).toBe(
        false,
      );
    }
  },
);

it("TestBR480_v1_adapter_same_response_and_tool_parity missing local init never forwards", async () => {
  const c = infoComposition(true);
  const observed = await observeInfo(
    () => c.a.operator.time.now(),
    undefined,
    (target) => target.startsWith("/2/drive/init"),
  );
  const summary = await c.summary();
  expect(info(summary).received).toBe("unsupported");
  expect(c.trace.filter((entry) => entry.call.route === "init")).toHaveLength(
    3,
  );
  expect(observed.inspections.filter((entry) => entry.received)).toHaveLength(
    0,
  );
  expect(summary.bQualification.cleanup).toBe("clean");
});

const dates = [
  { raw: 0, converted: "1970-01-01T00:00:00Z" },
  { raw: -0, converted: "1970-01-01T00:00:00Z" },
  { raw: 253402300799, converted: "9999-12-31T23:59:59Z" },
  { raw: "1700000001", converted: null },
  { raw: 1_800_000_000_000, converted: null },
  { raw: 1.5, converted: null },
  { raw: -1, converted: null },
  { raw: undefined, converted: null },
  { raw: null, converted: null },
  { raw: NaN, converted: null },
  { raw: Infinity, converted: null },
  { raw: -Infinity, converted: null },
  { raw: true, converted: null },
  { raw: false, converted: null },
  { raw: {}, converted: null },
  { raw: [], converted: null },
  { raw: Number.MAX_SAFE_INTEGER, converted: null },
  { raw: 253402300800, converted: null },
];
it.each(dates)(
  "TestBR480_v1_oracle_boundaries_and_precedence received date $raw",
  async ({ raw, converted }) => {
    const c = infoComposition(true);
    const observed = await observeInfo(() => c.a.operator.time.now());
    changeRaw(c, "received", { last_modified_at: raw });
    const summary = await c.summary();
    expect(info(summary).received).toBe(
      converted === null ? "unsupported" : "qualified",
    );
    expect(
      observed.inspections.find((entry) => entry.received)?.output,
    ).toMatchObject({ size_bytes: null, modified_at: converted });
  },
);

it.each([
  { raw: 1700000002, outcome: "qualified" },
  { raw: INFO_NOW + 86400, outcome: "qualified" },
  { raw: 1700000001, outcome: "unsupported" },
  { raw: INFO_NOW + 86401, outcome: "unsupported" },
  { raw: INFO_NOW * 1000, outcome: "unsupported" },
  { raw: INFO_NOW * 100, outcome: "unsupported" },
  { raw: 0, outcome: "unsupported" },
])(
  "TestBR480_v1_oracle_boundaries_and_precedence A folder window $raw",
  async ({ raw, outcome }) => {
    const c = infoComposition();
    await observeInfo(() => c.a.operator.time.now());
    changeRaw(c, "folder", { last_modified_at: raw });
    expect(info(await c.summary()).folder).toBe(outcome);
  },
);

it.each([INFO_NOW * 1000, INFO_NOW * 100, 0, null])(
  "TestBR480_v1_oracle_boundaries_and_precedence A folder mismatch wins over window %s",
  async (raw) => {
    const c = infoComposition();
    await observeInfo(
      () => c.a.operator.time.now(),
      (output) => {
        const item = data(output);
        return item.id === 10
          ? { ...item, modified_at: "1970-01-01T00:00:01Z" }
          : output;
      },
    );
    changeRaw(c, "folder", { last_modified_at: raw });
    expect(info(await c.summary()).folder).toBe("mismatch");
  },
);

it.each(dates)(
  "TestBR480_v1_oracle_boundaries_and_precedence file date $raw",
  async ({ raw, converted }) => {
    const c = infoComposition();
    await observeInfo(() => c.a.operator.time.now());
    changeRaw(c, "file", { last_modified_at: raw });
    expect(info(await c.summary()).file).toBe(
      converted === null ? "unsupported" : "mismatch",
    );
  },
);

it.each([
  { raw: 23, outcome: "qualified" },
  { raw: 0, outcome: "mismatch" },
  { raw: -0, outcome: "mismatch" },
  { raw: 9007199254740991, outcome: "mismatch" },
  { raw: 9007199254740992, outcome: "unsupported" },
  { raw: "23", outcome: "unsupported" },
  { raw: -1, outcome: "unsupported" },
  { raw: 23.5, outcome: "unsupported" },
  { raw: undefined, outcome: "unsupported" },
  { raw: null, outcome: "unsupported" },
  { raw: NaN, outcome: "unsupported" },
  { raw: Infinity, outcome: "unsupported" },
  { raw: -Infinity, outcome: "unsupported" },
  { raw: true, outcome: "unsupported" },
  { raw: false, outcome: "unsupported" },
  { raw: {}, outcome: "unsupported" },
  { raw: [], outcome: "unsupported" },
])(
  "TestBR480_v1_oracle_boundaries_and_precedence file size $raw",
  async ({ raw, outcome }) => {
    const c = infoComposition();
    await observeInfo(() => c.a.operator.time.now());
    changeRaw(c, "file", { size: raw });
    expect(info(await c.summary()).file).toBe(outcome);
  },
);

it.each([undefined, null, "99", 0, 9007199254740991])(
  "TestBR480_v1_oracle_boundaries_and_precedence folder size %s remains null",
  async (size) => {
    const c = infoComposition();
    const observed = await observeInfo(() => c.a.operator.time.now());
    changeRaw(c, "folder", { size });
    expect(info(await c.summary()).folder).toBe("qualified");
    expect(observed.inspections[1]?.output).toMatchObject({ size_bytes: null });
  },
);

it.each(["bad-conversion", "wrong-identity", "wrong-type"])(
  "TestBR480_v1_oracle_boundaries_and_precedence mismatch beats unsupported %s",
  async (fault) => {
    const c = infoComposition(true);
    await observeInfo(
      () => c.a.operator.time.now(),
      (output, received) => {
        if (!received) return output;
        const changes =
          fault === "wrong-identity"
            ? { id: 999 }
            : fault === "wrong-type"
              ? { type: "file" }
              : { modified_at: "1970-01-01T00:00:00Z" };
        return { ...data(output), ...changes };
      },
    );
    changeRaw(c, "received", { last_modified_at: "invalid" });
    expect(info(await c.summary()).received).toBe("mismatch");
  },
);

it.each(["absent", "no-proof", "timestamp-refused"])(
  "TestBR479_v1_missing_samples %s",
  async (fault) => {
    const c = infoComposition();
    await observeInfo(() => c.a.operator.time.now());
    c.a.before.push((call) => {
      if (fault === "no-proof" && call.route === "init") return { status: 503 };
      if (fault === "timestamp-refused" && call.route === "timestamp")
        return { status: 405 };
      return undefined;
    });
    const summary = await c.summary();
    expect(info(summary)).toMatchObject({
      received: "unavailable",
      file: fault === "absent" ? "qualified" : "not-run",
    });
  },
);

const invalidInits: unknown[] = [
  {},
  { drives: null },
  { drives: {} },
  { drives: [null] },
  { drives: [1] },
  { drives: [{ id: 0, role: "admin" }] },
  { drives: [{ id: 1.5, role: "admin" }] },
  { drives: [{ id: 9007199254740992, role: "admin" }] },
  { drives: [{ id: "101", role: "admin" }] },
  { drives: [{ id: 101, role: 7 }] },
  {
    drives: [
      { id: 101, role: "admin" },
      { id: 101, role: "external" },
    ],
  },
];
it.each(invalidInits.map((init, index) => ({ init, index })))(
  "TestBR481_v1_received_role_outcomes invalid roles init $index",
  async ({ init }) => {
    const c = infoComposition(true);
    await observeInfo(() => c.a.operator.time.now());
    c.a.faults.push((call) =>
      call.route === "init" &&
      c.b!.writes.some((entry) => entry.route === "b-share")
        ? jsonReply({ result: "success", data: init })
        : undefined,
    );
    // Even an unattainable path cannot mask the invalid roles envelope.
    changeRaw(c, "received", { path: "/Private/unattainable" });
    expect(info(await c.summary()).received).toBe("unsupported");
  },
);

it.each([
  "empty-drives",
  "no-external",
  "bad-path",
  "bad-chain",
  "unrelated-failure",
  "complete",
  "incorrect",
])(
  "TestBR481_v1_received_role_outcomes adapter refusal is required %s",
  async (fault) => {
    const c = infoComposition(true);
    const observed = await observeInfo(
      () => c.a.operator.time.now(),
      (output, received) => {
        if (!received) return output;
        if (fault === "unrelated-failure") return { status: "incomplete" };
        if (fault !== "complete" && fault !== "incorrect") return output;
        return {
          status: "complete",
          id: 44,
          driveId: 202,
          type: "dir",
          size_bytes: fault === "incorrect" ? 9 : null,
          modified_at: "2027-01-15T07:59:40Z",
        };
      },
    );
    if (
      ["empty-drives", "no-external", "complete", "incorrect"].includes(fault)
    )
      c.a.faults.push((call) =>
        call.route === "init" &&
        c.b!.writes.some((entry) => entry.route === "b-share")
          ? jsonReply({
              result: "success",
              data: {
                drives:
                  fault === "empty-drives" ? [] : [{ id: 101, role: "admin" }],
              },
            })
          : undefined,
      );
    if (fault === "bad-path")
      changeRaw(c, "received", { path: "/Private/unattainable" });
    if (fault === "bad-chain")
      changeRaw(c, "received", { path: "/Shared/missing/child", parents: [] });
    const expected =
      fault === "complete"
        ? "qualified"
        : fault === "incorrect"
          ? "mismatch"
          : fault === "unrelated-failure"
            ? "unsupported"
            : "role-unattainable";
    expect(info(await c.summary()).received).toBe(expected);
    expect(observed.inspections.filter((entry) => entry.received)).toHaveLength(
      1,
    );
  },
);

it.each([503, 429])(
  "TestBR479_v1_single_added_provider_attempt failed init %s is never retried",
  async (status) => {
    const c = infoComposition(true);
    await observeInfo(() => c.a.operator.time.now());
    let attempts = 0;
    c.a.faults.push((call) => {
      if (
        call.route !== "init" ||
        !c.b!.writes.some((entry) => entry.route === "b-share") ||
        c.b!.writes.some((entry) => entry.route === "b-access-delete")
      )
        return;
      attempts++;
      return { status };
    });
    const summary = await c.summary();
    expect(attempts).toBe(1);
    expect(info(summary).received).toBe(
      status === 429 ? "not-run" : "unsupported",
    );
    if (status === 503)
      expect(summary).toMatchObject({
        success: true,
        bQualification: { cleanup: "clean", revocation: "proven" },
      });
    else expect(summary.success).toBe(false);
  },
);

it.each(["503", "timeout"])(
  "TestBR481_v1_received_role_outcomes interrupted b-item %s stays not-run",
  async (fault) => {
    const c = infoComposition(true);
    const observed = await observeInfo(() => c.a.operator.time.now());
    let attempts = 0;
    c.b!.before.push((call) => {
      if (
        call.route !== "b-item" ||
        call.token !== c.a.setup.token ||
        !c.b!.writes.some((entry) => entry.route === "b-share") ||
        c.b!.writes.some((entry) => entry.route === "b-access-delete")
      )
        return;
      attempts++;
      if (fault === "timeout") {
        void c.a.operator.time.sleep(5000);
        throw new Error("synthetic-b-item-timeout");
      }
      return { status: 503 };
    });
    const summary = await c.summary();
    expect(attempts).toBe(1);
    expect(summary.bQualification).toMatchObject({
      share: "granted",
      aVisibility: "unverified",
      disposal: "purged",
    });
    expect(info(summary)).toEqual({
      file: "qualified",
      folder: "qualified",
      received: "not-run",
    });
    expect(observed.inspections.filter((entry) => entry.received)).toHaveLength(
      0,
    );
  },
);

it.each(["share-not-granted", "ineligible", "429", "stop"])(
  "TestBR481_v1_received_role_outcomes late schedule %s",
  async (fault) => {
    const c = infoComposition(true);
    const observed = await observeInfo(() => c.a.operator.time.now());
    c.b!.before.push((call) => {
      if (call.route !== "b-share") return;
      if (fault === "stop") c.a.operator.stopped = true;
      if (fault !== "ineligible")
        return { status: fault === "429" ? 429 : 405 };
    });
    if (fault === "ineligible")
      changeRaw(c, "received", {
        capabilities: { can_read: true, can_write: false },
      });
    const summary = await c.summary();
    const interrupted = fault === "429" || fault === "stop";
    expect(info(summary)).toEqual({
      file: interrupted ? "not-run" : "qualified",
      folder: interrupted ? "not-run" : "qualified",
      received: interrupted ? "not-run" : "unavailable",
    });
    const added = c.trace.filter(
      (entry) =>
        entry.call.route === "init" &&
        entry.at >
          (c.trace.find((row) => row.call.route === "b-share")?.at ??
            Infinity) &&
        entry.at <
          (c.trace.find((row) => row.call.route === "b-trash")?.at ?? Infinity),
    );
    expect(added).toHaveLength(0);
    if (!interrupted) {
      expect(observed.inspections).toHaveLength(2);
      const cleanup = c.trace.find((entry) => entry.call.route === "b-trash")!;
      expect(observed.inspections.every((entry) => entry.at < cleanup.at)).toBe(
        true,
      );
    }
    expect(summary.bQualification.disposal).toBe("purged");
  },
);

it.each(["mismatch", "unsupported", "role-unattainable", "bridge-failure"])(
  "TestBR481_v1_outcomes_do_not_control_cleanup %s",
  async (fault) => {
    const c = infoComposition(true);
    let removed = false;
    c.a.deps.remove = () => {
      removed = true;
    };
    await observeInfo(
      () => c.a.operator.time.now(),
      (output, received) => {
        if (!received) return output;
        if (fault === "bridge-failure") throw new Error(INFO_CANARY);
        if (fault === "mismatch") return { ...data(output), size_bytes: 3 };
        return output;
      },
    );
    if (fault === "unsupported")
      changeRaw(c, "received", { last_modified_at: null });
    if (fault === "role-unattainable")
      changeRaw(c, "received", { path: "/Private/refused" });
    const summary = await c.summary();
    expect(info(summary).received).toBe(
      fault === "bridge-failure" ? "unsupported" : fault,
    );
    expect(summary).toMatchObject({
      success: true,
      cleanup: "clean",
      localState: "removed",
      results: { B: "qualified" },
      bQualification: {
        cleanup: "clean",
        disposal: "purged",
        revocation: "proven",
      },
    });
    expect(removed).toBe(true);
    expect(c.b!.writes.map((entry) => entry.route)).toEqual([
      "b-directory",
      "b-share",
      "b-access-delete",
      "b-trash",
      "b-trash-purge",
    ]);
  },
);

it("TestBR479_v1_single_added_provider_attempt", async () => {
  const c = infoComposition(true);
  const observed = await observeInfo(() => c.a.operator.time.now());
  const summary = await c.summary();
  const inits = c.trace.filter((entry) => entry.call.route === "init");
  expect(inits).toHaveLength(3); // discovery, post-grant, post-denial liveness
  const grant = c.trace.find((entry) => entry.call.route === "b-share")!;
  const revoke = c.trace.find(
    (entry) => entry.call.route === "b-access-delete",
  )!;
  expect(inits[1]!.at).toBeGreaterThan(grant.at);
  expect(inits[1]!.at).toBeLessThan(revoke.at);
  expect(inits[2]!.at).toBeGreaterThan(revoke.at);
  expect(
    observed.inspections.every(
      (entry) => entry.at >= inits[1]!.at && entry.at < revoke.at,
    ),
  ).toBe(true);
  expect(summary.metrics.find((row) => row.route === "init")?.count).toBe(3);
  expect(summary.metrics.reduce((sum, row) => sum + row.count, 0)).toBe(
    c.trace.length,
  );
  const allocation = c.a.operator.snapshot();
  expect(
    allocation.probeCount +
      allocation.bProbeCount +
      allocation.cleanupCount +
      allocation.bCleanupCount,
  ).toBe(c.trace.length);
});

it.each([false, true])(
  "TestBR467_v6_direct_call_pacing_and_budget_bounds B=%s",
  async (B) => {
    const c = infoComposition(B);
    const observed = await observeInfo(() => c.a.operator.time.now());
    await c.summary();
    expect(observed.inspections).toHaveLength(B ? 3 : 2);
    const starts = c.trace.map((entry) => entry.at);
    expect(
      starts.every(
        (at, index) => index === 0 || at - starts[index - 1]! >= 1200,
      ),
    ).toBe(true);
    const lastAProbe = c.trace.findLast(
      (entry) =>
        entry.call.route === "versions" || entry.call.route === "share",
    );
    expect(observed.inspections[0]!.at).toBeGreaterThan(lastAProbe!.at);
    expect(c.a.operator.snapshot().cleanupCount).toBeLessThanOrEqual(48);
    expect(c.a.operator.snapshot().bCleanupCount).toBeLessThanOrEqual(16);
    expect(
      c.a.operator.snapshot().probeCount +
        c.a.operator.snapshot().bProbeCount +
        c.a.operator.snapshot().cleanupCount +
        c.a.operator.snapshot().bCleanupCount,
    ).toBeLessThanOrEqual(252);
    const worst = B
      ? { attempts: 52, provider: 382400, local: 387400, cap: 420000 }
      : { attempts: 128, provider: 853600, local: 858600, cap: 900000 };
    // Reserve at the real row boundary rather than asserting arithmetic alone.
    const bounded = infoComposition(B);
    const snapshot = bounded.a.operator.snapshot();
    snapshot.probeCount = B ? 0 : worst.attempts;
    snapshot.bProbeCount = B ? 60 : 0;
    bounded.a.operator.restore(snapshot);
    if (!B) bounded.a.operator.aPhase();
    else bounded.a.operator.bPhase();
    expect(() => {
      bounded.a.operator.reserve(1, B ? 16 : 47);
    }).toThrow(OperatorBound);
  },
);

it("TestBR467_v6_direct_call_pacing_and_budget_bounds A 128 attempts plus local ceiling", async () => {
  let time = 0;
  let sends = 0;
  const operator = new Operator({
    now: () => time,
    sleep: (milliseconds) => {
      time += milliseconds;
      return Promise.resolve();
    },
  });
  for (let attempt = 0; attempt < 128; attempt++)
    await operator.call("item", "GET", () => {
      sends++;
      time += 5000;
      return Promise.resolve({ status: 200 });
    });
  expect(sends).toBe(128);
  expect(time).toBe(852400);
  // The conservative bound includes an additional pacing slot.
  expect(time + 1200).toBe(853600);
  expect(time + 1200 + 5000).toBe(858600);
  expect(time + 1200 + 5000).toBeLessThan(900000);
  await expect(
    operator.call("item", "GET", () => {
      sends++;
      return Promise.resolve({ status: 200 });
    }),
  ).rejects.toThrow(OperatorBound);
  expect(sends).toBe(128);
  expect(operator.snapshot()).toMatchObject({
    probeCount: 128,
    cleanupCount: 0,
  });
});

it("TestBR467_v6_direct_call_pacing_and_budget_bounds 52 attempts and eight remaining", async () => {
  const c = infoComposition(true);
  await observeInfo(() => c.a.operator.time.now());
  const b = c.b!;
  b.items.set(2, { ...b.items.get(3), id: 2, parent_id: 1, name: "Private" });
  b.items.get(3)!.parent_id = 2;
  const pages = new Map<number, number>();
  let shares = 0;
  let denialReads = 0;
  b.before.push((call) => {
    if (call.route === "b-children" && [1, 2].includes(call.params.id!)) {
      const page = (pages.get(call.params.id!) ?? 0) + 1;
      pages.set(call.params.id!, page);
      return jsonReply({
        result: "success",
        data: page === 8 ? [b.items.get(call.params.id === 1 ? 2 : 3)] : [],
        has_more: page !== 8,
        ...(page !== 8 ? { cursor: `synthetic-${page}` } : {}),
      });
    }
    return undefined;
  });
  b.before.push((call) => {
    if (call.route === "shared-with-me") {
      shares++;
      return jsonReply({
        result: "success",
        data:
          shares === 8 ? [{ id: b.folder(), drive_id: 202, type: "dir" }] : [],
        has_more: shares % 4 !== 0,
        ...(shares % 4 ? { cursor: `synthetic-${shares}` } : {}),
      });
    }
    return undefined;
  });
  b.before.push((call) => {
    if (
      call.route === "b-item" &&
      call.token === c.a.setup.token &&
      b.writes.some((entry) => entry.route === "b-access-delete") &&
      !b.writes.some((entry) => entry.route === "b-trash") &&
      ++denialReads < 12
    )
      return jsonReply({
        result: "success",
        data: { id: b.folder(), drive_id: 202, type: "dir" },
      });
  });
  const summary = await c.summary();
  expect(summary.results.B).toBe("qualified");
  expect(info(summary).received).toBe("qualified");
  expect(denialReads).toBe(12);
  const attempts = c.a.operator.snapshot().bProbeCount + 1;
  // The spare reconciliation attempt is the conservative table's final row.
  expect(attempts).toBe(52);
  expect(60 - attempts).toBe(8);
  expect(attempts * 6200 + 60000).toBe(382400);
  expect(attempts * 6200 + 60000 + 5000).toBe(387400);
  expect(c.a.operator.snapshot().elapsed).toBeLessThanOrEqual(2_080_000);
});

it.each([false, true])(
  "TestBR467_v6_direct_call_pacing_and_budget_bounds local reserve cannot borrow cleanup B=%s",
  async (B) => {
    const c = infoComposition(B);
    const observed = await observeInfo(() => c.a.operator.time.now());
    const realNow = c.a.operator.time.now.bind(c.a.operator.time);
    let offset = 0;
    c.a.operator.time.now = () => realNow() + offset;
    const faults = B ? c.b!.faults : c.a.faults;
    faults.push((call) => {
      const lastARead =
        !B &&
        call.route === "children" &&
        call.params.id === 10 &&
        c.a.writes.some((entry) => entry.route === "trash-purge");
      const lateBRead =
        B &&
        call.route === "b-item" &&
        call.token === c.a.setup.token &&
        !c.b!.writes.some((entry) => entry.route === "b-access-delete");
      if (offset === 0 && (lastARead || lateBRead))
        offset = B ? 419000 : 899000;
      return undefined;
    });
    const summary = await c.summary();
    expect(info(summary)).toMatchObject({ file: "not-run", folder: "not-run" });
    expect(observed.inspections).toHaveLength(0);
    const allocation = c.a.operator.snapshot();
    expect(allocation.cleanupCount).toBeLessThanOrEqual(48);
    expect(allocation.bCleanupCount).toBeLessThanOrEqual(16);
  },
);

it("TestBR479_v1_single_added_provider_attempt finalizer never rereads samples or init", async () => {
  const c = infoComposition(true);
  const observed = await observeInfo(() => c.a.operator.time.now());
  let saved:
    | {
        state: BState;
        allocation: ReturnType<Operator["snapshot"]>;
        store: ReturnType<NonNullable<typeof c.b>["snapshot"]>;
      }
    | undefined;
  c.a.deps.persistB = (state, allocation) => {
    // F-059 AC-06 resumes an acknowledged mutation, not an absent cursor key.
    if (
      !saved &&
      state.intents.some(
        (intent) =>
          intent.route === "b-access-delete" && intent.state === "ack",
      )
    )
      saved = structuredClone({ state, allocation, store: c.b!.snapshot() });
  };
  await c.summary();
  expect(saved).toBeDefined();
  const captured = saved!;
  c.b!.restore(captured.store);
  c.trace.splice(0);
  const count = observed.inspections.length;
  const operator = new Operator(c.a.operator.time);
  operator.restore(captured.allocation);
  const finalizer = new BProbe(
    c.a.setup,
    c.provider,
    operator,
    new Journal(),
    captured.state,
  );
  await finalizer.cleanup();
  expect(finalizer.state.qualification.cleanup).toBe("clean");
  expect(
    c.trace.some(
      (entry) =>
        entry.call.route === "init" || entry.call.route === "timestamp",
    ),
  ).toBe(false);
  expect(observed.inspections).toHaveLength(count);
});

it("TestBR472_v7_info_schema_and_canaries", async () => {
  const c = infoComposition();
  await observeInfo(() => c.a.operator.time.now());
  const checkpoints: unknown[] = [];
  c.a.deps.checkpoint = (summary) => {
    checkpoints.push(structuredClone(summary));
  };
  const summary = await c.summary();
  expect(summary.version).toBe(7);
  expect(info(summary)).toEqual({
    file: "qualified",
    folder: "qualified",
    received: "unavailable",
  });
  expect(validateSummary(summary)).toEqual(summary);
  for (const checkpoint of checkpoints) {
    expect(checkpoint).toMatchObject({ version: 7 });
    for (const key of ["file", "folder", "received"])
      expect(checkpoint).toHaveProperty(`info.${key}`);
    expect(() => validateSummary(checkpoint)).not.toThrow();
  }
  const malformed = [
    { ...summary, version: 6 },
    { ...summary, info: undefined },
    { ...summary, info: { file: "qualified", folder: "qualified" } },
    ...["file", "folder", "received"].map((key) => ({
      ...summary,
      info: { ...info(summary), [key]: INFO_CANARY },
    })),
    { ...summary, info: { ...info(summary), extra: "qualified" } },
    ...["file", "folder"].flatMap((key) =>
      ["unavailable", "role-unattainable"].map((value) => ({
        ...summary,
        info: { ...info(summary), [key]: value },
      })),
    ),
  ];
  for (const candidate of malformed)
    expect(() => validateSummary(candidate)).toThrow();
  const github = githubDouble(summary);
  const rendered: string[] = [];
  await publish(summary, {
    context: summary,
    api: github.api,
    summary: (text) => {
      rendered.push(text);
    },
  });
  const publicText = JSON.stringify({
    summary,
    checkpoints,
    rendered,
    comments: github.comments,
  });
  for (const canary of [
    INFO_CANARY,
    c.a.setup.token,
    "qualification-timestamp",
    "last_modified_at",
    "size_bytes",
    "/Private/",
    "2023-11-14T22:13:21Z",
  ])
    expect(publicText).not.toContain(canary);
  expect(JSON.stringify(c.a.journal.entries)).not.toContain(INFO_CANARY);
  for (const [key, value] of Object.entries(info(summary)))
    expect(render(summary)).toContain(`info ${key}: ${value}`);
});

// AC-07 is a ticket acceptance decision, separate from runtime.success.
// Keep its evidence oracle here; it grants no product authorization.
function acceptanceOracle(summary: Summary, residualRisk: boolean) {
  const outcomes = info(summary);
  const aQualified = [
    "identity",
    "inventory",
    "anchor",
    "versions",
    "share",
    "trash",
    "timestamp",
    "versionDelete",
    "trashPurge",
  ].every((key) => summary.results[key] === "qualified");
  const received =
    outcomes.received === "qualified" ||
    (residualRisk &&
      ["unavailable", "role-unattainable"].includes(outcomes.received));
  const bQualified =
    summary.bSetup === "present"
      ? summary.results.B === "qualified" &&
        summary.bQualification.cleanup === "clean"
      : summary.results.B === "pending setup";
  return (
    summary.success &&
    aQualified &&
    bQualified &&
    summary.tokenLostAccount === "none" &&
    summary.cleanup === "clean" &&
    summary.metrics.every((row) => row.rateLimited === 0) &&
    outcomes.file === "qualified" &&
    outcomes.folder === "qualified" &&
    received
  );
}

it.each([
  "qualified",
  "unsupported",
  "mismatch",
  "not-run",
  "role-unattainable",
  "unavailable",
] as const)(
  "TestBR481_v1_acceptance_conditions keeps metadata distinct from dispatch success %s",
  async (received) => {
    const c = infoComposition(true);
    await observeInfo(() => c.a.operator.time.now());
    const base = await c.summary();
    const summary = {
      ...base,
      info: {
        file: "qualified" as const,
        folder: "qualified" as const,
        received,
      },
    };
    expect(() => validateSummary(summary)).not.toThrow();
    expect(summary.success).toBe(true);
    expect(render(summary)).toContain(`info received: ${received}`);
    const qualified = validateSummary(summary);
    expect(acceptanceOracle(qualified, false)).toBe(received === "qualified");
    expect(acceptanceOracle(qualified, true)).toBe(
      ["qualified", "unavailable", "role-unattainable"].includes(received),
    );
    for (const key of [
      "identity",
      "inventory",
      "anchor",
      "versions",
      "share",
      "trash",
      "timestamp",
      "versionDelete",
      "trashPurge",
    ])
      expect(
        acceptanceOracle(
          {
            ...qualified,
            results: { ...qualified.results, [key]: "not qualified" },
          },
          true,
        ),
      ).toBe(false);
    for (const key of ["file", "folder"])
      for (const value of ["mismatch", "unsupported", "not-run"])
        expect(
          acceptanceOracle(
            {
              ...qualified,
              info: { ...info(qualified), [key]: value },
            } as Summary,
            true,
          ),
        ).toBe(false);
    expect(
      acceptanceOracle({ ...qualified, cleanup: "unresolved" }, true),
    ).toBe(false);
    expect(
      acceptanceOracle({ ...qualified, tokenLostAccount: "A" }, true),
    ).toBe(false);
    expect(
      acceptanceOracle(
        {
          ...qualified,
          metrics: qualified.metrics.map((row) => ({ ...row, rateLimited: 1 })),
        },
        true,
      ),
    ).toBe(false);
    for (const status of ["failed", "not qualified", "not run"]) {
      const failedB = {
        ...summary,
        success: false,
        results: { ...summary.results, B: status as Summary["results"]["B"] },
      };
      expect(validateSummary(failedB).success).toBe(false);
      expect(render(failedB)).toContain(`B: ${status}`);
      expect(acceptanceOracle(validateSummary(failedB), true)).toBe(false);
    }
  },
);
