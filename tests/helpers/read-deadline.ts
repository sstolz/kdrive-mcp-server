// F-060: HTTP bytes over injected in-memory sockets, never a network listener.
import { Duplex } from "node:stream";
import { expect, vi } from "vitest";
import { createKdriveAdapter } from "../../src/kdrive/adapter.js";
import { createNavigationController } from "../../src/navigation.js";
import {
  CANARY,
  PUBLIC_ADDRESS,
  configuration,
  driveHandler,
  fakeDrive,
  type Handler,
  type Reply,
  type Seen,
} from "./kdrive.js";
import { contentFixture } from "./content.js";

export async function flushIO(): Promise<void> {
  for (let turn = 0; turn < 12; turn++) {
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
}

function wireReply(reply: Reply): Buffer | undefined {
  if (reply.stall === "headers") return undefined;
  const body =
    reply.json === undefined
      ? Buffer.from(reply.body ?? "")
      : Buffer.from(JSON.stringify(reply.json));
  const length = reply.stall === "body" ? body.length + 100 : body.length;
  const headers = {
    "content-length": length,
    connection: "close",
    ...reply.headers,
  };
  const lines = Object.entries(headers).map(
    ([key, value]) => `${key}: ${String(value)}`,
  );
  return Buffer.concat([
    Buffer.from(
      `HTTP/1.1 ${String(reply.status ?? 200)} X\r\n${lines.join("\r\n")}\r\n\r\n`,
    ),
    body,
  ]);
}

class ScriptSocket extends Duplex {
  private request = Buffer.alloc(0);
  private answered = false;
  constructor(
    private readonly host: string,
    private readonly handle: Handler,
    private readonly seen: Seen[],
  ) {
    super();
    setImmediate(() => {
      if (this.destroyed) return;
      this.emit("connect");
      this.emit("secureConnect");
    });
  }
  override _read(): void {
    /* Responses are pushed by the script. */
  }
  override _write(
    chunk: Buffer,
    _encoding: BufferEncoding,
    callback: (error?: Error | null) => void,
  ): void {
    this.request = Buffer.concat([this.request, chunk]);
    callback();
    if (this.answered || !this.request.includes("\r\n\r\n")) return;
    this.answered = true;
    const [first = "", ...lines] = this.request
      .toString("latin1")
      .split("\r\n");
    const [method = "", target = "/"] = first.split(" ");
    const url = new URL(target, `https://${this.host}`);
    const headers: Record<string, string> = {};
    for (const line of lines) {
      const colon = line.indexOf(":");
      if (colon > 0)
        headers[line.slice(0, colon).toLowerCase()] = line
          .slice(colon + 1)
          .trim();
    }
    const request: Seen = {
      method,
      host: this.host,
      path: url.pathname,
      query: url.searchParams,
      url: url.href,
      headers,
    };
    this.seen.push(request);
    void this.respond(request);
  }
  private async respond(request: Seen): Promise<void> {
    try {
      const reply = await this.handle(request);
      const bytes = wireReply(reply);
      if (this.destroyed || bytes === undefined) return;
      this.push(bytes);
      if (!reply.stall) this.push(null);
    } catch (error) {
      this.destroy(
        error instanceof Error ? error : new Error("SCRIPT_FAILURE"),
      );
    }
  }
}

export function memoryUpstream(handle: Handler) {
  const seen: Seen[] = [],
    sockets: Duplex[] = [];
  const lookup = vi.fn(() =>
    Promise.resolve([{ address: PUBLIC_ADDRESS, family: 4 }]),
  );
  const connect = vi.fn((options: { servername: string }) => {
    const socket = new ScriptSocket(options.servername, handle, seen);
    sockets.push(socket);
    return socket;
  });
  return {
    lookup,
    connect,
    seen,
    sockets,
    close() {
      for (const socket of sockets) socket.destroy();
    },
  };
}

export async function deadlineFixture(
  override?: (request: Seen) => Reply | undefined,
) {
  const drive = fakeDrive();
  if (override) drive.overrides.push(override);
  const upstream = memoryUpstream(driveHandler(drive));
  const observed: string[][] = [],
    unavailable: string[] = [],
    refused: number[] = [];
  const adapter = createKdriveAdapter({
    token: CANARY,
    ...upstream,
    onRequest(method, template) {
      observed.push([method, template]);
    },
    onUnavailable(cause) {
      unavailable.push(cause);
    },
    onRefused(status) {
      refused.push(status);
    },
  });
  const config = await configuration({ KDRIVE_MCP_SHARED_WITH_ME: "1" });
  const navigation = createNavigationController(config, adapter.dependencies);
  return {
    drive,
    upstream,
    adapter,
    navigation,
    observed,
    unavailable,
    refused,
    close() {
      navigation.close();
      upstream.close();
    },
  };
}

/** Capture a real transport-owned error within an invocation; never forge its brand. */
export async function deadlineFailure(): Promise<Error> {
  const f = await contentFixture();
  const upstream = memoryUpstream(() => ({ stall: "headers" }));
  const adapter = createKdriveAdapter({ token: CANARY, ...upstream });
  let captured: unknown;
  const inspect: typeof adapter.dependencies.inspect = async (...args) => {
    try {
      return await adapter.dependencies.inspect(...args);
    } catch (error) {
      captured = error;
      return f.file;
    }
  };
  const controller = createNavigationController(f.config, {
    ...f.dependencies,
    inspect,
  });
  try {
    const pending = controller.invoke("kdrive_info", { file_id: 3 });
    await flushIO();
    await vi.advanceTimersByTimeAsync(5000);
    await pending;
    expect(captured).toBeInstanceOf(Error);
    expect((captured as Error).message).toBe("READ_UNAVAILABLE");
    return captured as Error;
  } finally {
    controller.close();
    upstream.close();
  }
}
