---
id: F-057
title: Protected real-acceptance qualification in CI — phase 1
ticket: "#87"
status: frozen
version: 1
---

## Context

Owner decision `87-decision-2-owner` (2026-11-29) limits F-057 v1 to phase 1:
protect the credential boundary, deliver a dedicated qualification workflow and
isolated sanitized publisher, and measure a bounded account-A provider probe.
Maintainers need measured provider contracts before designing automated real
acceptance; contributors need a secret-free rehearsal in normal PR CI.
The earlier objective of unattended real acceptance remains a later-version
objective. One-time provisioning may occur in two steps: A first, B later
(owner fact, 2026-11-29). This work starts after 1.0.

This is security-sensitive: a public repository executes code with real account
credentials. Strong spec approval and a strongest-tier decision pass precede
freeze; corresponding code reviews precede merge. This draft neither freezes
a contract nor authorizes provisioning or a real run.

Repository baseline relevant to phase 1:

- [F-011](F-011-pre-merge-quality-gates.md) isolates dependency execution from
  analysis secrets. BR-015 v7 is extended below. Normal CI uses hosted
  `ubuntu-24.04` under BR-225 v3; the disabled self-hosted acceptance workflow
  remains disabled.
- [API observations](../docs/observations/kdrive-api.md) evidence version upload
  behavior but leave sharing unmeasured. They establish neither safe journal,
  share/trash routes nor a timestamp setter suitable for later acceptance.
- [F-014](F-014-production-kdrive-adapter.md),
  [F-017](F-017-controlled-tree-mutations.md),
  [F-018](F-018-upload.md), [F-050](F-050-info-size-and-modification-time.md)
  and [F-056](F-056-github-release.md) retain their existing contracts.
  Their fixture consumers, real acceptance and release integration are deferred.
- The #77 decision of 2026-11-24 retains the 5,000 ms product request deadline.
  This probe does not drive the product and cannot establish #77 product-traffic
  latency or retry behavior. Its direct-call measurements inform the next spec.

Public-provider fact (2026-11-29, supplied by the orchestrator): the Infomaniak
developer portal's "Getting started" page (`developer.infomaniak.com`) and
the help-center article "Discover the Infomaniak API" state a general limit
of 60 requests per minute, which cannot be raised; some URIs have an additional
custom limit. This is a documented limit, not measured repository throughput.
[API observations](../docs/observations/kdrive-api.md) report no 429 in the
repository's own bounded sessions and explicitly sought no rate ceiling.
Phase 1 therefore limits the operator's own direct calls to at most 50 requests
per rolling 60 seconds and records any 429 without seeking the ceiling.

## Scope

Only the following phase-1 contracts are normative in v1. Test names and new
paths below are planned implementation contracts, not claims of completed work.

| Deliverable | Rules | Acceptance |
| --- | --- | --- |
| Main-only protected credential boundary and two-step setup | BR-460–BR-462, BR-465 | AC-01–AC-03, AC-06 |
| Dedicated dispatch-only qualification workflow and CI policy | BR-463, BR-015 v8 | AC-01, AC-04 |
| Bounded A-only direct provider qualification, cleanup and metrics | BR-464–BR-468 | AC-05–AC-09 |
| Isolated sanitized evidence publication | BR-462, BR-469 | AC-03, AC-10 |
| Whole-procedure normal-PR-CI rehearsal | BR-470, BR-015 v8 | AC-11 |
| Phase-1 documentation, pending records and measured-result status | BR-471 | AC-12 |

Implementation includes minimal probe protocol code, Make/Compose entry points,
workflow/policy tests, sanitizer/publisher and phase-1 operator documentation.
The probe stays outside the published package. Characterization tests pin any
touched launcher behavior before changes. Only this feature file is authored
in the present spec task; pending BR histories, capability and Unreleased
records belong to the implementation PR. No acceptance marker is promoted here.

### Out of scope

The following are **later F-057 version, from the probe's measured results**:

- Fixture bootstrap and the large persistent baseline/private consumer manifest.
- The journal-driven fixture operator, batching, checkpoint retention/compaction
  policy and restart protocol, and cleanup of those fixtures.
- F-014 AC-25 revoke/recreate automation and AC-26 version-overwrite automation.
- The MCP SDK client matrix: published npx, image, candidate and HTTP clients,
  including existing synthetic proxy checks as part of that future matrix.
- The F-050 AC-09 real run, its three item classes, independent timestamp-oracle
  fallback fixtures and the #75 closure evidence.
- The cold/warm product latency measurement runs for #77.
- Release gating/integration, changes to BR-356/357/358 or other release rules,
  changes to `release.yml`, verified-baseline admission and prior attestations.
- The weekly schedule, activation decisions and full-ticket #87 closure.

Also excluded: real headless provider OAuth login and callback provisioning
(moved to #152 by the 2026-11-29 owner decision); GUI client automation;
production behavior/authentication changes or origin/TLS/CA overrides; #77's
retry implementation or increased product deadlines; rate-ceiling discovery,
load testing, broad drive/trash erasure, personal data/accounts, automatic API
recording replacement, and changes to existing analysis/privacy secret policy.
A route probe on an A-owned disposable item does not automate a deferred
consumer scenario or qualify B-to-A sharing.

## Business rules

### Versioned CI contract

- **BR-015 v8** (from v7) — Normal CI retains its job set, secret exceptions
  and mandatory gates; `make test` includes BR-470's entire secret-free rehearsal.
  Workflow policy inspects every workflow and admits acceptance-secret references
  only in BR-463's protected runtime provisioning/run/finalizer steps. It rejects
  `environment: real-acceptance` outside that runtime job, including object-form
  names; `toJSON(secrets)`, dynamic `secrets[...]` access and `secrets: inherit`
  are rejected everywhere, including reusable workflow calls. Validation parses
  expressions/environment forms rather than checking only named secret references.
  Normal PR CI cannot reach real credentials or a real acceptance environment.
  All other v7 clauses remain. Verified by: AC-01, AC-11;
  `TestBR015_v8_acceptance_secret_policy`.

### New phase-1 rules

- **BR-460 v1** — Real credential admission requires the canonical repository,
  `workflow_dispatch`, `refs/heads/main`, and a clean checkout of the selected
  `github.sha`, equal to freshly fetched canonical main immediately before
  credential materialization. The protected `real-acceptance` environment has
  main-only deployment policy and no per-run approval. Absent/unreadable policy,
  wildcard admission, PR/PR-target, forks, tags, other refs/events, dirty checkout
  or stale/mismatched SHA refuse before credentials and with zero provider calls.
  Environment-policy inspection uses only the job token and fails closed without
  a broader fallback credential. Inspect the environment and branch-policy
  endpoints and publish the sanitized policy outcome before checking for absent
  A setup; a dispatch before any secret is stored validates policy readability
  and admission without credential exposure. Verified by: AC-01;
  `TestBR460_admission_and_environment_matrix`.
- **BR-461 v1** — Protected environment secrets supply dedicated synthetic-test
  account A's token, exact identity allowlist, drive selectors/allowlist and
  pre-provisioned private probe prefix/journal anchor reference. Tokens have the
  provider's product-wide `drive` scope only; v1 adds no identity scope.
  Scope alone does not bound drive access.
  Values are never workflow inputs, repository variables or artifacts. Private
  setup records token expiry and rotation instructions; CI never refreshes tokens.
  Missing A setup refuses admission. B may be provisioned later: every B-dependent
  qualification item with B absent reports exactly `pending setup`, with zero
  calls for that item, including A-side received discovery (the specific B-share
  lookup calls only), and never success. A's complete reachable-drive enumeration
  is always performed, including received test drives.
  A-only qualification proceeds. V1 makes no B-dependent mutation/probe even when
  B exists; every such item reports exactly `deferred in v1`, never success or
  `pending setup`. A present B token, if admitted, is
  used only for its identity/drive-boundary checks under BR-465, isolated from
  A's probe. No bearer, browser-login or OAuth-callback secret is required by v1.
  The first 401 on identity/admission or expected-access routes stops without
  retry using only `ACCEPTANCE_TOKEN_INVALID_OR_ACCESS_LOST: token invalid or
  access lost; verify test-drive access or replace the affected account token
  in the protected real-acceptance environment and update its expiry setup record`.
  A deliberately asserted denial is classified as that assertion, not a token
  failure. Verified by: AC-02; `TestBR461_setup_pending_B_and_token_failure`.
- **BR-462 v1** — Credentials, account identifiers, fixture IDs/names/paths,
  hostnames, private URLs, cursors, ETags, cookies, raw responses/errors and
  content never cross into logs, artifacts, job outputs or public summaries.
  Only schema-validated allowlisted fields cross the private probe boundary;
  every public value is an enum, bounded number, SHA, run/attempt ID or date,
  never a free-form string. Masking alone is insufficient. The bearer is sent
  only to the fixed provider API origin; storage hops carry no Authorization
  or Cookie header and are admitted only under BR-192's existing redirect rule.
  Install/build run without secrets; runtime
  mounts secrets read-only outside checkout/build contexts/caches. Private state
  is owner-only, tracing/raw subprocess output is disabled, and teardown removes
  local credentials/state while execution remains available. Verified by: AC-03;
  `TestBR462_secret_lifetime_and_evidence_canaries`.
- **BR-463 v1** — `.github/workflows/real-acceptance.yml` has only
  `workflow_dispatch`, with one required choice input `mode`, default and sole
  allowed value `qualification`. It has top-level `permissions: {}`, fixed
  concurrency group `real-acceptance-fixtures`, `cancel-in-progress: false`, and
  exactly two hosted `ubuntu-24.04` jobs. `real-acceptance` uses the protected
  environment, permissions exactly `{contents: read, actions: read}`, timeout
  45 minutes; `acceptance-evidence` needs it, uses `always()` under the canonical
  main dispatch guard, no environment/account secrets, timeout 5 minutes, and
  exactly `{contents: read, actions: read, issues: write}`. The only admitted
  actions are `actions/checkout@11bd71901bbe5b1630ceea73d27597364c9af683`,
  `actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02` and
  `actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093`,
  using the SHAs already pinned in this repository.
  Checkout uses `github.sha` with no persisted credentials;
  install/build precede secret materialization. No free-form ref, endpoint,
  command, reset or target input exists. Neither job grants contents/package/
  id-token write. Pending replacement is cancelled/blocked, never qualification
  success. No schedule, release trigger, reusable call or `release.yml` change
  is introduced. Verified by: AC-04; `TestBR463_closed_qualification_workflow`.
- **BR-464 v1** — The bounded account-A probe tests complete reachable-drive
  enumeration, journal-anchor read/write/exact read-back, share/trash/version
  routes where testable using A alone, and timestamp setter/exact read-back on
  synthetic owned items. Fixed concrete routes and ownership/read-back predicate
  logic live in reviewed public probe code; no route or predicate is read from
  secrets. Identifiers, names, paths, values and raw responses stay private;
  public output uses only fixed route aliases.
  Unsupported/unavailable operations report `not qualified` independently;
  B-dependent routes report BR-461's status rather than borrowed A-only success.
  Journal-write uncertainty is tested against the double and read-reconciled
  privately in Real if encountered, never deliberately induced on the provider.
  No full fixture journal, baseline or product/client run is performed.
  Verified by: AC-05; `TestBR464_A_only_route_qualification`.
- **BR-465 v1** — Before fixture access or mutation, each admitted token's
  complete reachable-drive set equals its protected test-drive allowlist,
  including every page and any intentionally received test drive. Extra, missing, ambiguous or
  truncated inventories fail closed: this equality is the safety property.
  The identity source is the account/user fields of the fixed public-code route
  `GET /2/drive/init?with=drives`, if the probe qualifies those fields with the
  `drive`-only token. Available identity must match its protected exact allowlist;
  unavailable identity reports `not qualified` and does not block other probes
  when complete reachable-drive equality passes. No extra scope is requested.
  The bounded identity/enumeration probe is the sole exception permitted before
  enumeration is qualified; it qualifies
  the route and terminal-page/completeness predicate, never relies on a setup
  assertion as a substitute. Unavailable enumeration qualification reports
  `not qualified` and blocks dependent access/mutation, leaving only safe independent boundary
  checks. Verified by: AC-06; `TestBR465_identity_and_reachable_drive_equality`.
- **BR-466 v1** — Every probe write, including journal, share, version and
  cleanup changes, is confined to a fixed protected A-owned probe prefix and
  verified descendants; exact target identity/ownership/ancestry is checked before use.
  The pre-provisioned journal anchor is a dedicated disposable probe slot within
  that prefix, with a protected known initial state; other anchor data is untouched.
  The anchor's known initial state covers content and live metadata, not version
  history or trash entries. Version/share/trash probes use only probe-created
  disposable children, removable by the already-observed item-to-trash route;
  they never depend on newly qualified version deletion or trash purge to
  restore the anchor. Retained child history/scoped trash is reported separately;
  unsupported deletion/purge reports `not qualified`, never successful erasure.
  When identity is `not qualified`, before the first probe write the run reads
  the provider owner field of the anchor and of the prefix root; each must equal
  exactly the user field of the protected A identity allowlist. If either
  mismatches or is unavailable, every new probe write is blocked and only
  read-only probes run. Teardown of items already verified as probe-created stays
  allowed within the existing proven-state bounds.
  Before a write, retain a bounded private intent with exact target, expected
  state and dispatch status; a definite result and read-back precede dependence.
  An uncertain write is never replayed or recreated by name. Only bounded reads
  of its exact reference may reconcile it; for a create whose response was lost,
  that reference is the verified parent ID plus the run-unique name recorded in
  the intent, used only for read-only reconciliation, never another create.
  Unresolved state stops dependent writes.
  Always-run teardown removes probe-created items, versions, shares and scoped
  trash where qualified, otherwise trashes the disposable child using the
  observed route, and restores the anchor's known initial state using only
  proven state and reserved bounds. No drive-wide purge or blind cleanup retry is allowed.
  A child verified trashed at its exact reference is known disposal state;
  unsupported history deletion/purge does not make that state unresolved or
  block a later run. Unverified disposal remains incomplete cleanup.
  Uncertain cleanup or runner loss is reported as unresolved, never clean;
  a later invocation cannot repeat writes over unresolved state without a
  separately reviewed reconciliation procedure. Every new run first reads the
  fixed prefix and anchor: residual live probe data, unresolved scoped trash,
  unexpected anchor state or ambiguous ownership blocks mutations, never
  triggers automatic repair.
  Verified by: AC-07;
  `TestBR466_probe_write_uncertainty_and_cleanup`.
- **BR-467 v1** — The serial direct-call operator reserves counters and pace
  before each request attempt, including admission, redirects/storage hops,
  reconciliation and cleanup. Across admitted tokens combined it sends at most
  50 requests per rolling 60 seconds, with at least 1,200 ms after the prior
  attempt terminates and a 60-second quiet start. Its ledger survives subprocess
  boundaries; operator loss ends the execution. Each attempt has a 5,000 ms
  timeout covering send through terminal body completion or abort, including
  request uploads and response bodies. A reserved attempt costs 6,200 ms
  (spacing plus full timeout), with every redirect hop charged separately.
  Before a multi-attempt action starts, reserve its entire maximum including
  bounded reconciliation and cleanup; unknown/unbounded routes are not dispatched.
  The counter rehearsal derives each concrete route's hop maximum before Real.

  | Phase-1 allocation | Attempt cap | Time cap |
  | --- | --- | --- |
  | Identity/enumeration, anchor and A-only route probes, including reconciliation | 128 | 900,000 ms, including 60,000 ms quiet start |
  | Reserved probe cleanup and final verification | 48 | 600,000 ms |
  | Whole operator | 176 | 1,500,000 ms (25 min) |

  Unused cleanup reserve never increases probe caps. The operator ceiling includes
  local work; stop business admission early enough to preserve cleanup.
  Preparation is at most 10 minutes, operator 25 minutes, runtime finalization
  5 minutes, plus 5 minutes of job overhead margin: runtime job 45 minutes;
  isolated evidence job 5 minutes.
  These caps/time reserves refuse
  N+1 and any action whose worst case cannot fit before dispatch. Pacing occurs
  only before the operator's own direct calls; no wait enters a product request,
  and no product request/deadline/observer hook is changed. No automatic write
  or whole-run retry or ceiling seeking occurs. A 429 stops new qualification
  work and is recorded; cleanup remains bounded and obeys the same pace, with
  no retry of the rate-limited call. Before cleanup after a 429, spend a 60-second
  quiet period from its reserve. A cleanup-call 429 is definite non-execution,
  never an uncertain write or successful cleanup. Verified by: AC-08;
  `TestBR467_direct_call_pacing_and_budget_bounds`.
- **BR-468 v1** — Monotonic per-route direct-attempt latency starts after
  pacing admission and ends at terminal response/error/body completion. Report
  fixed method/route alias, counts, success/timeout/error/429 counts, arithmetic
  mean, min/p50/p95/p99/max and buckets `[0,100)`, `[100,500)`, `[500,1000)`,
  `[1000,2500)`, `[2500,5000)`, `[5000,+inf)` in milliseconds. Pacing waits are
  separate and excluded. Each pre-send failure/cancel settles once; timeouts
  are censored, not provider response time; nearest-rank percentiles use all
  terminal samples. No-sample routes say `not measured`. Any 429 or contradiction
  is a measured result to be addressed in the next F-057 version, with no silent
  budget/contract increase. A contradiction is a violated asserted ownership,
  completeness, read-back or prefix-confinement predicate; an explicitly
  unsupported route is classified separately as not qualified.
  Publish the maximum request count observed in any rolling 60-second window
  across all tokens/hops; the cap is not proof of achieved 50-per-60-second
  throughput. Mark each percentile `low sample` when its nearest-rank index is
  the maximum sample (including p95/p99 at ten samples).
  No latency pass threshold or extra sampling requests
  are introduced. Verified by: AC-09; `TestBR468_direct_route_metrics`.
- **BR-469 v1** — Runtime uploads only
  `real-acceptance-summary-<run_id>-<run_attempt>-<SHA>/summary.json`, with 30-day
  retention, containing a fixed bounded schema of phase-1 results and public
  provenance. The isolated publisher independently verifies the canonical repo,
  fixed workflow path, main ref, dispatch event, runtime job/attempt and artifact
  run/head-SHA binding using Actions API metadata. Derive the artifact's attempt
  independently: its API `created_at` must fall within the runtime job's
  `[started_at, completed_at]` window from that run attempt's jobs metadata,
  with exactly one matching runtime-job window across the run's attempts and
  that window belonging to the current attempt. Missing, incomplete or ambiguous
  windows refuse publication; artifact names/JSON cannot supply this binding.
  The SHA must be proven reachable from current canonical main.
  A name or self-attesting JSON is not
  provenance. Missing/mismatched/unavailable provenance or invalid/oversized schema
  fails closed. Valid partial results may be published from a failed runtime,
  preserving its failure status. Publisher executes no artifact content, uses
  built-in runtime modules without dependency install, and has only the job
  token. It renders fixed fields to workflow summary and fixed destination #87
  only while open; a closed #87 gets no comment. Unreadable ticket state or
  publishing failure fails evidence completion, never retries provider writes.
  Each record includes date, command, actual-main SHA, run/attempt and unique
  `87-qualification-<run_id>.<run_attempt>-real-acceptance-workflow` identifier;
  run ID and attempt make it unique. Verified by: AC-10;
  `TestBR469_publisher_provenance_and_fixed_destination`.
- **BR-470 v1** — Normal secret-free PR CI runs the actual phase-1 Make/Compose
  launcher, admission, probe, metrics, sanitizer, publisher and finalizer end to
  end against provider/GitHub policy/Actions/evidence doubles, using synthetic
  credentials and Git state. Success, refusal, failure, uncertain write/cleanup,
  cancellation and restart refusal paths are rehearsed before Real. Substitution
  is confined to the external probe/test composition; the shipped product gains
  no origin, TLS or CA override. Calling only internals or bypassing admission
  does not satisfy rehearsal. Verified by: AC-11;
  `TestBR470_whole_qualification_procedure_rehearsal`.
- **BR-471 v1** — Phase-1 docs describe placeholder setup, A-then-B provisioning,
  identity/drive boundaries, fixed prefix/anchor, bounds, result schema and safe
  failure/reconciliation instructions. Create `real-acceptance` explicitly with
  its main-only deployment policy before storing any secret; do not rely on
  implicit environment creation. Run the secret-free policy/admission dispatch
  of BR-460 before provisioning A. Qualification completion is distinct from
  full real acceptance: all supported A-only probe assertions and cleanup must
  pass for runtime success; measured unsupported routes or B `pending setup` /
  `deferred in v1`
  remain explicit and never count as qualified or full acceptance. Admission
  failure, contradiction/429, assertion failure, uncertainty, timeout or incomplete
  cleanup makes runtime unsuccessful; valid partial evidence remains publishable.
  No cold/warm or release-activation claim is emitted. Pending records link to
  phase-1 evidence; reusable measured facts are curated in a reviewed observation
  update, with no per-run repository files. Phase-1 evidence cannot close #75 or
  the whole #87 objective. Verified by: AC-12;
  `TestBR471_phase1_records_and_result_status`.

## Acceptance criteria

All tests named below are planned for the implementation PR. **Double** means
normal secret-free PR CI (`make test`/`make check`); **Real** means the protected
qualification dispatch on actual main after AC-11 rehearsal. No test/run result
is claimed by this draft. Fault injection occurs only on the double.

- **AC-01 (BR-460, BR-015 v8)** — Given parsed workflows and synthetic clean,
  dirty, stale/mismatched main, canonical/fork, event/ref and environment-policy
  cases, When admission/policy runs, Then only the canonical current-main
  protected dispatch admits credentials; all refusals make zero provider calls.
  Policy inspection/outcome publication precedes absent-A refusal, including
  readable, unreadable and missing environment/branch-policy endpoint cases.
  Mutations cover environment shorthand/object names outside the allowed job,
  acceptance secrets in other steps/jobs/workflows, `toJSON(secrets)`, dynamic
  `secrets[...]`, inheritance/reusable calls, arbitrary checkout and excessive
  permissions. Verified by **Double** `TestBR460_admission_and_environment_matrix`
  and `TestBR015_v8_acceptance_secret_policy` in
  `tests/real-acceptance/policy.test.ts`; **Real** environment-policy and
  actual-main admission outcomes from the qualification launcher.
- **AC-02 (BR-461)** — Given complete A setup, absent A, absent/later B and
  expired/revoked tokens, When setup and boundary admission execute, Then
  absent A refuses, absent B makes every B-dependent item exactly `pending setup`
  with zero item calls while A-only probes proceed, present B makes every
  B-dependent item exactly `deferred in v1` (never success or `pending setup`),
  and the first unexpected
  401 stops with the fixed diagnostic and no retry/raw error. Expected denials
  remain denial assertions; no B-dependent real probe is enabled by v1.
  Verified by **Double** `TestBR461_setup_pending_B_and_token_failure` in
  `tests/real-acceptance/entry.test.ts`; **Real** sanitized setup/status outcomes.
- **AC-03 (BR-462)** — Given invalid external secret/state paths and planted
  credential/private-identifier canaries in every raw result/error, When the
  launcher, build, probe and publisher run, Then path refusals precede runtime,
  install/build cannot read secrets, runtime receives only admitted files,
  private state is owner-only and removed at finalization, and every public
  output omits canaries and admits no free-form values. On every hop of the
  double, the bearer is confined to the fixed API origin; storage hops omit
  Authorization/Cookie and redirects satisfy BR-192 or are refused before send.
  Verified by **Double**
  `TestBR462_secret_lifetime_and_evidence_canaries` in
  `tests/real-acceptance/entry.test.ts`; **Real** sanitized finalizer outcome.
- **AC-04 (BR-463, BR-460)** — Given workflow mutations and concurrent synthetic
  dispatches, When contract/orchestration validation runs, Then exactly the
  qualification choice, two jobs, pinned steps, guards, permissions, concurrency
  and timeouts are admitted; schedule/release/free-form mode mutations refuse,
  pending replacement is cancelled/blocked, and `release.yml` remains unchanged.
  Verified by **Double** `TestBR463_closed_qualification_workflow` in
  `tests/real-acceptance/policy.test.ts`; **Real** qualification dispatch job
  metadata, with no release run requested.
- **AC-05 (BR-464)** — Given protected A-only synthetic targets and supported,
  unavailable and contradictory route variants, When the probe runs, Then
  journal anchor read/write/exact read-back, A-only share/trash/version routes
  and timestamp setter/read-back each get independent qualified/not-qualified
  results without a fixture baseline or product process; version/share/trash
  probes use disposable children, never the anchor. Rehearsal asserts that
  no route or predicate is read from secrets. No A result qualifies
  B-to-A sharing. Verified by **Double** `TestBR464_A_only_route_qualification`
  in `tests/real-acceptance/qualification.test.ts`; **Real** the same bounded
  A-only probe, publishing only fixed route aliases/results.
- **AC-06 (BR-465)** — Given exact and mismatched identity allowlists, paginated
  reachable inventories, extra/missing drives, ambiguous/truncated pages and
  unavailable identity fields or enumeration/completeness predicate, When boundary
  qualification runs with `drive` scope only, Then complete set equality enables
  fixture access only with matching identity when available; unavailable identity
  from the fixed init route reports `not qualified` without blocking other probes.
  Identity mismatch or unavailable/unequal enumeration blocks access; no protected
  setup assertion substitutes for enumeration. B absence
  does not trigger B or A-side B-share lookup calls; A's complete reachable-drive
  enumeration, including received test drives, always runs. Verified by **Double**
  `TestBR465_identity_and_reachable_drive_equality` in
  `tests/real-acceptance/qualification.test.ts`; **Real** bounded identity and
  complete reachable-drive enumeration before A probe mutations.
- **AC-07 (BR-466)** — Given foreign/ambiguous targets and injected loss before
  and after every intent, dispatch, read-back and cleanup boundary, When the
  actual probe/finalizer executes and a restart is attempted, Then only verified
  prefix-owned targets are touched, uncertain writes are never replayed,
  cleanup uses exact references, unresolved state refuses restart mutations,
  and lost/uncertain cleanup is never reported clean. A lost create response is
  reconciled read-only by verified parent ID plus intent's run-unique name.
  With identity `not qualified`, an anchor or prefix-root owner field that
  mismatches the allowlisted A user field or is absent before the first write
  yields zero probe write attempts and the run reports read-only probes only.
  Unsupported version deletion/purge falls back to verified child trashing,
  reports the retained history/trash and leaves the anchor restorable; known
  disposal permits restart, unresolved disposal blocks it. Verified by **Double**
  `TestBR466_probe_write_uncertainty_and_cleanup` in
  `tests/real-acceptance/cleanup.test.ts`; **Real** qualified removal or verified
  child trashing with retained-state reporting and anchor restoration, or explicit uncertainty.
- **AC-08 (BR-467)** — Given virtual time, redirects, timeout/429, counter N+1
  and insufficient remaining time for a write plus cleanup, When direct-call
  admission runs, Then all hops share the rolling-window ledger, quiet start
  and spacing, no action starts without its worst-case reservation, stage/global
  exhaustion sends nothing further, and cleanup retains BR-467's reserve. A 429
  stops new qualification and is not retried; cleanup first spends a 60-second
  quiet period from its reserve, and cleanup 429 means definite non-execution.
  No product is driven and no product-request wait/hook is installed.
  Verified by **Double**
  `TestBR467_direct_call_pacing_and_budget_bounds` in
  `tests/real-acceptance/metrics.test.ts`; **Real** direct-call counters,
  pacing-wait totals and capped probe outcomes.
- **AC-09 (BR-468)** — Given scripted terminal durations, pre-send failures,
  cancellation, no-sample routes and censored timeouts, When metrics settle,
  Then each attempt counts exactly once and means, nearest-rank percentiles,
  buckets, low-sample markers, maximum rolling-60-second request count and
  separate waits match expected values, without claiming achieved cap throughput.
  A 429/contradiction remains measured failure, never an inferred ceiling or
  budget increase. Verified by
  **Double** `TestBR468_direct_route_metrics` in
  `tests/real-acceptance/metrics.test.ts`; **Real** sanitized direct-route
  distributions on success and failure, explicitly distinct from #77 runs.
- **AC-10 (BR-469, BR-462, BR-463)** — Given valid/partial summaries and forged
  same-name artifacts from wrong repo/workflow/event/ref/SHA/attempt/job, failed
  provenance APIs, malformed schemas, open/closed/unreadable #87 and publish
  failure, When the isolated publisher runs, Then only independently validated
  current-attempt summaries reach fixed rendering/destination; artifact creation
  times outside or ambiguously inside runtime-job windows, including incomplete
  attempt metadata, refuse publication. Free-form public values refuse validation.
  Failed runtime remains failed, closed tickets get no comment, and any validation/state failure
  fails evidence completion. No account secrets, artifact execution or provider
  retry occurs. Each record uses exactly
  `87-qualification-<run_id>.<run_attempt>-real-acceptance-workflow`, with distinct
  run IDs or attempts producing distinct identifiers. Verified by **Double**
  `TestBR469_publisher_provenance_and_fixed_destination` in
  `tests/real-acceptance/evidence.test.ts`; **Real** provenance-checked artifact,
  workflow summary and an open-#87 comment, if applicable.
- **AC-11 (BR-470, BR-015 v8)** — Given a normal PR checkout with synthetic
  secrets/services, When `make real-acceptance MODE=qualification` and
  `make real-acceptance-evidence` are driven through the actual launcher under
  `make test` with a stand-in Docker CLI via `DOCKER=<fake>`, following
  `tests/dev-environment.test.ts` (the dev container has no Docker socket), Then
  admission, all probe routes, timing, sanitizer, publication
  and cleanup complete end to end on success and every defined failure/restart
  refusal path with zero external provider requests and no prompt. Verified by
  **Double** `TestBR470_whole_qualification_procedure_rehearsal` in
  `tests/real-acceptance/rehearsal.test.ts` and
  `TestBR015_v8_acceptance_secret_policy`. **Real:** real Compose execution is
  exercised only on Real; successful PR-CI rehearsal is required before requesting
  the real phase-1 procedure.
- **AC-12 (BR-471)** — Given phase-1 docs, pending records and supported,
  unsupported, B-absent and B-present, contradictory and uncertain outcomes, When content
  checks and status rendering run, Then BR histories/test references match this
  version, docs cover setup/bounds/safe recovery, status preserves measured
  limitations, environment creation/main-only policy and a secret-free admission
  dispatch precede secret storage,
  B-dependent items report `pending setup` when B is absent and
  `deferred in v1` when B is present (never success), and no result claims full
  acceptance, #75/#87 closure or activation.
  Verified by **Double** `TestBR471_phase1_records_and_result_status` in
  `tests/real-acceptance/records.test.ts`; **Real** sanitized actual-main
  qualification evidence and a reviewed dated observation update linked to it.

## Decisions

- **D1 — Phase 1 only (87-decision-2-owner, 2026-11-29).** Deliver the protected
  boundary, qualification-only workflow, isolated publisher and minimal A-only
  probe. Reject implementing later phases before provider measurements: doing so
  assumes unqualified routes and budgets. Only BR-015 changes an existing rule
  (v7 → v8); all fixture, recording, consumer and release-rule bumps are dropped.
- **D2 — Bound direct calls, never product traffic.** BR-467's bounds are probe
  policy, not a change to product deadlines.
  The first allocation fits `128 × 6,200 + 60,000 = 853,600 ms`; cleanup fits
  `48 × 6,200 = 297,600 ms`, or `357,600 ms` with the post-429 quiet period,
  within its 600,000 ms reserve. No baseline, consumer, measurement-run or release
  budget exists in v1.
  Reject the former 1,000 ms service-time premise and product-hook pacing:
  neither is established by measurement, and v1 does not drive product traffic.
- **D3 — Minimal journal qualification and safe probe cleanup.** Use the protected
  provider-side disposable anchor in the fixed prefix to measure direct
  read/write/read-back; use disposable probe-created children for A-only
  version/share/trash routes, with observed item-to-trash disposal as fallback.
  Keep only bounded probe intents
  privately for this execution; this is not the future durable fixture operator.
  Permit only read-only lost-create reconciliation by verified parent ID plus
  intent's run-unique name; reject blind name-based recreation,
  blind uncertain-write retries and general journal
  compaction implementation before measured support. Any inability to reconcile
  or clean up is explicit evidence and blocks further dependent mutation.
- **D4 — Publisher privilege separation.** Runtime writes a 30-day sanitized
  artifact; a different job without account secrets verifies provenance and
  comments only on open #87. Retain current-run validation even for failure
  evidence; no prior-evidence record is required for the first qualification.
  Reject runtime issues-write and caller-selected destinations. Durable facts
  enter `docs/observations/kdrive-api.md` only through reviewed curation.
- **D5 — Secret-free preparation.** Disposable hosted runners use pinned
  Actions and locked repository dependencies installed with lifecycle scripts
  disabled before secret admission. Validate pristine selected code/configuration
  before materialization. No runtime install/pull, shared runtime cache or
  published SDK dependency resolution is needed. Dedicated identities plus exact
  reachable-drive equality bound the residual exposure of trusted runtime code.
- **D6 — What v2 must settle from measured facts.** A later reviewed/frozen
  F-057 version must choose fixture/journal protocols, cleanup/restart semantics,
  baseline allocation, consumer/client matrix, independent timestamp expectations,
  product-call pacing and measurement budgets, schedule and release/activation
  policy. It needs qualified concrete route/hop/completeness and ownership
  predicates, journal read-back/uncertainty behavior, A-only share/trash/version
  and setter results, latency distributions, all 429/contradictions and cleanup
  outcomes. B-to-A facts remain unmeasured until separately qualified. No v1
  result silently authorizes those later operations or reuses old budget arithmetic.

## Open questions

## Stress-test
- 87-spec-review-1-opus F1 (major) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-1-opus F2 (major) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-1-opus F3 (major) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-1-opus F4 (major) — retained — The phase-1 workflow, qualification-only input, targets and evidence path are explicit; later phase delivery moves to a later version.
- 87-spec-review-1-opus F5 (major) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-1-opus F6 (major) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-1-opus F7 (minor) — retained — The protected A-owned anchor read/write/read-back and version-route qualification remain; general checkpoint retention/compaction is deferred.
- 87-spec-review-1-opus F8 (minor) — retained — Pending qualification replacement is cancelled/blocked, never success; AC-04 covers it.
- 87-spec-review-1-opus F9 (minor) — retained — D2 derives phase-1 preparation/operator/finalization bounds and the 40-minute runtime timeout.
- 87-spec-review-1-opus F10 (minor) — retained — Current-run provenance binds run/attempt/SHA; old artifacts cannot substitute and moving main refuses admission.
- 87-spec-review-1-opus F11 (minor) — retained — Only fixed open #87 receives a comment; a closed destination receives workflow summary only.
- 87-spec-review-1-opus F12 (minor) — retained — Product-wide drive scope, private token expiry/rotation instructions and the fixed unexpected-401 diagnostic remain.
- 87-spec-review-1-opus F13 (minor) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-2-opus F1 (major) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-2-opus F2 (major) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-2-opus F3 (major) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-2-opus F4 (minor) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-2-opus F5 (minor) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-2-opus F6 (minor) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-2-opus F7 (minor) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-2-opus F8 (minor) — retained — Each phase-1 BR has a named test and symmetric AC mapping after contiguous renumbering.
- 87-spec-review-2-opus F9 (minor) — moved out of v1 by 87-decision-2-owner
- Owner fact (2026-11-29) — retained — A-first/B-later setup remains; B-dependent items are pending setup with zero item calls while A-only qualification proceeds, without full acceptance or ticket closure.
- 87-spec-review-3-opus N1 (major) — moved out of v1 by 87-decision-2-owner
- 87-spec-review-3-opus N2 (minor) — retained — BR-463 and AC-04 link pending-run replacement coverage.
- 87-orchestrator-1 — moved out of v1 by 87-decision-2-owner
- 87-spec-decision-1-fable F1 (major) — retained — The dated public 60/min fact and 50/60s direct-call pacing remain; D2 prices full 5,000 ms direct-attempt timeouts, dropping the unmeasured mean allowance and all baseline budgets.
- 87-spec-decision-1-fable F2 (minor) — retained — The isolated publisher independently checks current artifact Actions-API workflow/event/main/ancestry/run-attempt provenance; no prior baseline attestation exists in v1.
- 87-spec-decision-1-fable F3 (minor) — retained — First-401 stop applies to admission/identity and expected access; asserted denials are exempt and use the fixed token-invalid-or-access-lost diagnostic.
- 87-spec-decision-1-fable F4 (minor) — retained — Complete reachable-drive enumeration and exact allowlist equality precede dependent access; unavailable qualification reports not qualified.
- 87-spec-decision-1-fable F5 (minor) — moved out of v1 by 87-decision-2-owner
- 87-spec-decision-1-fable F6 (minor) — retained — Every workflow rejects protected environment misuse, secret-object serialization, dynamic secret indexing and inheritance, including reusable calls.
- 87-spec-decision-1-fable F7 (minor) — moved out of v1 by 87-decision-2-owner
- 87-spec-decision-1-fable F8 (minor) — retained — V1 delivers only boundary/workflow/publisher/A-only probe and complete PR-CI rehearsal before real qualification; all later phases require a later spec version.
- 87-spec-review-5-opus F1 (major) — retained — V1 makes only serial direct operator calls; pacing precedes each direct attempt, never enters a product request, and metrics exclude waits. Product subprocess/client reservations move out of v1.
- 87-spec-review-5-opus F2 (major) — moved out of v1
- 87-spec-review-5-opus F3 (major) — retained — A-only progress is limited to qualification probes; B-dependent items are zero-call pending setup, with no manifest, baseline, measurement mode or cold-incomplete status.
- 87-spec-review-5-opus F4 (minor) — moved out of v1
- 87-spec-review-5-opus F5 (minor) — retained — D2 prices each remaining direct attempt at 1,200 + 5,000 ms and requires full action/reconciliation/cleanup fit before dispatch; AC-08 tests refusal.
- 87-spec-review-5-opus F6 (minor) — moved out of v1
- 87-spec-review-5-opus F7 (minor) — retained — Contiguous phase-1 BR/AC mapping includes BR-460 on AC-04; deferred consumer BRs and their AC headers are removed.
- 87-spec-review-5-opus F8 (minor) — moved out of v1
- 87-spec-review-6-opus F1 (major) — retained — Fixed routes and predicate logic live in reviewed public probe code; private values remain protected, public output uses fixed aliases, and AC-05 asserts no route or predicate comes from secrets.
- 87-spec-review-6-opus F2 (minor) — retained — Moved binding caps, time reserves and timeout into BR-467; D2 retains rationale and budget arithmetic.
- 87-spec-review-6-opus F3 (minor) — retained — The 5,000 ms timeout covers send through terminal body completion or abort, including uploads and response bodies.
- 87-spec-review-6-opus F4 (minor) — retained — B-present dependent items report exactly `deferred in v1`, never success or `pending setup`; AC-02 and AC-12 cover both B states.
- 87-spec-review-6-opus F5 (minor) — retained — Received discovery means only specific B-share lookup calls; A's complete reachable-drive enumeration always runs, including received test drives.
- 87-spec-review-6-opus F6 (minor) — retained — Fixed the publisher identifier to `87-qualification-<run_id>.<run_attempt>-real-acceptance-workflow`; AC-10 checks its format and run/attempt uniqueness.
- 87-spec-review-6-opus F7 (minor) — retained — AC-11 uses a stand-in Docker CLI through `DOCKER=<fake>` under `make test`; real Compose execution is exercised only on Real.
- 87-spec-decision-2-fable F1 (minor) — retained — Explicit main-only environment creation precedes secret storage; policy inspection and its public outcome precede absent-A refusal for a secret-free admission dispatch.
- 87-spec-decision-2-fable F2 (minor) — retained — Bearers stay on the fixed API origin; storage hops omit Authorization/Cookie and obey BR-192, asserted on every double hop.
- 87-spec-decision-2-fable F3 (minor) — retained — Identity uses qualified account/user fields of the fixed init route with drive scope only; unavailable identity is not qualified and does not block probes when complete reachable-drive equality passes.
- 87-spec-decision-2-fable F4 (minor) — retained — Version/share/trash probes use disposable children with observed trash disposal; anchor state excludes history/trash, and lost creates reconcile read-only by verified parent ID plus intent's run-unique name.
- 87-spec-decision-2-fable F5 (minor) — retained — Cleanup after 429 spends a reserved 60-second quiet period first; cleanup 429 is definite non-execution.
- 87-spec-decision-2-fable F6 (minor) — retained — Artifact attempt derives independently from API creation time in the uniquely matching runtime-job window across attempt jobs metadata; unavailable or ambiguous binding refuses publication.
- 87-spec-decision-2-fable F7 (minor) — retained — Public values are enums, bounded numbers, SHAs, run/attempt IDs or dates; free-form strings fail schema validation.
- 87-spec-decision-2-fable F8 (minor) — retained — Runtime timeout is 45 minutes with five minutes of overhead margin; only checkout, upload-artifact and download-artifact at existing repository SHAs are admitted.
- 87-spec-decision-2-fable F9 (minor) — retained — Metrics publish the maximum rolling-60-second request count and flag percentiles whose rank equals the maximum sample; the cap does not prove achieved throughput.
- 87-spec-review-8-opus N1 (minor) — retained — BR-466 and AC-07: with identity `not qualified`, writes require the target owner field to match the protected A identity; absent field blocks all probe mutations (read-only probes only).
- 87-spec-review-9-opus F1–F3 (minor) — retained — BR-466 and AC-07: the owner check runs on the anchor and prefix root before the first write, compares exactly to the allowlisted A user field, and a mismatch or absence blocks every new probe write; teardown of verified probe-created items stays allowed.
- 87-spec-review-10-opus F1 (minor) — rejected for v1 text, applied in tests — AC-07's "zero probe write attempts" already governs: an owner check failing before the first write leaves no probe-created item, so teardown performs no write (no anchor restore, no earlier-run cleanup); the AC-07 tests assert zero write attempts including teardown.
- 87-spec-review-10-opus F2 (minor, optional) — rejected — descendants are already covered by the BR-466 ancestry check; no change.
