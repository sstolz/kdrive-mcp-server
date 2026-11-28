import { setImmediate as armImmediate } from "node:timers";
import { afterEach, expect, it, vi } from "vitest";
import type { createContentReader } from "../src/content.js";
import { createNavigationController } from "../src/navigation.js";
import { contentError, contentResult } from "./helpers/content.js";
import {
  fragmentedFixture,
  yieldScheduler,
  realImmediate,
} from "./helpers/f055-content.js";
import { createWire, initialize } from "./helpers/navigation-wire.js";

type Runtime = Parameters<typeof createContentReader>[3];
// Like config-preflight.test.ts, this exported function is compiled, never run.
export function TestBR449_v1_body_only_runtime(
  runtime: Runtime,
  body: Parameters<Runtime["read"]>[0],
  content: Parameters<typeof createContentReader>[2] & object,
) {
  void runtime.read(body, 1);
  // @ts-expect-error BR-449 v1: arbitrary operations cannot select uncharged execution.
  const callbackBody: Parameters<Runtime["read"]>[0] = () =>
    content.describe({ driveId: 7, id: 3 }, runtime.signal());
  expect(callbackBody).toBeTypeOf("function");
  void runtime.read(
    // @ts-expect-error BR-449 v1: structural methods cannot supply the opaque body brand.
    {
      read: () => content.describe({ driveId: 7, id: 3 }, runtime.signal()),
      close() {},
    },
    1,
  );
}
afterEach(() => {
  vi.restoreAllMocks();
  yieldScheduler.mockReset();
});
const consumers = ["raw", "resource", "complete"] as const;
type Consumer = (typeof consumers)[number];
function invoke(
  c: ReturnType<typeof createNavigationController>,
  consumer: Consumer,
  signal?: AbortSignal,
) {
  if (consumer === "resource")
    return c.readResource("kdrive://7/file/3", signal);
  return c.invoke(
    consumer === "raw" ? "kdrive_download" : "kdrive_read",
    { file_id: 3, ...(consumer === "complete" ? { format: "text" } : {}) },
    signal,
  );
}
function expected(consumer: Consumer, size: number) {
  const data = Buffer.alloc(size, "a").toString("base64");
  if (consumer === "resource")
    return {
      contents: [
        {
          uri: "kdrive://7/file/3",
          mimeType: "application/octet-stream",
          blob: data,
        },
      ],
    };
  return contentResult(
    consumer === "raw"
      ? {
          drive_id: 7,
          file_id: 3,
          offset_bytes: 0,
          bytes_read: size,
          size_bytes: size,
          etag: '"version-1"',
          encoding: "base64",
          data,
          has_more: false,
        }
      : {
          drive_id: 7,
          file_id: 3,
          etag: '"version-1"',
          size_bytes: size,
          format: "text",
          offset: 0,
          characters_read: size,
          total_characters: size,
          text: "a".repeat(size),
          has_more: false,
          encoding: "utf-8",
        },
  );
}
it.each(
  consumers.flatMap((consumer) =>
    [1023, 1024, 1025].map((size) => ({ consumer, size })),
  ),
)(
  "TestBR450_v1_yield_boundary_all_consumers $consumer $size",
  async ({ consumer, size }) => {
    const f = await fragmentedFixture(size);
    const boundaries: number[] = [];
    const observations: number[] = [];
    yieldScheduler.mockImplementation(async () => {
      boundaries.push(f.reads());
      await realImmediate();
    });
    const originalOpen = f.content.open.getMockImplementation()!;
    f.content.open.mockImplementation((request) => {
      // Arm before read 1, after asynchronous authorization has completed.
      armImmediate(() => observations.push(f.reads()));
      return originalOpen(request);
    });
    const c = createNavigationController(f.config, f.dependencies);
    try {
      expect(await invoke(c, consumer)).toEqual(expected(consumer, size));
      expect(boundaries).toEqual(size === 1023 ? [] : [1024]);
      if (size !== 1023) expect(observations).toEqual([1024]);
      expect(f.reads()).toBe(size + 1);
      expect(f.invalidMax()).toBe(false);
      expect(f.eofMax()).toBe(1);
      expect(f.close).toHaveBeenCalledOnce();
    } finally {
      c.close();
      await realImmediate();
    }
  },
);
it.each(
  consumers.flatMap((consumer) =>
    ["abort", "deadline", "close"].map((cause) => ({ consumer, cause })),
  ),
)(
  "TestBR450_v1_yield_allows_abort_deadline_and_close $consumer $cause",
  async ({ consumer, cause }) => {
    const f = await fragmentedFixture(1025);
    const abort = new AbortController();
    const c = createNavigationController(f.config, f.dependencies);
    yieldScheduler.mockImplementation(async () => {
      expect(f.reads()).toBe(1024);
      await realImmediate();
      if (cause === "abort") abort.abort();
      else if (cause === "deadline")
        vi.spyOn(performance, "now").mockReturnValue(performance.now() + 10001);
      else c.close();
    });
    try {
      const task = invoke(c, consumer, abort.signal);
      const code = cause === "deadline" ? "REQUEST_TIMEOUT" : "ACCESS_DENIED";
      if (consumer === "resource")
        await expect(task).rejects.toMatchObject({
          code: -32000,
          message: code,
        });
      else expect(await task).toEqual(contentError(code));
      expect(yieldScheduler).toHaveBeenCalledOnce();
      expect(f.reads()).toBe(1024);
      expect(f.close).toHaveBeenCalledOnce();
    } finally {
      c.close();
    }
  },
);
it.each(consumers)(
  "TestBR450_v1_yield_allows_abort_deadline_and_close suppresses_wire %s",
  async (consumer) => {
    const f = await fragmentedFixture(1025);
    const w = await createWire(f.config, f.dependencies);
    try {
      w.send(initialize);
      await w.read(1);
      w.send({ jsonrpc: "2.0", method: "notifications/initialized" });
      yieldScheduler.mockImplementation(async () => {
        expect(f.reads()).toBe(1024);
        // Start closure without awaiting the invocation which owns this yield.
        void w.session.close();
        await realImmediate();
      });
      w.send({
        jsonrpc: "2.0",
        id: 2,
        method: consumer === "resource" ? "resources/read" : "tools/call",
        params:
          consumer === "resource"
            ? { uri: "kdrive://7/file/3" }
            : {
                name: consumer === "raw" ? "kdrive_download" : "kdrive_read",
                arguments: {
                  file_id: 3,
                  ...(consumer === "complete" ? { format: "text" } : {}),
                },
              },
      });
      // Bounded event-loop drain; closure is triggered only from the yield seam.
      for (let i = 0; i < 100 && yieldScheduler.mock.calls.length === 0; i++)
        await realImmediate();
      expect(yieldScheduler).toHaveBeenCalledOnce();
      await w.session.close();
      await realImmediate();
      expect(f.reads()).toBe(1024);
      expect(f.close).toHaveBeenCalledOnce();
      expect(w.responses().filter((r) => r.id === 2)).toEqual([]);
    } finally {
      await w.session.close();
    }
  },
);

// Mock only the internal Node yield scheduler; its default remains a real macrotask.
vi.mock("node:timers/promises", async (original) => {
  const actual = await original<typeof import("node:timers/promises")>();
  return { ...actual, setImmediate: vi.fn(actual.setImmediate) };
});
