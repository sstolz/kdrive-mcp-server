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
const c = composition({
  canary: "private-canary",
  ...(scenario === "failure" ? { unauthorized: true } : {}),
  ...(scenario === "uncertain" ? { fault: "lost-create" as const } : {}),
  ...(scenario === "cleanup" ? { fault: "cleanup" as const } : {}),
  ...(scenario === "restart" ? { fault: "residual" as const } : {}),
});
const d = runtimeDeps(c);
d.inspect = async () => inspect();
if (scenario === "cancel")
  d.load = async () => {
    throw new Error("cancel");
  };
const mode = process.argv.at(-1);
if (mode === "admit") {
  try {
    await admission(await d.inspect(), d.api, () => undefined);
  } catch {
    writeFileSync(
      join(dir, "summary.json"),
      JSON.stringify(await runQualification(d)),
    );
    process.exitCode = 1;
  }
} else if (mode === "run") {
  if (scenario !== "cancel")
    d.load = async () => loadSetup(process.env.RA_SECRET_DIR!);
  d.remove = async () => {
    rmSync(join(dir, "journal"), { force: true });
  };
  const wire = await wireComposition(c);
  d.provider = wire.provider;
  const result = await runQualification(d);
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
  const p = githubDouble(result);
  await publish(result, p);
  writeFileSync(join(dir, "published"), p.rendered.join("\n"));
}
