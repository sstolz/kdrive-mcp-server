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
   compatibility (D-62-02). The old-pin consumers outside those workflows are
   `tests/helpers/ci-policy.ts:32`, `tests/runner-ops.test.ts:38`,
   `scripts/real-acceptance/policy.ts:7`,
   `scripts/share-diagnostic/workflow.ts:27`,
   `tests/real-acceptance/policy.test.ts:173`,
   `tests/ci-policy.test.ts:102,943,1038,1137,1287` and
   `tests/release-policy.test.ts:68`. Related immutable expectations are
   `scripts/real-acceptance/policy.ts:32-33` (diagnostic digest),
   `tests/real-acceptance/policy.test.ts:298-306` (independent diagnostic digest)
   and `:238-242` (release byte digest). Release policy otherwise admits full
   40-hex pins through `tests/helpers/release-policy.ts`.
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
  updating their policy fixtures without weakening checks. Explicitly update
  `scripts/real-acceptance/policy.ts` (checkout constant and diagnostic digest)
  and `scripts/share-diagnostic/workflow.ts` (closed workflow checkout pin),
  plus every consumer inventoried in Context.
- Remove PR title/body step environment transport, read the event JSON through
  `GITHUB_EVENT_PATH`, and adapt the `Makefile` privacy recipe to expose that
  file read-only inside the existing dev service.
- Make the checkout root owner-writable before quarantine, and prove that
  failed quarantine of a non-symlink metadata directory confines it before
  checkout cleanup; report atypical metadata under residual risk R-62-01.
- Correct optional-runner check-mode reporting and exercise both version
  mismatch branches by extending the installation fixture with opt-in
  `sha256sum` and `tar` doubles. The checksum double admits the synthetic
  download; the extraction double creates an executable `bin/limactl` stub
  in the requested extraction directory, honoring `FAKE_LIMA_VERSION` and
  the existing fixture's user and command behaviour after installation replaces
  the pre-installed stub. Preserve the existing checksum-refusal control.
- Implementation includes only the corresponding tests, policy expectations
  and required versioned records.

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
corresponding BR-015 diagnostic digest refresh. BR-463 v4 permits only the
checkout-pin substitution in `release.yml` and its byte-digest refresh.
No rewrite of F-023, F-011 or F-022, and no migration of other actions' pins.

## Business rules

Each version delta retains the preceding version's other provisions.

- **BR-484 v1** (new) — The release HTTP double owns response and accepted
  socket error events from before its first response write through connection
  teardown. Its contained peer-close code set is `EPIPE`, `ECONNRESET` and
  `ERR_STREAM_DESTROYED`; these errors do not fail helper completion. Every
  other response/socket error, including an error without a code, is recorded;
  after connection teardown, `close()` rejects with the first recorded error
  object, or resolves if none was recorded. Close settles once within 5,000 ms
  without an uncaught error or unhandled rejection. The set is provisional
  until confirmed or corrected by M-01 before freeze. Repository evidence
  establishes asynchronous EPIPE ownership (`docs/observations/node-process.md`),
  represents `ECONNRESET` as connection loss
  (`tests/mutation-gate.test.ts:1325-1335`) and `ERR_STREAM_DESTROYED` as a closed
  stream (`tests/mutation-gate.test.ts:413-418`); it does not measure all three
  on this helper. The latter two are conservative peer-close cases pending
  M-01, not a claim about the historical failures. Verified by: AC-01.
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
- **BR-463 v4** (from active v3, `business-rules/BR-463.md`, source F-058 v5) —
  Retain v3's protected qualification contract, including its 55/35/5-minute
  timeouts, except that its sole admitted checkout is the BR-485 v1 pin.
  Permit `release.yml` to change only by substituting that pin at its five
  checkout uses; refresh its byte-for-byte SHA-256 expectation solely from
  that substitution, rejecting every other release-workflow byte change.
  This supersedes the retained v1 checkout literal and prohibition on any
  `release.yml` change; every other v3 provision remains. The implementation
  versions the BR record from v3 to v4 with source F-062 v1, pending acceptance,
  and History entry `v4 — 2026-12-07 — F-062 v1 (#79) — replaces the admitted
  checkout pin and permits only that release-workflow substitution plus its
  digest refresh`. Verified by: AC-02.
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
  nonzero; a failure is never reported as a successful move. If both renames
  fail and `.git` is a non-symlink directory, execute `chmod a-rwx -- .git`
  before checkout cleanup, retaining its bytes but denying post-step access.
  If both renames fail and `.git` is a symlink or non-directory, do not chmod
  it or follow its target; exit nonzero with an accurate quarantine/confinement
  failure diagnostic. This exceptional path retains residual risk R-62-01:
  modified metadata may remain accessible to checkout post; no confinement
  claim is made for it. No `git` invocation or metadata deletion is introduced
  in this finalizer. Verified by: AC-06, AC-07.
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
  the write starts and delivers each contained error before and after the
  helper's close request, Then permanent response/socket listeners contain
  it, helper close settles once within 5,000 ms, and no unhandled error or
  rejection escapes. A script-local server/response factory seam may inject
  a Writable/socket double into the actual helper; the test must not replace
  the handler it is testing. Use explicit write-start, peer-close and
  error-delivery acknowledgements, never sleeps to choose race order.
  An isolated negative control without ownership must fail on that event,
  proving the fixture reaches the vulnerable path. Exercise each class below
  through the actual helper; deliver errors on both the response and socket.

  | Class | Required result |
  | --- | --- |
  | Peer-close `EPIPE` | Contained; `close()` resolves after teardown. |
  | Peer-close `ECONNRESET` | Contained; `close()` resolves after teardown. |
  | Peer-close `ERR_STREAM_DESTROYED` | Contained; `close()` resolves after teardown. |
  | Other code (synthetic `EIO`), or no code | `close()` rejects with the first recorded error object after teardown, including when multiple errors arrive; no detached rejection. |
  | Healthy response | Response bytes and status are preserved; `close()` resolves. |
  | Child stdin EPIPE versus another error | `run` still ignores only stdin EPIPE, rejects other stdin errors, and preserves child exit status on completion. |

  Every close-result row settles exactly once within 5,000 ms; callers await
  and handle the rejecting `close()` surface, including the seven existing
  `double(` call sites in `tests/release.test.ts`. Apply any M-01 correction
  to the contained-code rows before freeze.
  Keep the BR-370 invalid-version rows refusing before any Docker invocation.
  Verified by: `tests/release.test.ts`,
  `TestBR484_v1_release_double_contains_write_close_race` and
  `TestBR484_v1_release_helper_preserves_other_failures`, plus the existing
  `BR-370 image build: refuses %s` rows. M-01 records reproduction evidence;
  `TestBR484_v1_real_peer_close_probe` runs the supplemental bounded loopback
  measurement with the same helper. It passes when the attempt settles within
  5,000 ms with no unhandled error or rejection, recording the observed code
  or absence of an error without asserting a particular code or requiring the
  real race to reproduce. An inconclusive race is recorded as such; timeout
  or an unhandled failure fails the test. Clean full-suite reruns alone do not
  satisfy the deterministic rows of this AC.
- **AC-02 (BR-485 v1, BR-015 v13, BR-463 v4; BR-229 v2, BR-357 v3, BR-358 v3 unchanged)** —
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
  for the checkout pin and its corresponding diagnostic digest. Refresh the
  independent `release.yml` byte digest only for the five literal pin
  substitutions: compare the candidate bytes with the original fixture after
  only that replacement, and reject any unrelated byte change. Preserve the
  qualification workflow's 55/35/5-minute timeouts and all other validations.
  Verified by: `tests/ci-policy.test.ts`, `tests/release-policy.test.ts`,
  `tests/runner-ops.test.ts`, `tests/real-acceptance/policy.test.ts` and
  `tests/share-diagnostic/policy.test.ts`, each adding
  `TestBR485_v1_verified_checkout_pin` for the workflows it validates,
  with a directory-wide assertion covering every checkout use;
  `TestBR463_v4_closed_qualification_workflow_and_pin_only_release_delta`
  in `tests/real-acceptance/policy.test.ts`, and
  `TestBR015_v13_admits_only_checkout_pin_delta` in the CI and real-acceptance
  policy suites (including the independent diagnostic digest); existing BR-015,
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
  `TestBR341_v2_PR_text_never_enters_step_configuration`,
  `TestBR015_v13_exact_privacy_environment`, and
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
  `TestBR151_v4_nonwritable_root_is_quarantined_before_checkout_post`,
  `TestBR015_v13_exact_finalizer_contract` and
  the existing BR-151 finalizer tests.
- **AC-07 (BR-151 v4)** — Given modified metadata and controlled failures of
  the first rename, fallback rename, or root chmod, When the finalizer and then
  the checkout-post surrogate run with a non-symlink `.git` directory, Then no
  modified config/hook is read or executed, finalization is nonzero, and output
  does not claim a move unless it happened. In the both-renames-fail row assert
  `chmod a-rwx -- .git` makes it unusable to the post step, retaining its bytes.
  Assert denial and the absence of the synthetic execution marker, not merely
  finalizer status. Additional rows use both failed renames with (a) a symlink
  `.git` pointing to an external synthetic directory and (b) a regular-file
  `.git`: require nonzero status, an accurate quarantine/confinement failure
  diagnostic, no move-success claim, no chmod of `.git` and unchanged external
  target bytes/modes. Record whether the surrogate can still access metadata;
  these exceptional rows demonstrate R-62-01 and do not assert confinement.
  Keep the no-`git` finalizer assertion. Verified by:
  `tests/ci-policy.test.ts`,
  `TestBR151_v4_failed_quarantine_cannot_reach_checkout_post` and
  `TestBR151_v4_atypical_metadata_reports_unconfined_failure`.
- **AC-08 (BR-233 v2)** — Given the installation fixture without the runner
  user, with Lima absent or present, When `--check` runs, Then it exits nonzero
  and reports the missing user without a pinned-Lima diagnostic or a
  `runuser` Lima-version probe. Given that user with missing Lima, Then the
  fixed pinned-Lima diagnostic appears. Other applicable diagnostics remain,
  and each check leaves installed files and service state unchanged. Verified
  by: `tests/runner-ops.test.ts`,
  `TestBR233_v2_missing_user_does_not_imply_missing_Lima`.
- **AC-09 (BR-233 v2; installation version check unchanged from v1)** — Given
  the install fixture with `FAKE_LIMA_VERSION=0.0.0` and opt-in `sha256sum`
  and `tar` doubles, When install reaches the extracted-version check after
  fake download and successful checksum, with `tar` creating an executable
  `bin/limactl` stub in its `-C` directory that honors `FAKE_LIMA_VERSION`
  and replaces the pre-installed stub, Then it refuses with the existing fixed
  installed-version message before token storage, golden creation or
  runner-service start.
  This row must pass the checksum stage, not repeat the SHA-256-refusal test.
  Given an otherwise fully installed fixture whose version probe is changed
  to the same mismatch, When `--check` runs, Then it reports the fixed pinned
  Lima diagnostic, exits nonzero, downloads nothing and changes neither files
  nor service state. Matching-version controls install/check successfully.
  Snapshot state markers explicitly: the existing `snapshot()` omits `state`.
  Invoke `/bin/sh <script>` in the fixture; do not rely on the exec bit.
  Verified by:
  `tests/runner-ops.test.ts`,
  `TestBR233_v2_Lima_version_mismatch_refuses_install_and_check`.

## Decisions

- **D-62-01 — Prove error ownership at the remaining write path.** Preserve
  `run`'s existing stdin listener and use ordered failure injection at the HTTP
  double's actual write. Reject clean reruns as causal evidence, timing sleeps
  as race control, swallowing all errors, and a production-wide EPIPE handler:
  they either miss the race or hide unrelated failures. A real-socket probe
  supplements deterministic injection but must report its actual error code.
  Use the explicit `close()` rejection surface for the first uncontained
  response/socket error; contain only the BR-484 peer-close set, confirmed or
  corrected by M-01 before freeze.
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
  with failing tests against the original workflow. If both moves fail for
  non-directory or symlink metadata, return nonzero with an accurate failure
  diagnostic and never chmod it or follow an external target.
  **R-62-01:** this exceptional path leaves possible checkout-post access to
  modified metadata; a red finalizer does not suppress post actions. Retaining
  this explicit residual risk avoids target traversal or metadata deletion
  when quarantine itself is unavailable; it does not claim fail-closed
  protection for that shape. AC-07 verifies the diagnostic and target safety
  and records remaining post access separately from the directory guarantee.
  Reject `|| true` followed by a success claim and relying on a red step to
  suppress checkout's post action. Do not delete metadata or invoke host git
  in the finalizer. If the required non-symlink-directory confinement fails
  verification, implementation cannot be accepted; changing the frozen
  contract requires a new review and freeze.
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
before freeze; an inconclusive real-socket race is recorded as such. Explicitly
confirm or correct BR-484's provisional `EPIPE`, `ECONNRESET`,
`ERR_STREAM_DESTROYED` set before freeze, including any widening supported by
the measured peer-close path; amend AC-01's rows consistently. Absence of an
observed error does not disprove a code or establish historical causation.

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
target safety and absence of marker execution for the directory-confinement
rows; atypical metadata rows record the residual post access under R-62-01.
All corrected-behaviour rows belong to that tests-first verification, not to
this pre-freeze measurement.

## Stress-test

- 79-spec-review-1-reviewer #1 (major) — retained — Added BR-463 v4 from active v3, replacing the inherited checkout literal and release-change prohibition only for BR-485's pin substitution; AC-02 names the v4 test and confines the release digest refresh to those bytes. The implementation must version the BR record and History; this draft edit leaves that file intact.
- 79-spec-review-1-reviewer #2 (major) — retained — Defined the provisional peer-close set as EPIPE, ECONNRESET and ERR_STREAM_DESTROYED, with repository evidence and M-01 confirmation/correction before freeze; other response/socket errors surface as the first recorded error rejected by `close()` after teardown. AC-01 has a row per class and covers existing helper callers.
- 79-spec-review-1-reviewer #3 (minor) — retained — Completed the old-pin/digest consumer inventory, explicitly scoped both script policy edits and added real-acceptance and share-diagnostic policy suites to AC-02.
- 79-spec-review-1-reviewer #4 (minor) — retained — Scope and AC-09 now require opt-in checksum/extraction doubles and the executable limactl stub created by extraction, so the mismatch row reaches the version check while preserving checksum-refusal coverage.
- 79-spec-review-1-reviewer #5 (minor) — retained — Named BR-015 v13 tests for the pin/digest delta in AC-02, exact privacy environment in AC-03 and exact finalizer contract in AC-06.
- 79-spec-review-1-reviewer #6 (minor) — retained — BR-151 v4 states `chmod a-rwx -- .git` for a non-symlink directory after both rename failures; atypical metadata now has explicit nonzero diagnostics, non-following safety, residual risk R-62-01 and named AC-07 rows.
- 79-spec-review-1-reviewer #7 (minor) — retained — The supplemental real-peer-close test passes on bounded settlement without unhandled failure and records the actual code or no error without asserting reproduction; deterministic injection remains mandatory.
- 79-spec-review-1-reviewer #8 (minor) — retained — Removed the authoring-only instruction from implementation Scope.
- 79-spec-review-1-reviewer #9 (minor) — retained — AC-09 explicitly requires invoking `/bin/sh <script>` without relying on the exec bit, matching the directly spawned fixture script and the documented Sonar snapshot limitation.
