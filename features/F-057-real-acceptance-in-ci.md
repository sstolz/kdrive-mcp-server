---
id: F-057
title: Automated real kDrive and MCP SDK acceptance in CI
ticket: "#87"
status: draft
version: 1
---

## Context

The owner decision of 2026-11-16 requires real API and client acceptance to run
without an owner action after one-time setup. This work starts after 1.0.
Affected users are maintainers operating acceptance and releases, contributors
whose normal CI rehearses it, and consumers relying on published artifacts.
This is security-sensitive: a public repository will execute code with real
account credentials. A strong spec approval and a strongest-tier decision pass
are required before freeze; the corresponding code reviews precede merge.
This draft neither freezes a contract nor authorizes provisioning or a run.

Repository baseline:

- [F-014](F-014-production-kdrive-adapter.md) v7, BR-211 v3, BR-212 v1 and
  BR-215 v2 define private hand-made fixtures, bounded recording, and actual-main
  acceptance. AC-25 and AC-26 pause on stdin. Its read-only adapter remains GET-only.
- [F-017](F-017-controlled-tree-mutations.md), BR-276 v1, and
  [F-018](F-018-upload.md), BR-287 v2, leave disposable fixtures for manual cleanup.
- [F-010](F-010-oauth-proxy.md), [F-012](F-012-authenticated-http.md), and
  BR-171 v3 provide real upstream OAuth over a synthetic drive. The current
  `http-acceptance` launcher serves until stopped and is not an automated check.
- [F-050](F-050-info-size-and-modification-time.md) AC-09 remains real-environment
  qualification. Its script permits an absent received item and does not require
  independently known folder metadata. The #75 carry decision of 2026-11-24
  requires all three item classes here.
- [F-011](F-011-pre-merge-quality-gates.md) isolates dependency execution from
  analysis secrets. [F-015](F-015-self-hosted-runner.md)'s original self-hosted
  policy was superseded for normal CI by BR-225 v3: current jobs use hosted
  `ubuntu-24.04`. Its self-hosted acceptance workflow is disabled in the
  canonical repository. This ticket does not reactivate it.
- [F-056](F-056-github-release.md) extends the closed release workflow through
  final Release publication. Its explicit version/SHA go remains required.
- [API observations](../docs/observations/kdrive-api.md) evidence version upload
  behavior but explicitly leave sharing unmeasured. They establish neither
  safe share/journal/trash operations or an independent timestamp oracle.

The #77 decision of 2026-11-24 retains the 5,000 ms request deadline and calls
for measurement here before its separate idempotent-read retry change. A retry
implementation belongs to #77, not F-057. No claim of a non-flaky real run is
possible from the workstation measurements alone.

## Scope

The following table accounts for every ticket item. Rule statements and ACs
below are normative; filenames of new tests and targets are planned contracts.

| Ticket item | Rules | Acceptance |
| --- | --- | --- |
| Two dedicated accounts, no personal data, one-time provisioning | BR-460–BR-462 | AC-01–AC-03 |
| Idempotent bootstrap, complete private manifest, cleanup and trash | BR-463–BR-465, BR-212 v2 | AC-04–AC-06, AC-13 |
| Replace AC-25 prompt with B's revoke/recreate API sequence | BR-466, BR-215 v3 | AC-07 |
| Replace AC-26 prompt with version upload | BR-467, BR-215 v3 | AC-08 |
| MCP SDK clients: published npx, published image, HTTP | BR-468, BR-171 v4, BR-215 v3 | AC-09–AC-10 |
| Phase-1 provider operations and timestamp qualification | BR-469, BR-474 | AC-12, AC-18 |
| Three measurement runs; release gating disabled pending owner decision | BR-477–BR-478 | AC-14, AC-19 |
| Dispatch, schedule, pre-release; no PR/fork secrets | BR-460–BR-462, BR-470, BR-015 v8, release-rule versions below | AC-01–AC-03, AC-14 |
| Bounded execution, sanitized evidence, latency distribution | BR-471–BR-473, BR-211 v4 | AC-11–AC-13, AC-15 |
| F-050 AC-09 carry and #75 closure evidence | BR-474; BR-436 v1, BR-437 v1 unchanged | AC-12, AC-15 |
| Version affected BRs and owner-run documentation | All versioned rules, BR-475 | AC-16 |
| Whole procedure rehearsed in this ticket's PR | BR-476 | AC-17 |

Implementation includes scripts, Make/Compose launchers, pinned SDK tooling,
workflow policy validators and characterization tests of touched launchers before
changes. Runtime harness code stays outside the published package. Prepare
pending BR records, feature-index, capability-map and Unreleased updates in the
implementation PR; acceptance markers follow AGENTS.md §6. Only this feature
file is authored in the present spec phase.

### Out of scope

- Real headless provider OAuth login is moved to #152 (owner decision,
  2026-11-29). This includes browser automation and dependencies, real provider
  discovery/registration/login/consent/code exchange/refresh sequences, page and
  challenge qualification, login credentials, upstream OAuth application and
  callback provisioning, public HTTPS/TLS callback infrastructure, proxy signing
  secrets used only for that login, browser network budgets and login workflow
  steps. Q2's real callback arrangement is moot here and belongs to #152.
  Existing OAuth-proxy checks that require no real provider login remain in
  scope; their synthetic upstream evidence is labelled separately.
- Interactive GUI client automation. The ticket explicitly selects SDK clients
  over stdio and HTTP; SDK evidence replaces the manual operational matrix for
  this procedure, and never establishes compatibility with each named GUI app.
  Historical real-client evidence in F-012 AC-21 remains historical.
- Production authentication changes, new production API-origin overrides,
  weakening TLS/SSRF/allowlist/PKCE controls, CAPTCHA bypass or 2FA bypass.
- #77's read retry, increasing deadlines, hiding timeouts with whole-run retries,
  rate-limit discovery and load testing. These would alter product behavior or
  seek provider limits rather than measure bounded acceptance.
- Automatically replacing committed API recordings on every run. Existing
  recording remains a separately invoked qualification tool; normal acceptance
  exports summary evidence only. BR-211 still needs the version below because
  its credential provenance and timing summary are affected.
- Personal accounts, real user content, broad drive/trash erasure, new tickets,
  release publication without the existing exact-pair owner go, and changing
  the existing Sonar or privacy-scan secret policy.

## Business rules

### Versioned acceptance and CI contracts

Each delta retains the existing rule's purpose and all clauses not explicitly
changed here. The implementation updates its History and tests with this version.

- **BR-211 v4** (from v3) — Recording accepts the automatically produced BR-212
  private manifest and environment-provisioned credential under BR-460–BR-462;
  its optional invocation retains 200 GET attempts, 600,000 ms, 32-page cap,
  complete pagination and sanitized recording validation. Its summary adds the
  BR-472 distribution, distinguishing request hops from exchange duration.
  Recordings are never attached to automated real-acceptance evidence.
  Verified by: AC-11, AC-16.
- **BR-212 v2** (from v1) — All five kDrive launch modes, including info,
  write and upload, retain pre-Docker path/symlink/entry validation and the
  read-only two-file consumer mount. CI materializes A's token and the generated
  manifest outside the checkout after build; B's credential is available only
  to the fixture operator, never to the product process. No other secret is
  added to that two-file directory. Verified by: AC-02, AC-04, AC-16.
- **BR-215 v3** (from v2) — Navigation acceptance runs noninteractively, preserving
  F-014 AC-23–AC-26 assertions, 400 GET attempts, 900,000 ms and timeout failure.
  BR-466/467 replace the two prompts through a separately bounded operator;
  operator mutations never pass through the GET-only adapter. BR-468 replaces
  the local compiled-CLI-only smoke with an explicitly identified client matrix.
  The summary adds BR-472 metrics. Actual-main validation uses a clean checkout,
  freshly fetched canonical main and equality to the selected SHA immediately
  before secret admission; no branch input can bypass it. Rehearsal alone uses
  synthetic Git state. Verified by: AC-01, AC-07–AC-09, AC-11, AC-17.
- **BR-276 v2** (from v1) — The two F-017 acceptance phases, single disposable
  write root, audit assertions, 200 attempts and 600,000 ms remain; the root is
  selected from the verified bootstrap manifest without an owner prompt, and
  BR-465 automatically cleans it and its trash after success or failure.
  Actual-main and secret controls follow BR-215 v3/BR-212 v2.
  Verified by: AC-06, AC-09, AC-13, AC-16.
- **BR-287 v3** (from v2) — The current F-018 sequence, including v2's NFC/NFD
  steps, retains 100 attempts, 300,000 ms and 1,048,576 uploaded bytes; it uses
  the automated root and cleanup of BR-276 v2. No observed step is silently
  promoted into a provider guarantee. Verified by: AC-06, AC-09, AC-13, AC-16.
- **BR-171 v4** (from v3) — Add an explicit bounded automated HTTP acceptance
  mode over real fixture-scoped kDrive with the already supported token/bearer
  authentication, SDK checks and orderly shutdown. Preserve existing
  OAuth-proxy checks without a real provider login, using a synthetic upstream
  where needed; these checks do not qualify real provider authentication.
  Existing synthetic-drive mode remains distinctly labelled and cannot satisfy
  real-drive acceptance. Preserve secret-file refusal, external secrets/state
  validation and loopback-only host publishing. A dedicated CI overlay supplies
  A's separate read-only kDrive mount without widening the legacy secret
  directory. Only credentials required by the selected supported mode are
  admitted; proxy checks use synthetic setup, not real login/callback secrets.
  Emit only sanitized reports, suppressing the address banner and arbitrary
  errors; state is private and temporary. Verified by: AC-02, AC-10, AC-17.
- **BR-015 v8** (from v7) — Normal CI retains its job set, existing secret
  exceptions and mandatory gates; `make test` includes the entire secret-free
  BR-476 rehearsal. Policy tests additionally inspect every workflow for new
  acceptance-secret references, admitting them only in BR-460's protected jobs.
  No real acceptance job or environment is reachable from normal PR CI.
  Verified by: AC-01, AC-17.
- **BR-354 v5** (from v4) — The publishing guide adds the automatic pre-release
  acceptance gate, its disabled default and owner activation requirement,
  exact-SHA evidence, safe failure/rerun instructions and the
  published-versus-candidate distinction of D3. Existing version/SHA go and
  publication reconciliation remain. Verified by: AC-14, AC-16.
- **BR-355 v3** (from v2) — The dispatch-only release workflow adds exactly two
  jobs, `real-acceptance` and `acceptance-evidence`, to its closed job set;
  inputs, default dry run,
  top-level empty permissions and release concurrency remain.
  Verified by: AC-14.
- **BR-356 v4** (from v3) — With BR-478's gating switch enabled,
  `real-acceptance` needs successful `verify`, runs only for the canonical
  repository's main dispatch with `dry_run == false`, uses the protected
  acceptance environment and hosted `ubuntu-24.04`, timeout 100 minutes,
  permissions exactly `{contents: read, actions: read}`. `acceptance-evidence`
  needs `real-acceptance`, runs with `always()` under that same guard, has no
  environment, uses hosted `ubuntu-24.04`, timeout 5 minutes and permissions
  exactly `{contents: read, actions: read, issues: write}`. `publish-image`
  needs `verify`, `real-acceptance` and `acceptance-evidence`; only successful
  exact-SHA acceptance and evidence permit publication. Later dependencies
  remain transitive. With the switch disabled, both new release jobs are
  skipped and the existing verify/publication dependency policy is preserved;
  no skipped result is presented as acceptance success. No acceptance credential
  reaches publishing jobs. Verified by: AC-14–AC-15.
- **BR-357 v4** (from v3) — Existing release steps retain order. The new job
  checks out `github.sha` with full history and no persisted credentials,
  validates the original release inputs with `make release-check`, prepares
  dependencies without secrets, validates the protected environment, then runs
  `make real-acceptance` with always-run cleanup. It never executes code from
  `inputs.sha`; a mismatch refuses admission. `acceptance-evidence` has exactly
  pinned checkout of `github.sha` without persisted credentials, pinned download
  of the sanitized summary artifact from this run, and
  `make real-acceptance-evidence`; the publisher uses only built-in runtime
  modules and needs no dependency installation. Verified by: AC-14–AC-15, AC-17.
- **BR-358 v4** (from v3) — Existing closed step-input sets remain. The new job
  has only the BR-357 steps; release-check receives the existing verify-phase
  input set; the environment-check step receives only `GITHUB_TOKEN` by name;
  only the run/cleanup operator steps receive the acceptance secret-file
  provisioning inputs enumerated by BR-461. The evidence command receives only
  `GITHUB_TOKEN` from `github.token` and this run's fixed summary location;
  ticket destinations are constants, never caller inputs. No `secrets: inherit`, caller
  script, free-form command, branch or endpoint input is admitted.
  Verified by: AC-01–AC-03, AC-14.
- **BR-452 v2** (from v1) — When BR-478's switch is enabled, final Release
  publication additionally requires successful real acceptance for the exact
  release SHA through the strengthened dependency chain. Skipped, cancelled,
  inconclusive or failed acceptance or evidence blocks the first publication;
  old scheduled success cannot substitute for this dispatch's result. With the
  switch disabled, retain the existing publication/read-back dependencies and
  report that real acceptance is not gating. Verified by: AC-14.

### New rules

- **BR-460 v1** — Real credential admission is restricted to the canonical
  repository's clean, current-main checkout on a dedicated `workflow_dispatch`,
  a weekly schedule (`0 3 * * 1`, UTC), or the guarded pre-release dispatch job.
  All real paths use the protected `real-acceptance` GitHub environment with
  main-only deployment policy and no per-run approval. PR, PR-target, forks,
  tags, other refs/events and unverified environment policy admit no credential
  and make zero provider calls. Verified by: AC-01, AC-03, AC-14.
- **BR-461 v1** — One-time setup provisions accounts A (admin of its test
  drive) and B (shares from its separate test drive to A), their drive-scoped
  API tokens, the existing HTTP mode's bearer credential, account/drive selectors,
  identity allowlist, a pre-provisioned private journal anchor/reference and
  protected metadata provenance solely as environment secrets. Test content is
  synthetic. Secret identifiers are fixed configuration keys; values are never
  workflow inputs, repository variables or artifacts. Environment protection,
  journal anchor and any immutable timestamp-oracle fixtures belong to this
  single setup, not later manual fixture work. No real browser-login or OAuth
  callback secret is required. Verified by: AC-02–AC-03, AC-12, AC-16, AC-18.
- **BR-462 v1** — No credential, account identifier, fixture ID/name/path,
  hostname, private URL, cursor, ETag, cookie, authorization code, raw response
  or content appears in logs, artifacts, job outputs, summaries or observations.
  Only schema-validated allowlisted summary fields cross the private operator
  boundary; masking alone is insufficient. Command tracing and raw subprocess
  output are disabled. Secrets are mounted read-only outside the checkout only for consuming runtime
  steps after secret-free install/build, never in a build context or cache.
  Private files/state use owner-only access and are removed at teardown.
  Verified by: AC-02, AC-13, AC-15.
- **BR-463 v1** — A serial fixture operator discovers, creates or verifies the
  fixture inventory below and emits the private manifest only after all
  assertions succeed. Repeating a completed bootstrap preserves verified
  persistent IDs/counts and creates no duplicate. Conflicting, foreign,
  ambiguous or extra data fails closed without destructive repair.
  Verified by: AC-04–AC-05.
- **BR-464 v1** — Before a fixture mutation the operator durably records its
  intent and bounded reconciliation predicate; after a definite response it
  records its ACK. A timeout, disconnect or missing ACK is uncertain: halt
  dependent actions, inspect through bounded reads, and never replay that write,
  including across workflow reruns. If reads cannot establish a unique safe
  state, quarantine the fixture and fail with a fixed diagnostic. The private
  cross-run intent/ACK journal is private on the test drive at the protected
  pre-provisioned reference, never a public CI artifact. Intent durability and
  exact read-back precede the target write; ACK durability and read-back precede
  dependent actions. An uncertain journal write is reconciled by bounded reads
  at that reference; unresolved state blocks dependent mutations, including
  journal recreation. No name-based recreation or replay of an uncertain write
  is permitted. Outside BR-469's bounded qualification probe, only qualified
  operations execute.
  Verified by: AC-05–AC-06, AC-13, AC-18.
- **BR-465 v1** — Teardown runs after success, assertion failure, timeout or
  cancellation while execution remains available: stop clients/server,
  restore the revoked share once safely reconciled, remove verified run-owned
  write/upload descendants, permanently remove only their verified trash
  entries, and remove local credentials/state. Unknown ownership or an uncertain
  delete forbids replay or drive-wide empty-trash. Incomplete cleanup fails the
  run; the next run reconciles the journal before new mutations. Runner loss
  cannot guarantee immediate remote cleanup and never reports it as completed.
  Verified by: AC-06, AC-13.
- **BR-466 v1** — In the same AC-25 product process, after the successful
  revocable-item read and snapshot, B revokes through the provider API; a
  definite ACK plus verified removal starts the monotonic 60,000 ms wait.
  Preserve F-014 AC-25's denial, no-content and discovery/repeat-read conditions,
  including the still-visible stable received root. B recreates the share after
  these assertions, and A verifies visibility before completion. No stdin is
  read; uncertain revocation/recreation follows BR-464. Verified by: AC-07.
- **BR-467 v1** — AC-26 reads the designated file twice with the same ETag,
  then uploads different known bytes using version overwrite through the
  fixture operator. It verifies the same file ID and changed bytes; the next
  product describe has a different ETag and continuation with the first ETag
  returns `VERSION_CHANGED`. There is one overwrite attempt and no prompt or
  web UI edit. Verified by: AC-08.
- **BR-468 v1** — The SDK matrix identifies exact artifact versions/digests and
  runs initialize, tool listing, permitted metadata/resource bytes, denied
  outside-scope access and orderly close for published npx stdio, published
  image stdio, and authenticated HTTP. The current source runs F-014 runs A/B/C
  and both F-017/F-018 phases as well. A synthetic or older artifact result
  cannot be labelled current-source real acceptance. Verified by: AC-09–AC-10.
- **BR-469 v1** — Phase 1 delivers a bounded qualification probe for B's
  share removal/recreation, scoped permanent trash cleanup, provider-side private
  journal intent/ACK durability and read-back (including journal-write uncertainty),
  and BR-474's timestamp setter/read-back. Its complete success, failure and
  restart procedure is rehearsed against a test double in normal PR CI before
  real qualification. The probe records qualified route templates, ownership
  predicates and reconciliation outcomes privately, publishing only fixed route
  aliases and sanitized qualification results. It uses D4's explicit probe
  sub-budget and no broad fixture preparation. An unqualified operation disables
  only dependent items, each with an explicit sanitized `not qualified` result;
  independent checks continue within their bounds. An unavailable setter alone
  selects BR-474's specified fallback and is not a contract contradiction.
  A required unqualified item
  cannot pass acceptance. No name-based recreation or replayed uncertain write
  substitutes for qualification. If real qualification contradicts this contract,
  a new spec version, review and freeze are required before phase 2.
  Verified by: AC-05, AC-12, AC-18.
- **BR-470 v1** — Dispatch, scheduled and release runs share concurrency group
  `real-acceptance-fixtures`, `cancel-in-progress: false`; one operator owns
  both accounts at a time. The dedicated workflow has only dispatch/schedule
  triggers, top-level `permissions: {}`, one hosted protected runtime job with
  `{contents: read, actions: read}` and timeout 100 minutes, followed by a
  secret-free evidence job with only
  `{contents: read, actions: read, issues: write}`. No acceptance job has
  package-write, contents-write or id-token-write permission. Release evidence
  uses the same isolated publisher contract. Verified by: AC-01, AC-14–AC-15.
- **BR-471 v1** — Every request attempt, redirect hop,
  polling read and cleanup request reserves budget before dispatch; phase and
  global limits in D4 abort further business requests when exhausted. Teardown
  has a separate reserved budget. kDrive retains 5,000 ms per-request and
  existing invocation deadlines. Provider 429 or unexpected 5xx stops the phase;
  no automatic write or whole-run retry occurs. Verified by: AC-11, AC-13.
- **BR-472 v1** — For every attempted kDrive route, including operator routes
  and storage hops under fixed aliases, collect monotonic per-attempt duration
  from admission through terminal response/error/body completion. Report phase,
  method, fixed route template, sample count, success/timeout/error counts,
  min/p50/p95/p99/max milliseconds and histogram buckets `[0,100)`, `[100,500)`,
  `[500,1000)`, `[1000,2500)`, `[2500,5000)`, `[5000,+inf)`; nearest-rank
  percentiles use all terminal attempts. DNS/pre-send failure and cancellation
  settle exactly once and are counted. No-sample routes say `not measured`,
  never zero latency; timeout samples are marked censored, not provider response
  time. No extra requests are sent merely to improve the sample size.
  Verified by: AC-11.
- **BR-473 v1** — Success requires all required checks, each matrix cell,
  metadata qualification and cleanup to pass. Timeout, missing sample coverage,
  unsupported shape, required `not qualified` item, skipped stage or inconclusive
  check produces unsuccessful acceptance, preserving sanitized partial
  measurements. Distributions describe
  this run and impose no new percentile pass threshold. Verified by: AC-11–AC-15.
- **BR-474 v1** — `make kdrive-info-acceptance` or its bounded successor checks
  a mandatory designated file, folder and received-share item against raw
  metadata and SDK `kdrive_info`, with independently known size and whole-second
  modification time in the private manifest. Folder size is null by BR-436;
  missing/unsupported dates or absent received item cannot pass this procedure.
  Timestamp expectations use (a) an API-supported setter with exact read-back
  on synthetic fixtures only if phase-1 qualification proves it; otherwise (c)
  independently measured immutable metadata fixtures provisioned once, with
  provenance in protected setup data for all three classes. The response under
  test never supplies both value and expectation. Without a qualified independent
  oracle, only dependent metadata items report sanitized `not qualified` and
  cannot pass; other checks continue. A real qualification contradicting this
  contract requires a new spec version, review and freeze before phase 2.
  Preserve the 32 GET-attempt and 120,000 ms bounds. Verified by: AC-12, AC-18.
- **BR-475 v1** — Operator docs give only placeholder setup, automatic sequence,
  budgets, evidence schema and failure/reconciliation instructions; former
  owner-run fixture/prompt/cleanup instructions link to their replacement.
  #87, #75 and #77 evidence includes date, command, actual-main SHA, results and a
  unique `<ticket>-<act>-<round>-<author>` identifier. A sanitized dated
  observation in `docs/observations/kdrive-api.md` links metadata and latency
  evidence; no per-run file enters the product repository. Verified by: AC-15–AC-16.
- **BR-476 v1** — Before each real phase procedure, normal secret-free PR CI
  executes that phase's complete actual launcher/operator/client/evidence/cleanup
  path end to end against doubles of GitHub policy, provider API, registry and SDK
  artifact endpoints. Doubles supply only synthetic credentials/data; production
  origins and TLS policy gain no configuration override. Test-only injection
  stays outside shipped production configuration. Before full real acceptance,
  the complete combined procedure passes this rehearsal. Verified by: AC-17, AC-18.
- **BR-477 v1** — Before any release-gating activation decision, execute three
  bounded automated measurement runs: one cold, then two warm, without resetting
  the persistent baseline. Each uses unchanged 5,000 ms request deadlines and
  D4's per-run bounds, and publishes BR-472's sanitized per-route distributions
  and timeout/error counts to #77 and #87, including partial evidence on failure.
  These are three measured executions, not retries to obtain green results;
  failed checks retain their normal failing status. If cold setup cannot reach
  a verified baseline, dependent warm runs are recorded as blocked, never as
  completed measurements; #87 remains open until all three runs are measured.
  Verified by: AC-19.
- **BR-478 v1** — The version-controlled release-gating switch
  `real_acceptance_release_gate` ships as `false`, cannot be overridden by a
  dispatch input, and remains false until a later explicit owner decision on
  BR-477's three-run measurements. Dispatch/scheduled measurement checks remain
  normally failing on failure; no ignored checks or `continue-on-error` are
  introduced. Activation is a reviewed workflow change tied to that decision
  and retains BR-452 v2's exact-SHA fail-closed dependency policy. #87 cannot
  close while the switch is disabled, without the three-run evidence, or before
  successful actual-main acceptance with the enabled workflow contract. A live
  release is not required for closure. Verified by: AC-14, AC-19.

### Fixture inventory and private manifest

The manifest preserves every field of `parseManifest` in
`scripts/kdrive-record.ts` and adds a schema version, ownership/provenance,
disposable root, expected metadata and journal reference. It contains no token.
The consumer directory still holds only `kdrive-token` and `fixtures.json`.
It is regenerated from verified state each run and is never logged or uploaded.

| Owner | Required fixture and invariant |
| --- | --- |
| A | Synthetic namespace, nested permitted folder, known 16-byte binary, exactly 1,001-child pagination folder, denied child, outside-namespace permitted control for run B, verified nonexistent ID, version file of at least one byte |
| B → A | Stable received root; child folder with at least 257 children, readable grandchild, denied descendant; separate revocable received folder; unrelated inaccessible control |
| A | Run-owned disposable write folder used as the sole write/upload root, with the unchanged per-run name-prefix isolation of F-017/F-018 |
| A and B → A | Distinct metadata file, folder and received item; file byte counts from deterministic payload generation; timestamp expectations from the qualified setter or one-time immutable oracle and protected provenance of BR-474, never copied from the metadata response under test |

Verification includes complete bounded pagination, exact identity/type/ancestry,
content byte equality, rights, share visibility and control nonexistence or
inaccessibility. An arbitrary unverified positive number is not a missing-ID
fixture. Bootstrap creates no personal content and touches no unowned tree.

## Acceptance criteria

All named tests below are planned and run through Docker/Make `make check` in
the implementation PR. **Double** means rehearsal in normal PR CI with no real
secret. **Real** means the guarded `make real-acceptance` workflow on actual
main after successful rehearsal. Neither mode's results are claimed here.

- **AC-01 (BR-460, BR-470, BR-015 v8, BR-215 v3, BR-358 v4)** — Given parsed
  workflows and synthetic admission contexts for every allowed/forbidden event,
  canonical/fork repository, branch/tag, dirty tree, stale main and SHA mismatch,
  When policy/admission executes, Then only the allowed current-main contexts
  reach credential materialization; forbidden cases make zero provider calls.
  Mutations adding PR-target, secret inheritance, arbitrary ref checkout,
  excessive permissions or acceptance secrets in normal CI are rejected.
  Verified by **Double** `TestBR460_admission_matrix` and
  `TestBR015_v8_acceptance_secret_policy` in `tests/real-acceptance/policy.test.ts`.
- **AC-02 (BR-461–BR-462, BR-212 v2, BR-171 v4)** — Given valid and invalid
  external secret/state paths, planted credential/identifier canaries and a
  dependency install attempting to read secrets, When the real Make/entry path
  executes, Then existing refusals precede Docker, install/build receive no
  secret, each runtime receives only its allowed files, B's token never reaches
  the product, and every public output omits canaries. Verified by **Double**
  `TestBR462_secret_lifetime_and_launcher_isolation` in
  `tests/real-acceptance/entry.test.ts`; **Real** the same launcher's sanitized
  setup/teardown outcomes, without publishing private filesystem evidence.
- **AC-03 (BR-460–BR-461)** — Given main-only protected environment policy with
  no required per-run approval and complete synthetic provisioning, When setup
  validation runs, Then admission succeeds; missing secrets, unreadable policy,
  wildcard/branch-wide admission, absent environment or approval-required policy
  fails before provider access. Verified by **Double**
  `TestBR460_environment_protection` in `tests/real-acceptance/policy.test.ts`;
  **Real** workflow's environment-check and automatic start after the single
  documented setup. Administrative policy read uses only the job token and
  fails closed if unavailable; no broader credential is added as a fallback.
- **AC-04 (BR-463, BR-212 v2)** — Given dedicated drives empty except for
  protected one-time setup data and bounded phase-1 probe targets, When bootstrap
  runs twice through the launcher, Then every inventory invariant and private
  manifest field is verified, first-run creations are bounded, and the second
  run has zero persistent-fixture creations and stable verified IDs/counts.
  Verified by **Double** `TestBR463_cold_then_warm_bootstrap` in
  `tests/real-acceptance/fixtures.test.ts`; **Real** initial automated cold run
  and two subsequent warm measurement runs, summarized only as counts and booleans.
- **AC-05 (BR-463–BR-464)** — Given wrong ownership, duplicates, invalid
  ancestry/content/counts, partial bootstrap or crash after a sent mutation
  before ACK, When bootstrap/rerun reconciles, Then foreign/ambiguous data is
  untouched, no uncertain mutation is replayed, and only uniquely proven state
  can proceed. Verified by **Double**
  `TestBR464_bootstrap_intent_ack_and_restart` in
  `tests/real-acceptance/fixtures.test.ts`. No fault is deliberately injected
  into a real provider account.
- **AC-06 (BR-464–BR-465, BR-276 v2, BR-287 v3)** — Given success and a failure
  after each remote mutation boundary, When teardown and the next run execute,
  Then only verified owned descendants/trash entries are removed, stable
  fixtures remain, the share is restored or quarantined with failure, no
  uncertain write is replayed and unresolved cleanup cannot pass. Verified by
  **Double** `TestBR465_cleanup_at_every_boundary` in
  `tests/real-acceptance/cleanup.test.ts`; **Real** normal run cleanup plus
  next-run baseline verification.
- **AC-07 (BR-466, BR-215 v3)** — Given a visible stable root and revocable
  share in one product session, When B revokes, the ACK/removal is verified and
  60,000 monotonic ms elapse, Then F-014 AC-25's full paging, policy, refusal
  and fallback-discovery conditions hold; recreation is visible to A before
  success. No stdin read occurs. Verified by **Double**
  `TestBR466_revoke_wait_refuse_recreate` with virtual time in
  `tests/real-acceptance/navigation.test.ts`; **Real** navigation stage with
  the real 60-second interval, not a shortened clock.
- **AC-08 (BR-467, BR-215 v3)** — Given two identical initial ETags, When the
  one API overwrite succeeds, Then content changes on the same ID, the new
  ETag differs and old-ETag continuation yields `VERSION_CHANGED`. Uncertain
  overwrite stops without replay. Verified by **Double**
  `TestBR467_version_overwrite_and_uncertainty` in
  `tests/real-acceptance/navigation.test.ts`; **Real** navigation stage.
- **AC-09 (BR-468, BR-215 v3, BR-276 v2, BR-287 v3)** — Given pinned published
  artifacts and current source, When the matrix and complete F-014 A/B/C,
  F-017 and current F-018 sequences run, Then every required assertion passes,
  observed-only results stay labelled, exact versions/digests and source SHA
  are distinguished, and deny/resource byte checks succeed for each matrix
  transport. Verified by **Double** `TestBR468_complete_sdk_matrix` in
  `tests/real-acceptance/clients.test.ts`; **Real** stdio npx/image and source
  acceptance stages. A missing public artifact is failure, not a local fallback.
- **AC-10 (BR-468, BR-171 v4)** — Given the already supported token/bearer
  authentication and real fixture-scoped HTTP server, When the SDK initializes,
  lists tools, reads permitted metadata/resource bytes, attempts denied access
  and closes, Then the real-drive assertions pass and unauthenticated or invalid
  bearer calls remain refused. Existing OAuth-proxy checks that need no real
  provider login also pass, with synthetic upstream results labelled separately.
  No browser or real OAuth callback is exercised. Verified by **Double**
  `TestBR468_http_bearer_and_existing_proxy_checks` in
  `tests/real-acceptance/http.test.ts`; **Real** authenticated HTTP SDK stage
  against the real drive. Synthetic proxy results do not qualify provider login.
- **AC-11 (BR-471–BR-473, BR-211 v4, BR-215 v3)** — Given scripted durations,
  pre-send failures, redirects, timeout/cancel and no-sample routes, When timing
  aggregation and boundary admission run, Then each attempt settles once,
  nearest-rank quantiles/buckets/counts match the scripted values, censored
  samples are labelled, attempt N+1 sends nothing and a deadline fails the
  check without retry. Verified by **Double** `TestBR472_distribution_and_bounds`
  in `tests/real-acceptance/metrics.test.ts`; **Real** per-route sanitized
  distribution collected on success and failure, within unchanged deadlines.
- **AC-12 (BR-474, BR-473; BR-436 v1, BR-437 v1)** — Given independently known
  metadata for all three designated classes, When the real info launcher or
  successor compares raw metadata and SDK output, Then bytes/null folder size
  and whole-second UTC timestamps match F-050 AC-09. Missing received item,
  unsupported/null timestamp, mismatch or circular expectation fails or is
  inconclusive, never qualified. Verified by **Double**
  `TestBR474_info_all_three_independent_expectations` in
  `tests/real-acceptance/info.test.ts`; **Real** `make kdrive-info-acceptance`
  stage with sanitized qualification included in #75/#87 evidence. Double cases
  exercise both the qualified setter/exact-read-back and immutable-oracle paths,
  missing provenance and circular expectations; Real uses the phase-1 selected
  qualified oracle, without a new manual measurement per run.
- **AC-13 (BR-462, BR-464–BR-465, BR-471, BR-473)** — Given phase/global
  exhaustion, SIGTERM, client/server crash, cleanup failure and killed runner between
  intent/ACK, When teardown or next-run reconciliation executes, Then business
  requests stop, reserved cleanup is bounded, processes/private files are
  removed when execution is available, and lost-run/remaining resources are
  not reported as clean. Verified by **Double**
  `TestBR465_cancellation_loss_and_reserved_cleanup` in
  `tests/real-acceptance/cleanup.test.ts`; **Real** ordinary finalizer outcomes.
- **AC-14 (BR-470, BR-473, BR-478, BR-354 v5, BR-355 v3, BR-356 v4,
  BR-357 v4, BR-358 v4, BR-452 v2)** — Given the shipped workflow and synthetic
  enabled/disabled switch states, all dependency results and exact/mismatched
  SHAs, When workflow-contract validation and orchestration execute, Then the
  initial shipped switch is false and no dispatch override exists; activation
  requires the later owner decision and measurement evidence. Disabled release
  jobs are skipped with the existing release policy preserved. With gating
  enabled, only this dispatch's successful exact-SHA acceptance and evidence
  permit the first publication; failure/cancellation/skip/inconclusive results
  block it. Dry run uses doubles, no acceptance secrets/provider calls; existing
  release go, read-back and artifact rules remain. Verified by **Double**
  `TestBR478_release_gate_defaults_off_and_owner_activation_contract` and
  `TestBR452_v2_pre_release_dependency_and_dry_run` in
  `tests/release-policy.test.ts` and the release orchestration rehearsal.
  **Real** actual-main workflow-contract verification after the later owner
  decision and reviewed activation; future explicitly authorized non-dry release
  exercises the live prerequisite job separately. No live release is requested
  to close #87; disabled gating prevents closure.
- **AC-15 (BR-462, BR-470, BR-473, BR-475)** — Given planted identifiers/raw
  errors in every stage, When the allowlist sanitizer and secret-free evidence
  publisher run, Then only validated summary fields reach workflow summary and
  fixed #87/#75/#77 comments as applicable; malformed summaries fail closed
  with a fixed error.
  Given a successful actual-main run, When durable knowledge is curated, Then
  `docs/observations/kdrive-api.md` records dated metadata qualification and
  route distributions linked to evidence, enabling #75's acceptance closure.
  Verified by **Double** `TestBR462_evidence_allowlist` in
  `tests/real-acceptance/evidence.test.ts`; **Real** workflow summaries/comments
  and the reviewed observation update. Publishing failure fails evidence
  completion, never reruns provider writes.
- **AC-16 (BR-475 and all versioned rules)** — Given owner-run documentation
  and pending records, When content/contract tests inspect them, Then Make help,
  README, `docs/kdrive-read-evidence.md`, `docs/kdrive-write-evidence.md`,
  `docs/oauth-proxy.md`, `docs/mcp-client-compatibility.md`, `docs/publishing.md`
  and deployment/acceptance references explain one-time setup and automatic
  replacements without personal data or unsupported GUI compatibility claims;
  all changed BR histories/test names carry their new versions. Verified by
  **Double** `TestBR475_docs_and_versioned_contracts` in
  `tests/real-acceptance/records.test.ts`, plus existing launcher/policy tests
  under `make check`. No real environment is needed for this criterion.
- **AC-17 (BR-476, BR-015 v8, BR-171 v4, BR-215 v3, BR-357 v4)** — Given a
  normal secret-free PR checkout, When the real launcher path drives cold and
  warm fixtures, private manifests/journal, A/B API actions, all legacy
  acceptance sequences, SDK artifact startup, bearer HTTP and existing synthetic
  proxy checks, provider-operation and timestamp qualification,
  schedule/dispatch/release selection, sanitized evidence and teardown against
  doubles, Then the full successful path and failure/restart paths complete
  within synthetic budgets, with zero external provider requests and no prompt.
  Verified by **Double** `TestBR476_whole_procedure_rehearsal` in
  `tests/real-acceptance/rehearsal.test.ts` under `make test`/`make check` and
  the PR's normal CI. Calling script internals alone or injecting state that
  bypasses the selected mode's authentication does not satisfy this criterion.
  Supported token/bearer provisioning is exercised through the actual launcher.
  Record successful combined PR rehearsal before any full real acceptance run;
  phase-1 real qualification requires its own AC-18 rehearsal first.
- **AC-18 (BR-469, BR-464–BR-465, BR-474, BR-476)** — Given the protected journal
  anchor, synthetic owned probe targets and qualified/unqualified operation
  variants, When phase 1 runs its bounded probe and reconciliation, Then B's
  share remove/re-create, scoped trash removal and journal intent/ACK/read-back
  are classified independently. Journal-write uncertainty never replays a write
  or recreates by name. Qualified timestamp setting has exact read-back;
  otherwise the protected immutable oracle is validated. Unsupported operations
  yield sanitized `not qualified` only for dependent items, leaving independent
  checks runnable; any required unqualified item prevents overall acceptance.
  A contradictory real result blocks phase 2 until a new version/review/freeze.
  Verified by **Double** `TestBR469_qualification_probe_and_fail_closed` and
  `TestBR474_timestamp_oracle_selection` in
  `tests/real-acceptance/qualification.test.ts`, running the full launcher/probe
  success/failure/restart procedure in normal PR CI; **Real** phase-1 bounded
  qualification after that rehearsal, with sanitized #87 evidence and private
  route/predicate/read-back details.
- **AC-19 (BR-477–BR-478, BR-472–BR-473)** — Given a rehearsed full workflow
  and cold baseline, When one cold and two warm automated measurement runs
  execute within independent D4 bounds, Then each publishes per-route latency
  distributions, timeout/error counts and unchanged failure status to #77/#87.
  No failed check is ignored, no 5,000 ms deadline is enlarged, and blocked warm
  runs cannot count as completed measurements. Gating stays disabled pending
  the later owner decision on those measurements; #87 stays open while disabled
  or measurements/actual-main acceptance are incomplete. Verified by **Double**
  `TestBR477_three_run_measurement_and_closure` in
  `tests/real-acceptance/metrics.test.ts` and
  `TestBR478_release_gate_defaults_off_and_owner_activation_contract` in
  `tests/release-policy.test.ts`; **Real** three bounded automated runs and
  sanitized ticket evidence, then actual-main enabled-contract verification
  after an explicit owner activation decision.

## Decisions

- **D1 — Persistent verified baseline; disposable mutation area per run.** Keep
  the 1,001-child and received ≥257-child fixtures across runs and verify them
  each time; recreate only run-owned write/upload data. This avoids thousands
  of unnecessary writes. Reject full recreation per run (slow, more uncertain
  writes and load) and unchecked persistent fixtures (drift). The version file
  may advance between runs; each AC-26 derives its initial ETag afresh. The
  revocable share must return to baseline before success. Phase 1 qualifies
  the provider-side journal and sharing/purge routes under D9.
- **D2 — Q5 owner decision, 2026-11-29: measure before gating.** Select
  option (b): three bounded automated runs (one cold, two warm), recording
  BR-472 distributions and timeout/error counts for #77 and #87. Ship release
  gating disabled; keep it disabled until a later owner decision on those
  measurements. #87 does not close while disabled. Retain 5,000 ms and existing
  invocation limits, normal failing check status and partial sanitized evidence.
  Reject (a) immediate gating without measurements (reliability unqualified),
  and (c) waiting for #77's retry before measuring (measurements inform that
  separate change). Reject ignored checks, larger deadlines and whole-run
  retries. No reliability promise or new percentile threshold is introduced.
- **D3 — Identify published artifacts separately from the candidate.** Dispatch
  and schedule pin the latest supported published version and image digest
  selected before secret admission; never use floating npx/image `latest` at
  execution. Pre-release runs test those same public artifacts plus the exact
  candidate's packed CLI and locally built image. The existing `verify` integrity
  evidence binds the candidate tarball; build its image from the selected clean
  SHA without secrets. A not-yet-published candidate cannot run from public
  npx/registry; previous-release checks cannot prove its public distribution.
  F-056's post-publication read-back remains required. No staging publication is
  introduced to solve this ordering constraint.
- **D4 — Serial, hard-bounded run.** All remote fixture operations are serial;
  phases execute serially. Hard global cap: 4,500 network attempts and
  5,400,000 ms from operator start, of which final 300,000 ms and 512 attempts
  are reserved for cleanup. New phase limits below are conservative draft
  ceilings, not observed provider performance. Existing phase ceilings remain.

  | Phase | Attempts | Duration ms | Other bound |
  | --- | --- | --- | --- |
  | Bootstrap/verify, A/B controls and version overwrite | 3,000 | 1,800,000 | Synthetic payloads only; ≤16 MiB uploaded total; includes probe below |
  | Phase-1 qualification probe (sub-budget of bootstrap, not additive) | 64 | 120,000 | Share/journal/trash/timestamp probes and read-back; includes probe cleanup |
  | F-014 navigation | 400 GET | 900,000 | Existing invocation deadlines |
  | F-050 info | 32 GET | 120,000 | Three mandatory item classes |
  | F-017 write | 200 | 600,000 | Disposable sole root |
  | F-018 upload | 100 | 300,000 | ≤1,048,576 uploaded bytes |
  | SDK matrix: stdio npx/image and bearer HTTP | 128 | 300,000 | No real provider login/callback |
  | Cleanup/reconciliation | 512 | 300,000 | Verified owned targets only |

  Requests consume both phase and global budget; phase timers never reset by
  retry. Navigation's 60-second wait counts. The whole job is limited to 100
  minutes, leaving teardown time outside the 90-minute operator ceiling.
  Optional recording keeps its independent legacy budget and is not part of
  this automated plan. GitHub policy/registry preparation has a separate
  secret-free 10-minute/100-request ceiling; it cannot borrow runtime secrets
  or bypass the workflow timeout. Qualification consumes its parent bootstrap
  budget; failed qualification blocks dependent work rather than expanding a
  ceiling. Phase-1 probe targets stay separate from the large persistent
  acceptance fixtures so phase 3 can measure one cold bootstrap without deleting
  or recreating a verified baseline. Protected setup data and bounded probe
  targets do not make that cold bootstrap warm. Each of the three measurement
  runs has these same independent caps.
  A contradiction found during real qualification requires version/review/freeze
  before phase 2; measurements never silently enlarge these limits.
- **D5 — Isolate credentials from PR/dependency code.** Use disposable hosted
  runners; no shared self-hosted runner or cross-run runtime cache. Pin
  Actions/container/SDK dependencies, install with lifecycle
  scripts disabled where applicable, and build before secret materialization.
  Before admission verify the checkout and executable launcher/configuration
  against the clean selected revision, including Git metadata, using F-011's
  pristine-tree principles. Protected main-only environment policy is the
  platform boundary against a branch editing away a job guard. Trusted runtime
  dependencies can still read credentials while used; dedicated accounts and
  scoped data bound that residual exposure. No unrelated production account
  credential is admitted.
- **D6 — Ordered phases within this one spec.** Deliver one PR at a time
  under #87: (1) credential/policy boundary, bounded qualification probe,
  provider-side journal, fixtures, cleanup and timing (AC-01–AC-06, AC-11,
  AC-13, AC-18); (2) noninteractive navigation, SDK stdio/bearer HTTP and
  independently qualified metadata (AC-07–AC-12); (3) workflow/release switch
  integration (shipped disabled), evidence/docs and full rehearsal (AC-14–AC-17),
  followed by three bounded real measurement runs (AC-19). Phase 1's probe
  procedure, including restart/failure paths, runs end to end against a double
  in normal PR CI before real qualification. Its real results select qualified
  routes/oracle before phase 2; any contradiction requires a new spec version,
  review and freeze before phase 2. Each phase rehearses its own complete
  procedure before a real phase run. Phases 1 and 2 implement and rehearse
  bootstrap/fixture consumers against doubles; their real qualification uses
  only bounded probe targets and one-time oracle data. Creation of the large
  persistent acceptance baseline waits for phase 3's cold measurement run;
  phase-1/2 probes never warm that baseline. Full real acceptance/measurement
  runs wait for phase 3's complete PR-CI rehearsal. A later owner decision on all three
  measurements and reviewed activation precede final actual-main acceptance;
  this is a future activation condition, not an unresolved choice in this draft.
  No PRs are stacked, no intermediate phase closes #87, and disabled release
  gating prevents closure. The reduced scope excludes #152's login phase.
- **D7 — Evidence without a privileged runtime publisher.** Runtime produces
  only a validated sanitized summary artifact with seven-day retention. A
  separate job with no account secrets posts only a schema-validated rendering
  to fixed ticket destinations, with a unique evidence identifier. It never
  executes artifact content or expands arbitrary strings into shell commands.
  Durable observations are promoted in a reviewed records PR, not by granting
  runtime contents-write access. #75 stays open until its actual-main evidence
  and observation are recorded; a successful script alone does not close it.
- **D8 — Q1 owner decision and Q2 disposition, 2026-11-29.** Move real
  headless provider OAuth login and its callback/setup arrangement to #152;
  Q2 is moot for #87. Select existing supported API token/bearer authentication
  for the real kDrive and SDK stdio npx/image/HTTP matrix, retaining existing
  proxy checks without a real provider login. Reject keeping browser login
  or callback provisioning here (separate feasibility/security scope), and
  reject dropping proxy checks (would lose existing verified behavior).
- **D9 — Q3 orchestrator decision, 2026-11-29: qualify private provider
  journal and share/cleanup routes first.** Select option (a), a provider-side
  private journal on the test drive with protected pre-provisioned anchor,
  durable intent/ACK and exact read-back. Phase 1 supplies BR-469's bounded
  probe, rehearsed end to end against a test double in normal PR CI before
  real qualification. Reject (b), a separate journal service for now (extra
  secret surface and setup), and (c), blocking every independent check when
  only one operation is unqualified (unnecessary scope-wide blockage). Disable
  only dependent items with explicit sanitized `not qualified` results; never
  use name-based recreation or replay uncertain writes. Journal uncertainty
  follows bounded reference-based reconciliation. Contradictory real results
  require a new spec version, review and freeze before phase 2.
- **D10 — Q4 orchestrator decision, 2026-11-29: independent timestamp
  oracle.** Select (a), an API-supported timestamp setter with exact read-back
  on synthetic fixtures if phase 1 qualifies it; otherwise select (c),
  independently measured immutable metadata fixtures provisioned once with
  provenance in protected setup data. Reject (b), a separate provider audit/
  change source (another unqualified dependency when the chosen alternatives
  suffice), per-run manual measurement (violates one-time setup), and deriving
  both expectation and value from the same raw read (circular verification).
  Missing independent evidence disables only dependent items with sanitized
  `not qualified` results and cannot pass. Contradictory real qualification
  requires a new spec version, review and freeze before phase 2.

## Open questions

## Stress-test
