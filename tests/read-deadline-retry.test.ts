// F-060 v1: AC-01..AC-11. Existing download-retry tests pin status-only behavior.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createNavigationController } from "../src/navigation.js";
import { ReadFailure, brandedRead } from "../src/read-retry.js";
import {
  contentError,
  contentFixture,
  rangeResponse,
} from "./helpers/content.js";
import { payload } from "./helpers/navigation.js";
import { fixture as receivedFixture, node } from "./helpers/received.js";
import {
  deadlineFailure,
  deadlineFixture,
  flushIO,
} from "./helpers/read-deadline.js";
import {
  STORAGE_HOST,
  configuration,
  providerItem,
  success,
  tree,
  type Reply,
} from "./helpers/kdrive.js";

const cleanups: (() => void)[] = [];
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
});
afterEach(async () => {
  for (const close of cleanups.splice(0)) close();
  await flushIO();
  vi.clearAllTimers();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

async function central() {
  const deadline = await deadlineFailure();
  const f = await contentFixture();
  const controller = createNavigationController(f.config, f.dependencies);
  cleanups.push(() => {
    controller.close();
  });
  return { ...f, controller, deadline };
}

const routeCases = [
  {
    route: "/3/drive/101/files/12",
    tool: "kdrive_info",
    args: { file_id: 12 },
  },
  {
    route: "/3/drive/101/files/11/files",
    tool: "kdrive_list",
    args: { folder_id: 11 },
  },
  {
    route: "/3/drive/101/files/11/files",
    tool: "kdrive_resolve_path",
    args: { path: "/Private/docs/a.bin" },
  },
  {
    route: "/3/drive/101/files/search",
    tool: "kdrive_search",
    args: { query: "a", folder_id: 11 },
  },
  {
    route: "/3/drive/101/files/recents",
    tool: "kdrive_recents",
    args: { folder_id: 11 },
  },
  {
    route: "/3/drive/101/files/my_shared",
    tool: "kdrive_my_shared",
    args: { folder_id: 11 },
  },
  { route: "/2/drive/init", tool: "kdrive_shared_with_me", args: {} },
  {
    route: "/3/drive/files/shared_with_me",
    tool: "kdrive_shared_with_me",
    args: {},
  },
  {
    route: "/2/drive/101/files/12/download",
    tool: "kdrive_download",
    args: { file_id: 12 },
  },
];
const phases = ["headers", "empty-body", "partial-body"] as const;
function stall(phase: (typeof phases)[number]): Reply {
  if (phase === "headers") return { stall: "headers" };
  return { stall: "body", body: phase === "partial-body" ? '{"result":' : "" };
}

describe("F-060 production adapter through navigation", () => {
  it.each(phases)(
    "TestBR088_v2_deadline_route_matrix original-trash policy GET %s",
    async (phase) => {
      let starts = 0;
      const f = await deadlineFixture((request) => {
        if (request.path !== "/3/drive/101/trash/12") return undefined;
        starts++;
        if (starts === 1) return stall(phase);
        return success({ ...providerItem(tree, 12), status: "trashed" });
      });
      cleanups.push(() => {
        f.close();
      });
      const live = await f.adapter.dependencies.inspect(
        { driveId: 101, id: 12 },
        "live",
      );
      f.upstream.seen.length = 0;
      // Expose an original-trash policy dependency through an admitted read.
      // Only the successful fixture value is substituted; transport errors and
      // the explicit invocation arguments pass through the production adapter.
      const inspect: typeof f.adapter.dependencies.inspect = async (
        ...args
      ) => {
        args[1] = "original-trash";
        await f.adapter.dependencies.inspect(...args);
        return live;
      };
      const controller = createNavigationController(await configuration(), {
        ...f.adapter.dependencies,
        inspect,
      });
      cleanups.push(() => {
        controller.close();
      });
      const pending = controller.invoke("kdrive_info", { file_id: 12 });
      await flushIO();
      await vi.advanceTimersByTimeAsync(4999);
      expect(starts).toBe(1);
      await vi.advanceTimersByTimeAsync(1);
      await flushIO();
      expect((await pending).isError).toBeUndefined();
      expect(starts).toBe(2);
      expect(f.upstream.seen.map((r) => r.path)).toEqual([
        "/3/drive/101/trash/12",
        "/3/drive/101/trash/12",
        "/3/drive/101/files/11",
      ]);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each(
    routeCases.flatMap((row) => {
      const applicable = row.route.endsWith("/download")
        ? (["headers"] as const)
        : phases;
      return applicable.map((phase) => ({ ...row, phase }));
    }),
  )("TestBR088_v2_deadline_route_matrix $route $phase", async (row) => {
    let attempts = 0;
    const f = await deadlineFixture((request) => {
      if (request.path !== row.route) return undefined;
      attempts++;
      if (attempts === 1) return stall(row.phase);
      return undefined;
    });
    cleanups.push(() => {
      f.close();
    });
    const baseline = await deadlineFixture();
    cleanups.push(() => {
      baseline.close();
    });
    const expected = await baseline.navigation.invoke(row.tool, row.args);
    const ordinaryStarts = baseline.upstream.seen.filter(
      (r) => r.path === row.route,
    ).length;
    expect(expected.isError).toBeUndefined();
    expect(ordinaryStarts).toBe(row.route.endsWith("/download") ? 2 : 1);
    baseline.close();
    const pending = f.navigation.invoke(row.tool, row.args);
    await flushIO();
    expect(attempts).toBe(1);
    const original = f.upstream.sockets.find((socket) => !socket.destroyed)!;
    await vi.advanceTimersByTimeAsync(4999);
    expect(attempts).toBe(1);
    expect(original.destroyed).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await flushIO();
    const result = await pending;
    expect(result.isError).toBeUndefined();
    expect(result).toEqual(expected);
    expect(attempts).toBe(ordinaryStarts + 1);
    expect(f.unavailable).toEqual(["timeout"]);
    if (row.route === "/3/drive/files/shared_with_me")
      expect(
        f.upstream.seen.filter((r) => r.path === "/2/drive/init"),
      ).toHaveLength(2);
    expect(original.destroyed).toBe(true);
    expect(f.upstream.seen.filter((r) => r.path === row.route)).toHaveLength(
      attempts,
    );
    // BR-216 v3: every entered hop sharing the route's template is observed
    // once (resolve_path also lists sibling folders under the same template).
    const template = (path: string) =>
      path.replace(/\/101/gu, "/{d}").replace(/\/files\/\d+/gu, "/files/{f}");
    expect(f.observed.filter((r) => r[1] === template(row.route))).toHaveLength(
      f.upstream.seen.filter((r) => template(r.path) === template(row.route))
        .length,
    );
    expect(vi.getTimerCount()).toBe(0);
  });

  it("TestBR193_v2_header_deadline_boundary releases the first slot before restarting", async () => {
    let attempts = 0;
    const f = await deadlineFixture((request) => {
      if (request.path !== "/3/drive/101/files/12") return undefined;
      attempts++;
      if (attempts === 1) return { stall: "headers" };
      expect(f.upstream.sockets[0]!.destroyed).toBe(true);
      return undefined;
    });
    cleanups.push(() => {
      f.close();
    });
    const pending = f.navigation.invoke("kdrive_info", { file_id: 12 });
    await flushIO();
    await vi.advanceTimersByTimeAsync(4999);
    expect(attempts).toBe(1);
    await vi.advanceTimersByTimeAsync(1);
    await flushIO();
    expect((await pending).isError).toBeUndefined();
    expect(attempts).toBe(2);
    expect(f.upstream.sockets.map((s) => s.destroyed)).toEqual([true, true]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(
    [401, 403, 404, 500, 503].flatMap((status) =>
      ["", "CANARY_PROVIDER_BODY"].map((body) => ({ status, body })),
    ),
  )(
    "TestBR193_v2_phase_and_stream_exclusions known $status stalled body '$body'",
    async ({ status, body }) => {
      const f = await deadlineFixture((r) =>
        r.path === "/3/drive/101/files/12"
          ? { status, body, stall: "body" }
          : undefined,
      );
      cleanups.push(() => {
        f.close();
      });
      const pending = f.navigation.invoke("kdrive_info", { file_id: 12 });
      await flushIO();
      await vi.advanceTimersByTimeAsync(5000);
      await flushIO();
      expect(await pending).toEqual(contentError("ACCESS_DENIED"));
      expect(f.upstream.seen).toHaveLength(1);
      expect(f.upstream.seen[0]!.headers.authorization).toBe(
        "Bearer SYNTHETIC_CANARY_TOKEN_70",
      );
      expect(f.refused).toEqual([]);
      expect(f.upstream.sockets[0]!.destroyed).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("TestBR193_v2_phase_and_stream_exclusions / TestBR088_v2_compound_reads_and_opt_out completed redirect restarts at API without storage token", async () => {
    let storageStarts = 0;
    const f = await deadlineFixture((r) => {
      if (r.host !== STORAGE_HOST) return undefined;
      storageStarts++;
      if (storageStarts === 1) return { stall: "headers" };
      return undefined;
    });
    cleanups.push(() => {
      f.close();
    });
    const pending = f.navigation.invoke("kdrive_download", { file_id: 12 });
    await flushIO();
    await vi.advanceTimersByTimeAsync(5000);
    await flushIO();
    expect((await pending).isError).toBeUndefined();
    const downloads = f.upstream.seen.filter(
      (r) => r.path.endsWith("/download") || r.host === STORAGE_HOST,
    );
    // Two descriptor probes plus the actual content open, each with a storage hop.
    expect(downloads.map((r) => r.host)).toEqual([
      "api.infomaniak.com",
      STORAGE_HOST,
      "api.infomaniak.com",
      STORAGE_HOST,
      "api.infomaniak.com",
      STORAGE_HOST,
    ]);
    expect(
      downloads
        .filter((r) => r.host === STORAGE_HOST)
        .map((r) => r.headers.authorization),
    ).toEqual([undefined, undefined, undefined]);
    expect(f.unavailable).toEqual(["timeout"]);
    expect(
      f.upstream.seen.filter((r) => r.path === "/3/drive/101/files/12"),
    ).toHaveLength(7);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["timeout", "cancel", "close"] as const)(
    "TestBR482_v1_invocation_abort_caps_retry $0",
    async (action) => {
      const f = await deadlineFixture((r) =>
        r.path === "/3/drive/101/files/12" ? { stall: "headers" } : undefined,
      );
      cleanups.push(() => {
        f.close();
      });
      const abort = new AbortController();
      const pending = f.navigation.invoke(
        "kdrive_info",
        { file_id: 12 },
        abort.signal,
      );
      await flushIO();
      await vi.advanceTimersByTimeAsync(5000);
      await flushIO();
      expect(f.upstream.seen).toHaveLength(2);
      if (action === "timeout") await vi.advanceTimersByTimeAsync(5000);
      if (action === "cancel") abort.abort();
      if (action === "close") f.navigation.close();
      await flushIO();
      expect(await pending).toEqual(
        contentError(
          action === "timeout" ? "REQUEST_TIMEOUT" : "ACCESS_DENIED",
        ),
      );
      expect(f.upstream.sockets.map((s) => s.destroyed)).toEqual([true, true]);
      expect(f.upstream.seen).toHaveLength(2);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each(["cancel", "close"] as const)(
    "TestBR482_v1_invocation_abort_caps_retry immediately before restart $0",
    async (action) => {
      const f = await deadlineFixture((r) =>
        r.path.endsWith("/12") ? { stall: "headers" } : undefined,
      );
      cleanups.push(() => {
        f.close();
      });
      const abort = new AbortController();
      const pending = f.navigation.invoke(
        "kdrive_info",
        { file_id: 12 },
        abort.signal,
      );
      await flushIO();
      await vi.advanceTimersByTimeAsync(4999);
      if (action === "cancel") abort.abort();
      else f.navigation.close();
      await vi.advanceTimersByTimeAsync(1);
      await flushIO();
      expect(await pending).toEqual(contentError("ACCESS_DENIED"));
      expect(f.upstream.seen).toHaveLength(1);
      expect(f.upstream.sockets[0]!.destroyed).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});

const sequences = [
  { causes: ["timeout", "ok"], times: [0, 0], code: undefined },
  { causes: ["timeout", "timeout"], times: [0, 0], code: "ACCESS_DENIED" },
  { causes: ["timeout", "503", "ok"], times: [0, 0, 200], code: undefined },
  { causes: ["503", "timeout", "ok"], times: [0, 100, 100], code: undefined },
  {
    causes: ["503", "503", "timeout"],
    times: [0, 100, 300],
    code: "ACCESS_DENIED",
  },
  { causes: ["503", "503", "ok"], times: [0, 100, 300], code: undefined },
  {
    causes: ["timeout", "503", "503"],
    times: [0, 0, 200],
    code: "READ_UNAVAILABLE",
  },
  { causes: ["429", "timeout", "ok"], times: [0, 100, 100], code: undefined },
  { causes: ["timeout", "429", "ok"], times: [0, 0, 200], code: undefined },
  {
    causes: ["503", "503", "503"],
    times: [0, 100, 300],
    code: "READ_UNAVAILABLE",
  },
];

describe("F-060 central logical start accounting", () => {
  it.each(sequences)(
    "TestBR088_v2_mixed_causes_share_three_starts $causes / TestBR196_v2_deadline_and_status_client_mapping",
    async ({ causes, times, code }) => {
      const f = await central(),
        starts: number[] = [];
      const origin = performance.now();
      f.inspect.mockImplementation(() => {
        const cause = causes[starts.length];
        starts.push(performance.now() - origin);
        if (cause === "timeout") return Promise.reject(f.deadline);
        if (cause === "ok") return Promise.resolve(f.file);
        return Promise.reject(new ReadFailure(Number(cause)));
      });
      const pending = f.controller.invoke("kdrive_info", { file_id: 3 });
      await vi.advanceTimersByTimeAsync(1000);
      const result = await pending;
      expect(starts).toEqual(times);
      if (code) expect(result).toEqual(contentError(code));
      else expect(payload(result)).toMatchObject({ item: { id: 3 } });
      expect(brandedRead(f.deadline)).toBe(false);
      expect(JSON.stringify(result)).not.toMatch(
        /CANARY|Bearer|infomaniak|cursor/u,
      );
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each([1999, 2000, 2001])(
    "TestBR482_v1_remaining_budget_boundary %s ms",
    async (remaining) => {
      const f = await central();
      const origin = performance.now();
      const now = vi.spyOn(performance, "now");
      let attempts = 0;
      f.inspect.mockImplementation(() => {
        attempts++;
        now.mockReturnValue(origin + 10000 - remaining);
        return attempts === 1
          ? Promise.reject(f.deadline)
          : Promise.resolve(f.file);
      });
      const result = await f.controller.invoke("kdrive_info", { file_id: 3 });
      expect(attempts).toBe(remaining < 2000 ? 1 : 2);
      if (remaining < 2000)
        expect(result).toEqual(contentError("ACCESS_DENIED"));
      else expect(payload(result)).toMatchObject({ item: { id: 3 } });
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("TestBR088_v2_retry_charges_shared_limits_and_authorizes five-list budget", async () => {
    const f = await central();
    let attempts = 0;
    f.collection.mockImplementation((request) => {
      attempts++;
      if (attempts === 1 || attempts === 5) return Promise.reject(f.deadline);
      return Promise.resolve({
        ...request,
        status: "complete",
        entries: [],
        next: `page-${String(attempts)}`,
      });
    });
    expect(await f.controller.invoke("kdrive_list", { folder_id: 1 })).toEqual(
      contentError("LIMIT_EXCEEDED"),
    );
    expect(attempts).toBe(5);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("TestBR088_v2_retry_charges_shared_limits_and_authorizes operation 512 cannot restart", async () => {
    const deadline = await deadlineFailure();
    const f = await receivedFixture();
    const roots = Array.from({ length: 255 }, (_, index) => ({
      ...node(100 + index, `root${String(index)}`, "dir"),
      anchorId: 100 + index,
    }));
    let pages = 0,
      inspections = 0;
    f.received.list.mockImplementation((request) =>
      Promise.resolve({
        ...request,
        status: "complete",
        discover: true,
        entries: pages++ === 0 ? roots.slice(0, 1) : roots.slice(1),
        ...(pages === 1 ? { next: "page2" } : { terminal: true }),
      }),
    );
    f.received.inspect.mockImplementation((target) => {
      inspections++;
      if (inspections === 510) return Promise.reject(deadline);
      return Promise.resolve(
        structuredClone(
          roots.find((root) => root.id === target.id) ?? { status: "missing" },
        ),
      );
    });
    const c = createNavigationController(f.config, {
      ...f.configured,
      execute: f.execute,
      received: f.received,
    });
    cleanups.push(() => {
      c.close();
    });
    expect(
      await c.invoke("kdrive_resolve_path", {
        drive_id: 8,
        path: "/Shared/root0",
      }),
    ).toEqual(contentError("LIMIT_EXCEEDED"));
    expect(pages).toBe(2);
    expect(inspections).toBe(510);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("TestBR088_v2_compound_reads_and_opt_out retry=false body never replays", async () => {
    const f = await central();
    const response = rangeResponse(
      {
        target: { driveId: 7, id: 3 },
        start: 0,
        end: f.bytes.length - 1,
        size_bytes: f.bytes.length,
        etag: f.etag,
      },
      f.bytes,
    );
    response.body.read.mockRejectedValue(f.deadline);
    f.content.open.mockResolvedValue(response);
    expect(
      await f.controller.invoke("kdrive_download", { file_id: 3 }),
    ).toEqual(contentError("ACCESS_DENIED"));
    expect(response.body.read).toHaveBeenCalledOnce();
    expect(response.body.close).toHaveBeenCalledOnce();
    expect(f.content.open).toHaveBeenCalledOnce();
    expect(f.content.describe).toHaveBeenCalledOnce();
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["deny", "consume"] as const)(
    "TestBR482_v1_remaining_budget_boundary reauthorization $0",
    async (action) => {
      const f = await central();
      const origin = performance.now();
      const now = vi.spyOn(performance, "now");
      f.content.describe.mockResolvedValue({
        target: { driveId: 7, id: 3 },
        size_bytes: f.bytes.length,
        etag: f.etag,
        version_bound: true,
      });
      f.content.open.mockImplementationOnce(() => {
        now.mockReturnValue(origin + 7000);
        f.inspect.mockImplementation(() => {
          if (action === "consume") now.mockReturnValue(origin + 8001);
          return Promise.resolve(
            action === "deny" ? { status: "missing" } : f.file,
          );
        });
        return Promise.reject(f.deadline);
      });
      expect(
        await f.controller.invoke("kdrive_download", { file_id: 3 }),
      ).toEqual(contentError("ACCESS_DENIED"));
      expect(f.content.open).toHaveBeenCalledOnce();
      expect(f.inspect).toHaveBeenCalledTimes(4);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("TestBR482_v1_context_is_owned_by_originating_invocation delayed A cannot borrow B", async () => {
    const f = await central();
    let finishA = (value: unknown): void => {
      throw new Error(`A not started: ${typeof value}`);
    };
    f.content.describe.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finishA = resolve;
        }),
    );
    const abort = new AbortController();
    const a = f.controller.invoke(
      "kdrive_download",
      { file_id: 3 },
      abort.signal,
    );
    await vi.advanceTimersByTimeAsync(0);
    abort.abort();
    expect(await a).toEqual(contentError("ACCESS_DENIED"));
    f.content.describe.mockImplementationOnce(
      () =>
        new Promise(() => {
          /* Ignore cancellation deliberately. */
        }),
    );
    const b = f.controller.invoke("kdrive_download", { file_id: 3 });
    await vi.advanceTimersByTimeAsync(0);
    finishA({
      target: { driveId: 7, id: 3 },
      size_bytes: f.bytes.length,
      etag: f.etag,
      version_bound: true,
    });
    await vi.advanceTimersByTimeAsync(9999);
    expect(f.content.open).not.toHaveBeenCalled();
    expect(f.content.describe).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(await b).toEqual(contentError("REQUEST_TIMEOUT"));
    expect(f.content.open).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("TestBR196_v2_trusted_deadline_only never reads forged getters or accepts copied errors", async () => {
    const f = await central();
    const getter = vi.fn(() => {
      throw new Error("CANARY_GETTER");
    });
    const forged = Object.create(null) as Record<string, unknown>;
    for (const key of [
      "message",
      "name",
      "code",
      "status",
      "deadline",
      "signal",
    ])
      Object.defineProperty(forged, key, { get: getter });
    const copies: unknown[] = [
      forged,
      { ...(f.deadline as object) },
      new Error("READ_UNAVAILABLE"),
      new Error("CANARY_TLS"),
      { code: "ETIMEDOUT", deadline: true },
    ];
    for (const error of copies) {
      f.inspect.mockClear();
      f.inspect.mockRejectedValue(error);
      expect(await f.controller.invoke("kdrive_info", { file_id: 3 })).toEqual(
        contentError("ACCESS_DENIED"),
      );
      expect(f.inspect).toHaveBeenCalledOnce();
    }
    expect(getter).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
