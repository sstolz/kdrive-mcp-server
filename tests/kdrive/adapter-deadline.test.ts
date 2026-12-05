// F-014 AC-04 (BR-193): deadlines and cancellation with fake timers.
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createTransport,
  type BodyReader,
} from "../../src/kdrive/transport.js";
import { mutationRoutes, routes } from "../../src/kdrive/routes.js";
import { brandedRead } from "../../src/read-retry.js";
import { createKdriveAdapter } from "../../src/kdrive/adapter.js";
import { createNavigationController } from "../../src/navigation.js";
import {
  deadlineFixture,
  flushIO,
  memoryUpstream,
} from "../helpers/read-deadline.js";
import { contentError } from "../helpers/content.js";
import {
  DRIVE,
  STORAGE_HOST,
  configuration,
  driveHandler,
  fakeDrive,
  success,
  adapterFor,
  kdriveFixture,
  type Reply,
  type Seen,
} from "../helpers/kdrive.js";

let fixture: Awaited<ReturnType<typeof kdriveFixture>> | undefined;
afterEach(async () => {
  for (const close of memoryCleanups.splice(0)) close();
  await flushIO();
  vi.clearAllTimers();
  vi.useRealTimers();
  await fixture?.close();
  fixture = undefined;
});

const memoryCleanups: (() => void)[] = [];

function fakeClock() {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
}

async function occupiedAdapter(slots = 8) {
  const f = await deadlineFixture((r) =>
    r.host === STORAGE_HOST
      ? {
          status: 206,
          stall: "body",
          body: "xy",
          headers: {
            "content-length": 16,
            "content-range": "bytes 0-15/16",
            etag: '"opaque-etag-1"',
          },
        }
      : undefined,
  );
  memoryCleanups.push(() => {
    f.close();
  });
  const bodies: BodyReader[] = [];
  for (let index = 0; index < slots; index++) {
    const response = (await f.adapter.dependencies.content.open(
      { target, start: 0, end: 15, size_bytes: 16, etag: '"x"' },
      new AbortController().signal,
    )) as { body: BodyReader };
    bodies.push(response.body);
  }
  memoryCleanups.push(() => {
    for (const body of bodies) body.close();
  });
  f.observed.length = 0;
  return { ...f, bodies };
}

describe("F-060 phase exclusions and invocation-owned cleanup (memory sockets)", () => {
  it("TestBR482_v1_invocation_abort_caps_retry queued admitted restart is removed at invocation expiry", async () => {
    fakeClock();
    const f = await occupiedAdapter(7);
    f.drive.overrides.unshift((request) =>
      request.path === "/3/drive/101/files/12"
        ? { stall: "headers" }
        : undefined,
    );
    const pending = f.navigation.invoke("kdrive_info", { file_id: 12 });
    await flushIO();
    await vi.advanceTimersByTimeAsync(4000);
    for (const body of f.bodies)
      expect(await body.read(1, new AbortController().signal)).toEqual(
        Buffer.from("x"),
      );
    await vi.advanceTimersByTimeAsync(999);
    // This older waiter takes the released slot before the central restart.
    const contender = f.adapter.dependencies.content.open(
      { target, start: 0, end: 15, size_bytes: 16, etag: '"x"' },
      new AbortController().signal,
    );
    await flushIO();
    await vi.advanceTimersByTimeAsync(1);
    await flushIO();
    const response = (await contender) as { body: BodyReader };
    memoryCleanups.push(() => {
      response.body.close();
    });
    expect(f.observed).toEqual([
      ["GET", "/3/drive/{d}/files/{f}"],
      ["GET", "/2/drive/{d}/files/{f}/download"],
      ["GET", "{storage}"],
    ]);
    await vi.advanceTimersByTimeAsync(3000);
    for (const body of f.bodies)
      expect(await body.read(1, new AbortController().signal)).toEqual(
        Buffer.from("y"),
      );
    await vi.advanceTimersByTimeAsync(2000);
    await flushIO();
    expect(await pending).toEqual(contentError("REQUEST_TIMEOUT"));
    response.body.close();
    for (const body of f.bodies) body.close();
    await flushIO();
    expect(f.observed).toHaveLength(3);
    expect(f.unavailable).toEqual(["timeout"]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("TestBR482_v1_context_is_owned_by_originating_invocation explicit context survives delayed init", async () => {
    fakeClock();
    const drive = fakeDrive();
    const answer = driveHandler(drive);
    let releaseA = (reply: Reply): void => {
      throw new Error(`init not entered: ${typeof reply}`);
    };
    const upstream = memoryUpstream((request) => {
      if (request.path === "/2/drive/init")
        return new Promise<Reply>((resolve) => {
          releaseA = resolve;
        });
      if (request.path === "/3/drive/101/files/12") return { stall: "headers" };
      return answer(request);
    });
    const adapter = createKdriveAdapter({ token: "SYNTHETIC", ...upstream });
    const config = await configuration({ KDRIVE_MCP_SHARED_WITH_ME: "1" });
    const controller = createNavigationController(config, adapter.dependencies);
    memoryCleanups.push(() => {
      controller.close();
      upstream.close();
    });
    const abort = new AbortController();
    const a = controller.invoke("kdrive_shared_with_me", {}, abort.signal);
    await flushIO();
    await vi.advanceTimersByTimeAsync(2000);
    abort.abort();
    expect(await a).toEqual(contentError("ACCESS_DENIED"));
    await flushIO();
    expect(upstream.sockets[0]!.destroyed).toBe(true);
    const b = controller.invoke("kdrive_info", { file_id: 12 });
    const state = settled(b);
    await flushIO();
    await vi.advanceTimersByTimeAsync(1000);
    releaseA(success({ drives: drive.drives }));
    await flushIO();
    expect(upstream.seen.map((r) => r.path)).toEqual([
      "/2/drive/init",
      "/3/drive/101/files/12",
    ]);
    expect(upstream.sockets[1]!.destroyed).toBe(false);
    await vi.advanceTimersByTimeAsync(8999);
    await flushIO();
    expect(state.done).toBe(false);
    expect(upstream.seen.map((r) => r.path)).toEqual([
      "/2/drive/init",
      "/3/drive/101/files/12",
      "/3/drive/101/files/12",
    ]);
    await vi.advanceTimersByTimeAsync(1);
    await flushIO();
    expect(await b).toEqual(contentError("REQUEST_TIMEOUT"));
    expect(upstream.sockets.map((s) => s.destroyed)).toEqual([
      true,
      true,
      true,
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("TestBR193_v2_phase_and_stream_exclusions stalled intermediary 302 body never replays", async () => {
    fakeClock();
    const f = await deadlineFixture((r) =>
      r.path.endsWith("/download")
        ? {
            status: 302,
            stall: "body",
            headers: { location: `https://${STORAGE_HOST}/object` },
          }
        : undefined,
    );
    memoryCleanups.push(() => {
      f.close();
    });
    const pending = f.navigation.invoke("kdrive_download", { file_id: 12 });
    await flushIO();
    await vi.advanceTimersByTimeAsync(5000);
    await flushIO();
    expect(await pending).toEqual(contentError("ACCESS_DENIED"));
    expect(f.upstream.seen.map((r) => r.path)).toEqual([
      "/3/drive/101/files/12",
      "/3/drive/101/files/12",
      "/3/drive/101/files/12",
      "/2/drive/101/files/12/download",
    ]);
    expect(f.upstream.sockets.map((s) => s.destroyed)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it.each(["idle", "first-read", "partial-read"] as const)(
    "TestBR193_v2_phase_and_stream_exclusions final download headers $0",
    async (phase) => {
      fakeClock();
      const upstream = memoryUpstream(() => ({
        status: 206,
        stall: "body",
        body: phase === "partial-read" ? "x" : "",
        headers: { "content-length": 4, "content-range": "bytes 0-3/16" },
      }));
      memoryCleanups.push(() => {
        upstream.close();
      });
      const transport = createTransport({ token: "SYNTHETIC", ...upstream });
      const response = await transport.download(
        routes.download(DRIVE, 12),
        "bytes=0-3",
        new AbortController().signal,
      );
      memoryCleanups.push(() => {
        response.body.close();
      });
      if (phase === "partial-read")
        expect(
          await response.body.read(1, new AbortController().signal),
        ).toEqual(Buffer.from("x"));
      const pending =
        phase === "idle"
          ? undefined
          : response.body
              .read(3, new AbortController().signal)
              .catch((error: unknown) => error);
      await vi.advanceTimersByTimeAsync(4999);
      expect(upstream.sockets[0]!.destroyed).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await flushIO();
      if (pending) {
        const error: unknown = await pending;
        expect(error).toBeInstanceOf(Error);
        expect((error as Error).message).toBe("READ_UNAVAILABLE");
        expect(brandedRead(error)).toBe(false);
      }
      expect(upstream.seen).toHaveLength(1);
      expect(upstream.sockets[0]!.destroyed).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it("TestBR196_v2_trusted_deadline_only / TestBR216_v3_deadline_retry_attempts queue-only expiry has zero entered hops", async () => {
    fakeClock();
    const f = await occupiedAdapter();
    const pending = f.navigation.invoke("kdrive_info", { file_id: 12 });
    await flushIO();
    expect(f.observed).toEqual([]);
    // Keep occupied readers live past the queued request's own deadline.
    await vi.advanceTimersByTimeAsync(4000);
    for (const body of f.bodies)
      expect(await body.read(1, new AbortController().signal)).toEqual(
        Buffer.from("x"),
      );
    await vi.advanceTimersByTimeAsync(1000);
    await flushIO();
    expect(await pending).toEqual(contentError("ACCESS_DENIED"));
    expect(f.observed).toEqual([]);
    expect(f.unavailable).toEqual(["timeout"]);
    expect(vi.getTimerCount()).toBe(8);
    for (const body of f.bodies) body.close();
    expect(vi.getTimerCount()).toBe(0);
    // A queued request must have been removed rather than start on release.
    await flushIO();
    expect(f.observed).toEqual([]);
  });

  it.each(["envelope", "redirect", "network"] as const)(
    "TestBR196_v2_trusted_deadline_only $0 does not restart",
    async (kind) => {
      fakeClock();
      const f = await deadlineFixture((request) => {
        if (kind === "envelope" && request.path === "/3/drive/101/files/12")
          return { json: { result: "success" } };
        if (kind === "redirect" && request.path.endsWith("/download"))
          return {
            status: 302,
            headers: { location: "https://invalid.example/object" },
          };
        return undefined;
      });
      memoryCleanups.push(() => {
        f.close();
      });
      if (kind === "network")
        f.upstream.lookup.mockRejectedValue(new Error("CANARY_NETWORK"));
      const result = await f.navigation.invoke(
        kind === "redirect" ? "kdrive_download" : "kdrive_info",
        { file_id: 12 },
      );
      expect(result).toEqual(contentError("ACCESS_DENIED"));
      expect(f.observed).toHaveLength(kind === "redirect" ? 4 : 1);
      expect(f.unavailable).toEqual(kind === "network" ? ["network"] : []);
      expect(f.upstream.seen.filter((r) => r.host === STORAGE_HOST)).toEqual(
        [],
      );
      expect(vi.getTimerCount()).toBe(0);
    },
  );

  it.each(["active", "queued"] as const)(
    "TestBR193_v2_abort_releases_active_and_queued_json $0",
    async (phase) => {
      fakeClock();
      const f =
        phase === "queued"
          ? await occupiedAdapter()
          : await deadlineFixture((r) =>
              r.path.endsWith("/12") ? { stall: "headers" } : undefined,
            );
      memoryCleanups.push(() => {
        f.close();
      });
      const abort = new AbortController();
      const pending = f.navigation.invoke(
        "kdrive_info",
        { file_id: 12 },
        abort.signal,
      );
      await flushIO();
      expect(f.observed).toHaveLength(phase === "queued" ? 0 : 1);
      abort.abort();
      await flushIO();
      expect(await pending).toEqual(contentError("ACCESS_DENIED"));
      expect(vi.getTimerCount()).toBe(phase === "queued" ? 8 : 0);
      if (phase === "active")
        expect(f.upstream.sockets[0]!.destroyed).toBe(true);
      f.close();
    },
  );

  it.each(["preflight", "record", "mutation"] as const)(
    "TestBR196_v2_non_invocation_and_mutation_exclusions $0",
    async (kind) => {
      fakeClock();
      const f = await deadlineFixture(() => ({ stall: "headers" }));
      memoryCleanups.push(() => {
        f.close();
      });
      const transport = createTransport({ token: "SYNTHETIC", ...f.upstream });
      const abort = new AbortController();
      const operations = {
        preflight: () => f.adapter.preflight.inspectDrive(DRIVE),
        record: () => transport.record(routes.item(DRIVE, 12)),
        mutation: () =>
          transport.mutate(
            mutationRoutes.rename(DRIVE, 12),
            Buffer.from("{}"),
            abort.signal,
          ),
      };
      const pending = operations[kind]().catch((error: unknown) => error);
      await flushIO();
      await vi.advanceTimersByTimeAsync(5000);
      if (kind === "mutation") {
        expect(f.upstream.sockets[0]!.destroyed).toBe(false);
        abort.abort();
      }
      await flushIO();
      const error: unknown = await pending;
      expect(error).toBeInstanceOf(Error);
      expect((error as Error).message).toBe(
        kind === "mutation" ? "MUTATION_UNKNOWN" : "READ_UNAVAILABLE",
      );
      expect(f.upstream.sockets).toHaveLength(1);
      expect(f.upstream.sockets[0]!.destroyed).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    },
  );
});
const target = { driveId: DRIVE, id: 12 };
const tick = () => new Promise<void>((r) => setImmediate(r));
async function until(condition: () => boolean) {
  for (let i = 0; i < 2000 && !condition(); i++) await tick();
  expect(condition()).toBe(true);
}
async function setup(override: (r: Seen) => Reply | undefined) {
  const f = (fixture = await kdriveFixture());
  f.drive.overrides.push(override);
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  return { f, a: await adapterFor(f) };
}
function settled(promise: Promise<unknown>) {
  const state = { done: false, error: undefined as unknown };
  promise.then(
    () => (state.done = true),
    (error: unknown) => {
      state.done = true;
      state.error = error;
    },
  );
  return state;
}

describe("BR-193 deadlines", () => {
  it("TestBR193_stalled_JSON_body_rejects_at_5000_ms_and_destroys_the_socket", async () => {
    const { f, a } = await setup((r) =>
      r.path === "/3/drive/101/files/12"
        ? { stall: "body", headers: { "content-type": "application/json" } }
        : undefined,
    );
    const state = settled(a.dependencies.inspect(target, "live"));
    await until(
      () => f.upstream.sockets.size === 1 && f.upstream.seen.length === 1,
    );
    await vi.advanceTimersByTimeAsync(4999);
    expect(state.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await until(() => state.done);
    expect((state.error as Error).message).toBe("READ_UNAVAILABLE");
    await until(() => f.upstream.sockets.size === 0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("TestBR193_stalled_download_headers_on_the_second_hop_reject_within_5000_ms_total", async () => {
    const { f, a } = await setup((r) =>
      r.host === STORAGE_HOST ? { stall: "headers" } : undefined,
    );
    const state = settled(
      a.dependencies.content.open(
        { target, start: 0, end: 3, size_bytes: 16, etag: '"x"' },
        new AbortController().signal,
      ),
    );
    await until(() => f.upstream.seen.some((s) => s.host === STORAGE_HOST));
    await vi.advanceTimersByTimeAsync(5000);
    await until(() => state.done);
    expect((state.error as Error).message).toBe("READ_UNAVAILABLE");
    await until(() => f.upstream.sockets.size === 0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("TestBR193_stalled_body_read_rejects_at_5000_ms", async () => {
    const { f, a } = await setup((r) =>
      r.host === STORAGE_HOST
        ? {
            stall: "body",
            status: 206,
            headers: {
              "content-range": "bytes 0-3/16",
              "content-length": 4,
              etag: '"opaque-etag-1"',
            },
          }
        : undefined,
    );
    const response = (await a.dependencies.content.open(
      { target, start: 0, end: 3, size_bytes: 16, etag: '"x"' },
      new AbortController().signal,
    )) as { body: { read(max: number, s: AbortSignal): Promise<unknown> } };
    const state = settled(response.body.read(4, new AbortController().signal));
    await vi.advanceTimersByTimeAsync(4999);
    expect(state.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await until(() => state.done);
    expect((state.error as Error).message).toBe("READ_UNAVAILABLE");
    await until(() => f.upstream.sockets.size === 0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("TestBR193_aborted_content_signal_destroys_the_socket_at_once", async () => {
    const { f, a } = await setup((r) =>
      r.host === STORAGE_HOST ? { stall: "headers" } : undefined,
    );
    const controller = new AbortController();
    const state = settled(
      a.dependencies.content.open(
        { target, start: 0, end: 3, size_bytes: 16, etag: '"x"' },
        controller.signal,
      ),
    );
    await until(() => f.upstream.seen.some((s) => s.host === STORAGE_HOST));
    controller.abort();
    await until(() => state.done);
    expect((state.error as Error).message).toBe("READ_UNAVAILABLE");
    await until(() => f.upstream.sockets.size === 0);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("TestBR193_aborted_signal_during_a_body_read_rejects_and_destroys", async () => {
    const { f, a } = await setup((r) =>
      r.host === STORAGE_HOST
        ? {
            stall: "body",
            status: 206,
            headers: {
              "content-range": "bytes 0-3/16",
              "content-length": 4,
              etag: '"opaque-etag-1"',
            },
          }
        : undefined,
    );
    const response = (await a.dependencies.content.open(
      { target, start: 0, end: 3, size_bytes: 16, etag: '"x"' },
      new AbortController().signal,
    )) as { body: { read(max: number, s: AbortSignal): Promise<unknown> } };
    const controller = new AbortController();
    const state = settled(response.body.read(4, controller.signal));
    await tick();
    controller.abort();
    await until(() => state.done);
    expect((state.error as Error).message).toBe("READ_UNAVAILABLE");
    await until(() => f.upstream.sockets.size === 0);
    expect(vi.getTimerCount()).toBe(0);
  });
});
