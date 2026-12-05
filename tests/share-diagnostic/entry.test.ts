import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { publishSummary } from "../../scripts/share-diagnostic/entry.ts";
it("publishes identical JSON to file, stdout and the workflow summary", () => {
  const root = mkdtempSync(join(tmpdir(), "diagnostic-output-"));
  const file = join(root, "summary.json"),
    step = join(root, "step-summary");
  const stdout = vi
    .spyOn(process.stdout, "write")
    .mockImplementation(() => true);
  try {
    const text = '{"cleanup":{"result":"clean"}}\n';
    publishSummary(text, file, step);
    expect(readFileSync(file, "utf8")).toBe(text);
    expect(stdout).toHaveBeenCalledWith(text);
    expect(readFileSync(step, "utf8")).toBe("```json\n" + text + "```\n");
  } finally {
    stdout.mockRestore();
  }
});
