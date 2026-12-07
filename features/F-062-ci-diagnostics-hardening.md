---
id: F-062
title: CI diagnostics hardening
ticket: "#79"
status: draft
version: 1
---

## Context

Maintainers depend on reliable release rehearsals, useful runner diagnostics
and public CI logs that do not republish rejected content. Ticket #79 is
security-sensitive: PR text can reach public job setup logs, and the checkout
action pin is a supply-chain boundary. The Git-metadata finalizer also protects
the secret-bearing jobs from checkout cleanup executing modified metadata.
The repository uses hosted CI; runner installation remains optional.

The following are source observations, supplemented by the recorded M-02
measurement in D-62-02:

1. The ticket records three intermittent unhandled socket `write EPIPE`
   occurrences on 2026-11-13 and 2026-11-16, after the BR-370 image-build refusal
   for version `v0.6.0-beta.1`, `dry_run=false`. In
   `tests/helpers/release.ts:run`, `child.stdin.end(options.input ?? "")`
   already has a permanent stdin error listener that ignores EPIPE and rejects
   other errors. Adding that listener again would not address the remaining
   gap. In `double`, the request-end callback calls `response.writeHead` and
   `response.end` without owning response or accepted-socket error events.
   A peer closing while that response write is pending is an unguarded write
   path used by `tests/release.test.ts`. Static inspection does not prove that
   it caused the historical failures. M-01 probes the original runtime's
   write/close behaviour; deterministic race coverage follows after freeze.
   The [Node observations](../docs/observations/node-process.md) and
   `learnings.md` (2026-11-26) show why a write callback or a destroyed flag
   alone is insufficient on the measured Node runtime; they do not establish
   identical behaviour for every socket or Node version.
2. The current pin
   `actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683` occurs in five
   workflows: `ci.yml` (11 uses), `release.yml` (5), `runner-acceptance.yml`
   (3), `real-acceptance.yml` (2), and `share-diagnostic.yml` (1).
   M-02 verified checkout v7.0.1 and its Node.js 24 runtime and runner
   compatibility (D-62-02). `tests/helpers/ci-policy.ts`
   and `tests/runner-ops.test.ts` pin the old literal. Release policy instead
   admits full 40-hex pins through `tests/helpers/release-policy.ts`.
3. F-023 v1 sends PR text through `PRIVACY_PR_TITLE` and `PRIVACY_PR_BODY`
   in step environment. The scanner already emits location-only hits, but
   that does not protect the earlier job setup log. The Make recipe passes
   these values into the dev container; merely reading a host event path in
   the scanner would leave that path unavailable inside the container.
4. F-011 v3's final `always()` step attempts two quarantine renames, ignores
   both failures with `|| true`, and prints that metadata was moved even if
   `.git` remains accessible. A non-writable checkout root is not covered.
5. `ops/runner/install.sh:check_mode` calls `lima_ok` outside the
   `user_exists` branch, although `lima_ok` requires that user. The install
   fixture already supports `FAKE_LIMA_VERSION`; existing tests do not set it.

Current BR versions below were read from their front matter. This draft
defines the F-023 v2 privacy delta in F-062; it does not edit F-023's frozen
file. F-011 v3 and F-022 v2 remain the source contracts for unchanged clauses.

## Scope

- Reproduce and contain the release HTTP-double write/close error race in
  `tests/helpers/release.ts`, with deterministic coverage in
  `tests/release.test.ts`; preserve child-process failure reporting.
- Replace every `actions/checkout` use in `.github/workflows/`, including
  `ci.yml`, `release.yml`, `runner-acceptance.yml`, `real-acceptance.yml` and
  `share-diagnostic.yml`, with
  `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` (v7.0.1),
  updating their policy fixtures without weakening checks.
- Remove PR title/body step environment transport, read the event JSON through
  `GITHUB_EVENT_PATH`, and adapt the `Makefile` privacy recipe to expose that
  file read-only inside the existing dev service.
- Make the checkout root owner-writable before quarantine, and prove that
  failed quarantine cannot leave modified metadata usable by checkout cleanup.
- Correct optional-runner check-mode reporting and exercise both version
  mismatch branches using existing installation doubles.
- Implementation includes only the corresponding tests, policy expectations
  and required versioned records. This authoring task writes only this file.

### Out of scope

#184 (F-011 suppression refactor), #185 (lint/Sonar alignment), and BR-150's
CI-only PR-analysis refusal, which the owner decided on 2026-12-07 to retain.
The Sonar summary metric-mapping item moved to #186 by owner decision on
2026-12-07: it needs the configured server's metric catalogue. BR-335 remains
v2 and unchanged.
No new CI job, dependency, production server behaviour, release activation,
runner deployment, credential provisioning, real provider acceptance or log
deletion. Changes to `real-acceptance.yml` and `share-diagnostic.yml` are
limited to checkout pins and their policy expectations, including the
corresponding BR-015 diagnostic digest refresh; BR-463 remains unchanged.
No rewrite of F-023, F-011 or F-022, and no migration of other actions' pins.

## Business rules

Each version delta retains the preceding version's other provisions.

- **BR-484 v1** (new) — The release HTTP double owns response and accepted
  socket error events from before its first response write through connection
  teardown, containing peer-close EPIPE without an uncaught error while
  preserving non-EPIPE failures as failed helper completion. Verified by: AC-01.
- **BR-485 v1** (new) — Every `actions/checkout` use in `.github/workflows/`
  is `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1`
  (v7.0.1, `runs.using: node24`, minimum runner v2.327.1) and explicitly sets
  `persist-credentials: false`. The measured hosted runner and retained
  optional-runner image are both v2.338.2 and satisfy that minimum.
  Verified by: AC-02.
- **BR-015 v13** (from v12) — The CI validator's exact admitted workflow form
  incorporates only BR-485's in-scope checkout pin, BR-341 v2's privacy
  environment and BR-151 v4's finalizer delta, retaining all other v12
  restrictions, with the independent diagnostic-workflow digest refreshed
  solely for its checkout-pin substitution.
  Verified by: AC-02, AC-03, AC-06.
- **BR-341 v2** (from v1; F-023 v2 delta) — Privacy-scan step 3's environment
  is exactly the v1 set minus `PRIVACY_PR_TITLE` and `PRIVACY_PR_BODY`, with
  PR title/body expressions absent from all step definitions in that job.
  Verified by: AC-03.
- **BR-347 v2** (from v1; F-023 v2 delta) — On `PRIVACY_EVENT=pull_request`,
  PR text is scanned exclusively from the UTF-8 JSON event file selected by
  `GITHUB_EVENT_PATH`, using `pull_request.title` (string) and
  `pull_request.body` (string or null, null meaning empty), with existing
  BR-345 views and `pr-title`/`pr-body` locations; other events do not read
  the file or scan PR text. Missing/unreadable files, invalid JSON, missing or
  invalid `pull_request`, missing/non-string title, and missing or invalid body
  fail through unchanged BR-349 v1: exit 2, empty stdout and only
  `privacy-scan: internal error` on stderr. Legacy PR-text environment values
  are ignored on every event. Verified by: AC-04, AC-05.
- **BR-352 v2** (from v1; F-023 v2 delta) — The existing dependency-free
  `make privacy-scan` invocation makes the selected event file available only
  for PR scans through a read-only bind at `/tmp/privacy-event.json`, setting
  container `GITHUB_EVENT_PATH` to that fixed path, without materializing PR
  text in environment values, arguments, recipe output or a tracked copy.
  The remaining four `PRIVACY_*` variables pass by name only; no setup,
  new service or dependency is added. Non-PR invocations need no event file
  or bind. Verified by: AC-03, AC-05.
- **BR-151 v4** (from v3) — On a detected Git-metadata mismatch the final
  `always()` step executes `chmod u+w -- .` before quarantine and finishes
  nonzero with modified metadata inaccessible to the checkout post step,
  including when either quarantine destination is unavailable; a failure is
  never reported as a successful move. Both rename failures require the
  fail-closed confinement verified by AC-07 before returning control to
  checkout cleanup. No `git` invocation or metadata deletion is introduced in
  this finalizer. Verified by: AC-06, AC-07.
- **BR-233 v2** (from v1) — Check mode reports the fixed missing-pinned-Lima
  diagnostic only when `kdrive-runner` exists and its pinned Lima check fails;
  an absent user remains a failed check with the existing missing-user
  diagnostic. Verified by: AC-08, AC-09.

BR-342 v1 (secret confinement), BR-348 v1 (location-only hits), BR-349 v1
(fixed errors), BR-229 v2 (guarded optional-runner workflow), BR-357 v3
(release checkout inputs/order), BR-358 v3 (closed release policy), and
BR-370 v2 (image validation/build behaviour) are regression contracts, not
version changes here.

## Acceptance criteria

Named new tests are planned, not claims of execution. The orchestrator first
records characterization results for unchanged paths, then failing new cases,
and runs the local gate and actual-main acceptance under the repository
method. Test doubles use synthetic values only. Acceptance evidence belongs
in #79 and its PR, not per-run repository files.

- **AC-01 (BR-484 v1)** — Given the actual `double` response-write callback
  held by a test-local write barrier, When the fixture closes its peer after
  the write starts and delivers asynchronous EPIPE before and after the
  helper's close request, Then permanent response/socket listeners contain
  it, helper close settles once within 5,000 ms, and no unhandled error or
  rejection escapes. A script-local server/response factory seam may inject
  a Writable/socket double into the actual helper; the test must not replace
  the handler it is testing. Use explicit write-start, peer-close and
  error-delivery acknowledgements, never sleeps to choose race order.
  An isolated negative control without ownership must fail on that event,
  proving the fixture reaches the vulnerable path. Include a healthy response,
  non-EPIPE failure (failed helper completion), and child stdin EPIPE versus
  non-EPIPE rows preserving `run`'s existing behaviour and child exit status.
  Keep the BR-370 invalid-version rows refusing before any Docker invocation.
  Verified by: `tests/release.test.ts`,
  `TestBR484_v1_release_double_contains_write_close_race` and
  `TestBR484_v1_release_helper_preserves_other_failures`, plus the existing
  `BR-370 image build: refuses %s` rows. M-01 records reproduction evidence;
  `TestBR484_v1_real_peer_close_probe` runs the supplemental bounded loopback
  measurement with the same helper. Clean full-suite reruns alone do not
  satisfy this AC.
- **AC-02 (BR-485 v1, BR-015 v13; BR-229 v2, BR-357 v3, BR-358 v3 unchanged)** —
  Given M-02's recorded release/SHA/runtime/runner evidence, When policy tests
  inspect every `actions/checkout` use in `.github/workflows/` (currently
  22 uses across the five workflows listed in Context), Then every use has
  exactly `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1`
  and retains its previous `with`, event, permissions, environment, job and
  step contracts, including explicit `persist-credentials: false`.
  Mutation rows reject the old pin, a different full
  SHA, short SHA, release tag and branch reference. Retain existing rejection
  rows for unknown keys, credentials, permissions and checkout refs; do not
  normalize arbitrary new full pins into acceptance in the new BR-485 check.
  The release validator's existing generic pin handling remains independently
  tested. The diagnostic and real-acceptance policy expectations change only
  for the checkout pin and its corresponding diagnostic digest; all other
  validations remain. Verified by: `tests/ci-policy.test.ts`,
  `tests/release-policy.test.ts` and `tests/runner-ops.test.ts`, each adding
  `TestBR485_v1_verified_checkout_pin` for the workflows it validates,
  with a directory-wide assertion covering every checkout use; existing BR-015,
  BR-229 and BR-355–BR-358 policy suites remain passing.
- **AC-03 (BR-341 v2, BR-352 v2, BR-015 v13; BR-342 v1 unchanged)** — Given the
  actual privacy job and Make recipe, When policy tests inspect them and a
  fake Compose executable captures a PR invocation with canary title/body
  only in a synthetic event file, Then the job environment has exactly the
  four retained v1 keys, both PR expressions are absent, and the invocation
  binds that file read-only and selects `/tmp/privacy-event.json` without
  forwarding either legacy variable. Captured command, environment and recipe
  output contain no canary text, pattern value or event content. Mutation rows
  reject reintroducing either PR field through `env`, `run` or `with`.
  Verified by: `tests/ci-policy.test.ts`,
  `TestBR341_v2_PR_text_never_enters_step_configuration`, and
  `tests/privacy-scan.test.ts`,
  `TestBR352_v2_event_file_crosses_container_boundary_read_only`.
- **AC-04 (BR-347 v2; BR-348 v1, BR-349 v1 unchanged)** — Given clean tracked
  content and event JSON containing a deny canary in title line 1 and body
  line 3, When the scanner runs on a PR, Then it exits 1 and reports
  `pr-title:1` and `pr-body:3` with the existing pattern numbers and summary,
  without canary text or surrounding text on either stream. Include encoded
  and multiline matches using BR-345's unchanged views. Empty-string and null
  bodies scan as empty; clean text exits 0. Contradictory legacy environment
  values cannot replace or add to event text. Verified by:
  `tests/privacy-scan.test.ts`, `TestBR347_v2_scans_event_PR_text_only`.
- **AC-05 (BR-347 v2, BR-352 v2; BR-349 v1 unchanged)** — Given each invalid
  event-file/input case enumerated in BR-347 v2 with otherwise valid scan
  configuration, When a PR scan runs, Then it exits 2 with empty stdout and
  exactly the fixed internal-error line, even when the file/path/error has a
  canary. Given push or dispatch with that same missing/malformed file and
  planted legacy PR variables, When scanning runs, Then no event read or PR
  scan occurs and ordinary repository scanning still determines the result.
  Rehearse the Make recipe with fake Compose, translating the captured bind
  into the scanner's fixture path, to prove the host-to-container selection
  reaches the actual scanner rather than only testing two separate halves.
  Verified by: `tests/privacy-scan.test.ts`,
  `TestBR347_v2_event_failures_are_closed_and_non_PR_events_ignore_file` and
  `TestBR352_v2_Make_event_transport_rehearsal`.
- **AC-06 (BR-151 v4, BR-015 v13)** — Given a pristine metadata export, then
  a synthetic fsmonitor change and checkout-root mode `0555`, When each Sonar
  job's actual extracted final step runs as the checkout's unprivileged owner,
  Then `chmod u+w -- .` precedes rename, `.git` is absent, quarantine retains
  the modified bytes, status is nonzero, and a checkout-post surrogate cannot
  execute the planted marker command. Include writable-root, unchanged
  metadata, absent-export and occupied-first-destination rows, preserving v3
  results. Assert the fixture cannot create a root entry before chmod; a
  privileged run bypassing permissions is not evidence. Verified by:
  `tests/ci-policy.test.ts`,
  `TestBR151_v4_nonwritable_root_is_quarantined_before_checkout_post` and
  the existing BR-151 finalizer tests.
- **AC-07 (BR-151 v4)** — Given modified metadata and controlled failures of
  the first rename, fallback rename, or root chmod, When the finalizer and then
  the checkout-post surrogate run, Then no modified config/hook is read or
  executed, finalization is nonzero, and output does not claim a move unless
  it happened. In the both-renames-fail row permission confinement must make
  `.git` unusable to the post step, retaining its bytes. Assert denial and the
  absence of the synthetic execution marker, not merely finalizer status.
  Keep the no-`git` finalizer assertion. Verified by:
  `tests/ci-policy.test.ts`,
  `TestBR151_v4_failed_quarantine_cannot_reach_checkout_post`.
- **AC-08 (BR-233 v2)** — Given the installation fixture without the runner
  user, with Lima absent or present, When `--check` runs, Then it exits nonzero
  and reports the missing user without a pinned-Lima diagnostic or a
  `runuser` Lima-version probe. Given that user with missing Lima, Then the
  fixed pinned-Lima diagnostic appears. Other applicable diagnostics remain,
  and each check leaves installed files and service state unchanged. Verified
  by: `tests/runner-ops.test.ts`,
  `TestBR233_v2_missing_user_does_not_imply_missing_Lima`.
- **AC-09 (BR-233 v2; installation version check unchanged from v1)** — Given
  the existing install fixture with `FAKE_LIMA_VERSION=0.0.0`, When install
  reaches the extracted-version check using fake successful download, checksum
  and extraction, Then it refuses with the existing fixed installed-version
  message before token storage, golden creation or runner-service start.
  This row must pass the checksum stage, not repeat the SHA-256-refusal test.
  Given an otherwise fully installed fixture whose version probe is changed
  to the same mismatch, When `--check` runs, Then it reports the fixed pinned
  Lima diagnostic, exits nonzero, downloads nothing and changes neither files
  nor service state. Matching-version controls install/check successfully.
  Snapshot state markers explicitly: the existing `snapshot()` omits `state`.
  Run actual scripts through `/bin/sh` in the fixture, preserving source files
  in the Sonar snapshot regardless of executable-bit stripping. Verified by:
  `tests/runner-ops.test.ts`,
  `TestBR233_v2_Lima_version_mismatch_refuses_install_and_check`.

## Decisions

- **D-62-01 — Prove error ownership at the remaining write path.** Preserve
  `run`'s existing stdin listener and use ordered failure injection at the HTTP
  double's actual write. Reject clean reruns as causal evidence, timing sleeps
  as race control, swallowing all errors, and a production-wide EPIPE handler:
  they either miss the race or hide unrelated failures. A real-socket probe
  supplements deterministic injection but must report its actual error code.
- **D-62-02 — M-02 resolved: measured immutable checkout pin (2026-12-07).**
  #79 comments `79-measure-1-orchestrator` and `79-measure-2-orchestrator`
  verify the literal
  `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1`, tag `v7.0.1`,
  `runs.using: node24` and minimum runner v2.327.1. The hosted runner and
  `ops/runner/Dockerfile` are both v2.338.2, so no runner upgrade is needed.
  No workflow uses `pull_request_target` or `workflow_run`, and every checkout
  sets `persist-credentials: false`. The v7 fork-refusal behaviour under those
  triggers and credential storage under `$RUNNER_TEMP` therefore do not apply
  to these workflows; explicit `persist-credentials: false` remains required.
  Apply this measured pin to every checkout use in `.github/workflows/` and
  retain all other policy checks. Reject tags, branches, guessed SHAs and
  loosening to arbitrary full pins. This ticket never attaches the optional
  runner to this public repository.
- **D-62-03 — Event-file transport end to end.** Use the runner-provided file
  and a read-only PR-only bind in the existing Make recipe. Require a present
  body field, permitting JSON null as empty. Reject legacy environment fallback,
  logging JSON parse errors, copying text into shell expressions, and assuming
  a host path is already mounted. BR-352 needs v2 because its exact invocation
  changes; BR-342's by-name secret rule and BR-349's failure policy remain v1.
- **D-62-04 — Fail closed before checkout cleanup.** Retain quarantine and add
  root chmod, accurate diagnostics and verified confinement on rename failure.
  Use `chmod a-rwx -- .git` for an actual non-symlink metadata directory when
  both moves fail. AC-06/AC-07 verify this correction after freeze, starting
  with failing tests against the original workflow. Non-directory or symlink
  metadata must not cause chmod to follow an external target.
  Reject `|| true` followed by a success claim and relying on a red step to
  suppress checkout's post action. Do not delete metadata or invoke host git
  in the finalizer. If confinement fails verification, implementation cannot
  be accepted; changing the frozen contract requires a new review and freeze.
- **D-62-05 — Diagnose only an observable optional-runner state.** Gate the
  Lima diagnostic by user existence and preserve installation's exact version
  refusal. Reject installing or upgrading Lima during `--check` and removing
  the pin to make fixtures pass. Version mismatch coverage is synthetic only.

## Open questions

Only M-01 and M-04 remain as bounded pre-freeze probes of current runtime
behaviour on the original code. The orchestrator records sanitized results,
exit statuses and limits in #79 under unique evidence identifiers, then cites
and resolves these questions before autonomous freeze. Neither probe requires
implementing a correction, preparing the complete acceptance suite or proving
that corrected behaviour passes. No probe was executed in this authoring task.
No secret, private hostname, personal identifier or raw private response enters
this file. M-02 is resolved in D-62-02.

### M-01 — Original release write/close behaviour

Run one isolated loopback probe through the original `double` helper in the
dev service, bounded to at most three attempts of 5,000 ms each. Close the
peer after an acknowledged response-write start; record the Node version,
actual write site, listener ownership, observed error code or absence of an
error, and child exit status. Preserve the helper's original error handling;
any observation instrumentation belongs only to the disposable probe.
Do not relabel another error as EPIPE or infer historical causation from a
clean run. If the result contradicts the assumed write path, amend this draft
before freeze; an inconclusive real-socket race is recorded as such.

After freeze, AC-01's tests-first phase supplies the deterministic ordered
injection, isolated negative control and failing containment assertion against
the original helper, then verifies the implementation and supplemental real
peer-close case. Those correction assertions are not pre-freeze prerequisites.

### M-04 — Original finalizer and checkout-post behaviour

Run a disposable extracted-shell probe of the original finalizer as the
checkout's unprivileged owner, bounded to three synthetic cases, each with a
5,000 ms deadline: unchanged metadata, modified metadata under checkout-root
mode `0555`, and modified metadata with both rename destinations unavailable.
Record uid, effective permission-denial preconditions, actual rename outcomes,
exit status, diagnostic accuracy and whether modified metadata remains
accessible to checkout post. Run checkout post from the verified D-62-02 source,
or a faithful surrogate checked against it, using only a synthetic execution
marker. An exit code alone is not evidence of inaccessibility.

This probe observes the original shell only: no candidate finalizer, new root
chmod or permission-confinement implementation is required before freeze.
After freeze, AC-06/AC-07 first fail against the original workflow and then
verify the correction using the actual workflow text, including chmod ordering,
both quarantine destinations, failed-confinement paths, symlink/non-directory
safety and absence of marker execution. All corrected-behaviour rows belong to
that tests-first verification, not to this pre-freeze measurement.

## Stress-test
