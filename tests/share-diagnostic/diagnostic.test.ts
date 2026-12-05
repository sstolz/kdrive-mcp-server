import { expect, it } from "vitest";
import {
  runDiagnostic,
  renderSummary,
} from "../../scripts/share-diagnostic/diagnostic.ts";
import { Double } from "./double.ts";

const metadata = { runId: "123456789", attempt: "1", sha: "a".repeat(40) };

async function run(double: Double) {
  return runDiagnostic(double, metadata, {
    now: () => double.time,
    sleep: (ms) => {
      double.time += ms;
      return Promise.resolve();
    },
    date: () => new Date("2026-12-05T00:00:00Z"),
  });
}
it("rehearses the complete flow with verified purge and sanitized output", async () => {
  const d = new Double();
  const result = await run(d);
  expect(result.preconditions).toBe("met");
  expect(result.cleanup.result).toBe("clean");
  expect(d.folder.size).toBe(0);
  expect(result.appearancePolls).toBe(2);
  expect(result.views.V1.firstSeenSeconds).toBe(0);
  expect(result.views.V1.matchedDriveRelation).toBe("owner-drive");
  expect(result.access.present).toBe("yes");
  expect(result.access.status).toBe("accepted");
  expect(result.shareResult).toBe("success");
  const summary = renderSummary(result);
  for (const secret of [
    "500005",
    "600006",
    "100001",
    "200002",
    "700007",
    "800008",
    "diag-",
    "canary",
    "@",
  ])
    expect(summary).not.toContain(secret);
  const withoutMetadata = {
    ...result,
    runId: "",
    attempt: "",
    sha: "",
    date: "",
  };
  expect(JSON.stringify(withoutMetadata)).not.toMatch(/\d{5,}|@/u);
});
it("measures delayed appearance at poll N", async () => {
  const d = new Double();
  d.delay = 3;
  const s = await run(d);
  expect(s.views.V1.firstSeenSeconds).toBe(15);
  expect(s.appearancePolls).toBe(5);
});
it("bounds never-visible polling", async () => {
  const d = new Double();
  d.never = true;
  const s = await run(d);
  expect(s.views.V1.firstSeenSeconds).toBe("never");
  expect(s.appearancePolls).toBe(37);
  expect(s.cleanup.result).toBe("clean");
});
it("records direct-read 404 without claiming it was seen", async () => {
  const d = new Double();
  d.direct404 = true;
  const s = await run(d);
  expect(s.views.V3.firstSeenSeconds).toBe("never");
  expect(s.views.V3.statusClasses).toContain("404");
});
it("measures revocation propagation delay", async () => {
  const d = new Double();
  d.revokeDelay = 2;
  const s = await run(d);
  expect(s.views.V1.firstAbsentSeconds).toBe(10);
});
it("finds a marker under the creator-less Private system folder", async () => {
  const d = new Double();
  d.privateMarker = true;
  const s = await run(d);
  expect(s.preconditions).toBe("met");
  expect(s.failureReason).toBe("none");
  expect(s.views.V1.firstSeenSeconds).not.toBe("never");
  expect(s.cleanup.result).toBe("clean");
});
it("reports a constant refusal reason without identifiers", async () => {
  const d = new Double();
  d.dirty = true;
  const s = await run(d);
  expect(s.preconditions).toBe("refused");
  expect(s.failureReason).toBe("marker not empty");
});
it("never reads a scoped listing 404 as absence", async () => {
  const d = new Double();
  d.scoped404 = true;
  const s = await run(d);
  expect(s.views.V2.statusClasses).toContain("404");
  expect(s.views.V2.firstSeenSeconds).toBe("never");
  expect(s.views.V2.firstAbsentSeconds).toBe("never");
  expect(s.views.V1.firstAbsentSeconds).toBe(0);
});
it("honors Retry-After and counts 429 replies", async () => {
  const d = new Double();
  d.rateLimits = 1;
  const s = await run(d);
  expect(s.rateLimitCount).toBe(1);
  expect(s.views.V1.statusClasses).toContain("429");
  expect(s.views.V1.firstSeenSeconds).toBe(2);
  expect(s.cleanup.result).toBe("clean");
});
it("aborts after three consecutive 429 replies and cleans", async () => {
  const d = new Double();
  d.rateLimits = 3;
  const s = await run(d);
  expect(s.rateLimitCount).toBe(3);
  expect(s.cleanup.result).toBe("clean");
  expect(d.revoked).toBe(true);
});
it("refuses preconditions without writes", async () => {
  const d = new Double();
  d.dirty = true;
  const s = await run(d);
  expect(s.preconditions).toBe("refused");
  expect(d.writes).toEqual([]);
});
it("reports cleanup failure without exposing coordinates", async () => {
  const d = new Double();
  d.purgeFails = true;
  const s = await run(d);
  expect(s.cleanup.result).toBe("unresolved");
  expect(s.cleanup.failingSteps).toContain("a-purge");
  expect(renderSummary(s)).not.toContain("700007");
});
it.each([
  "existing-share",
  "ambiguous-drive",
  "identity-mismatch",
  "paging-loop",
])("refuses %s without writes", async (mode) => {
  const d = new Double();
  const original = d.request.bind(d);
  d.request = async (account, op, p, body) => {
    const reply = await original(account, op, p, body);
    if (mode === "existing-share" && op === "unscoped")
      reply.data = [{ id: 999999, drive_id: 200002, type: "dir" }];
    if (mode === "ambiguous-drive" && op === "init")
      reply.data = {
        drives: [
          { id: 100001, role: "admin" },
          { id: 200002, role: "admin" },
        ],
      };
    if (mode === "identity-mismatch" && op === "init")
      reply.data = {
        drives: [{ id: account === "A" ? 100001 : 200002, role: "admin" }],
        user: { id: 999999 },
      };
    if (mode === "paging-loop" && op === "unscoped") {
      reply.has_more = true;
      reply.cursor = "same";
    }
    return reply;
  };
  const summary = await run(d);
  expect(summary.preconditions).toBe("refused");
  expect(d.writes).toEqual([]);
});
it("redacts non-enum access status and never outputs raw private fields", async () => {
  const d = new Double();
  const original = d.request.bind(d);
  d.request = async (account, op, p, body) => {
    if (op === "access")
      return {
        status: 200,
        data: {
          users: [
            {
              id: 500005,
              status: "private@canary/123456",
              name: "secret-person-canary",
            },
          ],
        },
      };
    return original(account, op, p, body);
  };
  const summary = await run(d);
  expect(summary.access.status).toBe("other");
  expect(renderSummary(summary)).not.toMatch(
    /private|canary|@|500005|secret-person/u,
  );
});
it("cleans an uncertain create without replaying it", async () => {
  const d = new Double();
  const original = d.request.bind(d);
  d.request = async (account, op, p, body) => {
    const reply = await original(account, op, p, body);
    if (account === "B" && op === "create")
      throw new Error("lost create response");
    return reply;
  };
  const summary = await run(d);
  expect(summary.cleanup.result).toBe("clean");
  expect(d.folder.size).toBe(0);
  expect(d.writes.filter((op) => op === "create")).toHaveLength(2);
});
it("caps Retry-After at thirty seconds", async () => {
  const d = new Double();
  d.rateLimits = 1;
  const original = d.request.bind(d);
  d.request = async (account, op, p, body) => {
    const reply = await original(account, op, p, body);
    if (reply.status === 429) reply.retryAfter = "999";
    return reply;
  };
  const summary = await run(d);
  expect(summary.views.V1.firstSeenSeconds).toBe(30);
  expect(summary.rateLimitCount).toBe(1);
});
it("does not serialize a credential even when echoed as an enum-like access status", async () => {
  const d = new Double();
  const client = {
    sensitiveValues: ["private-token"],
    request: async (...args: Parameters<Double["request"]>) => {
      if (args[1] === "access")
        return {
          status: 200,
          data: { users: [{ id: 500005, status: "private-token" }] },
        };
      return d.request(...args);
    },
  };
  const summary = await runDiagnostic(client, metadata, {
    now: () => d.time,
    date: () => new Date("2026-12-05T00:00:00Z"),
    sleep: (ms) => {
      d.time += ms;
      return Promise.resolve();
    },
  });
  expect(summary.access.status).toBe("other");
  expect(renderSummary(summary)).not.toContain("private-token");
});
it("honors an HTTP-date Retry-After", async () => {
  const d = new Double();
  d.rateLimits = 1;
  const original = d.request.bind(d);
  d.request = async (account, op, p, body) => {
    const reply = await original(account, op, p, body);
    if (reply.status === 429)
      reply.retryAfter = "Sat, 05 Dec 2026 00:00:07 GMT";
    return reply;
  };
  const summary = await run(d);
  expect(summary.views.V1.firstSeenSeconds).toBe(7);
});
