// F-061 AC-04: exercise the runner's stage boundaries without imports or services.
import { afterEach, expect, it, vi } from "vitest";
import {
  main,
  type WriteAcceptanceDependencies,
  type WriteRunAccounting,
} from "../scripts/kdrive-write-acceptance.js";
import { PassThrough } from "node:stream";
import { EventEmitter } from "node:events";
import type { MainDependencies } from "../src/main.js";

const CANARY = "setup-private-canary";
const failure = () => new Error(CANARY, { cause: new Error(CANARY) });
afterEach(() => {
  vi.restoreAllMocks();
});
type Report = {
  requests: number;
  byRoute: Record<string, number>;
  ms: number;
  steps: { step: string; observed?: string; pass: boolean }[];
};

function fixture() {
  let phase = 0;
  let clock = 1_000;
  let output = "";
  const statuses: number[] = [];
  const accounting: WriteRunAccounting[] = [];
  const deps: WriteAcceptanceDependencies = {
    accounting: (state) => {
      accounting.push(state);
    },
    env: { KDRIVE_WRITE_FOLDER: "4201" },
    now: () => clock,
    readText: () => "synthetic-token",
    parseManifest: () => ({ driveId: 7001 }),
    loadMain: () =>
      Promise.resolve({
        main: (server: MainDependencies) => {
          phase++;
          server.stdout.write(CANARY);
          server.stderr.write(CANARY);
          server.onRequest?.("GET", "/3/drive/{d}/files/{f}");
          clock += 10;
          return Promise.resolve({ close: () => Promise.resolve() });
        },
      }),
    loadProduction: () =>
      Promise.resolve({
        productionLookup: () => Promise.resolve([]),
        productionConnect: () => {
          throw failure();
        },
      }),
    loadSdk: () =>
      Promise.resolve({
        Client: class {
          connect() {
            return Promise.resolve();
          }
          callTool() {
            return Promise.resolve({ content: [{ text: "{}" }] });
          }
          close() {
            return Promise.resolve();
          }
        },
      }),
    createTransport: () => ({}),
    createProtocol: () => ({
      input: new PassThrough(),
      output: new PassThrough(),
      signals: new EventEmitter(),
    }),
    createServerDependencies: (server) => server,
    createRunName: () => "synthetic",
    createNames: (run, secrets) => (letter) => {
      const value = `p18x-${run}-${letter}`;
      secrets.names.push(value);
      return value;
    },
    createAuditDirectory: () => "/synthetic-audit",
    createBaseEnvironment: () => ({}),
    createFixtureMap: () => new Map(),
    stdout: (text) => {
      output += text;
    },
    setExitCode: (code) => {
      statuses.push(code);
    },
    exit: () => undefined,
  };
  return {
    deps,
    statuses,
    accounting,
    phase: () => phase,
    output: () => output,
    clearOutput: () => {
      output = "";
    },
    report: () => JSON.parse(output) as Report,
    advance: (ms: number) => {
      clock += ms;
    },
  };
}

async function assertStageFailures() {
  const rows: [keyof WriteAcceptanceDependencies, string][] = [
    ["readText", "setup-input"],
    ["parseManifest", "setup-input"],
    ["loadMain", "setup-import"],
    ["loadProduction", "setup-import"],
    ["loadSdk", "setup-import"],
    ["createRunName", "setup-other"],
    ["createNames", "setup-other"],
    ["createAuditDirectory", "setup-other"],
    ["createBaseEnvironment", "setup-other"],
    ["createFixtureMap", "setup-other"],
    ["createProtocol", "setup-other"],
    ["createServerDependencies", "setup-other"],
    ["createTransport", "setup-connect"],
  ];
  for (const [operation, code] of rows) {
    const f = fixture();
    const deps = {
      ...f.deps,
      [operation]: () => {
        throw failure();
      },
    };
    expect(await main(deps)).toBe(1);
    expect(f.report().steps).toEqual([
      expect.objectContaining({
        step: "write acceptance run",
        pass: false,
        observed: code,
      }),
    ]);
    expect(f.report().requests).toBe(operation === "createTransport" ? 1 : 0);
    expect(f.output()).not.toContain(CANARY);
  }
  for (const operation of ["loadMain", "loadProduction", "loadSdk"] as const) {
    const f = fixture();
    const deps = { ...f.deps, [operation]: () => Promise.reject(failure()) };
    await main(deps);
    expect(f.report().steps[0]?.observed).toBe("setup-import");
    expect(f.output()).not.toContain(CANARY);
  }
  // Independently fail the manifest-file read, after the token-file read.
  const input = fixture();
  let reads = 0;
  input.deps.readText = () => {
    if (++reads === 2) throw failure();
    return "synthetic-token";
  };
  await main(input.deps);
  expect(input.report().steps[0]?.observed).toBe("setup-input");
}

async function assertSessionFailure(phase: number, mode: string) {
  const f = fixture();
  const normal = await f.deps.loadMain();
  let starts = 0;
  f.deps.loadMain = () =>
    Promise.resolve({
      main: (server) => {
        starts++;
        if (starts === phase) {
          if (mode === "throw") throw failure();
          if (mode === "reject") return Promise.reject(failure());
          if (mode === "absent") return Promise.resolve(undefined);
        }
        if (starts === phase && mode === "server-close") {
          return normal.main(server).then((handle) => ({
            ...handle,
            close: () => Promise.reject(failure()),
          }));
        }
        return normal.main(server);
      },
    });
  f.deps.createTransport = () => {
    if (starts === phase && mode === "transport") throw failure();
    return {};
  };
  f.deps.loadSdk = () =>
    Promise.resolve({
      Client: class {
        constructor() {
          if (starts === phase && mode === "client") throw failure();
        }
        connect() {
          return starts === phase && mode === "connect"
            ? Promise.reject(failure())
            : Promise.resolve();
        }
        callTool() {
          return Promise.resolve({ content: [{ text: "{}" }] });
        }
        close() {
          return starts === phase && mode === "close"
            ? Promise.reject(failure())
            : Promise.resolve();
        }
      },
    });
  expect(await main(f.deps)).toBe(1);
  const report = f.report();
  const run = report.steps.filter(
    (step) => step.step === "write acceptance run",
  );
  expect(run).toHaveLength(1);
  expect(run[0]?.observed).toBe(
    ["close", "server-close"].includes(mode)
      ? undefined
      : ["client", "connect", "transport"].includes(mode)
        ? "setup-connect"
        : "setup-start",
  );
  expect(report.steps.length).toBeGreaterThanOrEqual(phase === 2 ? 8 : 1);
  expect(report.requests).toBe(
    ["close", "server-close", "client", "connect", "transport"].includes(mode)
      ? phase
      : phase - 1,
  );
  expect(f.output()).not.toContain(CANARY);
}

async function assertSessionFailures() {
  for (const phase of [1, 2]) {
    for (const mode of [
      "throw",
      "reject",
      "absent",
      "client",
      "connect",
      "transport",
      "close",
      "server-close",
    ]) {
      await assertSessionFailure(phase, mode);
    }
  }
}

async function assertInvalidFolder() {
  const invalid = fixture();
  invalid.deps.env = { KDRIVE_WRITE_FOLDER: "0" };
  invalid.deps.readText = () => {
    throw failure();
  };
  expect(await main(invalid.deps)).toBe(1);
  expect(invalid.output()).toBe(
    "Set KDRIVE_WRITE_FOLDER to a positive decimal folder ID.\n",
  );
  expect(invalid.phase()).toBe(0);
}

async function assertRunIsolation() {
  const first = fixture();
  const normal = await first.deps.loadMain();
  first.deps.loadMain = () =>
    Promise.resolve({
      main: (server) => {
        server.onRequest?.("POST", "/3/drive/{d}/files/{f}/directory");
        return normal.main(server);
      },
    });
  first.deps.loadSdk = () =>
    Promise.resolve({
      Client: class {
        private next = 9000;
        connect() {
          return Promise.resolve();
        }
        callTool(request: { name: string }) {
          const value =
            request.name === "kdrive_create_folder"
              ? { result: "succeeded", value: { id: this.next++ } }
              : { result: "denied" };
          return Promise.resolve({
            content: [{ text: JSON.stringify(value) }],
          });
        }
        close() {
          return Promise.resolve();
        }
      },
    });
  await main(first.deps);
  expect(
    first.report().steps.find((step) => step.step.startsWith("4 move"))?.pass,
  ).toBe(true);
  expect(first.accounting.map((state) => state.writes)).toEqual([0, 2]);
  expect(
    first.report().steps.some((step) => step.observed?.startsWith("setup-")),
  ).toBe(false);
  const previous = first.report();
  first.clearOutput();
  first.advance(50_000);
  await main(first.deps);
  expect(first.report()).toEqual(previous);
  expect(first.report().requests).toBe(4);
  expect(first.accounting.map((state) => state.writes)).toEqual([0, 2, 0, 2]);
  expect(first.report().ms).toBe(20);
  first.clearOutput();
  first.deps.readText = () => {
    throw failure();
  };
  await main(first.deps);
  expect(first.report().requests).toBe(0);
  expect(first.accounting.at(-1)?.writes).toBe(0);
  expect(first.report().byRoute).toEqual({});
  expect(first.report().steps).toHaveLength(1);
}

async function assertUncodedExecutionFailure() {
  const execution = fixture();
  let ticks = 0;
  execution.deps.now = () => {
    if (++ticks === 5) throw failure();
    return ticks;
  };
  await main(execution.deps);
  expect(execution.report().steps).toEqual([
    expect.objectContaining({ step: "write acceptance run", pass: false }),
  ]);
  expect(execution.report().steps[0]?.observed).toBeUndefined();
  expect(execution.output()).not.toContain(CANARY);
}

it("TestBR276_v2_setup_failures_have_closed_secret_free_reasons", async () => {
  const stderr = vi
    .spyOn(process.stderr, "write")
    .mockImplementation(() => true);
  await assertStageFailures();
  await assertSessionFailures();
  await assertInvalidFolder();
  await assertRunIsolation();
  await assertUncodedExecutionFailure();
  expect(stderr).not.toHaveBeenCalled();
});
