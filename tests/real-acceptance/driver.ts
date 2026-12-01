// External composition only: no production endpoint/credential override exists.
import { readFileSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { admission } from "../../scripts/real-acceptance/admission.ts";
import { loadSetup, inspect } from "../../scripts/real-acceptance/entry.ts";
import { runQualification } from "../../scripts/real-acceptance/runtime.ts";
import {
  publish,
  validateSummary,
} from "../../scripts/real-acceptance/evidence.ts";
import { wireComposition } from "./wire.ts";
import { composition, runtimeDeps, githubDouble } from "./support.ts";
const dir = process.env.REHEARSAL_DIR!;
const scenario = process.env.REHEARSAL_SCENARIO;
const components = composition({
  canary: "private-canary",
  ...(scenario === "failure" ? { unauthorized: true } : {}),
  ...(scenario === "uncertain" ? { fault: "lost-create" as const } : {}),
  ...(scenario === "cleanup" ? { fault: "cleanup" as const } : {}),
  ...(scenario === "restart" ? { fault: "residual" as const } : {}),
});
const dependencies = runtimeDeps(components);
dependencies.inspect = () =>
  inspect((args) => {
    if (args.includes("ls-remote"))
      return `${dependencies.context.sha} refs/heads/main`;
    if (args.includes("rev-parse")) return dependencies.context.sha;
    if (args.includes("status"))
      return scenario === "refusal" ? " M changed" : "";
    throw new Error("unexpected inspection command");
  });
if (scenario === "cancel")
  dependencies.load = () => {
    throw new Error("cancel");
  };
const mode = process.argv.at(-1);
if (mode === "admit") {
  try {
    await admission(
      await dependencies.inspect(),
      dependencies.api,
      () => undefined,
    );
  } catch {
    writeFileSync(
      join(dir, "summary.json"),
      JSON.stringify(await runQualification(dependencies)),
    );
    process.exitCode = 1;
  }
} else if (mode === "run") {
  if (scenario !== "cancel")
    dependencies.load = () => loadSetup(process.env.RA_SECRET_DIR!);
  dependencies.remove = () => {
    rmSync(join(dir, "journal"), { force: true });
  };
  const wire = await wireComposition(components);
  dependencies.provider = wire.provider;
  const result = await runQualification(dependencies);
  await wire.close();
  writeFileSync(
    join(dir, "summary.json"),
    JSON.stringify(validateSummary(result)),
  );
  writeFileSync(
    join(process.env.RA_EVIDENCE_DIR!, "summary.json"),
    JSON.stringify(result),
  );
  process.exitCode = result.success ? 0 : 1;
} else if (mode === "publish") {
  const result = validateSummary(
    JSON.parse(readFileSync(join(dir, "summary.json"), "utf8")) as unknown,
  );
  const publisher = githubDouble(result);
  await publish(result, publisher);
  writeFileSync(join(dir, "published"), publisher.rendered.join("\n"));
}
