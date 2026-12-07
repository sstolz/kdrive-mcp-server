---
id: F-062
title: CI diagnostics hardening
ticket: "#79"
status: done
version: 1
---

## Context

This version was accepted on main `c3e7760` on 2026-12-07
([#79 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/79#issuecomment-7477178229)).

Maintainers depend on useful runner diagnostics and public CI logs that do
not republish rejected content. Ticket #79 is
security-sensitive: PR text can reach public job setup logs, and the checkout
action pin is a supply-chain boundary. The Git-metadata finalizer also protects
the secret-bearing jobs from checkout cleanup executing modified metadata.
The repository uses hosted CI; runner installation remains optional.

The following are source observations, supplemented by the recorded
measurements in D-62-02 and D-62-04:

1. The current pin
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
2. F-023 v1 sends PR text through `PRIVACY_PR_TITLE` and `PRIVACY_PR_BODY`
   in step environment. The scanner already emits location-only hits, but
   that does not protect the earlier job setup log. The Make recipe passes
   these values into the dev container; merely reading a host event path in
   the scanner would leave that path unavailable inside the container.
3. F-011 v3's final `always()` step attempts two quarantine renames, ignores
   both failures with `|| true`, and prints that metadata was moved even if
   `.git` remains accessible. `79-measure-4-orchestrator` reproduced both
   the false diagnostic and execution of a synthetic marker by checkout
   post's `git submodule foreach --recursive` after failed quarantine
   (D-62-04). This is the resolved original-behaviour premise for BR-151 v4
   and BR-015 v13, not evidence that the correction passes.
4. `ops/runner/install.sh:check_mode` calls `lima_ok` outside the
   `user_exists` branch, although `lima_ok` requires that user. The install
   fixture already supports `FAKE_LIMA_VERSION`; existing tests do not set it.

Current BR versions below were read from their front matter. This draft
defines the F-023 v2 privacy delta in F-062; it does not edit F-023's frozen
file. F-011 v3 and F-022 v2 remain the source contracts for unchanged clauses.

## Scope

- Replace every `actions/checkout` use in `.github/workflows/`, including
  `ci.yml`, `release.yml`, `runner-acceptance.yml`, `real-acceptance.yml` and
  `share-diagnostic.yml`, with
  `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1` (v7.0.1),
  updating their policy fixtures without weakening checks. Explicitly update
  `scripts/real-acceptance/policy.ts` (checkout constant and diagnostic digest)
  and `scripts/share-diagnostic/workflow.ts` (closed workflow checkout pin),
  plus every consumer inventoried in Context.
- Remove PR title/body step environment transport, and adapt the `Makefile`
  privacy recipe to feed the file selected by `GITHUB_EVENT_PATH` to the
  existing dev service on stdin; the scanner reads PR event JSON from stdin.
- Unconditionally quarantine or confine `.git` whenever the metadata export
  exists, making the checkout root owner-writable before quarantine; prove that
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

Release-test EPIPE: resolved by #106; see 79-measure-3-orchestrator.
PR #108 (`1106fe1`, 2026-11-18) added the EPIPE-only child-stdin listener;
#106 was accepted and closed on 2026-11-19. All three #79 occurrences predate
that fix, with none recorded afterward. The bounded original HTTP-double
probe on Node v26.13.0 passed all three 5,000 ms attempts with an 8 MiB body
and peer reset after the first response chunk, with no unhandled error
(Vitest exit 0). That clean probe does not establish historical causation;
the recorded #106 diagnosis and fix resolve this item. Any future occurrence
requires a new bug with its trace. No release-helper change is included here.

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
BR-484 was withdrawn with the round-1 release-helper item and is never reused.
The implementation PR updates `business-rules/README.md:132` and
`docs/spec-index.md:414` to record: "Withdrawn BR-484; next free BR-486, F-063".

- **BR-485 v1** (new) — Every `actions/checkout` use in `.github/workflows/`
  is `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1`
  (v7.0.1, `runs.using: node24`, minimum runner v2.327.1) and explicitly sets
  `persist-credentials: false`. The measured hosted runner and retained
  optional-runner image are both v2.338.2 and satisfy that minimum.
  Verified by: AC-02.
- **BR-015 v13** (from v12) — The CI validator's exact admitted workflow form
  incorporates only BR-485's in-scope checkout pin, BR-341 v2's privacy
  environment and BR-151 v4's finalizer delta, retaining all other v12
  restrictions, including hosted `ubuntu-24.04` Sonar jobs with no `container:`
  so checkout post runs as the non-root checkout owner. The independent
  diagnostic-workflow digest is refreshed solely for its checkout-pin substitution.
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
  A directory-wide assertion over `.github/workflows/` rejects
  `pull_request.title`, `pull_request.body` and `toJSON(github…)` expressions
  anywhere, including `run-name`, `env` and `if`.
  Verified by: AC-03.
- **BR-347 v2** (from v1; F-023 v2 delta) — On `PRIVACY_EVENT=pull_request`,
  PR text is scanned exclusively from UTF-8 JSON on stdin, fed by the Make
  recipe from the event file selected by `GITHUB_EVENT_PATH`, using
  `pull_request.title` (string) and
  `pull_request.body` (string or null, null meaning empty), with existing
  BR-345 views and `pr-title`/`pr-body` locations; other events do not read
  stdin or scan PR text. Unreadable/empty stdin, invalid JSON, missing or
  invalid `pull_request`, missing/non-string title, and missing or invalid body
  fail through unchanged BR-349 v1: exit 2, empty stdout and only
  `privacy-scan: internal error` on stderr. Legacy PR-text environment values
  are ignored on every event. Verified by: AC-04, AC-05.
- **BR-352 v2** (from v1; F-023 v2 delta) — The existing dependency-free
  `make privacy-scan` invocation feeds the selected event file on stdin only
  for PR scans, without mounting it or forwarding `GITHUB_EVENT_PATH` into
  the container, and without materializing PR text in environment values,
  arguments, recipe output or a tracked copy.
  Before invoking Compose for a PR scan, an unset or empty host
  `GITHUB_EVENT_PATH`, a failed descriptor open, or an opened file that is not
  regular, causes nonzero refusal with only
  `privacy-scan: event file unavailable` on stderr
  and empty stdout; the path is never echoed. Use
  a GNU Make 3.81-compatible recipe with echo suppressed: open descriptor 3
  first using `{ command exec 3<"$$GITHUB_EVENT_PATH"; } 2>/dev/null || refuse`, where
  `refuse` emits that fixed refusal and exits nonzero. Then check the opened
  file with `test -f /dev/fd/3 || refuse` and use
  `$(COMPOSE) run --rm -T … <&3`. Grouping silences the open's path-bearing
  diagnostic without suppressing the refusal. Plain `exec` is rejected because
  its special-built-in redirection failure exits non-interactive dash before
  `|| refuse`; `command exec` allows that refusal to run.
  The `refuse` definition, descriptor open, regular-file check and Compose
  invocation run in one shell on one logical recipe line, joined with
  `;`/`||`/`&&` and `\` continuations, with every shell `$` written as `$$`.
  This PR-scan recipe path is supported under dash only: the hosted runner
  and dev container use dash for `/bin/sh`. macOS bash 3.2 is unsupported for
  this path, including when invoked as `/bin/sh`.
  No readable-file precheck or
  reopening by path is used; no event-source host path is created.
  The remaining four `PRIVACY_*` variables pass by name only; no setup,
  new service or dependency is added. Non-PR invocations need no event file
  or stdin read. Verified by: AC-03, AC-05.
- **BR-151 v4** (from v3) — Whenever `$RUNNER_TEMP/git-meta` exists, the final
  `always()` step unconditionally quarantines or confines `.git`, executing
  `chmod u+w -- .` before quarantine. Metadata comparison decides only the
  exit status and comparison diagnostic: unchanged metadata exits 0 on
  successful quarantine or confinement, changed metadata exits nonzero.
  Diagnostics accurately distinguish unchanged from changed metadata and
  report the actual protection outcome; any protection failure exits nonzero
  and is never reported as a successful move or confinement. An absent export
  retains v3's no-op behaviour. The fallback uses
  a fresh `mktemp -d "$RUNNER_TEMP/git-quarantine.XXXXXX"` directory and
  renames `.git` to its absent `.git` child; allocation failure counts as
  fallback failure. If both renames fail and `.git` is a non-symlink directory,
  execute `chmod a-rwx -- .git` before checkout cleanup, retaining its bytes
  but denying post-step access only if chmod succeeds and checkout post runs
  as the non-root checkout owner (root can bypass these permissions).
  If confinement chmod fails, exit nonzero with
  `quarantine and confinement failed`, never claiming a move or confinement.
  If `.git` is absent (`! test -e .git && ! test -L .git`), exit nonzero
  with `Git metadata is missing` and no
  residual post-access risk: the action's `.git/config` guard skips cleanup.
  If both renames fail and `.git` is a symlink or another non-directory, do
  not chmod it or follow its target; exit nonzero with an accurate
  quarantine/confinement failure diagnostic. A symlink to an external metadata
  directory, or a non-symlink directory whose confinement chmod fails,
  retains residual risk R-62-01; a regular-file `.git`
  prevents post access through the `.git/config` guard. No `git` invocation
  or metadata deletion is introduced in this finalizer. The implementation
  records in BR-151's v4 History the unconditional protection change and the
  revision, never removal, of the existing finalizer tests named in AC-06 and
  AC-07, including their v4 renames and quarantine-destination byte checks.
  Verified by: AC-06, AC-07.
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

- **AC-02 (BR-485 v1, BR-015 v13, BR-463 v4; BR-229 v2, BR-357 v3, BR-358 v3 unchanged)** —
  Given M-02's recorded release/SHA/runtime/runner evidence, When policy tests
  inspect every `actions/checkout` use in `.github/workflows/` (currently
  22 uses across the five workflows listed in Context), Then every use has
  exactly `actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1`
  and retains its previous `with`, event, permissions, environment, job and
  step contracts, including explicit `persist-credentials: false`.
  Mutation rows reject the old pin, a different full
  SHA, short SHA, release tag and branch reference. Add a mutation rejecting
  the v7 input `allow-unsafe-pr-checkout`. Retain existing rejection
  rows for unknown keys, credentials, permissions and checkout refs; do not
  normalize arbitrary new full pins into acceptance in the new BR-485 check.
  The release validator's existing generic pin handling remains independently
  tested. The diagnostic and real-acceptance policy expectations change only
  for the checkout pin and its corresponding diagnostic digest. Refresh the
  independent `release.yml` byte digest only for the five literal pin
  substitutions: assert exactly five replacements of the new pin by the old
  pin in the candidate `release.yml` bytes, then assert those restored bytes'
  SHA-256 equals
  `1d9e7e028235ea6736a538d82a065748fe3b59f5831892dded5f4cc6a9d85fcf`
  (`tests/real-acceptance/policy.test.ts:238-242`). Assert the actual candidate
  bytes hash to the new digest, rejecting any unrelated byte change. Preserve the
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
  only in a synthetic event file, Then the step environment has exactly the
  four retained v1 keys, both PR expressions are absent, and the invocation
  feeds that file on stdin without an event-file mount or forwarding
  `GITHUB_EVENT_PATH` or either legacy variable. Captured command, environment and recipe
  output contain no canary text, pattern value or event content. Mutation rows
  reject reintroducing either PR field through `env`, `run` or `with`.
  A directory-wide assertion over `.github/workflows/` rejects PR title/body
  and `toJSON(github…)` expressions in any location, with mutation rows in
  `run-name`, `env` and `if`, including outside the privacy job.
  Verified by: `tests/ci-policy.test.ts`,
  `TestBR341_v2_PR_text_never_enters_step_configuration`,
  `TestBR341_v2_workflows_never_embed_PR_text_expressions`,
  `TestBR015_v13_exact_privacy_environment`, and
  `tests/privacy-scan.test.ts`,
  `TestBR352_v2_event_file_crosses_container_boundary_on_stdin`.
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
  stdin-input case enumerated in BR-347 v2 with otherwise valid scan
  configuration, When a PR scan runs, Then it exits 2 with empty stdout and
  exactly the fixed internal-error line, even when the input/error has a
  canary. Given push or dispatch with malformed stdin, an unavailable event
  path and planted legacy PR variables, When scanning runs, Then no stdin read or PR
  scan occurs and ordinary repository scanning still determines the result.
  Rehearse the Make recipe with fake Compose, forwarding its actual stdin
  to the scanner, to prove the host-to-container selection
  reaches the actual scanner rather than only testing two separate halves.
  Fake-Compose rows cover unset, empty, missing, directory and unreadable host
  event paths on PR scans: Compose is never invoked, status is nonzero,
  stdout is empty and stderr is exactly `privacy-scan: event file unavailable`,
  without a path canary. Run the unreadable-file row with mode `000` as uid
  1000 (`Dockerfile.dev:4-5,22`, dev user `node`), asserting a non-root euid
  because root can read a mode-000 file, to exercise the descriptor-opening/
  redirection failure itself, without a race or readable-file precheck. Check regular-file
  status on the opened descriptor and feed Compose with `<&3` in a GNU Make
  3.81-compatible recipe. `TestBR352_v2_Make_event_transport_rehearsal` runs
  the real Makefile target so splitting the `refuse` definition, descriptor
  open, regular-file check or Compose invocation across shells fails the test.
  They must share one logical recipe line with `;`/`||`/`&&` and `\`
  continuations, with every shell `$` written as `$$`.
  Run this PR-scan recipe rehearsal under dash, the supported `/bin/sh` on
  the hosted runner and in the dev container; macOS bash 3.2 is unsupported
  for this path. A valid-file control verifies stdin bytes and no event-file
  mount. Assert the captured argv equals exactly `compose run --rm -T
  -e PRIVACY_DENY_PATTERNS -e PRIVACY_EVENT -e PRIVACY_RANGE_BASE
  -e PRIVACY_RANGE_HEAD dev node scripts/privacy-scan.ts` after the Docker
  executable. Use fixed-argv equality, with no Compose-help parser or fixture.
  The real-Compose proof is this PR's own same-repository `pull_request`
  privacy-scan CI run on the head SHA; record its run, result and head SHA in
  acceptance evidence.
  Verified by: `tests/privacy-scan.test.ts`,
  `TestBR347_v2_event_failures_are_closed_and_non_PR_events_ignore_stdin`,
  `TestBR352_v2_Make_event_transport_rehearsal`,
  `TestBR352_v2_recipe_argv_equals_fixed_contract` and the PR CI run
  specified above.
- **AC-06 (BR-151 v4, BR-015 v13)** — Given a pristine metadata export, then
  a synthetic fsmonitor change and checkout-root mode `0555`, When each Sonar
  job's actual extracted final step runs as the checkout's unprivileged owner,
  Then `chmod u+w -- .` precedes rename, `.git` is absent, quarantine retains
  the modified bytes, status is nonzero, and a checkout-post surrogate cannot
  execute the planted marker command. Use the exact ordered post-cleanup
  surrogate specified in AC-07 after every finalizer outcome, with accurate
  diagnostics for the actual move or confinement result. Include writable-root,
  unchanged metadata, absent-export and occupied-first-destination rows.
  With an export and unchanged metadata, require quarantine, exit 0 and an
  accurate unchanged-metadata and actual-move diagnostic, with no post access.
  Also exercise the comparison-unchanged index/gitlink bypass in D-62-04:
  quarantine still occurs, exit is 0, and the nested fsmonitor marker never
  executes. The absent-export row retains v3's no-op result. Assert the
  fixture cannot create a root entry before chmod; a
  privileged run bypassing permissions is not evidence. Verified by:
  `tests/ci-policy.test.ts`,
  `TestBR151_v4_nonwritable_root_is_quarantined_before_checkout_post`,
  `TestBR151_v4_unchanged_comparison_still_quarantines_index_gitlink`,
  `TestBR015_v13_exact_finalizer_contract` (also rejecting a Sonar job runner
  other than hosted `ubuntu-24.04` or any job `container:`) and
  the existing BR-151 finalizer tests, retained and revised, never removed.
  Specifically, revise and rename
  `BR-151 v2 export, comparison and final step accept an unchanged checkout`
  to `BR-151 v4 export, comparison and final step accept an unchanged checkout`,
  and `BR-151 v3 export, comparison and final step accept an unchanged config.worktree`
  to `BR-151 v4 export, comparison and final step accept an unchanged config.worktree`.
  Both require finalizer exit 0, an unchanged-metadata diagnostic, absence of
  `.git` at the checkout root and its presence at the reported quarantine
  destination. Compare the retained metadata bytes with the export at that
  destination, including `config.worktree`, rather than reading `.git` in place.
  Record these test revisions in BR-151's v4 History.
- **AC-07 (BR-151 v4)** — Given an existing metadata export and controlled failures of
  the first rename, fallback rename, or root chmod, When the finalizer and then
  the checkout-post surrogate run with the `.git` shape named in each row, Then no
  modified config/hook is read or executed when quarantine or confinement
  succeeds, output does not claim a move unless it happened, and the comparison
  diagnostic matches its result. Modified metadata exits nonzero; unchanged
  metadata exits 0 if protection succeeds. Protection failures exit nonzero
  regardless of comparison. In the both-renames-fail rows where confinement chmod succeeds,
  assert `chmod a-rwx -- .git` makes it unusable to the post step, retaining its
  bytes. Assert denial and the absence of the synthetic execution marker for
  those rows, not merely finalizer status. The surrogate uses the exact Git commands, arguments and
  order of `actions/checkout` v7.0.1 post cleanup at the D-62-02 SHA
  (`src/git-source-provider.ts:cleanup` →
  `src/git-auth-helper.ts:removeAuth`), in this sequence:

  1. `git version`; `git config --global --add safe.directory <path>` under
     a temporary HOME.
  2. For `core\.sshCommand`, then the extraheader key:
     `git config --local --name-only --get-regexp <pattern>`, then
     `git submodule foreach --recursive sh -c "…"`.
  3. `git config --local --name-only --get-regexp` for `includeIf` keys,
     then `git submodule foreach --recursive git config --local --show-origin --name-only --get-regexp remote.origin.url`.
  4. `io.rmRF` of config-derived paths that pass a
     `startsWith(RUNNER_TEMP)` string check.

  Expand the patterns and shell bodies verbatim from the pinned source in
  the surrogate; a generic `git status` alone is not a substitute. Retain
  the `.git/config` stat guard: ENOENT skips; any other stat error throws
  and `main.ts` turns it into a warning. EACCES (confined `.git`) and ENOTDIR
  (regular-file `.git`) follow that warning path without post Git access.
  Retain command-failure handling and check the marker after each command.
  Run this surrogate after each failure outcome for each job's extracted
  finalizer as the unprivileged checkout owner, including these rows:

  | Failure outcome | Required diagnostic and post result |
  | --- | --- |
  | Unchanged metadata; quarantine succeeds | Exit 0; accurately report unchanged metadata and the actual quarantine destination; marker never executed. |
  | First rename fails; fallback succeeds | Accurately report the fallback move; marker never executed. |
  | Both renames fail; confinement succeeds | Report failed quarantine and successful confinement, never a move; marker never executed. |
  | Both renames fail; non-symlink directory confinement chmod fails | Report `quarantine and confinement failed`, never a move or confinement; record post access and marker outcome under R-62-01 without a denial claim. |
  | `.git` is absent (`! test -e .git && ! test -L .git`) | Report `Git metadata is missing`, never a move; the `.git/config` guard skips post commands, marker never executed and no residual post-access risk. |
  | Root chmod fails; a rename succeeds | Report the chmod failure and actual move outcome accurately; marker never executed. |
  | Root chmod and both renames fail; confinement succeeds | Report failed chmod/quarantine and successful confinement, never a move; marker never executed. |

  The six failure rows exit nonzero with modified metadata. Repeat those
  rows with a comparison-unchanged result: successful quarantine or confinement
  exits 0, including when root chmod failed but protection succeeded;
  missing metadata and failed protection
  exit nonzero, with accurate diagnostics. Where metadata exists, preserve its bytes
  in the actual quarantine location or original directory. For successful moves, also assert
  the reported destination matches the actual destination; for confinement,
  assert the post cannot read the modified metadata. These corrected-behaviour
  assertions first fail against the original workflow after freeze, then pass
  against the correction; M-04 does not establish them.
  Additional rows use both failed renames with (a) a symlink
  `.git` pointing to an external synthetic directory (including a dangling
  symlink, which is not absent) and (b) a regular-file
  `.git`: require nonzero status, an accurate quarantine/confinement failure
  diagnostic, no move-success claim and no chmod of `.git`. For the symlink,
  preserve external target bytes/modes and record remaining surrogate metadata
  access under R-62-01 without asserting confinement. For the regular file,
  assert the `.git/config` guard skips all post Git commands and the marker
  never executes; R-62-01 does not apply. The fallback-success row verifies a
  fresh `mktemp -d` parent and actual `.git` child destination; include an
  allocation-failure row leading to directory confinement.
  Revise, never remove, the existing
  `BR-151 v2 final step falls back when .git.quarantine is occupied` test and
  rename it to `BR-151 v4 final step falls back when .git.quarantine is occupied`:
  replace its fixed `$RUNNER_TEMP/git-quarantine` expectation with the reported
  fresh `git-quarantine.XXXXXX/.git` destination, verify retained bytes there
  and preserve the occupied first destination unchanged.
  Also revise, never remove, the parameterized tests
  `BR-151 v2 final step quarantines .git after %s` and
  `BR-151 v3 final step quarantines .git after config.worktree %s`, renaming
  both to v4. Their finalizer `quiet(final, f)` assertions currently forbid
  the runner-temp path; replace those assertions with checks allowing the
  required actual-destination diagnostic while still rejecting disclosure of
  `GITHUB_SHA`. Verify the reported destination and retained bytes for every
  row, preserving the existing nonzero-status and root-absence assertions.
  Keep the comparison-only quiet assertions unchanged. Record these test
  revisions in BR-151's v4 History.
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
  on stdin for PR scans in the existing GNU Make 3.81-compatible recipe: open
  descriptor 3 using `{ command exec 3<"$$GITHUB_EVENT_PATH"; } 2>/dev/null || refuse`,
  check the opened file is regular, then pass `<&3`, all in one shell with
  the `refuse` definition on the same logical recipe line; do not precheck readability, reopen by path or
  mount the event file. `79-measure-5-orchestrator` measured
  Compose v5.8.1: `docker compose run` supports `-v, --volume` but has no
  `--mount`. Reject that unsupported flag, `-v …:ro` with its remaining
  precheck-to-mount TOCTOU, and a long-syntax Compose override requiring extra
  configuration. Stdin avoids host-path creation and path exposure in Compose
  argv/logs; suppress recipe echo and path-bearing redirection errors.
  `79-measure-6-orchestrator` resolved stdin delivery: a synthetic 68-byte
  payload passed via `docker compose run --rm -T dev node -e … <&3` was fully
  read in the container. This is measured transport evidence, not execution
  of the future scanner recipe. The PR-scan recipe is supported under dash
  only (hosted runner and dev container `/bin/sh`); macOS bash 3.2 is
  unsupported for this path because an explicit exit after successful
  descriptor opening can hang there.
  AC-05 checks fixed-argv equality and end-to-end stdin without a help parser
  or fixture; the PR's own same-repository `pull_request` privacy-scan
  CI run on the head SHA supplies real-Compose proof recorded in acceptance.
  Require a present body field, permitting JSON null as empty. Reject legacy environment fallback,
  logging JSON parse errors, copying text into shell expressions, and assuming
  a host path is already mounted. BR-352 needs v2 because its exact invocation
  changes; BR-342's by-name secret rule and BR-349's failure policy remain v1.
- **D-62-04 — M-04 resolved: measured finalizer failure (2026-12-07).**
  #79 comment `79-measure-4-orchestrator` ran the original shell extracted
  verbatim from `.github/workflows/ci.yml` at `44a75f6` (identical in both
  jobs), with `bash -e`, uid 1000 and a 5,000 ms bound per fresh synthetic
  checkout, saving `config`, `hooks` and `info` in `$RUNNER_TEMP/git-meta`.
  Unchanged metadata under root mode `0755` exited 0 without a diagnostic,
  kept `.git`, and never executed the marker. With modified metadata, both
  root mode `0555` and blocked non-empty `.git.quarantine` and
  `$RUNNER_TEMP/git-quarantine` destinations produced exit 1: both renames
  failed, `.git` and its modified config remained, yet the diagnostic falsely
  said ".git was moved aside". The checkout-post surrogate's two
  `git config --get-regexp` commands did not execute the marker;
  `git submodule foreach --recursive` did. Thus failed quarantine leaves
  modified metadata reachable by a post command that honours modified config.
  The surrogate followed checkout v7.0.1 at the D-62-02 SHA,
  `src/git-source-provider.ts:cleanup` → `src/git-auth-helper.ts:removeAuth`,
  in command order, checking the marker after each command, then running an
  extra `git status` control; the post runs only if `.git/config` exists.
  Limits: this was a command-level surrogate, not execution of the action;
  the marker key was not isolated between `core.fsmonitor` and `core.pager`.
  These observations resolve the premise for BR-151 v4 and BR-015 v13;
  corrected behaviour remains for tests-first verification after freeze.
  `79-spec-decision-1-reviewer` measured an additional command-level bypass
  with Git 2.56.1: adding a gitlink only to `.git/index`, a worktree
  `.gitmodules` and a nested repository leaves `config`, `hooks` and `info`
  byte-identical and creates no `commondir` or `modules`. The comparison
  passes, but the first post `git submodule foreach --recursive sh -c "…"`
  executes the nested repository's `core.fsmonitor` marker.
  Per `79-spec-decision-1-orchestrator`, choose option (a): unconditionally
  quarantine or confine `.git` whenever `$RUNNER_TEMP/git-meta` exists;
  comparison controls only its status (0 unchanged, nonzero changed) and
  accurate comparison diagnostic, while protection failures remain nonzero.
  With `persist-credentials: false`, checkout v7.0.1 removes auth in the
  main step's `finally` (`src/git-source-provider.ts:316-324` at the
  D-62-02 SHA), so post has nothing left to clean; an absent `.git/config`
  makes it return silently. Reject option (b), retaining conditional
  quarantine with an undetected-index/gitlink residual risk and a follow-up
  ticket: the measured bypass requires no rename failure, and unconditional
  protection closes it without preventing necessary credential cleanup.
  Add root chmod, accurate diagnostics and verified confinement on rename
  failure. Allocate the fallback parent with
  `mktemp -d "$RUNNER_TEMP/git-quarantine.XXXXXX"` and move into its absent
  `.git` child, avoiding a destination occupied in advance.
  Use `chmod a-rwx -- .git` for an actual non-symlink metadata directory when
  both moves fail. Permission denial assumes checkout post runs as the non-root
  checkout owner; root bypasses it. Keep both Sonar jobs on hosted
  `ubuntu-24.04` without `container:`, enforced by BR-015 v13's exact-form check.
  AC-06/AC-07 verify this correction after freeze, starting
  with failing tests against the original workflow. If both moves fail for
  non-directory or symlink metadata, return nonzero with an accurate failure
  diagnostic and never chmod it or follow an external target.
  **R-62-01:** a symlink `.git` to an external metadata directory, or a
  non-symlink directory whose confinement chmod fails, can leave `.git/config`
  reachable after both moves fail, whatever the metadata-comparison result;
  this risk covers only failed-confinement cases, not comparison-unchanged
  metadata that was successfully quarantined or confined. A regular file
  yields no post access, and
  absent `.git` (`! test -e .git && ! test -L .git`) skips post.
  Container code sees `.git` read-only (`compose.yaml:21-28`), and
  `$RUNNER_TEMP` is not mounted. This risk therefore requires replacement by
  host-side code (or another breach of those mount boundaries) plus failed
  quarantine, including the fresh fallback allocation or move. A red finalizer
  does not suppress post actions. Retaining this residual risk avoids target
  traversal or metadata deletion; AC-07 verifies symlink target safety and
  records remaining post access for both risk cases separately from successful
  directory confinement.
  A directory confinement chmod failure reports `quarantine and confinement
  failed` without a protection claim; absent `.git` reports
  `Git metadata is missing` with no residual post-access risk.
  Reject `|| true` followed by a success claim and relying on a red step to
  suppress checkout's post action. Do not delete metadata or invoke host git
  in the finalizer. If a non-symlink directory remains accessible after
  successful confinement chmod, implementation cannot be accepted; changing the frozen
  contract requires a new review and freeze.
- **D-62-05 — Diagnose only an observable optional-runner state.** Gate the
  Lima diagnostic by user existence and preserve installation's exact version
  refusal. Reject installing or upgrading Lima during `--check` and removing
  the pin to make fixtures pass. Version mismatch coverage is synthetic only.

## Open questions

## Stress-test

- 79-spec-review-7-reviewer (minor) — retained — AC-06 explicitly revises and renames both unchanged-metadata finalizer tests to v4, requiring exit 0, an unchanged-metadata diagnostic and byte comparisons at the reported quarantine destination. AC-07 also names the occupied-destination fallback test and both parameterized quarantine tests as revised, never removed, replacing the fixed fallback path and contradictory runner-temp silence assertions. BR-151's v4 History must record these revisions.

- 79-spec-decision-1-reviewer 1 (major) — retained — Applied option (a) per `79-spec-decision-1-orchestrator`: BR-151 v4 and AC-06/AC-07 require unconditional quarantine or confinement when the export exists, with exit 0 for an unchanged comparison after successful protection and accurate diagnostics. D-62-04 records the measured index/gitlink bypass, auth cleanup in main and rejected option (b); R-62-01 now covers only failed confinement regardless of comparison.
- 79-spec-decision-1-reviewer 2 (minor) — retained — AC-07 enumerates the pinned post sequence, config-derived deletion and stat-guard error handling, including EACCES and ENOTDIR warning paths.
- 79-spec-decision-1-reviewer 3 (minor) — retained — D-62-03 cites `79-measure-6-orchestrator`: all 68 synthetic payload bytes reached the container through descriptor 3 and Compose stdin.
- 79-spec-decision-1-reviewer 4 (minor) — retained — BR-341 v2 and AC-03 add a directory-wide workflow expression ban, including run-name, env and if, verified by `TestBR341_v2_workflows_never_embed_PR_text_expressions`.
- 79-spec-decision-1-reviewer 5 (minor) — retained — BR-352 v2, AC-05 and D-62-03 limit the PR-scan recipe path to dash on the hosted runner and dev container; macOS bash 3.2 is unsupported for that path.
- 79-spec-decision-1-reviewer 6 (minor) — retained — AC-05 replaces the Compose-help parser and fixture with `TestBR352_v2_recipe_argv_equals_fixed_contract` plus the PR's own CI run as real-Compose proof; AC-02 rejects the v7 input `allow-unsafe-pr-checkout`.

- 79-spec-review-1-reviewer #1 (major) — retained — Added BR-463 v4 from active v3, replacing the inherited checkout literal and release-change prohibition only for BR-485's pin substitution; AC-02 names the v4 test and confines the release digest refresh to those bytes. The implementation must version the BR record and History; this draft edit leaves that file intact.
- 79-spec-review-1-reviewer #2 (major) — retained (superseded: item removed after M-01) — The prior release-helper error-ownership proposal was removed following `79-measure-3-orchestrator`; it imposes no remaining contract or verification requirement.
- 79-spec-review-1-reviewer #3 (minor) — retained — Completed the old-pin/digest consumer inventory, explicitly scoped both script policy edits and added real-acceptance and share-diagnostic policy suites to AC-02.
- 79-spec-review-1-reviewer #4 (minor) — retained — Scope and AC-09 now require opt-in checksum/extraction doubles and the executable limactl stub created by extraction, so the mismatch row reaches the version check while preserving checksum-refusal coverage.
- 79-spec-review-1-reviewer #5 (minor) — retained — Named BR-015 v13 tests for the pin/digest delta in AC-02, exact privacy environment in AC-03 and exact finalizer contract in AC-06.
- 79-spec-review-1-reviewer #6 (minor) — retained — BR-151 v4 states `chmod a-rwx -- .git` for a non-symlink directory after both rename failures; atypical metadata now has explicit nonzero diagnostics, non-following safety, residual risk R-62-01 and named AC-07 rows.
- 79-spec-review-1-reviewer #7 (minor) — retained (superseded: item removed after M-01) — The prior supplemental release-helper probe requirement was removed following `79-measure-3-orchestrator`; it imposes no remaining verification requirement.
- 79-spec-review-1-reviewer #8 (minor) — retained — Removed the authoring-only instruction from implementation Scope.
- 79-spec-review-1-reviewer #9 (minor) — retained — AC-09 explicitly requires invoking `/bin/sh <script>` without relying on the exec bit, matching the directly spawned fixture script and the documented Sonar snapshot limitation.

- 79-spec-review-2-reviewer #1 (minor) — retained — BR-151 v4 and AC-07 define missing metadata and failed confinement chmod separately, with fixed diagnostics, nonzero exits and no false move claims.
- 79-spec-review-2-reviewer #2 (minor) — retained — R-62-01 is limited to external-directory symlinks with host-side replacement or a mount-boundary breach and failed quarantine; regular files assert no post access. BR-151 v4 and AC-07 use a fresh mktemp fallback parent and absent child destination.
- 79-spec-review-2-reviewer #3 (minor) — retained — BR-151 v4 and D-62-04 state the non-root-owner assumption; BR-015 v13 and AC-06 enforce hosted ubuntu-24.04 Sonar jobs without container configuration.
- 79-spec-review-2-reviewer #4 (minor) — retained — BR-352 v2 refuses unavailable host event files with a fixed path-free message before Compose and requires read-only --mount transport; AC-05 adds fake-Compose refusal rows.
- 79-spec-review-2-reviewer #5 (minor) — retained — Recorded withdrawn, never-reused BR-484 and required the implementation PR to update both allocation indexes to BR-486 and F-063.
- 79-spec-review-2-reviewer #6 (minor) — retained — AC-02 verifies exactly five reverse pin substitutions against the existing release SHA-256 digest and checks actual bytes against the new digest, replacing the nonexistent fixture comparison.
- 79-spec-review-2-reviewer #7 (minor) — retained — AC-03 now says step environment, matching BR-341 v2 and ci.yml:329-336.

- 79-spec-review-3-reviewer A (major) — retained — BR-151 v4 and R-62-01 include failed non-symlink directory confinement chmod alongside external-directory symlinks, with the same host-side replacement or mount-boundary breach plus failed-quarantine preconditions; AC-07 cites the residual risk in that failure row.
- 79-spec-review-3-reviewer B (major) — retained — Measurement 79-measure-5-orchestrator disproves Compose run --mount support. BR-347 v2, BR-352 v2, AC-03/AC-05 and D-62-03 now require prechecked event-file transport on stdin, fixed path-free refusal and no mount; D-62-03 rejects -v with remaining TOCTOU and a long-syntax override, and AC-05 names a real-Compose argv compatibility check.
- 79-spec-review-3-reviewer C (minor) — retained — Defined absent metadata as ! test -e .git && ! test -L .git; AC-07 uses each row's metadata shape and explicitly includes dangling symlinks in the symlink row.

- 79-spec-review-4-reviewer 1 (major) — retained — AC-05 names the verbatim Compose v5.8.1 run-help fixture, captured and committed with its version line by the orchestrator during implementation, and offline recipe-argv parsing against its usage/options; the PR's own same-repository pull_request privacy-scan CI run on the head SHA supplies real-Compose proof recorded in acceptance.
- 79-spec-review-4-reviewer 2 (minor) — retained — BR-352 v2, AC-05 and D-62-03 open descriptor 3 with silenced errors and fixed refusal, check the opened file is regular and pass <&3 in a GNU Make 3.81-compatible recipe; mode 000 at uid 1000 deterministically exercises open failure without a readable-file precheck or reopening race.

- 79-spec-review-5-reviewer A (major) — retained — BR-352 v2 and D-62-03 mandate `command exec` for the descriptor open; plain `exec` is rejected because its special-built-in redirection failure exits non-interactive dash before the fixed refusal runs.
- 79-spec-review-5-reviewer B (minor) — retained — BR-352 v2, AC-05 and D-62-03 require the refusal definition, descriptor open, regular-file check and Compose invocation in one shell on one logical recipe line, joined with `;`/`||`/`&&` and `\` continuations with shell dollars doubled; AC-05 requires `TestBR352_v2_Make_event_transport_rehearsal` to run the real Makefile target so a split recipe fails.
- 79-spec-review-5-reviewer C (minor) — retained — AC-05 cites `Dockerfile.dev:4-5,22` for dev user `node` at uid 1000 and requires the mode-000 row to assert a non-root euid, since root can read that file.
