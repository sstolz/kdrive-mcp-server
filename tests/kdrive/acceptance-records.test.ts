// F-061 AC-08: current citations agree with the committed sources.
import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

it("TestBR211_v3_TestBR201_v3_TestBR203_v3_current_references_match_sources", () => {
  const read = (file: string) => readFileSync(file, "utf8");
  const recorder = read("scripts/kdrive-record.ts");
  expect(recorder.match(/BR-211 v\d+/gu)).not.toHaveLength(0);
  for (const reference of recorder.match(/BR-211 v\d+/gu) ?? [])
    expect(reference).toBe("BR-211 v3");
  expect(recorder).not.toMatch(/16 pages|at most 16 per folder/u);
  expect(recorder).toContain("at most 32 per folder");
  const feature = read("features/F-014-production-kdrive-adapter.md");
  const ac = (id: string, next: string) =>
    feature.slice(
      feature.indexOf(`- **${id} (`),
      feature.indexOf(`- **${next} (`),
    );
  expect(ac("AC-11", "AC-12")).toContain("TestBR201v3_*");
  expect(ac("AC-21", "AC-22")).toContain("TestBR211v3_*");
  const replay =
    "TestBR203v3_a_recorded_received_descendant_anchors_on_its_share_root";
  expect(ac("AC-13", "AC-14")).toContain("20261109095250");
  expect(ac("AC-13", "AC-14")).toContain(replay);
  const recordings = read("tests/kdrive/recordings.test.ts");
  expect(recordings).toContain(replay);
  expect(recordings).toContain("recorded-20261109095250.json");
  expect(read("tests/kdrive/adapter-pages.test.ts")).toContain("TestBR201v3_");
  expect(recordings).toContain("TestBR211v3_");
  const shapes = feature.slice(
    feature.indexOf("### Normalized shapes"),
    feature.indexOf("###", feature.indexOf("### Normalized shapes") + 4),
  );
  for (const content of [shapes, read("business-rules/BR-203.md")]) {
    expect(content).toContain("20261109073932");
    expect(content).toContain("20261109095250");
    expect(content).toContain("does not establish");
  }
  expect(feature).toContain("2026-12-06 — F-061 editorial");
  expect(feature).toMatch(/status: done/u);
  expect(feature).toMatch(/version: 7/u);
  const rule = read("business-rules/BR-203.md");
  expect(rule).toContain("status: active");
  expect(rule).toContain("version: 3");
  expect(rule).toContain("2026-12-06 — F-061 — editorial");
  for (const historical of [
    "recording (run `20261109073932`) shows",
    "Source: owner recording run `20261109073932`",
    "The recording of run `20261109073932` (pages of 100) must be replaced",
  ])
    expect(feature).toContain(historical);
});
