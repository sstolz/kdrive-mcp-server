import { Duplex } from "node:stream";
import type { Connect, Lookup } from "../../src/kdrive/transport.ts";

export const INFO_TOKEN = "info-snapshot-placeholder";
const HOST = "api.infomaniak.com";
// BR-191/BR-216 reject documentation ranges and hostnames before connect. This
// synthetic public address is consumed only by the in-memory connector below;
// it is never resolved or dialed through a production network primitive.
const ADDRESS = [93, 184, 216, 34].join(".");

/** Probe-only, in-memory HTTP peer. There is deliberately no forwarding port. */
export function snapshotBridge(responses: ReadonlyMap<string, unknown>) {
  const remaining = new Map(
    [...responses].map(([target, raw]) => [
      target,
      Buffer.from(JSON.stringify(raw)),
    ]),
  );
  const sockets = new Set<Duplex>();
  let closed = false;
  let refused = false;
  const lookup: Lookup = (host) => {
    if (closed || host !== HOST)
      return Promise.reject(new Error("snapshot refused"));
    return Promise.resolve([{ address: ADDRESS, family: 4 }]);
  };
  function answer(request: string): Buffer {
    const [line, ...headers] = request.split("\r\n");
    const [method, target, protocol] = (line ?? "").split(" ");
    const auth = headers.filter((header) => /^authorization:/iu.test(header));
    const hosts = headers.filter((header) => /^host:/iu.test(header));
    const allowed =
      !closed &&
      method === "GET" &&
      protocol === "HTTP/1.1" &&
      auth.length === 1 &&
      auth[0]?.slice(auth[0].indexOf(":") + 1).trim() ===
        `Bearer ${INFO_TOKEN}` &&
      hosts.length === 1 &&
      hosts[0]?.toLowerCase() === `host: ${HOST}`;
    const body = allowed && target ? remaining.get(target) : undefined;
    if (!body || !target) {
      refused = true;
      return Buffer.from(
        "HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
      );
    }
    remaining.delete(target);
    return Buffer.concat([
      Buffer.from(
        `HTTP/1.1 200 OK\r\nContent-Type: application/json\r\nContent-Length: ${String(body.length)}\r\nConnection: close\r\n\r\n`,
      ),
      body,
    ]);
  }
  const connect: Connect = (options) => {
    if (
      closed ||
      options.host !== ADDRESS ||
      options.port !== 443 ||
      options.servername !== HOST
    )
      throw new Error("snapshot refused");
    let input = "";
    let answered = false;
    const socket = new Duplex({
      read() {
        /* Response bytes are pushed only after request validation. */
      },
      write(chunk: Buffer, _encoding, done) {
        input += chunk.toString("latin1");
        if (input.length > 16_384 || answered) {
          refused = true;
          done(new Error("snapshot refused"));
          return;
        }
        if (input.includes("\r\n\r\n")) {
          answered = true;
          const response = answer(input);
          input = "";
          this.push(response);
          this.push(null);
        }
        done();
      },
    });
    sockets.add(socket);
    socket.on("error", () => {
      /* The owning transport receives the failure. */
    });
    socket.once("close", () => {
      sockets.delete(socket);
    });
    queueMicrotask(() => {
      socket.emit("connect");
      socket.emit("secureConnect");
    });
    return socket;
  };
  return {
    lookup,
    connect,
    get refused() {
      return refused;
    },
    close() {
      closed = true;
      remaining.clear();
      for (const socket of sockets) socket.destroy();
      sockets.clear();
    },
  };
}
