---
id: F-057
title: Automated real kDrive and OAuth acceptance in CI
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
  headless login feasibility nor permission under provider terms.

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
| Real headless OAuth login | BR-469, BR-461–BR-462, BR-171 v4 | AC-02–AC-03, AC-10; Q1–Q2 block freeze |
| Dispatch, schedule, pre-release; no PR/fork secrets | BR-460–BR-462, BR-470, BR-015 v8, release-rule versions below | AC-01–AC-03, AC-14 |
| Bounded execution, sanitized evidence, latency distribution | BR-471–BR-473, BR-211 v4 | AC-11–AC-13, AC-15 |
| F-050 AC-09 carry and #75 closure evidence | BR-474; BR-436 v1, BR-437 v1 unchanged | AC-12, AC-15 |
| Version affected BRs and owner-run documentation | All versioned rules, BR-475 | AC-16 |
| Whole procedure rehearsed in this ticket's PR | BR-476 | AC-17 |

Implementation includes scripts, Make/Compose launchers, pinned browser tooling,
workflow policy validators and characterization tests of touched launchers before
changes. Runtime harness code stays outside the published package. Prepare
pending BR records, feature-index, capability-map and Unreleased updates in the
implementation PR; acceptance markers follow AGENTS.md §6. Only this feature
file is authored in the present spec phase.

### Out of scope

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
- **BR-171 v4** (from v3) — Add an explicit automated HTTP acceptance mode that
  starts the production HTTP/OAuth proxy chain over real fixture-scoped kDrive,
  runs the SDK checks, then stops. The existing synthetic-drive mode remains
  distinctly labelled and cannot satisfy real acceptance. Preserve secret-file
  refusal, external secrets/state validation and loopback-only host publishing;
  a dedicated CI overlay supplies A's separate read-only kDrive mount, without
  widening the legacy two-secret directory. The automated mode emits only the
  sanitized report, suppressing the current address banner and arbitrary error
  messages. State is private and temporary. Verified by: AC-02, AC-10, AC-17.
- **BR-015 v8** (from v7) — Normal CI retains its job set, existing secret
  exceptions and mandatory gates; `make test` includes the entire secret-free
  BR-476 rehearsal. Policy tests additionally inspect every workflow for new
  acceptance-secret references, admitting them only in BR-460's protected jobs.
  No real acceptance job or environment is reachable from normal PR CI.
  Verified by: AC-01, AC-17.
- **BR-354 v5** (from v4) — The publishing guide adds the automatic pre-release
  acceptance gate, exact-SHA evidence, safe failure/rerun instructions and the
  published-versus-candidate distinction of D3. Existing version/SHA go and
  publication reconciliation remain. Verified by: AC-14, AC-16.
- **BR-355 v3** (from v2) — The dispatch-only release workflow adds exactly two
  jobs, `real-acceptance` and `acceptance-evidence`, to its closed job set;
  inputs, default dry run,
  top-level empty permissions and release concurrency remain.
  Verified by: AC-14.
- **BR-356 v4** (from v3) — `real-acceptance` needs successful `verify`, runs
  only for the canonical repository's main dispatch with `dry_run == false`,
  uses the protected acceptance environment and hosted `ubuntu-24.04`, timeout
  100 minutes, permissions exactly `{contents: read, actions: read}`.
  `publish-image` needs both `verify` and `real-acceptance`; later publishing
  dependencies remain transitive. No acceptance credential reaches publishing
  jobs. `acceptance-evidence` needs `real-acceptance`, runs with `always()` under
  the same canonical/main/non-dry-run guard, has no environment, uses hosted
  `ubuntu-24.04`, timeout 5 minutes and permissions exactly
  `{contents: read, actions: read, issues: write}`. `publish-image` also needs
  successful `acceptance-evidence`, so missing evidence blocks publication.
  Verified by: AC-14–AC-15.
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
- **BR-452 v2** (from v1) — Final Release publication requires successful
  real acceptance for the exact release SHA through the strengthened dependency
  chain, in addition to existing publication/read-back dependencies. A skipped,
  cancelled, inconclusive or failed acceptance blocks the first publication;
  old scheduled success cannot substitute for this dispatch's result.
  Verified by: AC-14.

### New rules

- **BR-460 v1** — Real credential admission is restricted to the canonical
  repository's clean, current-main checkout on a dedicated `workflow_dispatch`,
  a weekly schedule (`0 3 * * 1`, UTC), or the guarded pre-release dispatch job.
  Both real paths use the protected `real-acceptance` GitHub environment with
  main-only deployment policy and no per-run approval. PR, PR-target, forks,
  tags, other refs/events and unverified environment policy admit no credential
  and make zero provider calls. Verified by: AC-01, AC-03, AC-14.
- **BR-461 v1** — One-time setup provisions accounts A (admin of its test
  drive) and B (shares from its separate test drive to A), their drive-scoped
  API tokens, A's login credential, upstream OAuth client and registered
  callback, proxy signing key, account/drive selectors and identity allowlist
  solely as environment secrets. Test content is synthetic. Secret identifiers
  are fixed configuration keys; values are never workflow inputs, repository
  variables or artifacts. These prerequisites, environment protection and Q1/Q2
  resolution are part of that one setup, not later manual fixture work.
  Verified by: AC-02–AC-03, AC-16.
- **BR-462 v1** — No credential, account identifier, fixture ID/name/path,
  hostname, private URL, cursor, ETag, cookie, authorization code, raw response
  or content appears in logs, artifacts, job outputs, summaries or observations.
  Only schema-validated allowlisted summary fields cross the private operator
  boundary; masking alone is insufficient. Browser trace, screenshot, video,
  HAR, console/page dumps, command tracing and raw subprocess output are disabled.
  Secrets are mounted read-only outside the checkout only for consuming runtime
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
  cross-run intent/ACK journal uses the persistence selected in Q3, never a
  public CI artifact. Verified by: AC-05–AC-06, AC-13.
- **BR-465 v1** — Teardown runs after success, assertion failure, timeout or
  cancellation while execution remains available: stop clients/browser/server,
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
- **BR-469 v1** — A fresh headless browser session performs one real upstream
  authorization-code login through the proxy and SDK OAuth redirect/consent
  path, without injected tokens or saved cookies. The account uses no
  interactive 2FA. Unrecognized page structure, unexpected navigation/origin,
  challenge, CAPTCHA, consent variant, invalid credentials or timeout stops with
  a fixed stage error, zero blind retries and no token substitution. Execution
  is disabled until Q1/Q2 document feasible, terms-compliant login and callback
  setup; the harness bypasses no provider control. Verified by: AC-10.
- **BR-470 v1** — Dispatch, scheduled and release runs share concurrency group
  `real-acceptance-fixtures`, `cancel-in-progress: false`; one operator owns
  both accounts at a time. The dedicated workflow has only dispatch/schedule
  triggers, top-level `permissions: {}`, one hosted protected runtime job with
  `{contents: read, actions: read}` and timeout 100 minutes, followed by a
  secret-free evidence job with only
  `{contents: read, actions: read, issues: write}`. No acceptance job has
  package-write, contents-write or id-token-write permission. Release evidence
  uses the same isolated publisher contract. Verified by: AC-01, AC-14–AC-15.
- **BR-471 v1** — Every request attempt, redirect hop, browser network request,
  polling read and cleanup request reserves budget before dispatch; phase and
  global limits in D4 abort further business requests when exhausted. Teardown
  has a separate reserved budget. kDrive retains 5,000 ms per-request and
  existing invocation deadlines. Provider 429 or unexpected 5xx stops the phase;
  no automatic write, login or whole-run retry occurs. Verified by: AC-11, AC-13.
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
  unsupported shape, skipped stage or inconclusive check produces unsuccessful
  acceptance, preserving sanitized partial measurements. Distributions describe
  this run and impose no new percentile pass threshold. Verified by: AC-11–AC-15.
- **BR-474 v1** — `make kdrive-info-acceptance` or its bounded successor checks
  a mandatory designated file, folder and received-share item against raw
  metadata and SDK `kdrive_info`, with independently known size and whole-second
  modification time in the private manifest. Folder size is null by BR-436;
  missing/unsupported dates or absent received item cannot pass this procedure.
  Preserve the 32 GET-attempt and 120,000 ms bounds. Verified by: AC-12.
- **BR-475 v1** — Operator docs give only placeholder setup, automatic sequence,
  budgets, evidence schema and failure/reconciliation instructions; former
  owner-run fixture/prompt/cleanup instructions link to their replacement.
  #87 and #75 evidence includes date, command, actual-main SHA, results and a
  unique `<ticket>-<act>-<round>-<author>` identifier. A sanitized dated
  observation in `docs/observations/kdrive-api.md` links metadata and latency
  evidence; no per-run file enters the product repository. Verified by: AC-15–AC-16.
- **BR-476 v1** — Before any real run, normal secret-free PR CI executes the
  whole actual launcher/operator/client/browser/evidence/cleanup path end to
  end against doubles of GitHub policy, provider API/login, registry and SDK
  artifact endpoints. Doubles supply only synthetic credentials/data; production
  origins and TLS policy gain no configuration override. Test-only injection
  stays outside shipped production configuration. Verified by: AC-17.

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
| A and B → A | Distinct metadata file, folder and received item; file byte counts from deterministic payload generation; timestamp expectations from the independent source resolved in Q4, never copied from the metadata response under test |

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
  fails closed if unavailable; its feasibility is Q2.
- **AC-04 (BR-463, BR-212 v2)** — Given empty dedicated drives, When bootstrap
  runs twice through the launcher, Then every inventory invariant and private
  manifest field is verified, first-run creations are bounded, and the second
  run has zero persistent-fixture creations and stable verified IDs/counts.
  Verified by **Double** `TestBR463_cold_then_warm_bootstrap` in
  `tests/real-acceptance/fixtures.test.ts`; **Real** initial automated cold run
  and subsequent scheduled warm run, summarized only as counts and booleans.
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
- **AC-10 (BR-469, BR-468, BR-171 v4)** — Given an approved login/callback
  arrangement, fresh browser and SDK HTTP OAuth client, When discovery,
  registration, PKCE/state/nonce, real login, proxy consent, token exchange,
  authenticated initialize/tools/resource reads and refresh complete, Then the
  real fixture results pass and an unauthenticated call remains refused.
  Changed page/origin, 2FA/CAPTCHA, invalid credentials and timeout each fail
  with a fixed stage code and one login attempt. Verified by **Double**
  `TestBR469_browser_proxy_sdk_chain_and_fail_closed` in
  `tests/real-acceptance/oauth.test.ts`; **Real** HTTP/OAuth stage. Synthetic
  drive/upstream execution is explicitly insufficient for this Real criterion.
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
  stage with sanitized qualification included in #75/#87 evidence. Q4 must be
  resolved before this AC can be frozen.
- **AC-13 (BR-462, BR-464–BR-465, BR-471, BR-473)** — Given phase/global
  exhaustion, SIGTERM, browser crash, cleanup failure and killed runner between
  intent/ACK, When teardown or next-run reconciliation executes, Then business
  requests stop, reserved cleanup is bounded, processes/private files are
  removed when execution is available, and lost-run/remaining resources are
  not reported as clean. Verified by **Double**
  `TestBR465_cancellation_loss_and_reserved_cleanup` in
  `tests/real-acceptance/cleanup.test.ts`; **Real** ordinary finalizer outcomes.
- **AC-14 (BR-470, BR-473, BR-354 v5, BR-355 v3, BR-356 v4, BR-357 v4,
  BR-358 v4, BR-452 v2)** — Given release dependency results success/failure/
  cancelled/skipped/inconclusive and exact or mismatched SHA, When the closed
  release policy and orchestration execute, Then only this dispatch's exact-SHA
  successful acceptance permits the first publication; dry run rehearses with
  doubles and no acceptance secrets/provider calls. Existing release go,
  registry read-back, artifact integrity and final Release rules remain.
  Verified by **Double** `TestBR452_v2_pre_release_dependency_and_dry_run` in
  `tests/release-policy.test.ts` and release orchestration rehearsal;
  **Real** next explicitly authorized non-dry release's prerequisite job.
  No release is requested merely to close #87; actual workflow wiring plus
  double-proven publication gating is recorded separately from future live use.
- **AC-15 (BR-462, BR-470, BR-473, BR-475)** — Given planted identifiers/raw
  errors in every stage, When the allowlist sanitizer and secret-free evidence
  publisher run, Then only validated summary fields reach workflow summary and
  #87/#75 comments; malformed summaries fail closed with a fixed error.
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
  acceptance sequences, SDK artifact startup, browser OAuth, info qualification,
  schedule/dispatch/release selection, sanitized evidence and teardown against
  doubles, Then the full successful path and failure/restart paths complete
  within synthetic budgets, with zero external provider requests and no prompt.
  Verified by **Double** `TestBR476_whole_procedure_rehearsal` in
  `tests/real-acceptance/rehearsal.test.ts` under `make test`/`make check` and
  the PR's normal CI. Calling script internals alone or injecting an already
  authenticated state does not satisfy this criterion. Record successful PR
  rehearsal before enabling any real run.

## Decisions

- **D1 — Persistent verified baseline; disposable mutation area per run.** Keep
  the 1,001-child and received ≥257-child fixtures across runs and verify them
  each time; recreate only run-owned write/upload data. This avoids thousands
  of unnecessary writes. Reject full recreation per run (slow, more uncertain
  writes and load) and unchecked persistent fixtures (drift). The version file
  may advance between runs; each AC-26 derives its initial ETag afresh. The
  revocable share must return to baseline before success. Q3 must settle safe
  journal persistence and unmeasured sharing/purge routes before freeze.
- **D2 — Measure latency; preserve honest failure.** Retain 5,000 ms and existing
  invocation budgets. Do not promise the schedule eliminates flakiness. Collect
  the complete BR-472 distribution from the very first run, including failed
  attempts, and attach the sanitized evidence to #77 as well as #87. Reject
  raising deadlines and retrying full runs. #77 owns its later bounded read
  retry; F-057 neither implements it nor assumes it has shipped. Q5 asks which
  measured reliability level is required before scheduled runs gate releases.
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
  phases execute serially. Hard global cap: 5,000 network attempts and
  5,400,000 ms from operator start, of which final 300,000 ms and 512 attempts
  are reserved for cleanup. New phase limits below are conservative draft
  ceilings, not observed provider performance. Existing phase ceilings remain.

  | Phase | Attempts | Duration ms | Other bound |
  | --- | --- | --- | --- |
  | Bootstrap/verify, A/B controls and version overwrite | 3,000 | 1,800,000 | Synthetic payloads only; ≤16 MiB uploaded total |
  | F-014 navigation | 400 GET | 900,000 | Existing invocation deadlines |
  | F-050 info | 32 GET | 120,000 | Three mandatory item classes |
  | F-017 write | 200 | 600,000 | Disposable sole root |
  | F-018 upload | 100 | 300,000 | ≤1,048,576 uploaded bytes |
  | SDK matrix, browser and HTTP/OAuth | 256 | 600,000 | One login; browser subresources count |
  | Cleanup/reconciliation | 512 | 300,000 | Verified owned targets only |

  Requests consume both phase and global budget; phase timers never reset by
  retry. Navigation's 60-second wait counts. The whole job is limited to 100
  minutes, leaving teardown time outside the 90-minute operator ceiling.
  Optional recording keeps its independent legacy budget and is not part of
  this automated plan. GitHub policy/registry preparation has a separate
  secret-free 10-minute/100-request ceiling; it cannot borrow runtime secrets
  or bypass the workflow timeout. Q3/Q5 require a bounded feasibility assessment
  before these new ceilings become frozen promises.
- **D5 — Isolate credentials from PR/dependency code.** Use disposable hosted
  runners; no shared self-hosted runner, cross-run browser profile or runtime
  cache. Pin Actions/container/browser dependencies, install with lifecycle
  scripts disabled where applicable, and build before secret materialization.
  Before admission verify the checkout and executable launcher/configuration
  against the clean selected revision, including Git metadata, using F-011's
  pristine-tree principles. Protected main-only environment policy is the
  platform boundary against a branch editing away a job guard. Trusted runtime
  dependencies can still read credentials while used; dedicated accounts and
  scoped data bound that residual exposure. No unrelated production account
  credential is admitted.
- **D6 — Ordered phases within this one spec.** This is too broad for one
  comfortably reviewable implementation diff. Deliver in order, one PR at a
  time under #87: (1) credential/policy boundary, bounded operator and fixtures
  (AC-01–AC-06, AC-11, AC-13); (2) noninteractive navigation, SDK/OAuth and
  metadata qualification (AC-07–AC-12); (3) workflow/release integration,
  evidence/docs and full rehearsal (AC-14–AC-17, rerunning earlier coverage).
  Each phase rehearses its own complete procedure before a real phase run;
  no end-to-end real acceptance is enabled until phase 3's entire procedure
  passes normal PR CI. No additional ticket is created, no PRs are stacked,
  and no intermediate phase closes #87 or claims the full capability. The
  freeze records all phase boundaries and open-question resolutions first.
- **D7 — Evidence without a privileged runtime publisher.** Runtime produces
  only a validated sanitized summary artifact with seven-day retention. A
  separate job with no account secrets posts only a schema-validated rendering
  to fixed ticket destinations, with a unique evidence identifier. It never
  executes artifact content or expands arbitrary strings into shell commands.
  Durable observations are promoted in a reviewed records PR, not by granting
  runtime contents-write access. #75 stays open until its actual-main evidence
  and observation are recorded; a successful script alone does not close it.

## Open questions

These block `ready-for-freeze`. Repository evidence does not settle them; this
draft makes no network probe, account change or external policy assertion.

1. **Q1 — Headless login permission and feasibility.** No repository source
   establishes provider terms permitting credential-driven browser automation,
   nor a challenge-free test-account flow without interactive 2FA. Options:
   (a) obtain documented provider permission/terms confirmation and qualify a
   dedicated no-interactive-2FA account; (b) use a provider-supported automated
   test login facility if the provider confirms one; (c) retain the requirement
   as blocked rather than replace it with token injection/manual login.
   **Recommendation:** (a), preferring (b) if formally supported. The owner
   supplies sanitized confirmation; a bounded, non-persistent qualification
   establishes the actual page/state sequence before freeze. Do not infer that
   any facility or exemption exists. No CAPTCHA/2FA workaround is an option.
2. **Q2 — One-time OAuth/callback and environment provisioning.** Existing docs
   use a public HTTPS proxy/callback arrangement; they do not establish a
   CI-stable registered callback, automatic TLS/reachability, or the job token's
   ability to read acceptance-environment protection. Options: (a) provision a
   fixed dedicated HTTPS endpoint plus the OAuth application, signing key and
   policy-read access during one-time setup; (b) provider-confirmed loopback
   callback for the upstream application, with local proxy routing; (c) a
   provider-approved alternate CI callback arrangement. **Recommendation:** (a)
   with automatic operation and no per-run approval. Confirm it preserves the
   loopback host bind, production callback/issuer/Origin checks and least
   privilege. If administrative policy read needs broader credentials, return
   to the owner instead of adding a PAT. Publish only the arrangement and
   boolean qualification, never endpoint/identity values.
3. **Q3 — Durable journal, share and cleanup API qualification.** Sharing is
   explicitly unmeasured; no source proves the revoke/recreate or scoped
   permanent-trash routes, safe server-side reconciliation, or a private
   durable journal location across disposable hosted jobs. Options: (a) qualify
   minimal provider operations and use a private dedicated provider-side
   journal with intent/ACK durability and read-back; (b) a separately provisioned
   private journal service with narrowly scoped access, included in one-time
   setup; (c) block remote automation until either can meet BR-464/465.
   **Recommendation:** evaluate (a) with a minimal bounded double protocol
   first, then an authorized sanitized real measurement; choose (b) if the
   journal cannot safely bootstrap or reconcile itself. Specify recovery from
   journal-write uncertainty too. Do not use public artifacts, repo files or
   blind name-based recreation as journal persistence. Freeze must enumerate
   exact qualified routes, predicates and startup/restart bounds.
4. **Q4 — Independent metadata timestamp oracle.** The API's raw
   `last_modified_at` read cannot also define its expected value. No repository
   evidence establishes independently controllable modification times for a
   folder and received item. Options: (a) qualify an API-supported timestamp
   setter and exact read-back on synthetic fixtures; (b) use an independently
   qualified provider audit/change source for expected whole seconds;
   (c) provision independently measured immutable metadata fixtures once, with
   documented provenance in protected setup data. **Recommendation:** (a) if
   supported, otherwise (c) within the single setup. Folder bytes remain null
   by contract; its modification time still needs independent evidence. No
   extra manual measurement per run is accepted. Update the info manifest
   validation to require this provenance for all three classes.
5. **Q5 — Measured latency and budget feasibility before release gating.** The
   two-of-three deadline failures are insufficient to promise reliability;
   cold fixture/bootstrap/browser counts and durations are also unmeasured.
   Options: (a) owner accepts strict failure immediately, with no new SLO;
   (b) measure three bounded automated runs (one cold, two warm), then decide
   whether to enable release gating under unchanged deadlines; (c) wait for
   #77's separately reviewed read retry after these measurements. **Recommendation:**
   (b), passing distributions and timeout/error counts to #77; keep release
   gating disabled until that owner decision, and do not declare #87 complete
   while it is disabled. Runs used for measurement retain normal unsuccessful
   status on failed checks. Resolve the activation decision and new budget
   ceilings before freeze, or revise/review this spec if measurements require
   a different contract. An owner choice of (a) accepts operational failures,
   not ignored checks or an enlarged product deadline.

## Stress-test
