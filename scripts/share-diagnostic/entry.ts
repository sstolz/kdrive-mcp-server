import {
  appendFileSync,
  closeSync,
  fsyncSync,
  openSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import { pathToFileURL } from "node:url";
import { loadSetup } from "../real-acceptance/entry.ts";
import { diagnosticClient } from "./provider.ts";
import { renderSummary, runDiagnostic } from "./diagnostic.ts";
import { newViews } from "./poll.ts";
import { validateMetadata } from "./protocol.ts";
function persist(text: string, output: string) {
  writeFileSync(output + ".next", text, { mode: 0o600 });
  renameSync(output + ".next", output);
}
export function publishSummary(
  text: string,
  output: string,
  stepSummary?: string,
) {
  persist(text, output);
  process.stdout.write(text);
  if (stepSummary) appendFileSync(stepSummary, "```json\n" + text + "```\n");
}
export async function main() {
  let text: string | undefined;
  const output = "/run/real-evidence/summary.json";
  try {
    const metadata = {
      runId: process.env.GITHUB_RUN_ID ?? "",
      attempt: process.env.GITHUB_RUN_ATTEMPT ?? "",
      sha: process.env.GITHUB_SHA ?? "",
    };
    validateMetadata(metadata);
    // Leave a conservative recovery signal if the process is killed mid-operation.
    const interrupted = {
      schemaVersion: 1,
      ...metadata,
      date: new Date().toISOString(),
      preconditions: "not-run",
      stepStatusClasses: {},
      shareResult: "not-run",
      access: { present: "unknown", status: "other", statusClasses: [] },
      views: newViews(),
      rateLimitCount: 0,
      appearancePolls: 0,
      revocationPolls: 0,
      cleanup: { result: "unresolved", failingSteps: ["interrupted"] },
    };
    text = JSON.stringify(interrupted, null, 2) + "\n";
    persist(text, output);
    const setup = loadSetup("/run/real-acceptance");
    if (
      !setup.token ||
      !setup.bToken ||
      !/^[\x21-\x7e]{1,8192}$/u.test(setup.bToken)
    )
      throw new Error("two tokens required");
    const client = await diagnosticClient({ A: setup.token, B: setup.bToken });
    const journal = (event: unknown) => {
      const fd = openSync("/run/real-state/diagnostic-journal", "a", 0o600);
      try {
        appendFileSync(fd, JSON.stringify(event) + "\n");
        fsyncSync(fd);
      } finally {
        closeSync(fd);
      }
    };
    const result = await runDiagnostic(client, metadata, undefined, journal);
    text = renderSummary(result);
    if (
      result.cleanup.result !== "clean" ||
      result.preconditions !== "met" ||
      result.stepStatusClasses.diagnostic
    )
      process.exitCode = 1;
  } catch {
    process.stderr.write("share-diagnostic: refused or incomplete\n");
    process.exitCode = 1;
  } finally {
    if (text) {
      try {
        publishSummary(text, output, process.env.GITHUB_STEP_SUMMARY);
      } catch {
        process.stderr.write("share-diagnostic: summary unavailable\n");
        process.exitCode = 1;
      }
    }
  }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
