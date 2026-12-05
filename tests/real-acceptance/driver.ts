// External Docker/Compose adapter. All entry modes execute production main().
import {
  appendFileSync,
  existsSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { spawn } from "node:child_process";
import { setTimeout } from "node:timers/promises";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import type { main } from "../../scripts/real-acceptance/entry.ts";
import { bComposition } from "./b-double.ts";
import { wireComposition } from "./wire.ts";
import { v2Composition, recordedInit } from "./v2-double.ts";
import { githubDouble, policy } from "./support.ts";
import { infoRehearsal, installInfoWitness } from "./info-rehearsal.ts";

function installBScenario(
  b: ReturnType<typeof bComposition>,
  mode: string | undefined,
) {
  if (scenario === "b-m10")
    b.before.push((call) =>
      call.route === "shared-with-me" && b.folder()
        ? { status: 200, data: [], has_more: false }
        : undefined,
    );
  if (scenario === "b-stale")
    b.before.push((call) =>
      call.route === "shared-with-me" && b.folder()
        ? {
            status: 200,
            data: [{ id: b.folder(), drive_id: 202, type: "dir" }],
            has_more: false,
          }
        : undefined,
    );
  if (scenario === "b-m9") {
    b.before.push((call) =>
      call.route === "b-access" &&
      b.writes.some((x) => x.route === "b-access-delete")
        ? { status: 403 }
        : undefined,
    );
    b.faults.push((call) => {
      if (call.route === "b-trash-read" && call.params.id === undefined)
        throw new Error("private-control-canary");
      return undefined;
    });
  }
  if (scenario === "b-delay") {
    let reads = 0;
    b.before.push((call) => {
      if (call.route !== "b-item" || call.token !== b.setup.token) return;
      if (
        !b.writes.some((x) => x.route === "b-access-delete") ||
        b.writes.some((x) => x.route === "b-trash")
      )
        return;
      if (reads++ < 2)
        return {
          status: 200,
          data: { id: b.folder(), drive_id: 202, type: "dir" },
        };
    });
  }
  if (scenario === "b-loss" && mode === "run")
    b.faults.push((call) => {
      if (call.route !== "b-trash-purge") return;
      writeFileSync(
        join(directory, "b-provider-state"),
        JSON.stringify(b.snapshot()),
        { mode: 0o600 },
      );
      process.kill(process.pid, "SIGKILL");
    });
}
const directory = process.env.REHEARSAL_DIR!;
const scenario = process.env.REHEARSAL_SCENARIO;
const argumentsList = process.argv.slice(2);
const running = join(directory, "qualification-running");
if (Object.keys(process.env).some((key) => key.startsWith("ACCEPTANCE_"))) {
  throw new Error("Docker CLI received account setup");
}
appendFileSync(
  join(directory, "docker-invocations"),
  `${JSON.stringify(argumentsList)}\n`,
);
const entryIndex = argumentsList.indexOf("scripts/real-acceptance/entry.ts");
function stopContainer() {
  if (!existsSync(running)) return;
  const processId = Number(readFileSync(running, "utf8"));
  try {
    process.kill(processId, "SIGKILL");
  } catch (error) {
    if (
      !(error instanceof Error) ||
      !("code" in error) ||
      error.code !== "ESRCH"
    ) {
      throw error;
    }
  }
  rmSync(running, { force: true });
}
async function interruptClient() {
  const container = spawn(
    process.execPath,
    [process.argv[1]!, ...argumentsList],
    {
      detached: true,
      stdio: "ignore",
      env: { ...process.env, REHEARSAL_CONTAINER: "1" },
    },
  );
  container.unref();
  for (let attempt = 0; attempt < 1000; attempt++) {
    if (existsSync(join(directory, "container-ready"))) {
      process.kill(process.pid, scenario === "cancel" ? "SIGTERM" : "SIGKILL");
      return;
    }
    await setTimeout(5);
  }
  stopContainer();
  throw new Error("container did not reach checkpoint");
}
// Compose kill may omit one-off run containers; rm --stop must terminate them.
if (argumentsList.includes("rm")) {
  stopContainer();
} else if (argumentsList.includes("kill")) {
  process.exitCode = 1;
} else if (
  argumentsList.at(-1) === "run" &&
  (scenario === "cancel" || scenario === "timeout") &&
  process.env.REHEARSAL_CONTAINER !== "1"
) {
  await interruptClient();
} else if (entryIndex !== -1) {
  // Use the copied entry's module instance, so its real Operator sees virtual time.
  const entryPath = resolve(argumentsList[entryIndex]!);
  const { clock } = (await import(
    new URL("./operator.ts", pathToFileURL(entryPath)).href
  )) as typeof import("../../scripts/real-acceptance/operator.ts");
  let virtualTime = 0;
  clock.now = () => virtualTime;
  clock.sleep = (milliseconds) => {
    virtualTime += milliseconds;
    return Promise.resolve();
  };
  const infoScenario = scenario?.startsWith("info-")
    ? infoRehearsal(scenario, directory, argumentsList[entryIndex + 1])
    : undefined;
  if (infoScenario)
    installInfoWitness(directory, scenario === "info-checkpoint-kill");
  const components =
    infoScenario?.a ??
    v2Composition({
      bootstrap: scenario === "success",
      purge: 405,
      ...(scenario === "unsupported" ? { setter: 405 } : {}),
    });
  if (scenario === "observed-init") components.init.data = recordedInit().data;
  if (scenario === "restart")
    components.items.set(99, {
      ...components.items.get(11)!,
      id: 99,
      name: "old-live-probe",
    });
  components.before.push((call) => {
    if (scenario === "failure") return { status: 401 };
    if (
      scenario === "unsupported" &&
      ["versions", "share"].includes(call.route)
    )
      return { status: 405 };
    if (scenario === "cleanup" && call.route === "trash")
      throw new Error("private-cleanup-canary");
    return undefined;
  });
  components.faults.push((call) => {
    if (scenario === "uncertain" && call.route === "create")
      throw new Error("private-create-canary");
    return undefined;
  });
  const mode = argumentsList[entryIndex + 1];
  const b =
    infoScenario?.b ??
    (scenario?.startsWith("b-")
      ? bComposition({
          ...(scenario === "b-pending"
            ? { invitation: "pending" as const }
            : {}),
        })
      : undefined);
  if (scenario === "b-failed")
    b?.before.push((call) =>
      call.route === "b-trash-purge" ? { status: 405 } : undefined,
    );
  if (scenario === "b-not-run" && b)
    b.a.init.data = { drives: [{ id: 101, role: "admin" }], user: { id: 99 } };
  if (b) installBScenario(b, mode);
  const bStore = join(directory, "b-provider-state");
  if (b && mode === "finalize" && existsSync(bStore))
    b.restore(
      JSON.parse(readFileSync(bStore, "utf8")) as ReturnType<typeof b.snapshot>,
    );
  const wire = await wireComposition(
    b
      ? {
          provider: b.provider,
          setup: b.a.setup,
          items: b.a.items,
          folder: b.folder,
        }
      : components,
  );
  const provenance = { run: "123", attempt: 1, sha: "a".repeat(40) };
  const publisher = githubDouble({
    ...provenance,
    success:
      scenario === "success" ||
      scenario === "unsupported" ||
      (scenario?.startsWith("info-") === true &&
        ![
          "info-cleanup",
          "info-interruption",
          "info-resume",
          "info-checkpoint-kill",
        ].includes(scenario)) ||
      ["b-qualified", "b-m10", "b-stale", "b-delay"].includes(scenario ?? "") ||
      scenario === "b-absent",
  });
  const request = components.provider.request.bind(components.provider);
  components.provider.request = (...parameters) => {
    if (
      parameters[0] === "create" &&
      (scenario === "cancel" || scenario === "timeout")
    ) {
      writeFileSync(join(directory, "container-ready"), "checkpoint reached");
      return new Promise<never>(() => undefined);
    }
    return request(...parameters);
  };
  if (mode === "run") writeFileSync(running, String(process.pid));
  const entry = (await import(pathToFileURL(entryPath).href)) as {
    main: typeof main;
  };
  process.argv = [process.execPath, entryPath, mode ?? ""];
  try {
    await entry.main({
      api: (route, method, body) =>
        route.includes("/environments/")
          ? Promise.resolve(policy(route))
          : publisher.api(route, method, body),
      runGit: (gitArguments) => {
        if (gitArguments.includes("ls-remote")) {
          return `${provenance.sha} refs/heads/main`;
        }
        if (gitArguments.includes("rev-parse")) return provenance.sha;
        if (gitArguments.includes("status")) {
          return scenario === "refusal" ? " M changed" : "";
        }
        throw new Error("unexpected inspection command");
      },
      network: wire.network,
      paths: {
        artifacts: join(directory, "checkout", "artifacts"),
        private:
          process.env.RA_SECRET_DIR ?? join(directory, "not-provisioned"),
        evidence:
          process.env.RA_EVIDENCE_DIR ?? join(directory, "not-provisioned"),
        state: directory,
        recovery:
          process.env.RA_STATE_DIR ?? join(directory, "not-provisioned"),
      },
    });
    if (mode === "publish") {
      writeFileSync(
        join(directory, "published"),
        publisher.comments.join("\n"),
      );
    }
    if (mode === "run") rmSync(running, { force: true });
  } finally {
    if (b && (mode === "run" || mode === "finalize"))
      writeFileSync(bStore, JSON.stringify(b.snapshot()), { mode: 0o600 });
    await wire.close();
  }
}
