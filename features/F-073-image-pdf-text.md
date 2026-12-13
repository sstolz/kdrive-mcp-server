---
id: F-073
title: The image smoke extracts known PDF text in the runtime image
ticket: "#238"
status: draft
version: 1
---

## Context

`scripts/image-smoke.sh` runs the container smoke test of one platform's
local images (F-013). For BR-173 it checks that the runtime image has no
native canvas package or native addon (`runtime-absent`), then that
`/app/dist/extraction-pdf.js` imports (`runtime-import`). An import proves
that `pdfjs-dist` loads without `@napi-rs/canvas`. It does not prove that the
production path extracts text from a PDF in that image (F-013 review m-D,
2026-11-05; #80, split into #238).

The packed-runtime test `TestBR122_pure_js_dependencies packed-runtime
composition works with optional/native dependencies omitted`
(`tests/read-dependencies.test.ts`) already runs such an extraction on the
host, through `runExtraction` and `acquireExtraction`. The runtime image is
not covered: its Node version, architecture (amd64 and arm64), read-only
file system and missing network are not those of the host.

BR-173 v2 states the import check as a rule, so replacing it needs a new
version. The users affected are maintainers and the CI `image` job, which
runs `make image-smoke` on both platforms. This is the light full path, as
directed for #238 (path set at start). It is not security-sensitive: the
probe runs in the same hardened container as the other checks (no network,
read-only, no capabilities), on a synthetic PDF, and no product code
changes.

Sources: [BR-173 v2](../business-rules/BR-173.md),
[F-013](F-013-http-image.md), [F-034](F-034-pdf-extraction-profile.md),
`scripts/image-smoke.sh`, `tests/image-smoke-script.test.ts`,
`tests/read-dependencies.test.ts`, `src/extraction.ts`,
`src/extraction-admission.ts`.

## Scope

1. In `scripts/image-smoke.sh`, the `runtime-import` check is replaced by a
   `runtime-pdf` check, at the same place in the order:
   - a fixed probe, held in the script as a quoted heredoc
     (`probe_pdf`, like the other probes), runs in the runtime image as
     `node --input-type=module -e "$probe_pdf"` with the BR-180 flags;
   - the probe imports `/app/dist/extraction.js` and
     `/app/dist/extraction-admission.js`, replaces `globalThis.fetch` with
     a function that throws, and decodes a fixed base64 PDF held in the
     probe;
   - it acquires a permit with `acquireExtraction`, calls `runExtraction`
     with `args: { format: "pdf" }`, synthetic metadata
     (`drive_id` 7, `file_id` 3, `etag` `"v1"`, `size_bytes` the PDF
     length), a 16,777,216-byte budget, 200,000 maximum output characters,
     a 5,000 ms timeout and a deadline 5,000 ms ahead, and releases the
     permit;
   - it prints one line, `JSON.stringify` of `{ kind, text, pages,
     total_pages }` from the result;
   - the check passes only when the container exits 0 and its stdout is
     exactly the expected line (below); otherwise the script fails with
     `runtime-pdf`.
2. The fixed PDF is the output of the test helper
   `classicPdf(["kDrive image smoke PDF text"], true)`: one page, one
   FlateDecode content stream, standard Helvetica with WinAnsiEncoding.
   Its text is ASCII only, so the comparison does not depend on the
   locale. The expected line is
   `{"kind":"pdf","text":"kDrive image smoke PDF text","pages":[1],"total_pages":1}`.
3. Version BR-173 to v3 as specified below.
4. In `tests/image-smoke-script.test.ts`:
   - the stub `docker` classifies the new container as `runtime-pdf` and,
     for `logs`, prints the expected line, or `other` when the chosen
     check is `runtime-pdf`; `wait` returns 1 for `runtime-pdf` when that
     check is chosen;
   - the check list of the failure test replaces `runtime-import` with
     `runtime-pdf`;
   - add the AC-01, AC-03 and AC-04 tests.
5. Records, as pending acceptance for #238, following the F-069 precedent
   (`ce56138`). BR-173 gets the frontmatter `version: 3`,
   `status: pending acceptance` and `source: F-013 v1 / F-034 v2 / F-073 v1`,
   a v3 paragraph, one example per AC, and Verification and History lines.
   The other records are `business-rules/README.md` (count line, F-073
   section, F-072 next free IDs in the past tense); `docs/spec-index.md`
   (F-073 row and section, F-072 line in the past tense); an Unreleased
   `CHANGELOG.md` line under Changed. `capability-map.md` does not change.

### Out of scope

- The Dockerfile, the runtime image contents and every other smoke check.
- Image extraction (`format: "image"`) in the runtime image.
- Non-ASCII PDF text in the image; the WinAnsi and CMap paths keep their
  unit tests.

## Business rules

- **BR-173 v3** — v2 holds, except its last sentence. In the runtime image,
  under the BR-180 flags, the fixed `probe_pdf` extracts the fixed one-page
  PDF through `acquireExtraction` and `runExtraction`, with `fetch`
  replaced by a throwing function. The container exits 0 and prints exactly
  `{"kind":"pdf","text":"kDrive image smoke PDF text","pages":[1],"total_pages":1}`.
  The import-only check is removed. Verified by: AC-01 to AC-05.

## Acceptance criteria

- **AC-01** (BR-173 v3) — Given the stub `docker`, When the script passes,
  Then exactly one `create` call runs `node --input-type=module -e` with
  the script's `probe_pdf` text on the runtime image, after the BR-180
  flags; no call imports `extraction-pdf.js` alone; and stdout is exactly
  `image-smoke linux/amd64: all checks passed` and a newline. Verified by:
  `TestBR173_v3_the_runtime_pdf_check_runs_the_probe`.
- **AC-02** (BR-173 v3) — Given the stub `docker` whose `runtime-pdf`
  container prints `other` and exits 1, When the script runs, Then it exits
  non-zero, names the check `runtime-pdf` once on stderr and removes only
  its containers. Verified by: the `runtime-pdf` row of
  `BR-181 BR-182 fails on check %s, names it once on stderr and removes only its containers`.
- **AC-03** (BR-173 v3, handoff) — Given the built `dist/` of the dev
  service, When the test runs the script's `probe_pdf` with Node, with
  `/app/dist/` replaced by the absolute path of `dist/`, Then stdout is
  exactly the expected line and a newline. Verified by:
  `TestBR173_v3_the_probe_extracts_the_known_text`.
- **AC-04** (BR-173 v3) — Given the base64 PDF held in `probe_pdf`, When
  the test decodes it, Then it starts with `%PDF-1.4`, holds one
  `/FlateDecode` stream, and the inflated stream is exactly
  `BT /F1 12 Tf 1 0 0 1 72 720 Tm (kDrive image smoke PDF text) Tj ET`.
  Verified by: `TestBR173_v3_the_probe_pdf_is_the_known_document`.
- **AC-05** (BR-173 v3, real image) — Given the CI `image` job on the
  feature PR and on main, When `make image-smoke` runs for `linux/amd64`
  and `linux/arm64`, Then both pass. Verified by: the CI `image` job
  results, recorded in the acceptance comment.

## Handoffs

The probe's PDF is produced by the test helper once, and its base64 is held
in the script. The consumer is the production extraction path:
`runExtraction` starts the extraction worker, which runs `preflightPdf`
(F-034 profile) and PDF.js. Joint invariant: the bytes are a PDF that the
F-034 profile admits and whose one page holds the ASCII text, so the worker
returns that text. When it cannot hold, `runExtraction` rejects, the probe
exits non-zero, and the script fails with `runtime-pdf`. AC-03 sends the
real probe through the real `dist/` on the host; AC-05 sends it through the
real runtime image. AC-04 pins the bytes, so a change to the helper cannot
change the probe silently.

Feasibility (measured 2026-12-13, dev service, built `dist/`): this probe
on `classicPdf(["kDrive image smoke PDF text"], true)` printed exactly the
expected line; the base64 PDF is 892 characters.

## Decisions

- Run the production path (`runExtraction`, worker included), as the
  packed-runtime test does. Rejected: calling `extractPdf` directly,
  because it skips the worker file resolution that the image must also
  provide.
- Hold the PDF as a fixed base64 literal. Rejected: generating it in the
  container, because the runtime image has no test helpers and the probe
  would need its own PDF writer.
- ASCII text only. Rejected: the packed-runtime test's `€é` text, because
  the shell comparison of non-ASCII `docker logs` output would depend on
  encodings the check does not need to test.
- Rename the check to `runtime-pdf`. Rejected: keeping `runtime-import`,
  because the check no longer only imports.

## Open questions

## Stress-test
