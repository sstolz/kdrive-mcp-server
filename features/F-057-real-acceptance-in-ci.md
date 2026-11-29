---
id: F-057
title: Automated real kDrive and MCP SDK acceptance in CI
ticket: "#87"
status: draft
version: 1
---

## Context

The owner decision of 2026-11-16 requires real API and client acceptance to run
without an owner action after one-time setup. This setup may be completed in
two provisioning steps: A first, then B later (owner fact, 2026-11-29). This
work starts after 1.0.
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
  to a separate B operator process with its own read-only B-only credential
  mount, never to the product process (including in-process `main(deps)`
  composition). Its closed command channel accepts only fixed, schema-validated
  fixture operations and returns bounded results to the A/journal operator; no
  arbitrary command, endpoint, environment injection or credential return is
  allowed. B is absent from product environments, mounts and dependencies.
  No other secret is added to that two-file directory. Verified by: AC-02, AC-04, AC-16.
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
  acceptance environment and hosted `ubuntu-24.04`, timeout 120 minutes,
  permissions exactly `{contents: read, actions: read}`. `acceptance-evidence`
  needs `real-acceptance`, runs with `always()` under that same guard, has no
  environment, uses hosted `ubuntu-24.04`, timeout 5 minutes and permissions
  exactly `{contents: read, actions: read, issues: write}`. `publish-image`
  needs `verify`, `real-acceptance` and `acceptance-evidence`; only successful
  exact-SHA acceptance and evidence permit publication. All downstream jobs
  retain their dependency edges and receive the explicit conditions below.
  With the switch disabled, both new release jobs are
  skipped and the existing verify/publication dependency policy is preserved;
  no skipped result is presented as acceptance success. Each guarded job `if`
  embeds a reviewed literal `false`, never `vars` or `env`; activation changes
  all gate literals consistently to `true`. Retain the original canonical-repo,
  main-ref and non-dry-run guards. Runtime adds `!cancelled() &&
  needs.verify.result == 'success' && false`; evidence adds `always() && false`
  under those guards. `publish-image` retains those original guards AND uses
  `!cancelled() && needs.verify.result == 'success' && (!false ||
  (needs.real-acceptance.result == 'success' &&
  needs.acceptance-evidence.result == 'success' &&
  needs.real-acceptance.outputs.run_attempt == format('{0}', github.run_attempt) &&
  needs.acceptance-evidence.outputs.run_attempt == format('{0}', github.run_attempt)))`.
  Both jobs expose only their validated nonsecret `run_attempt` as job output;
  the evidence job validates the full run/attempt/SHA binding. Missing outputs
  fail the enabled condition, including rerunning publication alone.
  The `!false` bypass becomes `!true` on activation. Every other job transitively
  downstream of the gated pair (`real-acceptance`, `acceptance-evidence`) has an explicit `!cancelled()` and
  `needs.<each>.result == 'success'` for every direct need, plus its original
  guards; `publish-image` alone uses the explicit literal bypass above for its
  two gated direct needs while disabled. In particular, `publish-npm`,
  `read-back` and `publish-release` receive these explicit clauses, even when
  their only direct needs are successful publishing jobs. Policy rejects any
  implicit status condition anywhere in this transitive downstream set and
  verifies every direct-need clause (including the two gated needs when enabled).
  Hypothesis, not an offline measurement: implicit `success()` may consider
  skipped ancestors (the actions/runner#491 behavior). The explicit policy makes
  that hypothesis irrelevant; the orchestration double models ancestor-skip
  semantics and verifies the whole publication chain in disabled mode.
  No acceptance credential reaches publishing jobs. Verified by: AC-14–AC-15.
- **BR-357 v4** (from v3) — Existing release steps retain order. The new job
  checks out `github.sha` with full history and no persisted credentials,
  validates the original release inputs with `make release-check`, prepares
  dependencies without secrets, downloads and validates BR-477's prior
  verified-baseline summary through a commit-SHA-pinned action before operator
  admission (absent/invalid evidence refuses with zero provider calls), then
  downloads this run's `verify`-produced
  `npm-tarball` using a commit-SHA-pinned artifact-download action, and matches
  its digest to `verify`'s integrity evidence for the selected SHA before any
  extraction/execution or secret admission. The candidate CLI under test is
  exactly this verified tarball; missing/mismatched integrity fails closed.
  It validates the protected environment, then runs
  `make real-acceptance` with always-run cleanup. It never executes code from
  `inputs.sha`; a mismatch refuses admission. `acceptance-evidence` has exactly
  pinned checkout of `github.sha` without persisted credentials, pinned download
  of the sanitized summary artifact from this run, and
  `make real-acceptance-evidence`; the publisher uses only built-in runtime
  modules and needs no dependency installation. Acceptance and evidence bind
  `(run_id, run_attempt, selected SHA)` in artifact naming and validation.
  Re-running failed jobs cannot reuse another attempt's acceptance/evidence;
  missing fresh success blocks publication and requires a full rerun. Main
  moving before secret admission refuses the release, even if its earlier SHA
  was authorized; a new current-main release decision is required. The selected
  SHA is never silently changed. Any later existing release current-main check
  likewise fails if main has advanced during the run; acceptance success never
  waives that check. Verified by: AC-14–AC-15, AC-17.
- **BR-358 v4** (from v3) — Existing closed step-input sets remain. The new job
  has only the BR-357 steps, including its pinned verified-tarball download
  and integrity match; release-check receives the existing verify-phase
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
  old scheduled or earlier-`run_attempt` success cannot substitute for this
  dispatch attempt's result. With the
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
  drive) and B (shares from its separate test drive to A), their API
  tokens with the provider's product-wide `drive` scope (not one-drive scope),
  the existing HTTP mode's bearer credential, account/drive selectors,
  identity allowlist, a pre-provisioned private journal anchor/reference and
  protected metadata provenance solely as environment secrets. Test content is
  synthetic. Secret identifiers are fixed configuration keys; values are never
  workflow inputs, repository variables or artifacts. Environment protection,
  journal anchor and all option-(c) immutable timestamp-oracle fixtures with
  provenance are always provisioned in this single setup, even if the setter
  later qualifies. The single setup is one provisioning procedure that may
  occur in two steps: A and A-only fixtures first, B and B-dependent fixtures
  later; no later per-run manual fixture work is required. Until B's secrets
  exist, every B-dependent item, including received-share fixtures, F-050
  AC-09's received item, F-014 AC-25 revocation and BR-466, reports exactly
  `pending setup` with zero provider calls for that item and never success.
  A-only items continue in qualification/measurement modes; missing required
  A/setup secrets still refuse admission. A pending B item prevents overall
  acceptance, verified cold baseline completion and closure of #87 and #75. No real browser-login or OAuth
  callback secret is required. Dedicated accounts and selected-drive/ownership
  checks bound access; token scope alone does not. Protected setup records token
  expiry privately and provisions a lifetime covering scheduled operation or
  documents rotation before expiry; CI never refreshes/rotates tokens. The first
  401 stops without retry and emits only the fixed diagnostic
  `ACCEPTANCE_TOKEN_INVALID: replace the affected account token in the protected
  real-acceptance environment and update its expiry setup record`.
  No provider error or credential value is emitted.
  Verified by: AC-02–AC-03, AC-12, AC-16, AC-18.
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
  persistent IDs/counts and creates no duplicate. Exceptions are the revocable
  share and A's corresponding received-item IDs after recreation: re-discover
  and verify owner, source, recipient, ancestry, rights and unique visibility
  before regenerating the manifest; neither ID is persistent. The version-file
  ETag is also fresh, verified on its unchanged file ID against expected bytes.
  Immutable metadata-oracle identities stay persistent. With B pending, keep
  only a private incomplete A-only inventory for independent setup/probes;
  withhold the complete consumer manifest, never fabricate received IDs or
  mark a B-dependent consumer successful. Conflicting, foreign,
  ambiguous or extra data fails closed without destructive repair.
  Verified by: AC-04–AC-05.
- **BR-464 v1** — Before each fixture mutation or bounded batch (at most 50
  target writes), durably record one intent covering all members: owner account,
  fixed owned prefix/parent, expected count and deterministic member names,
  types and content hashes. Intent write and exact read-back precede targets;
  after definite results, ACK write and exact read-back precede dependent actions.
  Conditional operations use single-member batches. Timeout, disconnect or
  missing ACK halts the batch/dependents; bounded reads reconcile its complete
  predicate, never count alone. Never replay a sent uncertain write across runs.
  Unsent members proceed only with proof they were never dispatched; otherwise
  quarantine and fail with a fixed diagnostic.
  A owns the private journal on A's test drive; only the operator accesses it
  with A's token, including records of B's actions. Its pre-provisioned protected
  reference stores versioned JSON checkpoints: schema/generation, run/attempt,
  ordered intents, predicates, dispatch state and definite ACKs/returned IDs.
  Uncertain journal writes are read-reconciled at that exact reference; unresolved
  state blocks mutation, compaction and recreation. No name-based recreation.
  Retain current and previous verified checkpoint versions, unresolved intents
  and at most 1,024 records / 1 MiB in the current checkpoint; compact resolved
  history before new work or fail closed at the bound. Each checkpoint includes
  the housekeeping intent for its superseded version's removal by exact version
  reference. After current read-back, delete only that old version and read back
  absence (at most two extra attempts per commit). This housekeeping is covered
  by the checkpoint intent itself, without recursive journal writes; uncertainty
  permits only read reconciliation, never replay. At most one extra version
  exists during commit; unresolved housekeeping blocks the next commit. Never
  discard unresolved records or recovery versions. Phase 1 qualifies this
  retention/compaction protocol; unsupported version removal blocks dependent
  work. Only qualified operations execute outside the bounded probe. D4 charges
  journal and version traffic, including checkpoints around product mutations.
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
- **BR-466 v1** — With B's setup complete, the product remains in the same
  AC-25 process/session while a separate B-only operator process (BR-212 v2)
  performs revocation/recreation through its closed command channel; B's token
  never enters that product process. While B's secrets are absent, this item
  ends as fixed sanitized `pending setup`, with zero provider calls and never
  success; independent items proceed. After the successful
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
  version retention/compaction, and BR-474's timestamp setter/read-back.
  Its complete success, failure and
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
  both accounts at a time. GitHub can replace an older pending run despite
  `cancel-in-progress: false`; report it as cancelled/blocked, never accepted
  or measured. Replacement of pending release acceptance by any other run
  (including dedicated dispatch or schedule), or the reverse, blocks that release. D6 specifies phase inputs/evidence. The dedicated
  workflow has only dispatch/schedule
  triggers, top-level `permissions: {}`, one hosted protected runtime job with
  `{contents: read, actions: read}` and timeout 120 minutes, followed by a
  secret-free evidence job with only
  `{contents: read, actions: read, issues: write}`. No acceptance job has
  package-write, contents-write or id-token-write permission. Release evidence
  uses the same isolated publisher contract. Verified by: AC-01, AC-14–AC-15, AC-19.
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
  Verified by: AC-11, AC-19.
- **BR-473 v1** — Success requires all required checks, each matrix cell,
  metadata qualification and cleanup to pass. Timeout, missing sample coverage,
  unsupported shape, required `not qualified` or `pending setup` item, skipped
  stage or inconclusive
  check produces unsuccessful acceptance, preserving sanitized partial
  measurements. Distributions describe
  this run and impose no new percentile pass threshold. Verified by: AC-11–AC-15, AC-19.
- **BR-474 v1** — `make kdrive-info-acceptance` or its bounded successor checks
  a mandatory designated file, folder and received-share item against raw
  metadata and SDK `kdrive_info`, with independently known size and whole-second
  modification time in the private manifest. Folder size is null by BR-436;
  missing/unsupported dates or absent received item cannot pass this procedure.
  Timestamp expectations use (a) an API-supported setter with exact read-back
  on synthetic fixtures only if phase-1 qualification proves it; otherwise (c)
  independently measured immutable metadata fixtures provisioned once, with
  provenance in protected setup data for all three classes. Always provision
  these fallback fixtures during the single two-step setup, irrespective of
  eventual setter qualification. Their independent measurement uses a separate
  owner setup observation of the provider UI/export (not the API/SDK response
  under test), recording the observed timestamp, source timezone, conversion
  to whole-second UTC, item class/identity, observation date and immutable
  content hash/size where applicable in protected provenance. A source lacking
  second-level precision or unambiguous timezone is unqualified; never round a
  coarse display into an expected second. Freeze these fixtures after measurement
  and verify identity/content and provenance before use; drift fails closed.
  If B is absent, the received item instead follows BR-461's zero-call
  `pending setup` result while file/folder checks proceed. The response under
  test never supplies both value and expectation. Without a qualified independent
  oracle, only dependent metadata items report sanitized `not qualified` and
  cannot pass; other checks continue. A real qualification contradicting this
  contract requires a new spec version, review and freeze before phase 2.
  Preserve the 32 GET-attempt and 120,000 ms bounds. Verified by: AC-12, AC-18.
- **BR-475 v1** — Operator docs give only placeholder setup, automatic sequence,
  budgets, evidence schema, BR-474's independent timestamp measurement method
  and protected provenance fields, the single setup's A-then-B steps and
  `pending setup` handling, and failure/reconciliation instructions; former
  owner-run fixture/prompt/cleanup instructions link to their replacement.
  Post applicable evidence to #87, #75 and #77 only while each is open;
  after each closes use workflow summary only, with no comment. Failure to read
  ticket state fails evidence completion. Evidence includes date, command,
  actual-main SHA, results and a
  unique `<ticket>-<act>-<round>-<author>` identifier. A sanitized dated
  observation in `docs/observations/kdrive-api.md` links metadata and latency
  evidence; no per-run file enters the product repository. Verified by: AC-15–AC-16.
- **BR-476 v1** — Before each real phase procedure, normal secret-free PR CI
  executes that phase's complete actual launcher/operator/client/evidence/cleanup
  path end to end using the substitutions below. Doubles use synthetic
  credentials/data; the product gains no origin, TLS or CA override. Test-only
  composition and payload selection stay outside shipped product configuration.

  | Matrix cell | Layer replaced in Double | Rehearsed claim |
  | --- | --- | --- |
  | Source packed CLI / navigation / write / upload | Provider transport via in-process `{lookup, connect}` in test composition | Product/provider assertions through real launcher authentication |
  | Source-built image stdio | Image payload replaced by registry-served synthetic stub image | Container launcher, SDK framing, matrix and evidence mechanics |
  | Published npx stdio | Published executable replaced by registry-served synthetic stub package | Resolution/install/launcher, SDK framing, matrix and evidence mechanics |
  | Published image stdio | Published payload replaced by registry-served synthetic stub image | Digest/pull/launcher, SDK framing, matrix and evidence mechanics |
  | Source HTTP bearer | Provider transport via in-process `{lookup, connect}`; real HTTP/bearer entry retained | HTTP authentication and product/provider assertions |
  | Existing OAuth-proxy checks | Synthetic OAuth upstream and drive | Existing proxy behavior only |

  GitHub policy, registry and evidence APIs use service doubles outside product
  configuration. Test compositions still use actual launchers. Published stubs
  do not prove published product behavior: published product-to-provider (and
  unmodified source-image-to-provider) checks first execute in Real. Before full real acceptance,
  the complete combined procedure passes this rehearsal. Verified by: AC-17, AC-18.
- **BR-477 v1** — Before any release-gating activation decision, execute three
  bounded automated measured executions: one cold, then two warm, without
  resetting the persistent baseline. `full`, schedule and release modes refuse
  with zero provider calls until a verified cold baseline is recorded in the
  journal. Before operator admission, require a validated prior
  evidence record attesting the journal's verified-baseline generation; absent,
  invalid or unavailable evidence refuses even a provider journal read. This
  record is the sanitized run/attempt/SHA-bound summary artifact validated by
  the isolated publisher, selected as the latest validated canonical protected
  summary of any mode (measurement, full or schedule) reconciling the same
  baseline-generation marker, downloaded via pinned action and validated, never
  a caller flag. Later full/schedule summaries renew the attestation within
  retention. If all qualifying summaries expire, admission fails closed with
  zero provider calls, including journal reads; no automatic recovery exists.
  A newly dispatched measurement must reconcile the journal's verified baseline
  and publish a validated summary to restore admission.
  The baseline-generation marker persists unchanged through later checkpoint
  commits. After admission, reconcile that exact marker in the journal before
  any mutation;
  stale/mismatched state refuses further work. Only `measurement` can create or
  resume the large cold baseline; qualification remains limited to probe targets.
  A measurement ending before the journal records the complete verified baseline
  is `cold-incomplete`, including a run with B pending. Record its attempt ID,
  status, partial distributions and error/timeout counts separately; increment
  the incomplete-attempt count, never the measured-execution count. The next
  measurement resumes bootstrap from durable intents/ACKs, never replays uncertain
  writes and is the cold measurement only if it completes and durably records
  the verified baseline. Its report identifies resumed setup and earlier
  incomplete-attempt count; timings cover only that execution, not a fabricated
  fresh creation. A completed baseline requires all A/B invariants and cleanup;
  record its marker only after those verifications. The run completing it counts
  as the one cold measured execution even if a later independent check fails;
  normal failing status is retained. Subsequent two measurement executions are
  warm; each has independent D4 bounds and unchanged 5,000 ms deadlines. Publish
  sanitized BR-472 distributions and timeout/error counts to #77/#87, including
  partial evidence on failure. These are measurements, not retries to obtain
  green results; no failure is ignored. Blocked/cancelled runs never count as
  measured, and incomplete runs have their own count. #87 remains open until
  all three executions are measured and actual-main acceptance succeeds;
  #87 and #75 cannot close while B is pending. Verified by: AC-19.
- **BR-478 v1** — The version-controlled release-gating switch
  `real_acceptance_release_gate` is the policy name for the consistent reviewed
  literals in BR-356's guarded job conditions, not an `env` or `vars` key. It
  ships as `false`, cannot be overridden by a
  dispatch input, and remains false until a later explicit owner decision on
  BR-477's three-run measurements. Dispatch/scheduled measurement checks remain
  normally failing on failure; no ignored checks or `continue-on-error` are
  introduced. Activation is a reviewed workflow change tied to that decision
  and retains BR-452 v2's exact-SHA fail-closed dependency policy. #87 cannot
  close while the switch is disabled, without the three-run evidence, or before
  successful actual-main acceptance with the enabled workflow contract.
  Declining activation requires a new spec version, review and freeze redefining
  closure; the decline alone cannot close #87 under this contract. A live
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
| B → A | Stable received root; child folder with exactly 257 children, readable grandchild, denied descendant; separate revocable received folder; unrelated inaccessible control |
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
main after successful rehearsal, except D6's bounded qualification mode.
AC-07–AC-12 Real run only in phase 3. Neither mode's results are claimed here.

- **AC-01 (BR-460, BR-470, BR-015 v8, BR-215 v3, BR-358 v4)** — Given parsed
  workflows and synthetic admission contexts for every allowed/forbidden event,
  canonical/fork repository, branch/tag, dirty tree, stale main and SHA mismatch,
  When policy/admission executes, Then only the allowed current-main contexts
  reach credential materialization; forbidden cases make zero provider calls.
  Mutations adding PR-target, secret inheritance, arbitrary ref checkout,
  excessive permissions or acceptance secrets in normal CI are rejected.
  Verified by **Double** `TestBR460_admission_matrix` and
  `TestBR015_v8_acceptance_secret_policy` in `tests/real-acceptance/policy.test.ts`.
- **AC-02 (BR-461–BR-462, BR-212 v2, BR-171 v4, BR-358 v4)** — Given valid and invalid
  external secret/state paths, planted credential/identifier canaries and a
  dependency install attempting to read secrets, When the real Make/entry path
  executes, Then existing refusals precede Docker, install/build receive no
  secret, each runtime receives only its allowed files, B's token never reaches
  the product process's environment, mounts or injected dependencies; the B
  operator is a separate process with a B-only mount and closed validated
  command channel. Every public output omits canaries. Verified by **Double**
  `TestBR461_two_step_setup_and_pending_B` and
  `TestBR462_secret_lifetime_and_launcher_isolation` in
  `tests/real-acceptance/entry.test.ts`; **Real** the same launcher's sanitized
  setup/teardown outcomes, without publishing private filesystem evidence.
- **AC-03 (BR-460–BR-461, BR-358 v4)** — Given main-only protected environment policy with
  no required per-run approval and complete synthetic provisioning, When setup
  validation runs, Then admission succeeds. With A provisioned and B absent,
  B-dependent items finish as fixed `pending setup` with zero calls (including
  A-side received discovery for those items); independent A-only checks proceed
  in qualification/measurement, without overall success or #87/#75 closure.
  Full/schedule/release still obey BR-477's zero-call baseline refusal. Later B
  provisioning completes the same setup and enables qualification/bootstrap of
  B-dependent items without resetting A. Missing required A/setup secrets, unreadable policy,
  wildcard/branch-wide admission, absent environment or approval-required policy
  fails before provider access. Expired/revoked token cases stop at the first
  401 with BR-461's fixed setup diagnostic and no retry or raw error.
  Verified by **Double**
  `TestBR460_environment_protection` in `tests/real-acceptance/policy.test.ts`;
  **Real** workflow's environment-check and automatic start after the single
  documented setup (possibly A first, B later). Administrative policy read uses only the job token and
  fails closed if unavailable; no broader credential is added as a fallback.
- **AC-04 (BR-463, BR-212 v2)** — Given dedicated drives empty except for
  protected one-time setup data and bounded phase-1 probe targets, When bootstrap
  runs twice through the launcher, Then every inventory invariant and private
  manifest field is verified, first-run creations are bounded, and the second
  run has zero persistent-fixture creations and stable verified IDs/counts
  except BR-463's revocable share/received IDs and version ETag. Changed values
  are re-verified and regenerated, never asserted as persistent manifest IDs.
  Verified by **Double** `TestBR463_cold_then_warm_bootstrap` in
  `tests/real-acceptance/fixtures.test.ts`; **Real** initial automated cold run
  and two subsequent warm measurement runs, summarized only as counts and booleans.
- **AC-05 (BR-463–BR-464, BR-469)** — Given wrong ownership, duplicates, invalid
  ancestry/content/counts, partial bootstrap, checkpoint/version retention at
  its bounds, or crash before/after each intent, target, ACK or housekeeping
  boundary, When bootstrap/rerun reconciles, Then foreign/ambiguous data is
  untouched, no uncertain mutation is replayed, and only uniquely proven state
  can proceed; journal ownership, bounded records/versions, safe compaction and
  retention uncertainty preserve every unresolved intent. Verified by **Double**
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
  the real 60-second interval, not a shortened clock, and re-verification of
  recreated share/received-item IDs. Double also asserts the separate B process
  boundary and absent-B zero-call `pending setup` path, never success.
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
  acceptance stages in phase 3 only. Double uses BR-476's in-process source
  provider doubles and synthetic published package/image stubs; published cells
  rehearse mechanics only, with product/provider assertions first in Real.
  A missing public artifact is failure, not a local fallback.
- **AC-10 (BR-468, BR-171 v4)** — Given the already supported token/bearer
  authentication and real fixture-scoped HTTP server, When the SDK initializes,
  lists tools, reads permitted metadata/resource bytes, attempts denied access
  and closes, Then the real-drive assertions pass and unauthenticated or invalid
  bearer calls remain refused. Existing OAuth-proxy checks that need no real
  provider login also pass, with synthetic upstream results labelled separately.
  No browser or real OAuth callback is exercised. Verified by **Double**
  `TestBR468_http_bearer_and_existing_proxy_checks` in
  `tests/real-acceptance/http.test.ts`; **Real** authenticated HTTP SDK stage
  against the real drive in phase 3 only; Double replaces only the source
  provider transport while retaining HTTP/bearer entry. Synthetic proxy results do not qualify provider login.
- **AC-11 (BR-471–BR-473, BR-211 v4, BR-215 v3)** — Given scripted durations,
  pre-send failures, redirects, timeout/cancel and no-sample routes, When timing
  aggregation and boundary admission run, Then each attempt settles once,
  nearest-rank quantiles/buckets/counts match the scripted values, censored
  samples are labelled, attempt N+1 sends nothing and a deadline fails the
  check without retry. The cold counter rehearsal asserts D4's two-hop
  journal pricing, each stage bound/margin, phase-1 inclusion without double
  counting, cleanup reserve and the 11,000-attempt global ceiling; it also
  covers qualified single-hop optimization with unchanged fallback caps.
  Verified by **Double** `TestBR471_cold_stage_and_global_budget_arithmetic`,
  `TestBR473_required_item_failure_and_pending_setup` and
  `TestBR472_distribution_and_bounds`
  in `tests/real-acceptance/metrics.test.ts`; **Real** per-route sanitized
  distribution collected on success and failure in phase 3 only, within
  unchanged deadlines. Phase-1 probe metrics do not satisfy AC-11 Real.
- **AC-12 (BR-461, BR-469, BR-474, BR-473; BR-436 v1, BR-437 v1)** — Given independently known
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
  qualified oracle, without a new manual measurement per run. Double proves
  fallback fixtures/provenance were provisioned even when the setter qualifies,
  rejects coarse/ambiguous independent timestamps, and covers A-only file/folder
  progress with the B received item `pending setup` and zero calls.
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
  SHAs, earlier-attempt artifacts, main moving before admission and pending-run
  replacement by any other run (including dedicated dispatch/schedule/release),
  When workflow-contract
  validation and orchestration execute, Then the
  initial shipped switch is false and no dispatch override exists; activation
  requires the later owner decision and measurement evidence. Disabled release
  acceptance/evidence jobs are skipped with publication behavior identical to
  BR-356 v3 across success/failure/skip/cancel/dry-run cases, through final
  Release publication. The double models implicit ancestor-skip semantics;
  policy mutations removing the explicit status or any required direct-need
  success clause from any transitive downstream job are rejected. Pending replacement
  is cancelled/blocked, never accepted. With gating
  enabled, only this dispatch's successful exact-SHA acceptance and evidence
  permit the first publication; failure/cancellation/skip/inconclusive results
  block it. Dry run uses doubles, no acceptance secrets/provider calls; existing
  release go, read-back and artifact rules remain. Verified by **Double**
  `TestBR478_release_gate_defaults_off_and_owner_activation_contract`,
  `TestBR452_v2_pre_release_dependency_and_dry_run` and
  `TestBR356_v4_literal_gate_disabled_equivalence_enabled_fail_closed` and
  `TestBR470_any_run_pending_replacement` in
  `tests/release-policy.test.ts` and the release orchestration rehearsal.
  **Real** actual-main workflow-contract verification after the later owner
  decision and reviewed activation; future explicitly authorized non-dry release
  exercises the live prerequisite job separately. No live release is requested
  to close #87; disabled gating prevents closure.
- **AC-15 (BR-462, BR-470, BR-473, BR-475, BR-356 v4, BR-357 v4)** — Given planted identifiers/raw
  errors in every stage, When the allowlist sanitizer and secret-free evidence
  publisher run, Then only validated summary fields reach workflow summary and
  applicable #87/#75/#77 comments only while each is open; closed destinations
  receive workflow summary only and no comment; malformed summaries fail closed
  with a fixed error. Double covers all destination open/closed combinations
  and unavailable ticket state; summary validation also checks the prepared
  package-tree integrity digest and image digest, and rejects earlier-attempt
  artifacts. AC-02's dependency canary covers resolution with ignore-scripts and
  proves no runtime installation/pull/re-resolution occurs after secret admission.
  Given a successful actual-main run, When durable knowledge is curated, Then
  `docs/observations/kdrive-api.md` records dated metadata qualification and
  route distributions linked to evidence, enabling #75's acceptance closure.
  Verified by **Double** `TestBR462_evidence_allowlist` in
  `tests/real-acceptance/evidence.test.ts`; **Real** workflow summaries/comments
  and the reviewed observation update. Publishing failure fails evidence
  completion, never reruns provider writes.
- **AC-16 (BR-461, BR-475 and all versioned rules)** — Given owner-run documentation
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
  acceptance sequences, SDK artifact startup with BR-476's published stubs and
  source provider doubles, bearer HTTP and existing synthetic proxy checks, provider-operation and timestamp qualification,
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
- **AC-18 (BR-461, BR-469, BR-464–BR-465, BR-474, BR-476)** — Given the protected journal
  anchor, synthetic owned probe targets and qualified/unqualified operation
  variants, When phase 1 runs its bounded probe and reconciliation, Then B's
  share remove/re-create, scoped trash removal and journal intent/ACK/read-back,
  version retention and compaction are classified independently. Journal-write uncertainty never replays a write
  or recreates by name. Qualified timestamp setting has exact read-back;
  otherwise the protected immutable oracle, already provisioned with independent
  provenance in the single setup, is validated. B-absent cases assert each
  dependent item `pending setup` with zero calls while A-only probes proceed.
  Unsupported operations
  yield sanitized `not qualified` only for dependent items, leaving independent
  checks runnable; any required unqualified item prevents overall acceptance.
  A contradictory real result blocks phase 2 until a new version/review/freeze.
  Verified by **Double** `TestBR469_qualification_probe_and_fail_closed` and
  `TestBR474_timestamp_oracle_selection` in
  `tests/real-acceptance/qualification.test.ts`, running the full launcher/probe
  success/failure/restart procedure in normal PR CI; **Real** phase-1 bounded
  qualification after that rehearsal, with sanitized #87 evidence and private
  route/predicate/read-back details.
- **AC-19 (BR-477–BR-478, BR-470, BR-472–BR-473)** — Given a rehearsed full workflow
  and an initially absent cold baseline, When one cold and two warm automated
  measurement runs
  execute within independent D4 bounds, Then each publishes per-route latency
  distributions, timeout/error counts and unchanged failure status to #77/#87.
  No failed check is ignored, no 5,000 ms deadline is enlarged, and blocked warm
  runs cannot count as completed measurements. Double covers full, schedule
  and release before baseline (zero provider calls, including journal reads),
  failure/loss at every cold-bootstrap boundary, repeated `cold-incomplete`
  attempts, journal-resumed completion as the sole cold measured execution,
  separate incomplete counts and partial reports, then exactly two warm measured
  executions. B-pending attempts remain cold-incomplete; independent checks
  proceed without acceptance or #87/#75 closure. Pending replacement by any
  other run is cancelled/blocked, blocks release and cannot count as measured;
  Double covers dispatch, schedule and release in both directions. Double also
  covers admission using the latest validated canonical protected measurement,
  full or schedule summary reconciling the same baseline-generation marker,
  and all qualifying summaries older than retention: full/schedule/release
  refuse with zero provider calls, including journal reads. No automatic
  recovery exists after expiry; a newly dispatched measurement reconciling the
  verified baseline and publishing a validated summary restores admission.
  Gating stays disabled pending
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
  the 1,001-child and received 257-child fixtures across runs, with exact
  counts verified
  each time; recreate only run-owned write/upload data. This avoids thousands
  of unnecessary writes. Reject full recreation per run (slow, more uncertain
  writes and load) and unchecked persistent fixtures (drift). The version file
  may advance between runs; each AC-26 derives its initial ETag afresh on the
  same file ID with verified bytes. Revocable share/received-item IDs may change;
  verify owner/source/recipient, ancestry, rights and visibility before manifest
  regeneration. Those IDs and the version ETag are never persistent invariants.
  Stable received-root and immutable metadata-oracle IDs stay persistent. The
  revocable share returns to its verified semantic baseline before success.
  Phase 1 qualifies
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
  evidence binds the candidate tarball downloaded by BR-357's pinned action
  and matched before execution; no repack substitutes for it. Build its image
  from the selected clean
  SHA without secrets. A not-yet-published candidate cannot run from public
  npx/registry; previous-release checks cannot prove its public distribution.
  F-056's post-publication read-back remains required. No staging publication is
  introduced to solve this ordering constraint.
- **D4 — Serial, hard-bounded run with journal arithmetic.** Remote operations
  and stages are serial. Global operator ceiling: 11,000 attempts / 5,400,000 ms
  (90 minutes), including a reserved final 300,000 ms / 1,664 attempts for cleanup.
  Caps count all hops, journal traffic, retention and reconciliation. A journal
  batch costs at most ten attempts: two checkpoint writes + two exact content
  read-backs × two hops (API 302 plus storage hop, per the API observations) +
  four version-retention delete/absence reads = 2 + 4 + 4 = 10. Every journal
  content read-back is priced at two hops, including admission/compaction and
  reconciliation. A single-hop route may be used only if phase 1 proves it;
  fallback pricing and caps remain two-hop, never assume that optimization.
  Target attempts are additional.
  Existing product invocation caps stay unchanged; journal traffic is separate
  operator traffic, charged within the same stage/global ceilings.

  | Runtime stage | Cold-run attempt arithmetic (upper bound) | Attempt cap / margin | Duration ms |
  | --- | --- | --- | --- |
  | Bootstrap/verify, controls and version overwrite | 1,300 creations × 2 target hops + 40 batches × 10 journal + 64 controls × (2 target + 10 journal) + 400 verification/reconciliation hops + 144 probe + 128 checkpoint admission/compaction hops = 4,440 | 4,800 / 360 | 1,800,000 |
  | Phase-1 qualification (inside bootstrap) | ≤8 probe actions × (2 target + 10 journal) + 32 read hops + 16 finalization hops = 144 | 176 / 32 | 150,000 (inside bootstrap) |
  | F-014 navigation | ≤400 product GET attempts; mutations charged to bootstrap controls | 400 / legacy cap unchanged | 900,000 |
  | F-050 info | ≤32 product GET attempts | 32 / legacy cap unchanged | 120,000 |
  | F-017 write | ≤200 product attempts + ≤200 single-member batches × 10 journal = 2,200 | 2,400 / 200; product cap 200 | 600,000 |
  | F-018 upload | ≤100 product attempts + ≤100 single-member batches × 10 journal = 1,100 | 1,200 / 100; product cap 100 | 300,000 |
  | SDK npx/image and bearer HTTP | ≤96 provider attempts + spare capacity | 128 / 32 | 300,000 |
  | Reserved cleanup/reconciliation | ≤96 actions × (2 target + 10 journal) + 256 read/compaction hops = 1,408 | 1,664 / 256 | 300,000 |

  Cold inventory: 1,001 A children + exactly 257 B children + at most 42 other
  structural/control fixtures = 1,300 creations. Larger received inventories
  fail closed for this bounded procedure. Use at most 40 batches of at most 50:
  21 for A's 1,001 children, 6 for B's 257 children and at most 13 for the 42
  structural/control fixtures. Each batch belongs to one owner and fixed prefix;
  all member parents exist and are verified before its intent. Parents and their
  descendants cannot share a batch. Bulk list pages verify synthetic members;
  individual content reads apply only to designated content/oracle fixtures.
  Bootstrap controls include share actions,
  timestamp setting and overwrite. The implementation supplies the concrete
  fixture/batch allocation and counter-based cold rehearsal with all journal
  traffic; no silent bound expansion. Bootstrap uploads total ≤16 MiB; upload
  acceptance keeps ≤1,048,576 bytes. Warm runs omit persistent creation batches.
  Read/reconciliation/compaction allowances above are hop totals, not logical
  content-download counts: e.g. 400 hops permit at most 200 two-hop content
  reads, 128 at most 64, 32 at most 16, 16 at most 8, and 256 at most 128.
  The concrete allocation must fit these allowances with two-hop journal reads.
  Stage caps sum to 4,800 + 400 + 32 + 2,400 + 1,200 + 128 + 1,664 = 10,624,
  leaving 376 global attempts beyond stage margins. Calculated stage upper
  bounds sum to 4,440 + 400 + 32 + 2,200 + 1,100 + 96 + 1,408 = 9,676;
  explicit stage margins total 948, plus 376 global spare = 1,324. Legacy
  navigation/info caps have zero added margin and remain unchanged. The
  qualification row is included in bootstrap, never added again. The cold
  counter-based rehearsal asserts these equations and every actual request hop,
  including failure/reconciliation and journal read-backs, against its stage
  cap and global reserve before dispatch; counter N+1 is refused.
  Durations sum to 4,320,000 ms, leaving 1,080,000 ms inside the operator ceiling.
  The phase-1 standalone procedure has 176 attempts / 150,000 ms including its
  cleanup (144 calculated plus 32 spare); in full runs its unused 32-attempt
  probe margin comes from bootstrap's 360 spare. Its targets never warm the
  large baseline. Uncertainty may fail a run within bounds; capacity does not
  guarantee provider latency. Navigation's 60-second wait counts; optional
  recording remains separate. Each measurement run has independent ceilings.
  Before operator start, bound secret-free policy/dependency/artifact preparation
  to 10 minutes / 100 registry-policy requests, candidate Docker build to 10
  minutes, and image pulls to 5 minutes / 100 registry requests. Never pull again
  with secrets. Runtime job timeout: 120 minutes = 25 preparation + 90 operator
  + 5 finalization margin. Evidence has a separate 5-minute job. Contradictory
  qualification requires version/review/freeze before phase 2, never larger caps.
- **D5 — Isolate credentials from PR/dependency code.** Use disposable hosted
  runners; no shared self-hosted runner or cross-run runtime cache. Pin
  Actions/container/SDK dependencies, install with lifecycle
  scripts disabled, and build before secret materialization. Resolve/install
  the published npx package and transitive tree with `--ignore-scripts` during
  secret-free preparation; resolve/pull the image by digest there too. Runtime
  uses that prepared tree/offline npx cache and local image, with no install,
  pull or re-resolution. Sanitized summary records public version/image digest
  and canonical resolved-tree integrity digest (versions and tarball integrity
  hashes, no private URLs/paths). A shrinkwrap is out of scope.
  Before admission verify the checkout and executable launcher/configuration
  against the clean selected revision, including Git metadata, using F-011's
  pristine-tree principles. Protected main-only environment policy is the
  platform boundary against a branch editing away a job guard. Trusted runtime
  dependencies can still read credentials while used; dedicated accounts and
  selected data bound that residual exposure. Accepted residual risk: without
  `npm-shrinkwrap.json`, transitive dependencies may change between preparations
  and that code later executes with A's token. Integrity evidence identifies the
  executed tree; it does not establish that the code is reviewed or safe.
  No unrelated production account
  credential is admitted.
- **D6 — Ordered phases within this one spec.** Deliver one PR at a time
  under #87: (1) credential/policy boundary, minimal dedicated workflow and
  isolated evidence publisher, bounded qualification probe,
  provider-side journal, fixtures, cleanup and timing (AC-01–AC-06, AC-11,
  AC-13, AC-18); (2) noninteractive navigation, SDK stdio/bearer HTTP and
  independently qualified metadata (AC-07–AC-12); (3) workflow/release switch
  integration (shipped disabled), evidence/docs and full rehearsal (AC-14–AC-17),
  followed by three bounded real measured executions (AC-19), with incomplete
  cold attempts separately reported; (4) owner decision, reviewed activation
  and actual-main enabled-contract verification (AC-14, AC-19). Phase 1's probe
  procedure, including restart/failure paths, runs end to end against a double
  in normal PR CI before real qualification. Its real results select qualified
  routes/oracle before phase 2; any contradiction requires a new spec version,
  review and freeze before phase 2. Each phase rehearses its own complete
  procedure before a real phase run. Phases 1 and 2 implement and rehearse
  bootstrap/fixture consumers against doubles; phase 1's Real qualification
  uses only bounded probe targets and one-time oracle data. Phase 2 has no Real
  consumer run; AC-07–AC-12 Real all wait for phase 3. Creation of the large
  persistent acceptance baseline waits for phase 3's cold measurement run;
  phase-1 probes never warm that baseline; phase 2 runs only doubles. Full real
  acceptance/measurement runs wait for phase 3's complete PR-CI rehearsal.
  A later owner decision on all three
  measurements and reviewed activation precede final actual-main acceptance;
  this is a future activation condition, not an unresolved choice in this draft.

  | Delivery phase | Workflow file | Triggers and closed inputs | Make target | Sanitized evidence path |
  | --- | --- | --- | --- | --- |
  | 1: bounded qualification after PR rehearsal/merge | `.github/workflows/real-acceptance.yml` | Main dispatch; sole required choice `mode: qualification` (one enum member); no schedule yet | `make real-acceptance MODE=qualification`, then `make real-acceptance-evidence` | Attempt-bound summary artifact → isolated evidence job → workflow summary and open #87 |
  | 2: consumers/rehearsal | Existing `.github/workflows/ci.yml`; qualification workflow unchanged | Existing CI triggers/closed inputs unchanged; no Real consumer mode | `make check` with phase-2 complete double launcher rehearsal | Normal CI report; qualification evidence remains phase 1 only |
  | 3: measurements/full acceptance | `.github/workflows/real-acceptance.yml` | Main dispatch; sole required choice `mode` in `{qualification, measurement, full}`; weekly `0 3 * * 1` selects `full`, no inputs | `make real-acceptance MODE=<closed mode>`, then evidence target | Attempt-bound summary artifact → isolated evidence job → summary and applicable open #87/#75/#77 |
  | 3: release integration | `.github/workflows/release.yml` | Existing closed release dispatch inputs unchanged; guarded job fixes `full`, initially disabled | `make real-acceptance MODE=full`, then evidence target | Same attempt-bound artifact and isolated evidence path |
  | 4: activation after three measurements | `.github/workflows/release.yml` | Explicit owner decision on measurements, then reviewed consistent literal change `false` → `true`; existing dispatch inputs unchanged | Actual-main enabled workflow-contract verification (AC-14/AC-19); no live release required | Owner decision and reviewed activation linked in #87, then exact-main-SHA enabled-contract evidence |

  Full dispatch, weekly schedule and release admission require BR-477's
  verified-baseline evidence; until then they refuse with zero provider calls.
  Measurement resumes cold-incomplete bootstrap from the journal. Missing B
  never blocks independent A-only qualification/measurement items; it prevents
  baseline completion, overall acceptance and closure of #87/#75.

  No arbitrary target, ref, endpoint or parameter input exists. Qualification
  runs only AC-18's bounded probe. Measurement/full run the complete suite;
  measurement sequence position is journalled internally, with no reset input.
  A B-pending run executes only independent items and emits incomplete results;
  it cannot supply a complete manifest or baseline marker.
  Phase 1 ships policy checks, concurrency, sanitizer and publisher before its
  first Real evidence; phase 3 extends these mechanisms, including the fixed
  prior-baseline artifact download/validation during secret-free preparation. The artifact location
  for every Real mode is the fixed private-to-sanitized handoff
  `real-acceptance-summary-<run_id>-<run_attempt>-<SHA>/summary.json`, downloaded
  by the isolated evidence job; baseline preflight may also download a prior
  canonical summary of any mode (measurement, full or schedule) via a pinned
  action under BR-477. Both readers
  validate the fixed schema/provenance before use. Its baseline fields are only
  a verified boolean, nonsecret baseline-generation counter and run/attempt/SHA
  binding; incomplete-attempt count/status and resumed-setup boolean are also
  allowlisted. No private anchor, fixture ID or raw manifest/journal accompanies it.
  No PRs are stacked, no intermediate phase closes #87, and disabled release
  gating prevents closure. The reduced scope excludes #152's login phase.
- **D7 — Evidence without a privileged runtime publisher.** Runtime produces
  only a validated sanitized summary artifact with 30-day retention, so at
  least three later weekly runs can renew the BR-477 attestation before it
  expires. A
  separate job with no account secrets posts only a schema-validated rendering
  to applicable fixed ticket destinations while each is open, with a unique
  evidence identifier; after closure use workflow summary only. Read destination
  state before commenting and fail evidence completion on read failure. It never
  executes artifact content or expands arbitrary strings into shell commands.
  Durable observations are promoted in a reviewed records PR, not by granting
  runtime contents-write access. #75 stays open until its actual-main evidence
  and observation are recorded and B setup is complete; a successful A-only
  script never closes #75 or #87 while B is pending.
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
  provenance in protected setup data. Always provision (c) during the single
  setup, in its applicable A/B steps, before qualification needs the fallback;
  BR-474 defines the independent measurement method. Reject (b), a separate provider audit/
  change source (another unqualified dependency when the chosen alternatives
  suffice), per-run manual measurement (violates one-time setup), and deriving
  both expectation and value from the same raw read (circular verification).
  Missing independent evidence disables only dependent items with sanitized
  `not qualified` results and cannot pass. Contradictory real qualification
  requires a new spec version, review and freeze before phase 2.

## Open questions

## Stress-test

- 87-spec-review-1-opus F1 (major) — retained — Batched intents and D4 cold-run arithmetic include all journal traffic and bounded stage/global margins.
- 87-spec-review-1-opus F2 (major) — retained — Reviewed literals and explicit status clauses preserve disabled publication behavior; policy tests prove equivalence and enabled fail-closed behavior.
- 87-spec-review-1-opus F3 (major) — retained — Layer-specific doubles use published stub artifacts for mechanics; published product/provider assertions first execute in Real.
- 87-spec-review-1-opus F4 (major) — retained — D6 maps phase workflows, triggers, closed inputs, targets and evidence; AC-07–AC-12 Real wait for phase 3.
- 87-spec-review-1-opus F5 (major) — retained — Revocable share/received IDs and version ETag are re-verified and excluded from persistent manifest invariants.
- 87-spec-review-1-opus F6 (major) — retained — Secret-free ignore-scripts package/image preparation and resolved-tree integrity evidence; floating transitives explicitly accepted without shrinkwrap.
- 87-spec-review-1-opus F7 (minor) — retained — A owns versioned JSON journal checkpoints; bounded records, recovery versions and journal-safe retention are qualified and budgeted.
- 87-spec-review-1-opus F8 (minor) — retained — Pending replacement is cancelled/blocked and covered by AC-14/AC-19, never accepted or measured.
- 87-spec-review-1-opus F9 (minor) — retained — Preparation/build/pull bounds plus operator/finalization margin derive the 120-minute timeout.
- 87-spec-review-1-opus F10 (minor) — retained — Freshness binds run_attempt; failed-job reruns cannot reuse old success and moving main refuses admission.
- 87-spec-review-1-opus F11 (minor) — retained — Comment only on open fixed tickets; closed destinations receive workflow summary only.
- 87-spec-review-1-opus F12 (minor) — retained — Product-wide drive scope, private token lifetime/rotation setup and fixed first-401 replacement diagnostic are explicit.
- 87-spec-review-1-opus F13 (minor) — retained — Declining activation requires a new reviewed/frozen spec version redefining closure.

- 87-spec-review-2-opus F1 (major) — retained — Two-hop journal read-backs yield ten-attempt batches; all stage/probe caps, margins and the 11,000 global ceiling are re-derived and asserted by the cold counter rehearsal.
- 87-spec-review-2-opus F2 (major) — retained — Every transitive downstream job has explicit status/direct-need clauses and original guards; policy rejects implicit status, and the double models ancestor-skip as an unmeasured hypothesis.
- 87-spec-review-2-opus F3 (major) — retained — Full/schedule/release refuse with zero provider calls before verified-baseline evidence; cold-incomplete attempts resume from the journal and are counted/reported separately, never as measured.
- 87-spec-review-2-opus F4 (minor) — retained — Separate B-only operator process/mount and closed command channel; AC-02 asserts B absent from product environment, mounts and dependencies.
- 87-spec-review-2-opus F5 (minor) — retained — Always provision fallback timestamp fixtures/provenance in the single two-step setup; independent UI/export observation, precision/timezone and immutable verification method are documented.
- 87-spec-review-2-opus F6 (minor) — retained — Received pagination inventory and D1 require exactly 257 children, consistent with D4's fail-closed bound.
- 87-spec-review-2-opus F7 (minor) — retained — D6 adds phase 4: owner decision, reviewed literal activation, actual-main enabled-contract verification and evidence.
- 87-spec-review-2-opus F8 (minor) — retained — Named BR-461/470/471/473 tests added and missing AC/BR reverse links made symmetric.
- 87-spec-review-2-opus F9 (minor) — retained — Closed release steps include pinned verify npm-tarball download and integrity match; pending-release replacement covers any other run.
- Owner fact (2026-11-29) — retained — Single setup permits A first, B later; all B-dependent items return fixed sanitized `pending setup` with zero item calls and never success until B secrets exist; independent items proceed and #87/#75 remain open.

- 87-spec-review-3-opus N1 (major) — retained — Admission uses the latest validated canonical protected measurement/full/schedule summary reconciling the same baseline-generation marker; AC-19 covers retention expiry with zero-call refusal and explicit measurement recovery, with no automatic recovery after expiry.
- 87-spec-review-3-opus N2 (minor) — retained — BR-470 and AC-19 now link to each other for pending-run replacement coverage.
- 87-orchestrator-1 — retained — With N1, a seven-day summary retention equal to the weekly schedule interval would let one missed or failed schedule expire the attestation; D7 retention raised to 30 days.
