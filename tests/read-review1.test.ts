import { afterEach, expect, it, vi } from "vitest";
import { createNavigationController } from "../src/navigation.js";
import { contentFixture, contentError } from "./helpers/content.js";
import { fixture } from "./helpers/received.js";
import { classicPdf, pdfObjects, stream } from "./helpers/extraction.js";
import { preflightPdf } from "../src/extraction-pdf-profile.js";
import { extractPdf } from "../src/extraction-pdf.js";
import * as pdfjs from "pdfjs-dist";
import * as owner from "../src/extraction-owner.js";
afterEach(() => vi.restoreAllMocks());
function afterWorkerStart(action: () => void) {
  const actual = owner.createExtractionWorker;
  let observed = false;
  vi.spyOn(owner, "createExtractionWorker").mockImplementation((request) => {
    const worker = actual(request);
    worker.once("message", (message: unknown) => {
      if (
        typeof message === "object" &&
        message !== null &&
        "started" in message &&
        message.started === true
      ) {
        observed = true;
        action();
      }
    });
    return worker;
  });
  return () => observed;
}
vi.mock("pdfjs-dist", async (original) => {
  const actual = await original<typeof import("pdfjs-dist")>();
  return { ...actual, getDocument: vi.fn(actual.getDocument) };
});
const malformed = [
  { format: "text", bytes: Buffer.from([192, 175]) },
  { format: "pdf", bytes: Buffer.from("not PDF") },
  { format: "image", bytes: Buffer.from("GIF89a") },
];
it.each(malformed)(
  "TestBR109_fresh_policy review1 configured revoked failed $format",
  async ({ format, bytes }) => {
    const f = await contentFixture({}, bytes),
      c = createNavigationController(f.config, f.dependencies),
      started = afterWorkerStart(() => f.nodes.delete("7:3"));
    try {
      expect(await c.invoke("kdrive_read", { file_id: 3, format })).toEqual(
        contentError("ACCESS_DENIED"),
      );
      expect(started()).toBe(true);
    } finally {
      c.close();
    }
  },
);
it.each(["revocation", "expiry"])(
  "TestBR109_fresh_policy review1 received failed extraction %s",
  async (kind) => {
    const f = await fixture(),
      raw = await contentFixture({}, Buffer.from([192, 175]));
    const started = afterWorkerStart(() => {
      if (kind === "revocation") f.file.capabilities.read = false;
      else {
        f.clock.value = 60000;
        f.received.list.mockImplementation((r) =>
          Promise.resolve({
            ...r,
            status: "complete",
            discover: true,
            terminal: true,
            entries: [],
          }),
        );
      }
    });
    const c = createNavigationController(f.config, {
      ...f.configured,
      execute: f.execute,
      received: f.received,
      content: raw.content,
    });
    try {
      expect(
        await c.invoke("kdrive_read", {
          drive_id: 8,
          file_id: 24,
          format: "text",
        }),
      ).toEqual(contentError("ACCESS_DENIED"));
      expect(started()).toBe(true);
    } finally {
      c.close();
    }
  },
);
it("TestBR109_fresh_policy review1 pre-body version failure still checks final authority", async () => {
  const f = await contentFixture({}, Buffer.from("safe")),
    c = createNavigationController(f.config, f.dependencies);
  f.content.describe.mockImplementation((target) => {
    f.nodes.delete("7:3");
    return Promise.resolve({
      target,
      size_bytes: 4,
      etag: f.etag,
      version_bound: false,
    });
  });
  try {
    expect(
      await c.invoke("kdrive_read", { file_id: 3, format: "text" }),
    ).toEqual(contentError("ACCESS_DENIED"));
    expect(f.content.open).not.toHaveBeenCalled();
  } finally {
    c.close();
  }
});
function malformedPdfs() {
  const high = classicPdf(),
    pos = high.indexOf(Buffer.from("stream\n"));
  high[pos] = high[pos]! | 128;
  const shifted = classicPdf(),
    entry = shifted.indexOf(Buffer.from("0000000009 00000 n"));
  shifted.write("0000000008", entry, "ascii");
  const shiftedXref = classicPdf(),
    str = shiftedXref.toString("latin1"),
    match = /startxref\n(\d+)\n/u.exec(str)!;
  shiftedXref.write(String(Number(match[1]) - 1), match.index + 10, "ascii");
  const root = pdfObjects([
    "<< /Type /Catalog /Pages 3 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Page /Parent 1 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 2 0 R >> >> /Contents 4 0 R >>",
    stream(Buffer.from("BT /F1 12 Tf (hello) Tj ET")),
  ]);
  return [
    { name: "high-bit stream", bytes: high },
    { name: "shifted object offset", bytes: shifted },
    { name: "shifted startxref", bytes: shiftedXref },
    { name: "Catalog direct Page", bytes: root },
  ];
}
it.each(malformedPdfs())(
  "TestBR114_pdf_framing review1 refuses $name before PDF.js",
  async ({ bytes }) => {
    const getDocument = vi.mocked(pdfjs.getDocument);
    getDocument.mockClear();
    await expect(preflightPdf(bytes, 16777216, [1])).rejects.toThrow();
    await expect(
      extractPdf({
        bytes,
        budget: 16777216,
        maxOutputChars: 200000,
        args: { format: "pdf" },
        metadata: {
          drive_id: 7,
          file_id: 3,
          etag: '"v1"',
          size_bytes: bytes.length,
        },
      }),
    ).rejects.toThrow();
    expect(getDocument).not.toHaveBeenCalled();
  },
);

it("TestBR116_image_budgets review1 related high-bit PNG framing is never repaired", async () => {
  const [{ encodePng }, { crc32 }, { preflightImage }, { validateExtracted }] =
    await Promise.all([
      import("./helpers/image-codecs.js"),
      import("node:zlib"),
      import("../src/extraction-image.js"),
      import("../src/extraction.js"),
    ]);
  const bytes = Buffer.from(
    encodePng({ width: 1, height: 1, data: Buffer.alloc(4, 255) }),
  );
  bytes[12] = bytes[12]! | 128;
  bytes.writeUInt32BE(crc32(bytes.subarray(12, 29)), 29);
  expect(() => preflightImage(bytes, 16777216)).toThrow();
  expect(() =>
    validateExtracted(
      { kind: "image", data: Uint8Array.from(bytes), width: 1, height: 1 },
      16777216,
    ),
  ).toThrow("CONTENT_UNAVAILABLE");
});

// F-055: count reader authorization boundaries, never underlying inspections.
const authorizationTrace = vi.hoisted(() => ({
  activeComplete: false,
  complete: 0,
  outer: 0,
  beforeCompletePolicy: undefined as ((stage: number) => void) | undefined,
  afterCompletePolicy: undefined as (() => void) | undefined,
  beforeOuter: undefined as (() => void) | undefined,
  afterComplete: undefined as (() => void | Promise<void>) | undefined,
  substituteFailure: undefined as Error | undefined,
  prepareSource: undefined as ((policy: object) => Promise<void>) | undefined,
}));
vi.mock("../src/policy/index.js", async (original) => {
  const actual = await original<typeof import("../src/policy/index.js")>();
  return {
    ...actual,
    navigatePolicy: async (
      ...args: Parameters<typeof actual.navigatePolicy>
    ) => {
      const source = authorizationTrace.activeComplete;
      if (source) {
        authorizationTrace.complete++;
        authorizationTrace.beforeCompletePolicy?.(authorizationTrace.complete);
      }
      try {
        return await actual.navigatePolicy(...args);
      } finally {
        if (source) authorizationTrace.afterCompletePolicy?.();
      }
    },
  };
});
vi.mock("../src/content.js", async (original) => {
  const actual = await original<typeof import("../src/content.js")>();
  return {
    ...actual,
    createContentReader: (
      ...args: Parameters<typeof actual.createContentReader>
    ) => {
      const reader = actual.createContentReader(...args);
      return {
        ...reader,
        async complete(...params: Parameters<typeof reader.complete>) {
          await authorizationTrace.prepareSource?.(args[1]);
          authorizationTrace.activeComplete = true;
          try {
            if (authorizationTrace.substituteFailure !== undefined)
              throw authorizationTrace.substituteFailure;
            return await reader.complete(...params);
          } finally {
            authorizationTrace.activeComplete = false;
            await authorizationTrace.afterComplete?.();
          }
        },
        async authorize(...params: Parameters<typeof reader.authorize>) {
          authorizationTrace.outer++;
          authorizationTrace.beforeOuter?.();
          await reader.authorize(...params);
        },
      };
    },
  };
});
function resetAuthorizationTrace() {
  authorizationTrace.activeComplete = false;
  authorizationTrace.complete = 0;
  authorizationTrace.outer = 0;
  authorizationTrace.beforeCompletePolicy = undefined;
  authorizationTrace.afterCompletePolicy = undefined;
  authorizationTrace.beforeOuter = undefined;
  authorizationTrace.afterComplete = undefined;
  authorizationTrace.substituteFailure = undefined;
  authorizationTrace.prepareSource = undefined;
}
afterEach(resetAuthorizationTrace);
function expectAuthorizations(complete: number, outer: number) {
  expect({
    complete: authorizationTrace.complete,
    outer: authorizationTrace.outer,
    total: authorizationTrace.complete + authorizationTrace.outer,
  }).toEqual({ complete, outer, total: complete + outer });
}
it.each(
  [1, 2, 3, 4].flatMap((stage) =>
    [
      "later-permit",
      "later-read-unavailable",
      "later-deadline",
      "later-close",
    ].map((later) => ({ stage, later })),
  ),
)(
  "TestBR109_v2_existing_denial_is_terminal stage $stage $later",
  async ({ stage, later }) => {
    resetAuthorizationTrace();
    const { ReadFailure } = await import("../src/read-retry.js");
    const f = await contentFixture({}, Buffer.from("safe"));
    const factory = vi.spyOn(owner, "createExtractionWorker");
    authorizationTrace.beforeCompletePolicy = (n) => {
      if (n === stage) f.nodes.delete("7:3");
    };
    authorizationTrace.afterCompletePolicy = () => {
      f.nodes.set("7:3", f.file);
    };
    // A redundant outer call would either allow or replace the denial.
    authorizationTrace.beforeOuter = () => {
      if (later === "later-read-unavailable")
        f.inspect.mockRejectedValue(new ReadFailure(503));
      if (later === "later-deadline")
        vi.spyOn(performance, "now").mockReturnValue(performance.now() + 10001);
      if (later === "later-close") c.close();
    };
    const c = createNavigationController(f.config, f.dependencies);
    try {
      expect(
        await c.invoke("kdrive_read", { file_id: 3, format: "text" }),
      ).toEqual(contentError("ACCESS_DENIED"));
      expectAuthorizations(stage, 0);
      expect(factory).not.toHaveBeenCalled();
      expect(f.content.open).toHaveBeenCalledTimes(stage === 4 ? 1 : 0);
      if (stage === 4) expect(f.bodies[0]!.close).toHaveBeenCalledOnce();
    } finally {
      c.close();
    }
  },
);
it.each(["open-dependency-error", "non-file"])(
  "TestBR109_v2_existing_denial_is_terminal $0",
  async (row) => {
    resetAuthorizationTrace();
    const f = await contentFixture({}, Buffer.from("safe"));
    const factory = vi.spyOn(owner, "createExtractionWorker");
    if (row === "open-dependency-error")
      f.content.open.mockRejectedValue(Error("CANARY_DEPENDENCY"));
    else f.file.type = "dir";
    const c = createNavigationController(f.config, f.dependencies);
    try {
      expect(
        await c.invoke("kdrive_read", { file_id: 3, format: "text" }),
      ).toEqual(contentError("ACCESS_DENIED"));
      expectAuthorizations(row === "non-file" ? 1 : 3, 0);
      expect(factory).not.toHaveBeenCalled();
      expect(f.bodies).toHaveLength(0);
    } finally {
      c.close();
    }
  },
);
it.each([
  { outcome: "version", deny: false, complete: 2, code: "VERSION_UNAVAILABLE" },
  { outcome: "version", deny: true, complete: 2, code: "ACCESS_DENIED" },
  { outcome: "worker", deny: false, complete: 4, code: "CONTENT_UNAVAILABLE" },
  { outcome: "worker", deny: true, complete: 4, code: "ACCESS_DENIED" },
  { outcome: "success", deny: false, complete: 4, code: undefined },
])(
  "TestBR109_v2_other_outcomes_keep_final_authorization $outcome deny=$deny",
  async ({ outcome, deny, complete, code }) => {
    resetAuthorizationTrace();
    const { ControlledWorker, safeResult } =
      await import("./helpers/f040-admission.js");
    const f = await contentFixture({}, Buffer.from("safe"));
    if (outcome === "version")
      f.content.describe.mockResolvedValue({
        target: { driveId: 7, id: 3 },
        size_bytes: 4,
        etag: f.etag,
        version_bound: false,
      });
    vi.spyOn(owner, "createExtractionWorker").mockImplementation((request) => {
      const worker = new ControlledWorker(request);
      queueMicrotask(() => {
        worker.emit("message", { started: true });
        if (outcome === "worker")
          worker.emit("message", { code: "CONTENT_UNAVAILABLE" });
        else worker.success();
      });
      return worker as unknown as ReturnType<
        typeof owner.createExtractionWorker
      >;
    });
    authorizationTrace.beforeOuter = () => {
      if (deny) f.nodes.delete("7:3");
    };
    const c = createNavigationController(f.config, f.dependencies);
    try {
      expect(
        await c.invoke("kdrive_read", { file_id: 3, format: "text" }),
      ).toEqual(code ? contentError(code) : safeResult);
      expectAuthorizations(complete, 1);
    } finally {
      c.close();
    }
  },
);
it.each(["abort", "deadline", "close", "content-timeout", "unbranded-message"])(
  "TestBR109_v2_liveness_precedes_final_policy $0",
  async (cause) => {
    resetAuthorizationTrace();
    const { ContentFailure } = await import("../src/content.js");
    const f = await contentFixture({}, Buffer.from("safe"));
    const abort = new AbortController();
    const c = createNavigationController(f.config, f.dependencies);
    authorizationTrace.substituteFailure =
      cause === "content-timeout"
        ? new ContentFailure("REQUEST_TIMEOUT")
        : cause === "unbranded-message"
          ? Error("ACCESS_DENIED")
          : new ContentFailure("VERSION_UNAVAILABLE");
    authorizationTrace.afterComplete = () => {
      if (cause === "abort") abort.abort();
      if (cause === "deadline")
        vi.spyOn(performance, "now").mockReturnValue(performance.now() + 10001);
      if (cause === "close") c.close();
    };
    try {
      const result = await c.invoke(
        "kdrive_read",
        { file_id: 3, format: "text" },
        abort.signal,
      );
      expect(result).toEqual(
        contentError(
          cause === "content-timeout" || cause === "deadline"
            ? "REQUEST_TIMEOUT"
            : "ACCESS_DENIED",
        ),
      );
      expectAuthorizations(0, cause === "unbranded-message" ? 1 : 0);
    } finally {
      c.close();
    }
  },
);
it("TestBR109_v2_existing_denial_is_terminal operation_512_cannot_be_replaced_by_513", async () => {
  resetAuthorizationTrace();
  const { node } = await import("./helpers/received.js");
  const { navigatePolicy } = await import("../src/policy/index.js");
  const f = await fixture();
  const raw = await contentFixture({}, Buffer.from("safe"));
  const roots = Array.from({ length: 255 }, (_, i) => ({
    ...node(100 + i, `root${i}`, "dir"),
    anchorId: 100 + i,
  }));
  let page = 0;
  f.received.list.mockImplementation(async (request) => {
    await Promise.resolve();
    return {
      ...request,
      status: "complete",
      discover: true,
      entries: page++ === 0 ? roots.slice(0, 1) : roots.slice(1),
      ...(page === 1 ? { next: "second" } : { terminal: true }),
    };
  });
  f.received.inspect.mockImplementation(async (target) => {
    await Promise.resolve();
    return structuredClone(
      roots.find((root) => root.id === target.id) ?? { status: "missing" },
    );
  });
  authorizationTrace.prepareSource = async (policy) => {
    const p = policy as ReturnType<
      typeof import("../src/policy/index.js").createPolicy
    >;
    expect((await p.dispatch({ kind: "shared-with-me" })).ok).toBe(true);
    for (const root of roots.slice(0, 254)) {
      expect(
        (
          await navigatePolicy(policy, {
            kind: "read",
            target: { driveId: 8, id: root.id },
          })
        ).ok,
      ).toBe(true);
    }
    expect(
      f.received.list.mock.calls.length + f.received.inspect.mock.calls.length,
    ).toBe(511);
  };
  // The next real configured-drive inspection is operation 512 and denies.
  raw.nodes.delete("7:3");
  authorizationTrace.afterCompletePolicy = () => {
    raw.nodes.set("7:3", raw.file);
  };
  const factory = vi.spyOn(owner, "createExtractionWorker");
  const c = createNavigationController(f.config, {
    ...raw.dependencies,
    received: f.received,
  });
  try {
    expect(
      await c.invoke("kdrive_read", { file_id: 3, format: "text" }),
    ).toEqual(contentError("ACCESS_DENIED"));
    expectAuthorizations(1, 0);
    expect(
      f.received.list.mock.calls.length +
        f.received.inspect.mock.calls.length +
        raw.inspect.mock.calls.length,
    ).toBe(512);
    expect(raw.content.describe).not.toHaveBeenCalled();
    expect(raw.content.open).not.toHaveBeenCalled();
    expect(factory).not.toHaveBeenCalled();
  } finally {
    c.close();
  }
});
it("TestBR109_v2_liveness_precedes_final_policy close_suppresses_wire", async () => {
  resetAuthorizationTrace();
  const { createWire, initialize } =
    await import("./helpers/navigation-wire.js");
  const { ContentFailure } = await import("../src/content.js");
  const { setImmediate } = await import("node:timers/promises");
  const f = await contentFixture({}, Buffer.from("safe"));
  const w = await createWire(f.config, f.dependencies);
  try {
    w.send(initialize);
    await w.read(1);
    w.send({ jsonrpc: "2.0", method: "notifications/initialized" });
    authorizationTrace.substituteFailure = new ContentFailure(
      "VERSION_UNAVAILABLE",
    );
    let reached = false as boolean;
    authorizationTrace.afterComplete = async () => {
      reached = true;
      await w.session.close();
    };
    w.send({
      jsonrpc: "2.0",
      id: 74,
      method: "tools/call",
      params: {
        name: "kdrive_read",
        arguments: { file_id: 3, format: "text" },
      },
    });
    for (let i = 0; i < 100 && !reached; i++) await setImmediate();
    expect(reached).toBe(true);
    await w.session.close();
    expectAuthorizations(0, 0);
    expect(w.responses().filter((r) => r.id === 74)).toEqual([]);
  } finally {
    await w.session.close();
  }
});
