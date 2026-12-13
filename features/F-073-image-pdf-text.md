---
id: F-073
title: The image smoke extracts known PDF text in the runtime image
ticket: "#238"
status: done
version: 1
---

This version was accepted on main `b543511` on 2026-12-13
([#238 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/238#issuecomment-7670971224)).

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
     (`probe_pdf`) of a single line with no newline, like the other probes, runs in the runtime image as
     `node --input-type=module -e "$probe_pdf"` with the BR-180 flags;
   - the probe imports `/app/dist/extraction.js` and
     `/app/dist/extraction-admission.js`, replaces `globalThis.fetch` with
     a function that throws, and decodes a fixed base64 PDF held in the
     probe;
   - it acquires a permit with `acquireExtraction`, calls `runExtraction`
     with `args: { format: "pdf" }`, synthetic metadata
     (`drive_id` 7, `file_id` 3, `etag` `"v1"`, `size_bytes` the PDF
     length), a 16,777,216-byte budget, 200,000 maximum output characters,
     a 30,000 ms timeout and a deadline 30,000 ms ahead, and releases the
     permit;
   - it prints one line, `JSON.stringify` of `{ kind, text, pages,
     total_pages }` from the result;
   - the script reads the container's `docker logs` stdout with stderr
     discarded, as `runtime-version` does. The check passes only when the
     container exits 0 and that stdout is exactly the expected line
     (below); otherwise the script fails with `runtime-pdf`.
2. The fixed PDF is the output of the test helper
   `classicPdf(["kDrive image smoke PDF text"], true)`: one page, one
   FlateDecode content stream, standard Helvetica with WinAnsiEncoding.
   Its text is ASCII only, so the comparison does not depend on the
   locale. The expected line is
   `{"kind":"pdf","text":"kDrive image smoke PDF text","pages":[1],"total_pages":1}`.
3. Version BR-173 to v3 as specified below.
4. In `tests/image-smoke-script.test.ts`:
   - the stub `docker` classifies the new container as `runtime-pdf`. For
     `logs` it prints the expected line on stdout and a noise line on
     stderr, or `other` on stdout when the chosen failure is
     `runtime-pdf`; for `wait` it returns 0, or 1 when the
     chosen failure is `runtime-pdf-exit`;
   - the check list of the failure test replaces `runtime-import` with
     `runtime-pdf`;
   - a test helper extracts `probe_pdf` from exactly one quoted heredoc
     (`probe_pdf=$(cat << 'EOF'` … `EOF`) of the script, and fails when
     there is not exactly one;
   - add the AC-01, AC-02b, AC-03 and AC-04 tests.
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

- **BR-173 v3** — v2 holds, except the v1 sentence `In the runtime image,
  node --input-type=module -e "await import('/app/dist/extraction-pdf.js')"
  exits 0.`, which v3 replaces. In the runtime image,
  under the BR-180 flags, the fixed `probe_pdf` extracts the fixed one-page
  PDF through `acquireExtraction` and `runExtraction`, with `fetch`
  replaced by a throwing function. The container exits 0 and prints exactly
  `{"kind":"pdf","text":"kDrive image smoke PDF text","pages":[1],"total_pages":1}`.
  The import-only check is removed. Verified by: AC-01 to AC-05, AC-02b.

## Acceptance criteria

- **AC-01** (BR-173 v3) — Given the stub `docker`, When the script passes,
  Then exactly one `create` call has the arguments
  `<BR-180 flags> --entrypoint node <runtime image> --input-type=module -e <probe_pdf>`,
  in that order. No `create` call's arguments contain `extraction-pdf`.
  The run passes although the stub's `runtime-pdf` `logs` call also prints
  a line on stderr, and stdout is exactly
  `image-smoke linux/amd64: all checks passed` and a newline. Verified by:
  `TestBR173_v3_the_runtime_pdf_check_runs_the_probe`.
- **AC-02** (BR-173 v3) — Given the stub `docker` whose `runtime-pdf`
  container exits 0 but prints `other`, When the script runs, Then it
  exits non-zero, names the check `runtime-pdf` once on stderr and removes
  only its containers. Verified by: the `runtime-pdf` row of
  `BR-181 BR-182 fails on check %s, names it once on stderr and removes only its containers`.
- **AC-02b** (BR-173 v3) — Given the stub `docker` whose `runtime-pdf`
  container prints the expected line but exits 1 (`runtime-pdf-exit`),
  When the script runs, Then it exits non-zero and names the check
  `runtime-pdf` once on stderr. Verified by:
  `TestBR173_v3_a_failed_probe_exit_fails_runtime_pdf`.
- **AC-03** (BR-173 v3, handoff) — Given the built `dist/` of the dev
  service, When the test runs the script's `probe_pdf` with Node, with
  `/app/dist/` replaced by the absolute path of `dist/`, Then stdout is
  exactly the expected line and a newline. The probe text imports
  `/app/dist/extraction.js` and `/app/dist/extraction-admission.js`, calls
  `acquireExtraction` and `runExtraction`, assigns `globalThis.fetch` a
  function that throws, and does not contain `extraction-pdf`. Verified
  by: `TestBR173_v3_the_probe_extracts_the_known_text`.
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

The 30,000 ms timeout and deadline are not measured on arm64, which CI runs under
emulation (`make image-binfmt`); they are chosen below the 60 s startup wait
that the script already allows the emulated smoke container. AC-05
measures whether it holds on both platforms.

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

Spec review round 1 (`238-spec-review-1-opus`, changes):

- major — "except its last sentence" named the v2 paragraph. Retained: the
  BR quotes the v1 sentence that v3 replaces.
- major — 5,000 ms not measured on emulated arm64. Retained: 30,000 ms,
  justified against the existing 60 s wait; AC-05 measures it.
- major — AC-02 failed exit and stdout at once. Retained: AC-02 (exit 0,
  wrong stdout) and AC-02b (right stdout, exit 1).
- minor — AC-03 checked only the output. Retained: it asserts the imports,
  the two calls, the `fetch` replacement and no `extraction-pdf`.
- minor — ambiguous "imports `extraction-pdf.js` alone". Retained: "no
  `create` call's arguments contain `extraction-pdf`".
- minor — unstated log read and heredoc extraction. Retained: Scope 1 and
  Scope 4 state both.

Spec review round 2 (`238-spec-review-2-opus`, approve, four minors):

- a multi-line probe would break the call-log match. Retained: `probe_pdf`
  is one line.
- "stderr discarded" was unpinned. Retained: the stub's `logs` also prints
  on stderr, and AC-01 requires the run to pass.
- AC-01's argument list was loose. Retained: the exact order is stated.
- "limit" named two values. Retained: "timeout and deadline".
