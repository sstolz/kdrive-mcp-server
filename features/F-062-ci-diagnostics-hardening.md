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

The following are source observations, not execution evidence:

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
   it caused the historical failures. M-01 must establish the bounded race.
   The [Node observations](../docs/observations/node-process.md) and
   `learnings.md` (2026-11-26) show why a write callback or a destroyed flag
   alone is insufficient on the measured Node runtime; they do not establish
   identical behaviour for every socket or Node version.
2. The three in-scope workflows use
   `actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683`. The ticket
   reports a Node.js 20 warning; no replacement release, runtime declaration
   or replacement SHA has been verified here. `tests/helpers/ci-policy.ts`
   and `tests/runner-ops.test.ts` pin that literal. Release policy instead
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
6. `scripts/sonar.ts:qualityOf` maps every
   `software_quality_security_*` key to SECURITY after stripping `new_`
   (BR-335 v2). The possible review key in #79 is explicitly unverified.

Current BR versions below were read from their front matter. This draft
defines the F-023 v2 privacy delta in F-062; it does not edit F-023's frozen
file. F-011 v3 and F-022 v2 remain the source contracts for unchanged clauses.

## Scope

- Reproduce and contain the release HTTP-double write/close error race in
  `tests/helpers/release.ts`, with deterministic coverage in
  `tests/release.test.ts`; preserve child-process failure reporting.
- Replace checkout pins in `.github/workflows/ci.yml`, `release.yml` and
  `runner-acceptance.yml` with one measured current stable release's full
  commit SHA, updating their policy fixtures without weakening checks.
- Remove PR title/body step environment transport, read the event JSON through
  `GITHUB_EVENT_PATH`, and adapt the `Makefile` privacy recipe to expose that
  file read-only inside the existing dev service.
- Make the checkout root owner-writable before quarantine, and prove that
  failed quarantine cannot leave modified metadata usable by checkout cleanup.
- Correct optional-runner check-mode reporting and exercise both version
  mismatch branches using existing installation doubles.
- Measure SonarQube metric keys before deciding whether the BR-335 v3
  exception is applicable; use synthetic summary tests for any confirmed keys.
- Implementation includes only the corresponding tests, policy expectations
  and required versioned records. This authoring task writes only this file.

### Out of scope

#184 (F-011 suppression refactor), #185 (lint/Sonar alignment), and BR-150's
CI-only PR-analysis refusal, which the owner decided on 2026-12-07 to retain.
No new CI job, dependency, production server behaviour, release activation,
runner deployment, credential provisioning, real provider acceptance or log
deletion. No changes to `real-acceptance.yml`, `share-diagnostic.yml`, their
action pins, BR-463 or BR-015's independently frozen diagnostic digest.
No rewrite of F-023, F-011 or F-022, and no global action-pin migration.

## Business rules

Each version delta retains the preceding version's other provisions.
Conditional BR-335 v3 is selected only by M-03's recorded result before freeze.

- **BR-484 v1** (new) — The release HTTP double owns response and accepted
  socket error events from before its first response write through connection
  teardown, containing peer-close EPIPE without an uncaught error while
  preserving non-EPIPE failures as failed helper completion. Verified by: AC-01.
- **BR-485 v1** (new) — Every checkout use in the three in-scope workflows
  equals the full commit SHA of the current stable checkout release verified
  by M-02, whose declared runtime is not Node.js 20 and whose documented runner
  requirements are satisfied by the relevant workflow environment.
  Verified by: AC-02.
- **BR-015 v13** (from v12) — The CI validator's exact admitted workflow form
  incorporates only BR-485's in-scope checkout pin, BR-341 v2's privacy
  environment and BR-151 v4's finalizer delta, retaining all other v12
  restrictions including the independent diagnostic-workflow digest.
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
  fail-closed confinement verified by M-04 before returning control to
  checkout cleanup. No `git` invocation or metadata deletion is introduced in
  this finalizer. Verified by: AC-06, AC-07.
- **BR-233 v2** (from v1) — Check mode reports the fixed missing-pinned-Lima
  diagnostic only when `kdrive-runner` exists and its pinned Lima check fails;
  an absent user remains a failed check with the existing missing-user
  diagnostic. Verified by: AC-08, AC-09.
- **BR-335 v3** (from v2, conditional on M-03 confirming an affected key) —
  After stripping a leading `new_`, confirmed security review/hotspot metric
  keys from M-03 remain unmapped before the broad
  `software_quality_security_*` impact mapping, so any failed condition using
  such a key suppresses the issues quality filter under the existing v2
  all-mapped rule. Freeze records the exact confirmed exception keys; no
  guessed key or speculative prefix exception is admitted. Verified by: AC-10.

BR-342 v1 (secret confinement), BR-348 v1 (location-only hits), BR-349 v1
(fixed errors), BR-229 v2 (guarded optional-runner workflow), BR-357 v3
(release checkout inputs/order), BR-358 v3 (closed release policy), and
BR-370 v2 (image validation/build behaviour) are regression contracts, not
version changes here. If M-03 is inconclusive or finds no affected metric,
BR-335 remains v2 and `qualityOf` is unchanged; AC-10 verifies that fallback.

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
  inspect each checkout in all three workflows, Then every use has exactly
  that SHA and retains its previous `with`, event, permissions, environment,
  job and step contracts. Mutation rows reject the old pin, a different full
  SHA, short SHA, release tag and branch reference. Retain existing rejection
  rows for unknown keys, credentials, permissions and checkout refs; do not
  normalize arbitrary new full pins into acceptance in the new BR-485 check.
  The release validator's existing generic pin handling remains independently
  tested. The diagnostic and real-acceptance workflows retain their own pins
  and validations. Verified by: `tests/ci-policy.test.ts`,
  `tests/release-policy.test.ts` and `tests/runner-ops.test.ts`, each adding
  `TestBR485_v1_verified_checkout_pin` for its workflow; existing BR-015,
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
  it happened. In the both-renames-fail row the M-04 confinement must make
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
- **AC-10 (BR-335 v3 if confirmed, otherwise BR-335 v2 unchanged)** — Given
  M-03's recorded metric catalogue, When failed-condition queries are built,
  Then confirmed review/hotspot keys and their `new_` forms produce no quality
  filter, alone or mixed with a mapped security key; mapped reliability,
  security and maintainability controls keep v2 filters, sorting, deduplication
  and new-code selection. Include mixed impact/type and unknown-metric rows.
  If the measurement cannot confirm an affected key, assert the existing v2
  mapping and retain `qualityOf` byte-for-byte; report the diagnostic risk as
  deferred under #79 rather than claim a verified exception. Verified by:
  `tests/sonar-summary.test.ts`, existing `BR-335 v2 quality filter` rows and,
  only on confirmation, `TestBR335_v3_measured_hotspot_metrics_are_unmapped`.

## Decisions

- **D-62-01 — Prove error ownership at the remaining write path.** Preserve
  `run`'s existing stdin listener and use ordered failure injection at the HTTP
  double's actual write. Reject clean reruns as causal evidence, timing sleeps
  as race control, swallowing all errors, and a production-wide EPIPE handler:
  they either miss the race or hide unrelated failures. A real-socket probe
  supplements deterministic injection but must report its actual error code.
- **D-62-02 — Measured immutable checkout pin.** Select the current stable
  release only through M-02 and keep all existing policy checks. Reject a tag,
  branch or guessed SHA and a general loosening to any full pin. Optional
  runner compatibility is measured separately; this ticket never attaches
  that runner to this public repository.
- **D-62-03 — Event-file transport end to end.** Use the runner-provided file
  and a read-only PR-only bind in the existing Make recipe. Require a present
  body field, permitting JSON null as empty. Reject legacy environment fallback,
  logging JSON parse errors, copying text into shell expressions, and assuming
  a host path is already mounted. BR-352 needs v2 because its exact invocation
  changes; BR-342's by-name secret rule and BR-349's failure policy remain v1.
- **D-62-04 — Fail closed before checkout cleanup.** Retain quarantine and add
  root chmod, accurate diagnostics and verified confinement on rename failure.
  M-04 evaluates removing all directory access with `chmod a-rwx -- .git`
  for an actual non-symlink metadata directory when both moves fail. Freeze
  requires the measured strategy to protect every AC-07 row; non-directory
  or symlink metadata must not cause chmod to follow an external target.
  Reject `|| true` followed by a success claim and relying on a red step to
  suppress checkout's post action. Do not delete metadata or invoke host git
  in the finalizer. If confinement cannot be verified, freeze is blocked.
- **D-62-05 — Diagnose only an observable optional-runner state.** Gate the
  Lima diagnostic by user existence and preserve installation's exact version
  refusal. Reject installing or upgrading Lima during `--check` and removing
  the pin to make fixtures pass. Version mismatch coverage is synthetic only.
- **D-62-06 — No speculative Sonar metric contract.** M-03 determines exact
  exceptions before a mapping change. Reject treating the remembered key as
  fact or broadly unmapping all security metrics. An unavailable or inconclusive
  catalogue selects the documented v2 fallback, with no fabricated v3 record
  or claim that the hotspot diagnostic gap was fixed.

## Open questions

Only the following pre-freeze measurements remain. The orchestrator runs them;
none was executed in this authoring task. Record sanitized results and command
exit statuses in #79 under unique evidence identifiers, then link that evidence
and resolve conditional wording before autonomous freeze. No secret, private
hostname, personal identifier or raw private response enters this file.

### M-01 — Release write/close reproduction

In the dev service, after preparing the bounded test-first harness in AC-01:

```sh
docker compose run --rm -T dev npx vitest run tests/release.test.ts --reporter=verbose -t 'TestBR484_v1'
```

Record Node version (`docker compose run --rm -T dev node --version`), the
actual helper write site, ordered acknowledgements, listener ownership and
error code. The unguarded isolated control must reproduce an unhandled EPIPE;
the new containment assertion must fail on the original helper. Also run a
bounded real-loopback peer-close probe through `double`, recording whether it
produces EPIPE or another error rather than relabelling it. The barrier/injected
case establishes deterministic coverage; the real probe establishes what this
runtime actually does. If evidence identifies a different unguarded release
write, correct this draft's site and AC before freeze. Historical attribution
remains unproven unless corresponding evidence exists.

### M-02 — Checkout release, commit, runtime and runner requirements

The following future network commands use public upstream metadata only:

```sh
gh api repos/actions/checkout/releases/latest --jq '{tag_name,draft,prerelease,published_at,html_url,body}'
checkout_tag=$(gh api repos/actions/checkout/releases/latest --jq .tag_name)
checkout_sha=$(gh api "repos/actions/checkout/commits/$checkout_tag" --jq .sha)
printf '%s\n' "$checkout_tag" "$checkout_sha"
gh api "repos/actions/checkout/contents/action.yml?ref=$checkout_sha" --jq .content | base64 --decode
gh api "repos/actions/checkout/contents/README.md?ref=$checkout_sha" --jq .content | base64 --decode
```

Require a non-draft, non-prerelease release, a resolved 40-hex commit, the
`runs.using` runtime declaration, and documented minimum runner requirements
from that exact commit. Recheck that the release did not change between reads.
Record tag, SHA, public evidence URLs and relevant declarations, not a guessed
replacement. Compare the documented minimum with the runner version/image
metadata of the relevant existing hosted CI jobs and the retained optional
runner image in `ops/runner/Dockerfile`. The orchestrator obtains the hosted
run metadata with `gh api repos/sstolz/kdrive-mcp-server/actions/runs --method GET
-f per_page=1` and the selected run's job metadata with `gh api
repos/sstolz/kdrive-mcp-server/actions/runs/"$ci_run_id"/jobs --method GET
-f per_page=100`, where `ci_run_id` is the returned run ID; runner setup logs
are inspected privately for version evidence. Summarize only versions and
compatibility. Missing runner-version proof blocks pin selection; no optional
runner image upgrade is silently included. Substitute the verified literal
pin into this draft and its future tests before freeze.

### M-03 — Actual SonarQube review/hotspot metric catalogue

Run the following inside the existing dev environment with already provisioned
`SONAR_HOST_URL` and `SONAR_TOKEN`; provisioning is outside this ticket. Do not
enable shell tracing or print either value. This read-only script prints only
server version and built-in security/hotspot metric definitions, never URLs,
response bodies on failure, project data or credentials:

```sh
node --input-type=module <<'NODE'
try {
  const host = process.env.SONAR_HOST_URL;
  const token = process.env.SONAR_TOKEN;
  if (!host || !token) throw new Error();
  const headers = { Authorization: `Basic ${Buffer.from(`${token}:`).toString('base64')}` };
  const get = async (path) => {
    const r = await fetch(new URL(path, host), { headers, signal: AbortSignal.timeout(10000), redirect: 'error' });
    if (!r.ok) throw new Error();
    return r;
  };
  const version = (await (await get('/api/server/version')).text()).trim();
  if (!/^[0-9][0-9A-Za-z.+-]*$/.test(version)) throw new Error();
  console.log(JSON.stringify({ version }));
  let total = Infinity;
  for (let p = 1; (p - 1) * 500 < total; p++) {
    if (p > 20) throw new Error();
    const data = await (await get(`/api/metrics/search?p=${p}&ps=500`)).json();
    if (!Array.isArray(data.metrics) || !Number.isSafeInteger(data.total) || data.total < 0) throw new Error();
    total = data.total;
    for (const m of data.metrics) {
      if (typeof m.key !== 'string' || !/^[a-z0-9_]+$/.test(m.key)) throw new Error();
      if (/^(new_)?(software_quality_security_|security_|.*hotspot)/.test(m.key))
        console.log(JSON.stringify({ key: m.key, type: m.type, name: m.name, description: m.description }));
    }
    if (data.metrics.length === 0 && p * 500 < total) throw new Error();
  }
} catch {
  console.error('metric measurement unavailable');
  process.exitCode = 1;
}
NODE
```

Expected evidence: successful complete pagination, server version, exact metric
keys and definitions distinguishing vulnerability impacts from hotspot/review
semantics. Sanitize definitions before sharing. A key counts as an affected
exception only if its actual definition confirms hotspot/review semantics and
its key currently reaches the broad SECURITY mapping. Record those exact keys
in BR-335 v3 and AC-10; test leading `new_` normalization without asserting that
the server separately publishes every normalized variant. On failed access,
unsupported response shape, incomplete pagination or no confirmed affected
key, record that limitation, retain BR-335 v2 and defer the mapping change.

### M-04 — Permission confinement and post-step safety

Before freeze, prepare AC-06/AC-07's bounded extracted-shell probe and run:

```sh
docker compose run --rm -T dev npx vitest run tests/ci-policy.test.ts --reporter=verbose -t 'TestBR151_v4'
```

At this measurement stage, run the original extracted shell as the failing
control and an in-memory candidate finalizer as the confinement experiment;
do not change the production workflow before freeze. After implementation,
the same assertions must run exclusively against the actual workflow text.

Expected evidence: non-root uid, effective permission-denial precondition,
root chmod before rename, both quarantine destinations tested, and the
both-renames-fail permission-confinement row denying actual post-step metadata
access without a marker execution. Run the existing checkout post implementation
from M-02's verified source, or a faithful surrogate whose commands are checked
against that source, after each finalizer outcome. Include root-chmod failure
with renames still possible, symlink/non-directory metadata and an unchanged
checkout control; never chmod a symlink target. Record the exact safe fallback
and its limits in this draft before freeze. An exit code alone is insufficient;
if any failure row leaves modified metadata usable, freeze remains blocked.

## Stress-test
