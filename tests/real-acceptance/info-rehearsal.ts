import { registerHooks } from "node:module";
import { join } from "node:path";
import { writeFileSync } from "node:fs";
import { infoComposition, INFO_NOW } from "./info-fixture.ts";
import { jsonReply } from "./v2-double.ts";

/** A loader witness wraps, then delegates to, compiled production inspection. */
export function installInfoWitness(directory: string, killAfterInfo = false) {
  const file = JSON.stringify(join(directory, "info-adapter-witness"));
  return registerHooks({
    load(url, context, next) {
      const result = next(url, context);
      if (killAfterInfo && url.endsWith("/scripts/real-acceptance/entry.ts")) {
        const source =
          typeof result.source === "string"
            ? result.source
            : new TextDecoder().decode(result.source);
        result.source = source.replace(
          "writeSummary(file, partial);",
          `writeSummary(file, partial);
      if (partial.info.file === 'qualified' && partial.results.B === 'failed')
        process.kill(process.pid, 'SIGKILL');`,
        );
        return result;
      }
      if (!url.endsWith("/dist/kdrive/adapter.js")) return result;
      const source =
        typeof result.source === "string"
          ? result.source
          : new TextDecoder().decode(result.source);
      result.source =
        source.replace(
          "export function createKdriveAdapter(",
          "function witnessedCreateKdriveAdapter(",
        ) +
        `
import { appendFileSync as appendInfoWitness } from 'node:fs';
export function createKdriveAdapter(options) {
  if (options.token !== 'info-snapshot-placeholder') throw new Error('snapshot credential refused');
  const real = witnessedCreateKdriveAdapter(options);
  const inspect = (received) => async (ref, location) => {
    appendInfoWitness(${file}, JSON.stringify({event:'inspect', received, token:options.token})+'\\n');
    return await (received ? real.dependencies.received : real.dependencies).inspect(ref, location);
  };
  return {...real, dependencies:{...real.dependencies, inspect:inspect(false),
    received:{...real.dependencies.received, inspect:inspect(true)}}};
}
`;
      return result;
    },
  });
}

export function infoRehearsal(
  scenario: string,
  directory: string,
  mode: string | undefined,
) {
  Date.now = () => INFO_NOW * 1000;
  const c = infoComposition(scenario !== "info-unavailable");
  c.a.faults.push((call, reply) => {
    if (call.route !== "item" || !reply.raw) return;
    const item = reply.raw.data as Record<string, unknown>;
    if (scenario === "info-unsupported" && item.id === 10)
      return jsonReply({
        ...reply.raw,
        data: { ...item, last_modified_at: null },
      });
    if (
      scenario === "info-mismatch" &&
      c.a.content.get(call.params.id!) === "qualification-timestamp"
    )
      return jsonReply({ ...reply.raw, data: { ...item, size: 24 } });
  });
  c.b?.faults.push((call, reply) => {
    if (
      scenario !== "info-role" ||
      call.route !== "b-item" ||
      call.token !== c.a.setup.token ||
      !reply.raw
    )
      return;
    const item = reply.raw.data as Record<string, unknown>;
    return jsonReply({
      ...reply.raw,
      data: { ...item, path: "/Private/unattainable" },
    });
  });
  c.b?.before.push((call) => {
    if (scenario === "info-checkpoint-kill") {
      if (call.route === "b-trash-purge") return { status: 405 };
      if (mode === "run" && call.route === "b-item")
        writeFileSync(
          join(directory, "b-provider-state"),
          JSON.stringify(c.b!.snapshot()),
          { mode: 0o600 },
        );
    }
    if (scenario === "info-cleanup" && call.route === "b-trash-purge")
      return { status: 405 };
    const interrupted =
      scenario === "info-interruption" && call.route === "b-share";
    const resuming =
      scenario === "info-resume" && call.route === "b-trash-purge";
    if (mode === "run" && (interrupted || resuming)) {
      writeFileSync(
        join(directory, "b-provider-state"),
        JSON.stringify(c.b!.snapshot()),
        { mode: 0o600 },
      );
      process.kill(process.pid, "SIGKILL");
    }
  });
  return c;
}
