import { vi } from "vitest";
import { setImmediate } from "node:timers/promises";
import { contentFixture } from "./content.js";

// The wrapper delegates to Node by default. Tests may control only the yield,
// never the guarded read or its liveness checks.
export const yieldScheduler = vi.mocked(setImmediate);
export const realImmediate = async () => {
  const actual = await vi.importActual<typeof import("node:timers/promises")>(
    "node:timers/promises",
  );
  await actual.setImmediate();
};
export async function fragmentedFixture(size: number) {
  const f = await contentFixture(
    {
      KDRIVE_MCP_MAX_READ_BYTES: String(Math.max(size, 8388608)),
      KDRIVE_MCP_MAX_EXTRACT_BYTES: "8388608",
      KDRIVE_MCP_EXTRACT_TIMEOUT_MS: "300000",
    },
    Buffer.alloc(0),
  );
  let reads = 0;
  let dataReads = 0;
  let invalidMax = false;
  let eofMax: number | undefined;
  const byte = Buffer.from("a");
  const close = vi.fn();
  f.content.describe.mockImplementation((target) =>
    Promise.resolve({
      target,
      size_bytes: size,
      etag: f.etag,
      version_bound: true,
    }),
  );
  f.content.open.mockImplementation((request) =>
    Promise.resolve({
      ...request,
      status: 206,
      body: {
        read(max: number) {
          reads++;
          if (max < 1 || max > 16384) invalidMax = true;
          if (dataReads === size) {
            eofMax = max;
            return Promise.resolve(null);
          }
          dataReads++;
          return Promise.resolve(byte);
        },
        close,
      },
    }),
  );
  return {
    ...f,
    close,
    reads: () => reads,
    dataReads: () => dataReads,
    invalidMax: () => invalidMax,
    eofMax: () => eofMax,
  };
}
