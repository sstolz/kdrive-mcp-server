import { expect, it, vi } from "vitest";
import { startUpstream, transport, type Seen } from "../helpers/kdrive.ts";
import { diagnosticClient } from "../../scripts/share-diagnostic/provider.ts";
import { diagnosticRoute } from "../../scripts/share-diagnostic/routes.ts";
import {
  renderSummary,
  runDiagnostic,
} from "../../scripts/share-diagnostic/diagnostic.ts";
import type {
  Coordinates,
  Operation,
} from "../../scripts/share-diagnostic/protocol.ts";
import { Double } from "./double.ts";
const tokens = { A: "private-token-A-canary", B: "private-token-B-canary" };
function decodeAccess(method: string): Operation {
  if (method === "GET") return "access";
  return method === "POST" ? "share" : "revoke";
}
function decodeFile(
  request: Seen,
  segments: string[],
  p: Coordinates,
): Operation {
  p.drive = Number(segments[3]);
  p.id = Number(segments[5]);
  if (segments[4] === "trash")
    return request.method === "DELETE" ? "purge" : "trash-read";
  return decodeFileAction(request.method, segments, p);
}
function decodeFileAction(
  method: string,
  segments: string[],
  p: Coordinates,
): Operation {
  switch (segments[6]) {
    case "access": {
      const op = decodeAccess(method);
      if (op === "revoke") p.user = Number(segments[8]);
      return op;
    }
    case "directory":
      return "create";
    case "files":
      return "children";
    default:
      return method === "GET" ? "item" : "trash";
  }
}
function decodeOperation(request: Seen, p: Coordinates): Operation {
  const segments = request.path.split("/");
  if (request.path === "/2/drive/init") return "init";
  if (segments.at(-1) === "shared_with_me") {
    const op = segments[3] === "files" ? "unscoped" : "scoped";
    if (op === "scoped") p.drive = Number(segments[3]);
    return op;
  }
  return decodeFile(request, segments, p);
}
async function decode(request: Seen) {
  const p: Coordinates = {};
  const op = decodeOperation(request, p);
  const cursor = request.query.get("cursor");
  if (cursor) p.cursor = cursor;
  expect(request.url).toBe(diagnosticRoute(op, p).route.target);
  expect(request.method).toBe(diagnosticRoute(op, p).method);
  const chunks: Buffer[] = [];
  if (request.raw)
    for await (const chunk of request.raw.req)
      chunks.push(Buffer.from(chunk as Uint8Array));
  const text = Buffer.concat(chunks).toString("utf8");
  return { op, p, body: text ? (JSON.parse(text) as unknown) : undefined };
}
it("rehearses the full operator against an in-process TLS kDrive double", async () => {
  const double = new Double();
  const stdout = vi.spyOn(process.stdout, "write");
  const upstream = await startUpstream(async (request) => {
    const account =
      request.headers.authorization === `Bearer ${tokens.A}` ? "A" : "B";
    expect(request.headers.authorization).toBe(`Bearer ${tokens[account]}`);
    expect(request.headers.cookie).toBeUndefined();
    const { op, p, body } = await decode(request);
    const reply = await double.request(account, op, p, body);
    return {
      status: reply.status,
      json: {
        result: "success",
        data: reply.data,
        has_more: reply.has_more,
        cursor: reply.cursor,
      },
    };
  });
  try {
    const client = await diagnosticClient(tokens, transport(upstream));
    const summary = await runDiagnostic(
      client,
      { runId: "123456789", attempt: "1", sha: "a".repeat(40) },
      {
        now: () => double.time,
        date: () => new Date("2026-12-05T00:00:00Z"),
        sleep: (ms) => {
          double.time += ms;
          return Promise.resolve();
        },
      },
    );
    expect(summary.cleanup.result).toBe("clean");
    expect(summary.views.V2.firstSeenSeconds).toBe(0);
    expect(summary.views.V3.firstAbsentSeconds).toBe(0);
    expect(double.folder.size).toBe(0);
    const text = renderSummary(summary);
    for (const token of Object.values(tokens)) {
      expect(text).not.toContain(token);
      expect(JSON.stringify(stdout.mock.calls)).not.toContain(token);
    }
  } finally {
    stdout.mockRestore();
    await upstream.close();
  }
});
