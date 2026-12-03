---
id: F-057
title: Protected real-acceptance qualification in CI — token-only setup
ticket: "#87"
status: done
version: 3
---

## Context

This version was accepted on main `57b3736` on 2026-12-03
([#87 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7387867115)).

### v3 revision

F-057 v2 was accepted on main `093bcb2` on 2026-12-03
([#87 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7376306129));
its text is preserved in [history/F-057-v2.md](history/F-057-v2.md). V3 revises
it under the owner go of 2026-12-03 and is a draft: it neither freezes a
contract nor authorizes a real run.

Measured (real run 47084847613 on main `093bcb2`, sanitized summary): the share
create (`POST /2/drive/{d}/files/{f}/link`, body `{enabled: true}`) and the
timestamp setter (`POST /2/drive/{d}/files/{f}`, body `{last_modified_at}`)
each made one call, and that call failed; neither was a timeout or a 429. The
summary does not record the HTTP status. `shareEnabled` presence was false. The
anchor probe was `not run` because the setter was not qualified. See the
2026-12-03 entry of [API observations](../docs/observations/kdrive-api.md).

Public source (read 2026-12-03): the official open-source Infomaniak kDrive
Android client, GitHub `Infomaniak/android-kDrive`, files `ApiRoutes.kt`,
`ApiRepository.kt`, `models/ShareLink.kt`, `ShareLinkViewModel.kt` and
`FileShareDetailsFragment.kt`. It uses GET, POST, PUT and DELETE on
`/2/drive/{d}/files/{f}/link`. Its settings model (`ShareLinkSettings`)
serializes `right`, the booleans or nulls `can_download`, `can_edit` and
`can_see_stats`, `valid_until` and an optional `password`, and has no
`enabled` field. The client's only create builds
`ShareLinkSettings(right = PUBLIC, canDownload = true, canEdit = false)`, so
the body it sends is `right: "public"`, `can_download: true`,
`can_edit: false` and `can_see_stats: null`; `password` is omitted when null;
`valid_until` (null) is emitted only when the drive is not on the kSuite free
tier and omitted on that tier. Restricted access in the client UI is
implemented by DELETE of the link, not by a restricted link object; the
`inherit` right exists only as an enum mapping and is never sent on create.
Its response model `ShareLink` has `url`, `file_id`, `right`, `valid_until`
and `access_blocked`. The client has no route that changes an existing file's
modification time; it passes `last_modified_at` (and `created_at`), in Unix
seconds, as query parameters of the direct upload URL. This is client source,
not a provider measurement: every v3 consequence is qualified at runtime and
fails closed.

V3 changes only three things: the share probe body (the client's public
create body, `87-decision-5-owner`), read-back and removal
predicates (BR-464 v3, BR-466 v3, BR-472 v2); the timestamp mechanism, now a
confined versioned upload carrying `last_modified_at` (BR-464 v3, BR-466 v3);
and sanitized HTTP status classes for failed mutations (BR-474 v1, BR-472 v2),
with the records clause of BR-471 v3. Owner decisions `87-decision-1` to
`87-decision-4` stay in force, and `87-decision-5-owner` (2026-12-03) fixes
the share link type; the marker, sole-drive, confinement, cap and
pacing rules are unchanged; B stays `pending setup`. Every other rule keeps its
v2 text and version. In retained v2 text, "setter" and "setter qualification"
mean BR-464 v3's timestamp mechanism and its child qualification, never the
removed `POST /2/drive/{d}/files/{f}` route.

### v2 context (retained)

F-057 v2 revises frozen v1 under the owner go of 2026-12-01 and binding
`87-decision-4-owner` (2026-12-02). Maintainers need a token-only protected
qualification setup with an owner-created marker, measured provider fields
and usable fail-closed discovery. Contributors retain a secret-free rehearsal.
The recorded init response lacks the pagination and identity fields assumed by
v1; the current `boundary()` therefore throws after its first GET. V2 replaces
that unsatisfiable completeness test, without claiming unmeasured identity or
provider routes work. Owner decisions `87-decision-1/2/3-owner` remain in force:
gating stays disabled until measured, ownership uses `created_by`, and B stays
pending setup with zero calls. Unattended full acceptance remains a later
objective.

This is security-sensitive: a public repository executes code with real account
credentials. Strong spec approval and a strongest-tier decision pass precede
freeze; corresponding code reviews precede merge. This draft neither freezes
a contract nor authorizes provisioning or a real run.

Repository baseline relevant to this qualification:

- [F-011](F-011-pre-merge-quality-gates.md) isolates dependency execution from
  analysis secrets. BR-015 v8 is extended below. Normal CI uses hosted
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

Only the following qualification contracts are normative in v3. Test names and new
paths below are planned implementation contracts, not claims of completed work.

| Deliverable | Rules | Acceptance |
| --- | --- | --- |
| Main-only token-only boundary, marker and discovered setup | BR-460 v1, BR-461 v2, BR-462 v2, BR-465 v2, BR-472 v2 | AC-01–AC-03, AC-06 |
| Dedicated dispatch-only qualification workflow and CI policy | BR-463 v1, BR-015 v9 | AC-01, AC-04 |
| Bounded A-only direct provider qualification, cleanup and metrics | BR-464 v3, BR-465 v2, BR-466 v3, BR-467 v2, BR-468 v1 | AC-05–AC-09, AC-14 |
| Isolated sanitized evidence publication | BR-462 v2, BR-469 v2, BR-472 v2, BR-473 v1, BR-474 v1 | AC-03, AC-10, AC-13–AC-15 |
| Whole-procedure normal-PR-CI rehearsal | BR-470 v2, BR-015 v9 | AC-11 |
| Phase-1 documentation, pending records and measured-result status | BR-471 v3 | AC-12 |

V3 changes the share probe, the timestamp mechanism and the failure-status
evidence only. The product upload route (`src/kdrive/routes.ts`,
F-018 BR-190 v3) keeps its behaviour: the timestamp request is built by a
probe-only route builder outside the shipped package (BR-464 v3).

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

- **BR-015 v9** (from v8) — Normal CI retains its job set, secret exceptions
  and mandatory gates; `make test` includes BR-470's entire secret-free rehearsal.
  Workflow policy inspects every workflow and admits acceptance-secret references
  only in BR-463's protected runtime provisioning/run/finalizer steps. It rejects
  `environment: real-acceptance` outside that runtime job, including object-form
  names; `toJSON(secrets)`, dynamic `secrets[...]` access and `secrets: inherit`
  are rejected everywhere, including reusable workflow calls. Validation parses
  expressions/environment forms rather than checking only named secret references.
  Normal PR CI cannot reach real credentials or a real acceptance environment.
  Only `ACCEPTANCE_A_TOKEN` is admitted as a provider-secret reference; legacy
  identity/drive/probe and B-secret references are rejected. All other v8 clauses
  remain. Verified by: AC-01, AC-02, AC-11;
  `TestBR015_v9_acceptance_secret_policy`.

### Qualification rules (v1 retained or revised as cited)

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
- **BR-461 v2** — The sole protected provider secret is `ACCEPTANCE_A_TOKEN`
  for dedicated synthetic account A, with product-wide `drive` scope only.
  No identity/drive allowlist, selector, prefix/anchor reference or initial-state
  secret is supplied; none is accepted via inputs, variables or private files.
  No identity scope, token refresh, bearer-login or OAuth-callback secret is added.
  Missing A token refuses after BR-460's secret-free policy check. Expiry,
  revocation and rotation instructions stay in private owner setup records.
  B is not provisioned or called by v2: B-dependent items always report exactly
  `pending setup`, including when legacy B setup is present, without loading its
  credential or making any B-dependent calls (including A-side B-share discovery).
  Legacy presence cannot enable B probing. A's inventory always includes every
  reachable drive.
  The first unexpected 401 on a repository-observed method/route, including
  init, item reads and observed teardown routes, sets `tokenLost`, stops further
  calls without retry and emits only
  `ACCEPTANCE_TOKEN_INVALID_OR_ACCESS_LOST: token invalid or access lost; verify test-drive access or replace the affected account token in the protected real-acceptance environment and update its expiry setup record`.
  Never-observed candidate methods/routes, including GET versions and GET link,
  remain exploratory even after synthetic success: their 401 means `not qualified`,
  never `tokenLost` or a thrown token-failure diagnostic. Known-target teardown
  proceeds within proven-state bounds. Deliberate denial assertions stay exempt.
  Classification is a fixed reviewed method/route table grounded in repository
  evidence, not a blanket GET rule. Verified by: AC-02;
  `TestBR461_v2_token_only_and_candidate_401`.
- **BR-462 v2** — Credentials, account identifiers, fixture IDs/names/paths,
  hostnames, private URLs, cursors, ETags, cookies, raw responses/errors and
  content never cross into logs, artifacts, job outputs or public summaries.
  Only schema-validated allowlisted fields cross the private probe boundary;
  every public value is an enum, bounded number, SHA, run/attempt ID or date,
  or BR-472's boolean presence flags, never a free-form string. Masking alone
  is insufficient. The bearer is sent
  only to the fixed provider API origin; storage hops carry no Authorization
  or Cookie header and are admitted only under BR-192's existing redirect rule.
  Install/build run without secrets; runtime
  mounts secrets read-only outside checkout/build contexts/caches. Private state
  is owner-only, tracing/raw subprocess output is disabled, and teardown removes
  local credentials/state while execution remains available. Verified by: AC-03;
  `TestBR462_v2_secret_lifetime_and_evidence_canaries`.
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
- **BR-464 v3** (from v2: share body and predicates, timestamp mechanism) —
  The bounded account-A probe tests complete reachable-drive
  enumeration, journal-anchor read/write/exact read-back, share/trash/version
  routes where testable using A alone, and the timestamp mechanism (a confined
  versioned upload carrying `last_modified_at`) with exact read-back on
  synthetic owned items. Fixed concrete routes and ownership/read-back predicate
  logic live in reviewed public probe code; no route or predicate is read from
  secrets. Identifiers, names, paths, values and raw responses stay private;
  public output uses only fixed route aliases.
  Unsupported/unavailable operations report `not qualified` independently;
  B-dependent routes report BR-461's status rather than borrowed A-only success.
  Journal-write uncertainty is tested against the double and read-reconciled
  privately in Real if encountered, never deliberately induced on the provider.
  Qualify the timestamp setter on a disposable child before changing the anchor.
  If that setter is not qualified, the skipped anchor probe reports `not run`,
  not `not qualified`; no anchor mutation occurs. No full fixture journal,
  baseline or product/client run is performed.

  **Closed mutation alias table:** only the following method/template pairs are
  admitted. `{d}` is the verified sole drive; `{f}` is the exact verified ID of
  this run's disposable child or canonical anchor only where the row permits it.
  Observed means repository-recorded; candidate means unrecorded, even after
  double success. Templates follow `scripts/real-acceptance/provider.ts`,
  `src/kdrive/routes.ts` and the recorded API observations. The new directory
  alias exposes only the recorded directory route, not a general mutation API.

  | Alias | Method | Template | Evidence class | Allowed target |
  | --- | --- | --- | --- | --- |
  | `directory` | POST | `/3/drive/{d}/files/{f}/directory` | observed | Create the fixed prefix only; `{f}` is the exact verified marker ID |
  | `create` | POST | `/3/drive/{d}/upload?directory_id={p}&file_name={n}&total_size={s}&conflict=error` | observed | Create the canonical anchor or this run's single child only; `{p}` is the exact verified prefix ID and `{n}` is its journaled name |
  | `upload` | POST | `/3/drive/{d}/upload?directory_id={p}&file_name={n}&total_size={s}&conflict=version` | observed | Exact verified child or anchor ID, selected by its verified prefix parent and exact name; read-back must preserve that ID |
  | `timestamp` | POST | `/3/drive/{d}/upload?directory_id={p}&file_name={n}&total_size={s}&conflict=version&last_modified_at={t}` | candidate | Exact verified child or anchor ID, selected as for `upload`; `{t}` is `1700000001` for the child and `1700000000` for the anchor, anchor only after child qualification |
  | `share` | POST | `/2/drive/{d}/files/{f}/link` | candidate | Exact verified ID of this run's child only, with the fixed body below and a recognized pre-create absence |
  | `share-delete` | DELETE | `/2/drive/{d}/files/{f}/link` | candidate | Exact verified ID of this run's child only, with proven share state |
  | `version-delete` | DELETE | `/2/drive/{d}/files/{f}/versions/{v}` | candidate | Exact verified ID of this run's child only, and its exact verified version ID |
  | `trash` | DELETE | `/2/drive/{d}/files/{f}` | observed | Exact verified ID of this run's child only |
  | `trash-purge` | DELETE | `/2/drive/{d}/trash/{f}` | candidate | Exact verified ID of this run's child only, with proven trashed state |

  The two create rows are the only exceptions to an existing child/anchor ID
  target: their intent and exact read-back must prove the newly created ID under
  BR-466. No other alias, method, template or target is admitted, including
  rename, move, restore, marker mutation, prefix deletion, anchor purge/version
  deletion and mutation of any prior-run child. Refuse before dispatch; an
  allowed alias cannot authorize a different method or target. BR-465's identity
  binding precedes every candidate mutation route. The read-only `trash-read`
  inspection and its unfiltered fallback or pre-create cross-check (BR-466) may run before binding, because
  the binding create depends on them; no other candidate read precedes binding.

  **Share probe (v3).** After binding and the version probe, on this run's
  child only. Before the pre-create read, the operator reserves the whole share
  action under BR-467 v2: 7 probe attempts (the pre-create GET; the create's
  chain re-read of at most marker, `Private` and prefix, its exact target
  read, the POST and the read-back GET) and 7 cleanup attempts (BR-466 v3's
  share cleanup: one GET, then `share-delete` with the same chain and target
  reads and one removal GET). If either reservation does not fit, share
  reports `not qualified` and no share request is sent, including the
  pre-create GET.

  **Per-action reservations (v3).** Every action reserves, before its first
  request, the figures of D14's per-action reservation table (prefix
  bootstrap 86 probe, child phase 58 probe, share 7 probe + 7 cleanup, each
  mutation its row count, each create including its reconciliation). These
  replace v2's fixed blocks 112 (prefix bootstrap), 64 (child phase), 24
  (create) and 12 (other mutations). A refused reservation sends nothing for
  that action.

  1. *Pre-create absence read.* One candidate `GET /2/drive/{d}/files/{f}/link`.
     The absence predicate admits exactly two forms: `http-404` (HTTP 404; the
     body is not parsed) and `null-data` (HTTP 2xx, `result: success`, a `data`
     property whose value is JSON `null`). Any other outcome (another status, a
     timeout, `data` absent or of any other value, including `false`, `{}` or
     `[]`, or a malformed body) is unrecognized: share reports
     `not qualified`, no share create is dispatched, and no link state needs
     cleanup. BR-472 v2 `shareAbsence` reports the recognized form, or the
     closed class of an unrecognized outcome: `http-4xx` (a received 4xx
     other than 404), `http-5xx` (500–599), `object-data` (2xx,
     `result: success`, a JSON-object `data`, never an array), `other-2xx`
     (any other 2xx: a non-success or unparseable envelope, `data` absent or
     any other non-null, non-object value, including an array), `other-status` (any other received status:
     1xx or 3xx) or `none` (no received status: timeout, network error or
     abort after dispatch). This form is unmeasured before v3; it fails
     closed and is measured.
  2. *Create.* One `share` POST with the JSON body exactly
     `{"right":"public","can_download":true,"can_edit":false,"can_see_stats":null}`:
     these four keys in this order, these values, no `valid_until`, no
     `password` and no `enabled` key (`87-decision-5-owner`, D11). It is the
     body the official client sends on create. `valid_until` is omitted
     because the drive tier is unknown and the client omits the field on the
     kSuite free tier: an absent expiry is the client's free-tier form, and
     sending `valid_until: null` to a free-tier drive would be a body the
     client never sends there. No other body, right or field value is
     admitted. The link URL in any response is never logged, recorded or
     rendered; only BR-472 v2 presence flags cross the private boundary.
  3. *Read-back.* One candidate GET link. The link predicate requires HTTP 2xx,
     `result: success` and an object `data` whose `file_id`, a positive safe
     integer or a nonempty decimal string normalized with `String()`, equals
     the child's verified ID, and whose `right` equals `"public"`. Share is
     `qualified` only when the create returned a definite 2xx and this
     read-back satisfies the link predicate. For the `share` and `timestamp`
     aliases, a definite 2xx is an HTTP 2xx response with a parseable
     `result: success` envelope, the same success test as BR-474 v1; any
     other 2xx is a failed attempt. A definite-2xx create followed by a
     read-back whose `file_id` equals the child but whose `right` differs is a
     contradiction (a link other than the one requested); a definite-2xx
     create followed by an absent form, or by an object whose valid `file_id`
     (normalized as above) differs, is a contradiction as well; an object
     whose `file_id` is absent, null or invalid is `not qualified`. Any other read-back outcome is
     `not qualified` with the link state unproven, which cleanup resolves
     under BR-466 v3. A failed create (any attempt that is not a definite
     2xx: non-2xx, a 2xx without a parseable `result: success` envelope,
     timeout or error) is `not qualified`. `enabled` is never read or required.
  4. *Removal.* Cleanup (BR-466 v3) removes the link with bodyless
     `share-delete` and proves removal by one GET link in either recognized
     absence form (`http-404` or `null-data`). A form that differs from the
     pre-create form is a measured observation reported by BR-472 v2
     `shareCleanupAbsence`, not a cleanup failure. A 2xx `share-delete` with
     an empty body or a `result: success` envelope is not a failed delete;
     only the removal read decides whether the link is gone.

  Public evidence of the share probe is limited to the result enum, the
  BR-472 v2 presence flags, `shareAbsence` and `shareCleanupAbsence`, and
  BR-474's status class.

  **Timestamp mechanism (v3).** The `timestamp` alias is a versioned upload of
  an exact verified child or anchor through the same confined validation as
  `upload` (verified prefix parent, exact journaled name, exact target ID,
  `conflict=version`), plus one query member `last_modified_at`. Its query has
  exactly the five members `directory_id`, `file_name`, `total_size`,
  `conflict`, `last_modified_at`, in that order; `created_at` and every other
  member are refused before dispatch. `{t}` is a whole Unix-seconds safe
  integer from the closed set: `1700000001` for the child, `1700000000` for
  the anchor; any other value, or the anchor value before child
  qualification, refuses before dispatch. A probe-only route builder in
  `scripts/real-acceptance/` composes the product's validated
  `mutationRoutes.upload(…, "version")` result, re-checks that its target has
  exactly the four product members, and appends `last_modified_at={t}`; the
  product upload route in `src/kdrive/routes.ts` and its behaviour are not
  changed. The child qualification uploads the fixed bytes
  `qualification-timestamp` with `{t}` `1700000001`. Timestamp is `qualified`
  only when the upload returns a definite 2xx whose `data.id` equals the child,
  and an exact item read-back of that ID shows the same parent, name, type and
  live status, content equal to the uploaded bytes and `last_modified_at`
  equal to `{t}`. That read-back is one item GET and one download with its
  storage hop, and it is the timestamp upload's only read-back. Whether a versioned upload honours `last_modified_at` is
  unmeasured: on the child, a verified ID and content with any other
  `last_modified_at` is `not qualified`, not a contradiction, and leaves the
  anchor probe `not run`. A failed upload (any attempt that is not a definite
  2xx as defined for the share create: non-2xx, a 2xx without a parseable
  `result: success` envelope, timeout or error) is `not qualified`. A changed ID or content is an upload contradiction. On the
  anchor, after child qualification, any read-back mismatch is a
  contradiction. The former `POST /2/drive/{d}/files/{f}` setter is removed.
  Verified by: AC-05, AC-14; `TestBR464_v3_A_only_route_qualification`.
- **BR-465 v2** — Before any write, a complete token-reachable inventory contains
  exactly one drive. Look up `kdrive-mcp-acceptance-marker` among the direct
  children of drive root ID 1 and of root's direct child folder named exactly
  `Private`, if present. Require exactly one exact-name match across both
  locations, of type `dir`, live, on that drive (`status: ok`, as recorded).
  The owner creates the marker once at the top level of the personal files
  space in the web UI, signed in as account A. The API's hidden `Private`
  segment is measured in [API observations](../docs/observations/kdrive-api.md)
  (2026-11-17). CI never creates, renames, repairs or deletes the marker.
  Zero or several matches (including one in each location), any non-directory
  marker match, several root children named `Private`, a non-directory `Private`
  match, zero/multiple drives or malformed/incomplete inventory refuses before
  any write, including bootstrap and teardown. Discovery reads needed to prove
  this boundary are permitted; no content download precedes it.

  **Drive completeness:** `GET /2/drive/init?with=drives` is the recorded
  non-paginated snapshot route. Accept one terminal HTTP 200, fully received,
  bounded, valid JSON `result: success` / object `data` / array `data.drives`,
  with at most 32 entries, each a unique positive safe-integer `id` and nonempty
  string `role`. Reject overflow and duplicate IDs. In both envelope and
  data, `cursor`, `next`, `next_cursor` and `next_page` must be absent/null/empty;
  `has_more`, `truncated` and `incomplete` must be absent or false; `total` and
  `total_count`, if present, must be safe integers equal to the array length.
  These explicit continuation/count-key checks are the completeness predicate;
  unknown envelope/data keys do not refuse init. The fixture is a projection:
  its declared Content-Length is 1833 while its projected JSON is approximately
  185 bytes, and item hops are likewise projected. Its recorded declared length
  or framing therefore supplies no init rejection predicate. BR-472 records
  unknown-key presence without publishing keys or values. These optional
  continuation/count fields are conservative checks, not claims that the
  provider emits them.
  Absence of `has_more` and `cursor` is valid for this snapshot, not for folder lists. Do not invent cursor requests on init.
  Basis: [recorded init](../tests/fixtures/kdrive/recorded-20261109095250.json)
  has the `{result, data}` shape; the dated init observations describe
  projections of accessible drives, not a page API.
  This is an observed snapshot contract, not proof against an undetectably
  omitted server entry; runtime measures the envelope/shape and rejects any
  detected contradiction rather than claiming an exhaustive provider guarantee.

  **Folder completeness:** enumerate root children using observed
  `GET /3/drive/{d}/files/1/files?limit=50` and, if the unique `Private` folder
  exists, its direct children using the same route with its verified ID in
  place of 1 (verified first by an exact item GET showing the drive, parent 1,
  the exact name `Private`, `dir` type and live status; otherwise refuse), with the product's reviewed listing query fields. Require explicit
  boolean `has_more` on every page, terminal
  false, and a nonempty unseen cursor of at most 1024 characters for each
  true page; maximum
  8 pages / 400 entries, unique IDs, no malformed records, cycles or bound
  exhaustion. Scan all pages before deciding marker uniqueness, never stop at
  the first match, and finish both locations before deciding uniqueness. Both
  lookups use this same predicate. Apply it also to prefix/anchor name lookup and
  lost-create reconciliation. Exact item GET confirms drive, parent, name,
  live status and type of every selected match. Recorded list envelopes and
  measured children pagination support this predicate; missing fields are
  `not qualified`, never inferred terminal from a short page.

  **Identity:** inspect `data.user.id` and optional `data.account.id` from
  the same init response; scalar IDs are nonempty strings or positive safe
  integers, normalized with `String()`. Account ID is diagnostic only. No
  recorded source establishes `data.user.id`: `docs/api-notes.md` records only
  `drives` and `ips` in init data. When `data.user.id` is present, validate it
  and require equality to the verified marker's normalized `created_by` before
  any write; invalid or mismatched values refuse with zero writes, including
  finalization. Presence with null/invalid value never enables fallback.
  When `initUserId` is false, use `String(created_by)` of the verified marker
  as the provisional actor; missing/invalid marker owner refuses before writes.
  Bind the token to that actor by this run's first confined create: the prefix
  at bootstrap, otherwise the single disposable child. Binding requires a
  definite successful create response with a valid returned ID, followed by an
  exact item read-back of that returned ID. Its read-back
  `created_by` must equal the marker's before any anchor creation/mutation or
  candidate route other than BR-466's read-only `trash-read` inspection and its
  unfiltered fallback or pre-create cross-check. Only this bounded observed create is permitted while binding
  is pending, after all applicable boundary, ancestry and capacity checks.
  A mismatched, missing, null or invalid read-back `created_by` is a
  contradiction: stop qualification, dispose only that proven
  disposable child if one exists, report `identityBinding: contradiction`
  under BR-472 and runtime failure;
  never delete the persistent prefix or touch an anchor to recover. Unresolved
  create/read-back leaves identity unqualified and allows only BR-466's bounded
  read-only reconciliation and proven-child disposal. No extra scope, token
  claim inspection or general inference of identity from target ownership is
  admitted. A prefix resolved only by fixed-name parent+name reconciliation
  never binds the token: identity remains unqualified, stop qualification and
  require BR-471 owner recovery. Independent bounded discovery reads may finish.
  Verified by: AC-06, AC-07; `TestBR465_v2_snapshot_marker_and_identity`.
- **BR-466 v3** (from v2: anchor timestamp bootstrap and restoration through
  the v3 timestamp mechanism; share cleanup predicate) — Every write is confined to the verified marker's dedicated
  prefix and descendants, except creating that prefix directly under the marker.
  Fixed public names are `kdrive-mcp-acceptance-probe` (directory) and
  `kdrive-mcp-acceptance-anchor.txt` (file directly inside it). Before each write,
  verify exact target/parent IDs, drive, live type/status and the parent chain
  through prefix and marker to root 1, without cycles or gaps. Terminate on
  reaching ID 1, without reading its parent: the recorded root has `parent_id: 1`,
  which is a valid boundary, not a cycle. Marker, existing
  prefix, anchor and disposable targets have `created_by`, normalized with
  `String()`, equal to BR-465's marker-bound actor; root 1 is only an
  ancestry boundary, not an owned probe target; a selected `Private` folder is
  a verified ancestry segment, not a probe target. Missing actor/owner, mismatch or
  ambiguous ancestry blocks new writes. Teardown can use already proven
  probe-created targets within the same execution's journal; never adopt foreign
  objects; only BR-465's explicit first-create protocol binds a fallback actor.

  Create-or-find first completes the verified parent's listing: one exact-name
  match is validated, several or a wrong type refuses; zero permits one create
  only after safety checks and the entire action/cleanup reservation. Directory
  creation uses the observed POST directory route; anchor creation uses observed
  upload with `conflict=error`, never overwrite-on-find. A create intent is flushed
  privately before dispatch, recording parent, name, expected type/content and
  status. Lost response or collision receives only bounded read-only parent+name
  reconciliation and exact item/content verification; never a second create in
  the execution. A single fully verified match resolves its reference; zero,
  several, incomplete listing or mismatch stays unresolved. Bootstrap creates
  use fixed names; disposable children use run-unique names. A probe-phase
  unresolved create gets exactly one further bounded read-only reconciliation
  pass in the finalizer, charged to cleanup reserve. Only a uniquely verified
  disposable child may then be disposed; prefix/anchor remain persistent.
  Resolving a reference by reconciliation never substitutes for BR-465's
  definite create response and returned-ID read-back for identity binding.
  Unresolved bootstrap intent never authorizes speculative repair or deletion.

  Anchor canonical state is fixed public UTF-8 bytes
  `kdrive-mcp-acceptance-anchor-v2\n`, exact name/type/parent/owner/live status,
  and `last_modified_at` equal to whole Unix seconds `1700000000`. Before first
  anchor creation, qualify BR-464 v3's timestamp mechanism and exact read-back
  on this run's disposable child. If it is not qualified, leave the anchor
  absent and the anchor probe `not run`. Anchor bootstrap: the observed
  `create` alias (`conflict=error`, no `last_modified_at`) creates the anchor
  with the fixed public placeholder bytes
  `kdrive-mcp-acceptance-anchor-placeholder\n`, distinct from the canonical
  bytes, verified by the create's own exact read-back; then one `timestamp`
  upload of the canonical bytes with `{t}` `1700000000` gives it its
  canonical content and the known modification time, with exact content and
  metadata read-back before ACK. This is the predicate qualified on the
  child (a versioned upload whose content differs from the current version),
  which bootstrap and the restoration after an applied probe write also use;
  when the probe write was not applied, restoration may be an
  identical-content upload, whose effect on `last_modified_at` is unmeasured
  and is decided by the exact read-back; it adds no call (the
  create and its read-back are the same attempts with other bytes). An
  anchor left with the placeholder bytes (interrupted bootstrap) is not
  canonical: a later run refuses mutations and BR-471 owner recovery
  applies. The bootstrap version this adds to the anchor's history is
  outside canonical live state. The anchor probe's
  own write stays the observed `upload` without `last_modified_at`;
  restoration is one `timestamp` upload of the canonical bytes with `{t}`
  `1700000000`, followed by the same exact read-back. In both, the timestamp
  upload's own read-back (BR-464 v3) is that exact read-back: no further
  anchor read follows it, and final verification does not re-read an anchor
  whose restoration read-back passed.
  A later run accepts only the entire canonical state: different content,
  timestamp or metadata refuses mutations, never snapshots it as a new baseline
  or repairs it. Interrupted bootstrap requires BR-471's owner recovery
  procedure. History/trash are excluded from canonical live state.

  After create-or-find of the prefix, complete prefix and scoped-trash
  inspection before any dependent write: prefix has only the canonical anchor
  or is empty for bootstrap, no residual live child. The scoped-trash route is
  alias `trash-read`, `GET /3/drive/{d}/trash?directory_id={prefixId}&limit=50`;
  satisfiability of its scope/filter and terminal-page predicates is unmeasured.
  A 401 on either `trash-read` form is a candidate-route 401 under BR-461:
  `not qualified`, no fallback and no `tokenLost`. On other 4xx, except 429
  (BR-467), fall back once to unfiltered `GET /3/drive/{d}/trash?limit=50`, without retrying the
  filtered request. Apply the same completeness predicate to either response:
  one explicitly terminal page (`has_more: false`, no continuation cursor),
  bounded valid entries with unique IDs. For either route, select entries by
  the same exact prefix-parent predicate, then require at most 8 retained
  children with matching owner, run-unique qualification name and
  `status: trashed`, each confirmed at its exact reference. Unrelated entries
  on the unfiltered page are never adopted or mutated. Malformed entries,
  unknown scope/filter semantics, incomplete page or an otherwise unqualified
  result reports `not qualified`, makes runtime unsuccessful and blocks dependent
  writes, including when the prefix was just created; a ninth child or
  unresolved prior intent also refuses. Before any disposable-child create,
  whatever the filtered selection, cross-check once with unfiltered
  `GET /3/drive/{d}/trash?limit=50` under the same completeness and per-entry
  predicates; when the 4xx fallback already ran, its response is the
  cross-check and no second unfiltered call follows. The capacity bound applies
  to the unfiltered selection. A filtered entry missing from the unfiltered
  selection reports `not qualified` and runtime unsuccessful. Never infer completeness from an empty
  or short page. Runtime qualifies semantics rather than assuming a filter is
  honored: after item-to-trash of this run's child, repeat `trash-read` as a
  positive control. If the filtered control misses this run's child, run
  unfiltered `GET /3/drive/{d}/trash?limit=50` once as the control, applying the
  same completeness and per-entry predicates; never repeat that unfiltered
  control. The selected entries of the qualifying control must contain exactly
  one match for
  that exact child ID with its verified parent, owner, name and trashed status
  (other proven retained children may remain). Missing/duplicate/wrong child or
  failed completeness in the final control means `not qualified` and runtime
  unsuccessful, even if an
  exact-item trash GET succeeds. When the filtered control misses the child and
  the unfiltered control finds it, the filter semantics report `not qualified`
  and runtime is unsuccessful; the unfiltered match only proves disposal. No purge precedes this positive control.

  A run creates at most one disposable child, reused for timestamp, version,
  share and trash qualification; persistent prefix/anchor are not disposable
  children. Reserve one available retained-child slot before creating it, so
  eight retained children permit inspection but no new disposable-child write.
  Starting with empty scoped trash, item-to-trash fallback permits at most
  eight such runs, one retained child per run; the ninth requires an owner-side
  purge. BR-471 docs give the purge step; CI never performs a broad purge.

  Every mutation has bounded private intent/dispatch/ACK state; definite result
  and exact read-back precede dependence. No uncertain write is replayed.
  Anchor mutation occurs only after setter qualification and cleanup reservation;
  finalization restores canonical bytes and timestamp using proven state only.
  Share/version/trash probes use the run's single disposable child, never anchor history.
  Always-run cleanup removes shares per the v3 share cleanup below,
  qualified versions and scoped trash, or uses the
  observed item-to-trash fallback and reports retained history/trash separately.
  Share cleanup (v3) runs whenever a share create was dispatched, whatever its
  outcome, before the child is disposed, within the 7 cleanup attempts
  reserved with the share action (BR-464 v3): one GET link; if it shows either
  recognized absence form (`http-404` or `null-data`), no link remains and no
  delete is sent; if it shows an object `data` whose valid `file_id`
  (normalized as in BR-464 v3) differs from the child, no delete is sent and
  share cleanup is unresolved; in every other case (an object whose `file_id`
  equals the child, whatever its `right`; an object whose `file_id` is
  absent, null or invalid; any other status, a timeout or
  an unrecognized body) one bodyless `share-delete` follows, then one GET
  link that must show either recognized absence form. The delete route is
  keyed by the child's verified ID through BR-464 v3's confined
  `share-delete` row, so it cannot reach another item's link. The GET that
  proves absence is
  reported in BR-472 v2 `shareCleanupAbsence`; a form that differs from the
  pre-create form is a measured observation, not unresolved. A failed delete
  is a `share-delete` attempt that is non-2xx, times out or errors; a 2xx
  with an empty body or a `result: success` envelope is not one, and the
  removal read alone decides. Any other outcome (a valid `file_id` mismatch, failed
  delete, or a removal read-back in no recognized absence form) leaves share
  cleanup unresolved and the cleanup result `unresolved`; it never deletes a
  link of another item. Child item-to-trash and purge proceed after an
  unresolved share cleanup, under their own predicates and reservations;
  whether trashing the child removes its link is unmeasured, so an
  unresolved share cleanup stays unresolved and BR-471 owner recovery
  removes the link.
  Exact verified trash disposal permits later runs within the retained bound;
  unverified disposal, runner loss or uncertain restore is unresolved, never
  clean. No broad purge, automatic repair or write replay on restart exists.
  Verified by: AC-06, AC-07; `TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation`.
- **BR-467 v2** — The serial direct-call operator reserves counters and pace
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
  `TestBR467_v2_direct_call_pacing_and_budget_bounds`.
  Bootstrap and the one finalizer reconciliation pass consume these unchanged
  caps. Through `qualify`, a probe-phase or cleanup-phase 429 always makes
  runtime unsuccessful; non-execution is never rendered as clean cleanup.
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
- **BR-469 v2** — Runtime uploads only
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
  The SHA must be proven reachable from current canonical main: in the GitHub
  compare API with evidence SHA as base and current main as head (the existing
  `compare/<SHA>...main` direction), `identical` and `ahead` are admissible;
  `behind` and `diverged` refuse. Missing/unknown
  comparison or ancestry evidence refuses.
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
  `TestBR469_v2_publisher_provenance_and_fixed_destination`.
- **BR-470 v2** — Normal secret-free PR CI runs the actual phase-1 Make/Compose
  launcher, admission, probe, metrics, sanitizer, publisher and finalizer end to
  end against provider/GitHub policy/Actions/evidence doubles, using synthetic
  credentials and Git state. Success, refusal, failure, uncertain write/cleanup,
  cancellation and restart refusal paths are rehearsed before Real. Substitution
  is confined to the external probe/test composition; the shipped product gains
  no origin, TLS or CA override. Calling only internals or bypassing admission
  does not satisfy rehearsal. Verified by: AC-11;
  `TestBR470_v2_whole_qualification_procedure_rehearsal`.
- **BR-471 v3** (from v2: records clause for v3) — V2 docs replace legacy setup with the sole A token,
  owner-created marker, runtime identity/drive discovery and fixed-name
  bootstrap/canonical state, bounds, presence schema and safe
  failure/reconciliation instructions. Tell the owner to create the marker at
  the top level of the personal files space in the web UI, signed in as
  account A, and explain root/hidden-`Private` discovery. Document the maximum
  one disposable child per run and eight fallback runs from empty scoped trash.
  At capacity, the owner identifies only verified disposable qualification
  children of this prefix in the web UI trash and permanently deletes those
  children, never the marker, prefix, anchor or unrelated items; if exact
  identification is unavailable, stop for owner reconciliation. A subsequent
  read-only inspection must verify capacity before writes resume.
  Separately, after interrupted bootstrap, a changed anchor, token loss, a
  failed positive control or an
  identity-binding contradiction, the
  owner signs in as account A and permanently deletes the dedicated prefix
  including its anchor, disposable children and all of its trash entries,
  preserving the marker and unrelated items. For an identity-binding
  contradiction, before deleting the prefix the owner first verifies that the
  stored token belongs to account A and the marker was created signed in as A,
  replacing the token or recreating the marker as needed. A repeat contradiction
  after this verified recovery is a BR-468 measured contradiction for the next
  F-057 version, not a new recovery cycle. If the prefix or its trash entries
  cannot be identified exactly, stop for owner reconciliation. This is owner
  recovery only, never CI deletion or automatic repair. When a run reports
  `shareCleanupAbsence: not-proven` or cleanup `unresolved` after a dispatched
  share create, or a run ends without a published summary, the owner, signed
  in as A, permanently deletes every disposable qualification child of the
  prefix, live or trashed (the set the capacity purge already targets;
  child names are private, BR-462), since trash proceeds after an unresolved
  share cleanup and link removal on a trashed item is unmeasured; nothing
  remains to delete for a child already purged; until then a public link to the
  child's synthetic content may stay active
  (`87-decision-5-owner`, D11). With a valid replacement
  token when needed, the next run re-discovers the marker, verifies absence of
  the old prefix/state and re-bootstraps under that marker using the same safety
  and identity-binding checks.
  Unqualified scoped-trash inspection makes runtime unsuccessful and cannot
  be bypassed by a manual purge. Create `real-acceptance` explicitly with
  its main-only deployment policy before storing any secret; do not rely on
  implicit environment creation. Run the secret-free policy/admission dispatch
  of BR-460 before provisioning A. Qualification completion is distinct from
  full real acceptance: all supported A-only probe assertions and cleanup must
  pass for runtime success; measured unsupported routes or B `pending setup`
  remain explicit and never count as qualified or full acceptance. Admission
  failure, contradiction/429, assertion failure, uncertainty, timeout or incomplete
  cleanup makes runtime unsuccessful; valid partial evidence remains publishable.
  A skipped anchor due to unqualified setter is `not run`, an explicit
  qualification limitation rather than an assertion failure; the schema permits
  this single dependency skip in an otherwise successful run only with verified
  disposal/restoration, qualified boundary/identity and no other failure.
  Identity not bound under BR-465, failed bootstrap, changed anchor or unproven
  boundary
  cannot produce success. No cold/warm or release-activation claim is emitted.
  Pending records link to
  phase-1 evidence; reusable measured facts are curated in a reviewed observation
  update, with no per-run repository files. Phase-1 evidence cannot close #75 or
  the whole #87 objective. Verified by: AC-12;
  `TestBR471_v3_records_and_result_status`.
  The v3 implementation PR prepares pending histories for BR-464 v3,
  BR-466 v3, BR-471 v3 and BR-472 v2 (each recording version, date, F-057 v3
  and the changed clause) and a new pending BR-474 record; pending
  Unreleased lines; and a `docs/real-acceptance.md` update describing the
  public share link on the disposable child, its removal and the owner
  link-removal recovery, the versioned-upload timestamp mechanism and the
  placeholder-then-canonical anchor bootstrap, and the status-class evidence.
  None is promoted before actual-main acceptance. The v2 learnings already
  curated stay unchanged; v3 adds no learning requirement.

- **BR-472 v2** (from v1: schema version 3, share-link presence flags,
  `shareAbsence`, `shareCleanupAbsence` and BR-474's `mutationFailureStatus`)
  — Summary schema
  version 3 keeps every schema-2 field and adds three mandatory fields:
  `shareAbsence`, a closed enum
  `not-run | http-404 | null-data | http-4xx | http-5xx | object-data | other-2xx | other-status | none`
  reporting the pre-create absence read of BR-464 v3: the recognized form,
  or the class of an unrecognized outcome as defined there (`not-run` when
  that read was not dispatched); `shareCleanupAbsence`, a closed enum
  `not-run | http-404 | null-data | not-proven` reporting the form of the
  BR-466 v3 share-cleanup GET that proved no link remains (`not-run` when no
  share create was dispatched, `not-proven` when a share create was
  dispatched and no cleanup GET proved absence, whether or not share cleanup
  ran); and BR-474's `mutationFailureStatus` object. Runtime,
  checkpoints and publisher accept only version 3; a version-2 summary is
  refused. Schema version 2 added a mandatory
  `identityBinding` enum and exactly one mandatory `fieldPresence` object of
  boolean flags, never provider values; both stay in version 3. `identityBinding` accepts only
  `init-match | first-create-bound | contradiction | unresolved | not-attempted`.
  It starts `not-attempted`; `init-match` means valid init identity equals the
  marker owner; `first-create-bound` means BR-465's definite create response and
  returned-ID read-back bind the fallback actor; `contradiction` means an init
  identity or first-create read-back contradicts BR-465 (including present
  null/invalid init identity or missing/null/invalid read-back `created_by`);
  `unresolved` means attempted binding remains unqualified, including a prefix
  resolved only by fixed-name reconciliation. Contradiction takes precedence
  over earlier binding success. No provider value accompanies the enum. Fixed keys
  and raw-field paths are:

  | Key | Field checked on the corresponding response |
  | --- | --- |
  | `initDrives` | init `data.drives` |
  | `initDriveId`, `initDriveRole` | init `data.drives[].id`, `.role` |
  | `initUserId`, `initAccountId` | init `data.user.id`, `data.account.id` |
  | `initHasMore`, `initCursor` | init envelope `has_more`, `cursor` |
  | `initUnknownKeys` | any init envelope key outside `result`, `data`, `response_at`, or data key outside `drives`, `ips`, `user`, `account`, excluding BR-465's listed continuation/count keys in both objects |
  | `childrenHasMore`, `childrenCursor` | children envelope `has_more`, `cursor` |
  | `itemId`, `itemDriveId`, `itemParentId`, `itemName`, `itemType` | item `data.id`, `.drive_id`, `.parent_id`, `.name`, `.type` |
  | `itemStatus`, `itemCreatedBy`, `itemLastModifiedAt` | item `data.status`, `.created_by`, `.last_modified_at` |
  | `shareUrl`, `shareFileId`, `shareRight` | candidate link (POST or GET) `data.url`, `.file_id`, `.right` |
  | `shareValidUntil`, `shareAccessBlocked` | candidate link (POST or GET) `data.valid_until`, `.access_blocked` |
  | `versionId` | candidate versions `data[].id` |
  | `trashStatus`, `trashParentId`, `trashCreatedBy` | exact trash `data.status`, `.parent_id`, `.created_by` |
  | `scopedTrashHasMore` | scoped trash envelope `has_more` |

  A flag starts false and becomes true only when its own raw JSON property is
  present in at least one bounded successfully parsed response in this run;
  null/invalid values still mean present, not qualified. `initUnknownKeys` is
  the field-presence exception for a fixed class of keys: it becomes true if
  any such unknown property is present, regardless of value, and otherwise
  stays false. The fixture's projection status is the basis for observing these
  keys rather than rejecting them; no unknown key name or value is emitted.
  Array-element flags
  require at least one element with the property; empty arrays yield false.
  Absent/unvisited responses leave false; result enums distinguish not run from
  unavailable. Flags never substitute for validation, completeness or identity.
  Sanitization emits all and only these `fieldPresence` keys, with strict
  booleans; missing/extra flag keys, string/number flags, dynamic field names
  and summaries over 64 KiB refuse.
  The v1 key `shareEnabled` is removed: a summary carrying it refuses. A share
  flag is set only from an object `data`; a `null-data` or 404 response sets
  none. The link URL and every other share value stay private: the URL is
  never logged, recorded or rendered, and only its presence flag is public.
  Checkpoints and publisher use the same schema; rendering shows only fixed
  labels, yes/no flags, the closed identity-binding, `shareAbsence` and
  `shareCleanupAbsence` enums and BR-474's closed status classes, no raw
  error or value. Missing or unknown `identityBinding`, `shareAbsence` or
  `shareCleanupAbsence` values refuse validation; their
  states and canaries are asserted by the BR-472 test. Verified by: AC-06, AC-13;
  `TestBR472_v2_field_presence_schema_and_canaries`.
- **BR-474 v1** — The summary's mandatory `mutationFailureStatus` object
  records, for each mutation alias of BR-464 v3's closed table that failed in
  this run, the HTTP status of its first failed dispatched attempt as a closed
  class. Keys are only those aliases (`directory`, `create`, `upload`,
  `timestamp`, `share`, `share-delete`, `version-delete`, `trash`,
  `trash-purge`); a key is present if and only if that alias failed at least
  once, so a run without a failed mutation has an empty object. Values are
  exactly one of `400`, `401`, `403`, `404`, `405`, `409`, `413`, `415`,
  `422`, `429`, `5xx`, `other`, `none`, as JSON strings. A failed attempt is a
  dispatched attempt whose terminal outcome is not a 2xx response with a
  parseable `result: success` envelope, except the empty-body DELETE case
  below. Mapping: each listed 4xx status maps
  to itself; 500–599 map to `5xx`; any other received status (including a 2xx
  with an unparseable or non-success body, 1xx, 3xx and unlisted 4xx) maps to
  `other`; an attempt with no received status (timeout, network error or
  abort after dispatch) maps to `none`. A mutation refused before dispatch
  sends nothing and records nothing. Only the class crosses the private
  boundary: never a status line, body, header, message or provider error
  code. Only a dispatch of an alias's own table method sets its key: on the
  link template, only the `share` POST sets `share` and only the
  `share-delete` DELETE sets `share-delete`. A failed GET link (pre-create
  absence read, read-back, cleanup leading read or removal read) never sets
  a key, even though the implementation's metrics alias for that GET is
  `share`. For the bodyless DELETE aliases (`share-delete`, `version-delete`,
  `trash`, `trash-purge`), a 2xx response with an empty body (including 204)
  is not a failed attempt: whether the deletion took effect is decided solely
  by its read-back (BR-464 v3, BR-466 v3). Read-back predicate failures after a 2xx
  are reported through results, contradictions and cleanup, not here. Unknown keys, unknown or non-string values
  and a missing object refuse schema validation. Verified by: AC-15;
  `TestBR474_mutation_failure_status_class`.
- **BR-473 v1** — Direct requests reuse the product header set in
  `src/kdrive/transport.ts`: API JSON Accept where applicable, product User-Agent,
  identity encoding and API-only bearer; storage uses product User-Agent and
  identity encoding without bearer/Cookie. DELETE sends no body and no
  Content-Type (zero Content-Length is allowed as in the product transport).
  No serialization of `undefined` to `{}` occurs. Other mutation content types
  remain those of the product upload/JSON routes. Verified by: AC-14;
  `TestBR473_product_headers_and_bodyless_delete`.

## Acceptance criteria

All tests named below are planned for the implementation PR. **Double** means
normal secret-free PR CI (`make test`/`make check`); **Real** means the protected
qualification dispatch on actual main after AC-11 rehearsal. No test/run result
is claimed by this draft. Fault injection occurs only on the double.

- **AC-01 (BR-460 v1, BR-015 v9)** — Given parsed workflows and synthetic clean,
  dirty, stale/mismatched main, canonical/fork, event/ref and environment-policy
  cases, When admission/policy runs, Then only the canonical current-main
  protected dispatch admits credentials; all refusals make zero provider calls.
  Policy inspection/outcome publication precedes absent-A refusal, including
  readable, unreadable and missing environment/branch-policy endpoint cases.
  Mutations cover environment shorthand/object names outside the allowed job,
  acceptance secrets in other steps/jobs/workflows, `toJSON(secrets)`, dynamic
  `secrets[...]`, inheritance/reusable calls, arbitrary checkout and excessive
  permissions. Verified by **Double** `TestBR460_admission_and_environment_matrix`
  and `TestBR015_v9_acceptance_secret_policy` in
  `tests/real-acceptance/policy.test.ts`; **Real** environment-policy and
  actual-main admission outcomes from the qualification launcher.
- **AC-02 (BR-461 v2, BR-015 v9)** — Given token-only A setup, missing token,
  forbidden legacy setup references and expired tokens, When the actual launcher
  loads setup and dispatches observed/candidate calls, Then only A token is read,
  absent A refuses after policy inspection, B always remains `pending setup`,
  including legacy B presence, with zero calls, and all legacy setup dependencies are rejected. Observed-route
  401 sets tokenLost and stops; candidate GET versions/link 401 yields not
  qualified without tokenLost, and known-target teardown is still attempted.
  Deliberate denials remain assertions. Verified by **Double**
  `TestBR461_v2_token_only_and_candidate_401` in
  `tests/real-acceptance/entry.test.ts` (including `qualify` integration) and
  `TestBR015_v9_acceptance_secret_policy`; **Real** sanitized setup outcomes.
- **AC-03 (BR-462 v2)** — Given invalid external secret/state paths and planted
  credential/private-identifier canaries in every raw result/error, When the
  launcher, build, probe and publisher run, Then path refusals precede runtime,
  install/build cannot read secrets, runtime receives only admitted files,
  private state is owner-only and removed at finalization, and every public
  output omits canaries and admits no free-form values. On every hop of the
  double, the bearer is confined to the fixed API origin; storage hops omit
  Authorization/Cookie and redirects satisfy BR-192 or are refused before send.
  Verified by **Double**
  `TestBR462_v2_secret_lifetime_and_evidence_canaries` in
  `tests/real-acceptance/entry.test.ts`; **Real** sanitized finalizer outcome.
- **AC-04 (BR-463 v1, BR-460 v1)** — Given workflow mutations and concurrent synthetic
  dispatches, When contract/orchestration validation runs, Then exactly the
  qualification choice, two jobs, pinned steps, guards, permissions, concurrency
  and timeouts are admitted; schedule/release/free-form mode mutations refuse,
  pending replacement is cancelled/blocked, and `release.yml` remains unchanged.
  Verified by **Double** `TestBR463_closed_qualification_workflow` in
  `tests/real-acceptance/policy.test.ts`; **Real** qualification dispatch job
  metadata, with no release run requested.
- **AC-05 (BR-464 v3)** — Given protected A-only synthetic targets and supported,
  unavailable and contradictory route variants, When the probe runs, Then
  journal anchor read/write/exact read-back, A-only share/trash/version routes
  and timestamp setter/read-back each get independent qualified/not-qualified
  results, with the setter-dependent skipped anchor exactly `not run`, without
  a fixture baseline or product process; version/share/trash probes use
  disposable children, never the anchor. Rehearsal asserts that
  no route or predicate is read from secrets, and BR-464's closed mutation
  table permits only its exact alias/method/template/target combinations.
  Exercise every row, wrong method/template/ID, anchor purge/version-delete,
  prior-run child, marker and prefix deletion: every disallowed mutation sends
  zero requests. Creation exceptions prove only their journaled new ID.
  Share (v3): pre-create GET link doubles returning 404, `null-data`, and each
  unrecognized form (other 4xx, 5xx, 1xx or 3xx, timeout, an object `data`,
  `data` absent, `false`, `{}`, `[]`, a non-success envelope, malformed) —
  only the first two permit the create, the others give `not qualified`
  with zero share POSTs and set `shareAbsence` to their class (`http-4xx`,
  `http-5xx`, `other-status`, `none`, `object-data` or `other-2xx`); the
  share POST body equals the fixed four-key public body
  `{"right":"public","can_download":true,"can_edit":false,"can_see_stats":null}`
  byte for byte, with no `valid_until`, `enabled` or `password` key;
  read-back with matching `file_id` and `right: "public"` qualifies; a
  numeric or decimal-string `file_id` normalizes; a valid, normalized
  `file_id` that differs, wrong `right` (including `inherit`) or an absent
  form after a definite-2xx create is a contradiction; an absent, null or
  invalid `file_id` is `not qualified`; a failed create, including a 2xx with a
  non-success or unparseable envelope, is `not qualified` and never
  `qualified`, and the same holds for a timestamp upload; a canary link URL
  in the POST and GET responses appears in no log, record or rendering; no
  predicate reads `enabled`; when the remaining probe or cleanup budget cannot hold the
  share action's 7 + 7 attempts, share is `not qualified` with zero share
  requests, including the pre-create GET. Timestamp (v3): the child upload with `{t}` `1700000001` and
  read-back of ID, content and `last_modified_at` qualifies; a 2xx upload
  whose read-back keeps a different `last_modified_at` gives
  `not qualified`, anchor `not run`, no contradiction and no anchor
  mutation; a non-2xx upload gives `not qualified`; a changed ID or content is
  a contradiction; an off-set `{t}`, a `created_at` or extra query member, a
  wrong name or parent, or the anchor value before child qualification sends
  zero requests; no `POST /2/drive/{d}/files/{f}` request is ever sent.
  No A result qualifies
  B-to-A sharing. Verified by **Double** `TestBR464_v3_A_only_route_qualification`
  in `tests/real-acceptance/qualification.test.ts`; **Real** the same bounded
  A-only probe, publishing only fixed route aliases/results.
- **AC-06 (BR-465 v2, BR-466 v3, BR-471 v3, BR-472 v2)** — Given the recorded init fixture, synthetic
  one-drive snapshots, zero/multiple/duplicate drives, missing pagination fields,
  continuation/count contradictions and unknown init keys, marker matches on
  first/later pages under root, under `Private`, in both or in neither,
  several `Private` folders, non-directory matches, the recorded root with
  `parent_id: 1`, absent/present/null/invalid init user ID and marker owners, When
  the double re-serializes the fixture JSON and recomputes Content-Length and
  production discovery predicates execute, Then recorded init parses as a complete
  snapshot but refuses its multiple-drive boundary;
  a complete one-drive snapshot needs no invented has_more. Unknown init keys
  set only `initUnknownKeys`, without refusing an otherwise valid snapshot.
  Complete root and optional `Private` traversal plus exactly one live directory
  marker across both locations permits only BR-465's identity-checked writes;
  both/neither,
  several `Private` folders and any non-directory match refuse.
  Missing terminal children flags, repeated cursors, page/body bounds and any
  unsafe boundary case produce zero writes including bootstrap/finalizer.
  Present valid init user ID must match marker owner; mismatch/null/invalid
  refuses before any write. Absent init user ID keeps `initUserId: false` and
  uses marker owner provisionally: a definite successful create response with
  valid returned ID and matching read-back of that ID binds the token;
  mismatched/missing/null/invalid read-back `created_by` is a contradiction and
  cannot reach any anchor mutation or candidate mutation route. A bootstrap
  prefix resolved only by fixed-name parent+name reconciliation never binds:
  stop with identity unqualified and require BR-471 recovery. Assert
  `identityBinding` is `init-match`, `first-create-bound`, `contradiction`,
  `unresolved` or `not-attempted` for the corresponding BR-472 cases, including
  `unresolved` for that reconciled prefix. Missing/invalid marker owner refuses before any
  write. Reaching root ID 1 terminates ancestry without reading its self-parent.
  Verified by
  **Double** `TestBR465_v2_snapshot_marker_and_identity` in
  `tests/real-acceptance/qualification.test.ts` and
  `TestBR472_v2_field_presence_schema_and_canaries` (its `initUnknownKeys` and
  `identityBinding` cases); **Real** the same bounded
  discovery predicates and sanitized presence/results (no success assumed).
- **AC-07 (BR-466 v3, BR-465 v2, BR-464 v3, BR-461 v2, BR-471 v3)** — Given absent/existing prefix
  and anchor, duplicates, wrong owner/type/ancestry, lost or colliding creates,
  canonical and changed anchor states, interrupted bootstrap and uncertain
  mutations, When `qualify` and its finalizer run and a restart is rehearsed,
  Then each missing fixed-name object gets at most one create after full safety
  proof; existing objects are exact-verified, never overwritten to initialize.
  A new anchor is created by the observed `create` without `last_modified_at`
  and with the placeholder bytes `kdrive-mcp-acceptance-anchor-placeholder\n`,
  never the canonical bytes, then reaches its canonical content and timestamp
  by exactly one `timestamp` upload of the canonical bytes with `{t}` `1700000000` and exact read-back; restoration
  after the anchor probe is exactly one such upload plus read-back, and the
  anchor probe's own write carries no `last_modified_at`; an anchor left
  with the placeholder bytes refuses mutations on the next run. A share create
  dispatched with any outcome triggers share cleanup before child disposal:
  either recognized absence form left as is; a link object with the child's
  `file_id` (any `right`) gets one `share-delete` and a removal read-back;
  a leading GET that times out, returns another status or an unrecognized
  body, or an object whose `file_id` is absent, null or invalid, also gets
  one `share-delete` on the child's link route and a removal read-back; an
  object whose valid `file_id` (normalized as in BR-464 v3) differs gets no
  delete and leaves cleanup `unresolved`; after
  an unresolved share cleanup the child's trash and purge still proceed;
  a removal read-back in either recognized form resolves the link, including
  a form other than the pre-create one (404 before and `null-data` after, and
  the reverse), which sets `shareCleanupAbsence` to the observed form and is
  not `unresolved`; a 2xx or 204 `share-delete` with an empty body followed by
  a recognized absence form resolves the link; a valid `file_id` mismatch, a
  non-2xx, timed-out or errored delete, or a removal
  read-back in no recognized form leaves cleanup `unresolved`, sets
  `shareCleanupAbsence` to `not-proven` and sends no delete for another item.
  The restored anchor's timestamp read-back is not followed by another anchor
  read.
  Changed or incomplete existing state refuses without repair. Missing/invalid
  marker owner or present init user ID mismatching that owner sends zero writes
  including finalization. With init user ID absent, verify binding on new prefix
  at bootstrap and on this run's child for an existing prefix, before any anchor
  creation/mutation or candidate route other than the read-only `trash-read`
  inspection and its unfiltered fallback or pre-create cross-check that precede the binding create.
  Binding requires a definite successful create response with valid returned ID
  and exact read-back of that ID; a prefix resolved only by fixed-name
  parent+name reconciliation remains identity unqualified, stops qualification
  and requires BR-471 recovery. A binding mismatch or missing/null/invalid
  read-back `created_by` stops with a reported
  contradiction/runtime failure, disposes only the proven disposable child if
  present and retains prefix/anchor; uncertain read-back never authorizes
  dependent writes. The recorded root `parent_id: 1` terminates without a parent
  read or false cycle refusal; non-root cycles and gaps still refuse. With an
  unqualified setter the anchor probe
  stays not run and existing anchor is unchanged. For lost creates, complete
  parent+name lookup gives one probe pass and, if unresolved, one cleanup-reserved
  finalizer pass; zero/multiple/incomplete/mismatched results never replay a
  create or claim clean. A uniquely reconciled child is safely disposed; permanent
  prefix/anchor are retained. Inject loss at each intent/dispatch/read-back/ACK
  boundary. Verify canonical restoration, unqualified `trash-read` immediately
  after prefix creation blocking all dependent writes with `not qualified`,
  scoped trash bound/filter failure, filtered 4xx fallback to the unfiltered
  route with identical per-entry/completeness predicates, a candidate 401 on
  either `trash-read` form giving `not qualified`, no fallback and no
  `tokenLost`, BR-461's observed-route 401 stop on other applicable routes,
  and BR-467's 429 stop,
  and the post-trash positive control with retained older children, empty,
  missing, duplicate, wrong-ID/owner/parent/status and incomplete responses.
  When the filtered control misses this run's child, assert exactly one
  unfiltered control with the same predicates, covering both finding the child
  and still missing it; finding it only in the unfiltered control reports the
  filter `not qualified` and runtime unsuccessful. A double whose filter always
  returns an empty terminal page over nine runs: the pre-create unfiltered
  cross-check counts retained children and the ninth run's child create is
  refused. A double whose filter returns some but not all of 8 retained
  children: exactly one pre-create unfiltered cross-check and the ninth child
  create is refused. A filtered entry absent from the unfiltered selection
  reports `not qualified` and runtime unsuccessful. Only exactly one verified match for this run's child
  in the filtered control qualifies the filter; final control failures are
  `not qualified` and runtime unsuccessful, with no purge before control.
  Verify at most one disposable child per run,
  eight fallback runs from empty trash and refusal of the ninth until owner
  purge, retained-disposal restart and refusal after unresolved state. Verified by
  **Double** `TestBR466_v3_bootstrap_anchor_and_finalizer_reconciliation` in
  `tests/real-acceptance/cleanup.test.ts` and
  `TestBR464_v3_A_only_route_qualification` and
  `TestBR461_v2_token_only_and_candidate_401` (both `trash-read` forms);
  **Real** bounded bootstrap,
  canonical-state checks and qualified cleanup or explicit unresolved outcome.
- **AC-08 (BR-467 v2, BR-464 v3, BR-466 v3)** — Given virtual time, redirects, timeout/429, counter N+1
  and insufficient remaining time for a write plus cleanup, When direct-call
  admission runs, Then all hops share the rolling-window ledger, quiet start
  and spacing, no action starts without its worst-case reservation, stage/global
  exhaustion sends nothing further, and cleanup retains BR-467's reserve. A 429
  stops new qualification and is not retried; cleanup first spends a 60-second
  quiet period from its reserve, and cleanup 429 means definite non-execution.
  The `qualify` integration double injects probe-phase and cleanup-phase 429,
  proving definite non-execution, runtime failure and never clean cleanup (not
  only operator counters). Bootstrap and finalizer retry fit unchanged reserves.
  V3 worst case: the counter rehearsal drives the D14 costliest path on the
  double (marker under `Private`, prefix and anchor bootstrapped in the run,
  every listing at 8 pages, 7 retained trash entries before the child,
  filtered positive control answering 4xx, purge qualified, share create
  dispatched and a link removed, anchor probed and restored, each download
  answered through one storage hop) and asserts exactly 113 probe attempts,
  47 cleanup attempts and 160 in total, against the unchanged caps 128, 48
  and 176; it asserts the finalizer-reconciliation path (a lost anchor create
  reconciled in the finalizer) stays within 48 cleanup attempts. Each
  download counts 2 attempts and every other alias 1. With only 6 probe
  attempts left when the share action begins, it refuses before its
  pre-create GET and sends no share request; with exactly 7 left it runs the
  full share action (pre-create GET, `share` POST with its chain and target
  reads, read-back GET) and ends at the probe cap. Reservations follow D14's
  per-action table, not v2's blocks: a prefix bootstrap starting at probe
  count 42 (exactly 86 left) proceeds, and at 43 it is refused with no
  directory request sent; the child phase starting at count 70 (exactly 58
  left) proceeds, and at 71 it is refused with no child create sent; each
  mutation with exactly its table figure left in its allocation (a create's
  figure including its reconciliation) runs, and with one fewer it is
  refused before its first chain read; in cleanup, `trash` with exactly 6
  cleanup attempts left runs, and with 5 left it is refused and cleanup
  reports `unresolved`.
  No product is driven and no product-request wait/hook is installed.
  Verified by **Double**
  `TestBR467_v2_direct_call_pacing_and_budget_bounds` in
  `tests/real-acceptance/metrics.test.ts`; **Real** direct-call counters,
  pacing-wait totals and capped probe outcomes.
- **AC-09 (BR-468 v1)** — Given scripted terminal durations, pre-send failures,
  cancellation, no-sample routes and censored timeouts, When metrics settle,
  Then each attempt counts exactly once and means, nearest-rank percentiles,
  buckets, low-sample markers, maximum rolling-60-second request count and
  separate waits match expected values, without claiming achieved cap throughput.
  A 429/contradiction remains measured failure, never an inferred ceiling or
  budget increase. Verified by
  **Double** `TestBR468_direct_route_metrics` in
  `tests/real-acceptance/metrics.test.ts`; **Real** sanitized direct-route
  distributions on success and failure, explicitly distinct from #77 runs.
- **AC-10 (BR-469 v2, BR-462 v2, BR-463 v1)** — Given valid/partial summaries and forged
  same-name artifacts from wrong repo/workflow/event/ref/SHA/attempt/job, failed
  provenance APIs, malformed schemas, open/closed/unreadable #87 and publish
  failure, When the isolated publisher runs, Then only independently validated
  current-attempt summaries reach fixed rendering/destination; artifact creation
  times outside or ambiguously inside runtime-job windows, including incomplete
  attempt metadata, refuse publication. GitHub compare doubles cover identical,
  ahead (main advanced from the evidence ancestor), behind and diverged
  (refused), plus unavailable
  ancestry. Free-form public values refuse validation.
  Failed runtime remains failed, closed tickets get no comment, and any validation/state failure
  fails evidence completion. No account secrets, artifact execution or provider
  retry occurs. Each record uses exactly
  `87-qualification-<run_id>.<run_attempt>-real-acceptance-workflow`, with distinct
  run IDs or attempts producing distinct identifiers. Verified by **Double**
  `TestBR469_v2_publisher_provenance_and_fixed_destination` in
  `tests/real-acceptance/evidence.test.ts`; **Real** provenance-checked artifact,
  workflow summary and an open-#87 comment, if applicable.
- **AC-11 (BR-470 v2, BR-015 v9)** — Given a normal PR checkout with synthetic
  secrets/services, When `make real-acceptance MODE=qualification` and
  `make real-acceptance-evidence` are driven through the actual launcher under
  `make test` with a stand-in Docker CLI via `DOCKER=<fake>`, following
  `tests/dev-environment.test.ts` (the dev container has no Docker socket), Then
  admission, token-only discovery, bootstrap, all probe routes, timing, sanitizer,
  publication
  and cleanup complete end to end on success and every defined failure/restart
  refusal path with zero external provider requests and no prompt. Verified by
  **Double** `TestBR470_v2_whole_qualification_procedure_rehearsal` in
  `tests/real-acceptance/rehearsal.test.ts` and
  `TestBR015_v9_acceptance_secret_policy`. **Real:** real Compose execution is
  exercised only on Real; successful PR-CI rehearsal is required before requesting
  the real phase-1 procedure.
- **AC-12 (BR-471 v3, BR-468 v1)** — Given phase-1 docs, pending records and supported,
  unsupported, B-absent and B-present, contradictory and uncertain outcomes, When content
  checks and status rendering run, Then BR histories/test references match this
  version, docs cover setup/bounds/safe recovery, status preserves measured
  limitations, environment creation/main-only policy and a secret-free admission
  dispatch precede secret storage,
  docs/records include marker setup signed in as account A at the personal-space
  web UI top level, root/`Private` lookup, disposable-child/run limits, the
  owner-side targeted capacity purge and read-only reinspection, canonical
  anchor state, and the separate recovery procedure after interrupted bootstrap,
  changed anchor, token loss, failed positive control or identity-binding
  contradiction: signed in as A, permanently delete only the
  prefix including all its trash entries, preserve the marker, then re-bootstrap
  under it on the next run (replace an invalid token first). For the
  identity-binding-contradiction trigger, first verify that the stored token is
  account A's and the marker was created signed in as A, replace the token or
  recreate the marker as needed, then delete the prefix. A repeat contradiction
  after this verified recovery is a BR-468 measured contradiction for the next
  F-057 version, never a new recovery cycle. Checks assert both the ordering
  and the repeat-contradiction outcome. Also verify
  pending histories of BR-464 v3, BR-466 v3, BR-471 v3 and BR-472 v2 citing
  F-057 v3, a pending BR-474 v1 record, pending Unreleased lines, and
  `docs/real-acceptance.md` describing the public share link on the
  disposable child, its removal and the owner link-removal recovery, the
  versioned-upload timestamp mechanism and the placeholder-then-canonical
  anchor bootstrap, and
  the status-class evidence; the v2 `>|`/brief-head and `set -o pipefail`
  learnings remain;
  B-dependent items always report `pending setup`, even with legacy B presence
  (never success or B calls), and no result claims full
  acceptance, #75/#87 closure or activation; setter-dependent anchor skipping is
  not run and unbound identity never permits success.
  Verified by **Double** `TestBR471_v3_records_and_result_status` in
  `tests/real-acceptance/records.test.ts`; **Real** sanitized actual-main
  qualification evidence and a reviewed dated observation update linked to it.

- **AC-13 (BR-472 v2, BR-462 v2, BR-469 v2)** — Given every listed field
  present/absent/null/invalid, empty arrays, unvisited routes, all five
  `identityBinding` states and private canaries,
  When raw response sanitization, checkpoint validation and publication run,
  Then all fixed flags, including unknown init keys with null/invalid values,
  reflect property presence only and rendering emits yes/no
  without any value; missing/extra/dynamic keys, nonbooleans and oversized
  summaries refuse. Assert `identityBinding` matches each BR-472 state through
  sanitization, checkpoints and rendering; missing, null, nonstring, unknown or
  canary enum values refuse without disclosure. Presence never qualifies an
  invalid field. Schema v3: a version-2 summary and any summary carrying
  `shareEnabled` refuse; the five share flags follow POST and GET link object
  responses and stay false for 404 or `null-data`; a canary link URL never
  appears in any public output; `shareAbsence` takes each of its nine values
  for the matching AC-05 cases (`not-run` when the read is not dispatched);
  `shareCleanupAbsence` takes each of its four values for the matching AC-07
  cases, and is `not-proven` (never `not-run`) when a share create was
  dispatched and the run stopped before share cleanup ran (token loss); for both enums, missing, unknown or nonstring values refuse. Verified by
  **Double** `TestBR472_v2_field_presence_schema_and_canaries` in
  `tests/real-acceptance/evidence.test.ts` and
  `TestBR462_v2_secret_lifetime_and_evidence_canaries`; **Real** schema-validated
  field-presence summary from the bounded run.
- **AC-14 (BR-473 v1, BR-464 v3)** — Given observed and candidate GET/POST/DELETE routes
  and API/storage hops, When the real provider adapter is driven against the
  network double, Then captured requests match product headers, DELETE body is
  absent with no Content-Type, and storage has no bearer/Cookie. Every mutation
  matches BR-464's closed alias/method/template and exact verified target ID;
  off-table combinations and anchor/prior-run purge or version-delete send zero
  requests. The share POST carries `application/json` and the fixed five-key
  body; the `timestamp` request carries `application/octet-stream` and a
  target whose query is exactly `directory_id`, `file_name`, `total_size`,
  `conflict=version`, `last_modified_at` in that order, built by the
  probe-only builder; the product `mutationRoutes.upload` output for the same
  inputs is unchanged (its existing F-018 BR-190 v3 tests stay green and
  unmodified). Verified by
  **Double** `TestBR473_product_headers_and_bodyless_delete` in
  `tests/real-acceptance/qualification.test.ts` and
  `TestBR464_v3_A_only_route_qualification`; **Real** uses that adapter,
  with no raw headers or traffic published.
- **AC-15 (BR-474 v1, BR-472 v2, BR-462 v2)** — Given doubles where each
  mutation alias fails with each of HTTP 400, 401, 403, 404, 405, 409, 413,
  415, 422, 429, 500, 503, 302, 418, a 2xx with a non-success body, a timeout
  and a network error, plus a 2xx and a 204 with an empty body on each
  bodyless DELETE alias (no key), a failed GET link (non-2xx, timeout or
  error) at each of the pre-create, read-back, cleanup leading and removal
  reads (no key from the GET itself), repeated failures of one alias, refused
  pre-dispatch mutations, a run with no failed mutation, and canaries in
  status lines, bodies, headers and provider error codes, When the probe,
  sanitizer, checkpoint validation and publisher run, Then
  `mutationFailureStatus` holds exactly one key per failed alias, valued with
  the class of its first failed attempt (`5xx` for 500/503, `other` for
  302/418/non-success 2xx, `none` for timeout/network error), no key for
  refused or successful aliases, an empty object for a clean run, and no
  canary in any public output; unknown keys, unknown or non-string values
  (including a numeric `400`) and a missing object refuse validation. Verified by
  **Double** `TestBR474_mutation_failure_status_class` in
  `tests/real-acceptance/evidence.test.ts`; **Real** the schema-validated
  status classes of the bounded run.

## Decisions

- **D1 — Phase 1 only (87-decision-2-owner, 2026-11-29).** Deliver the protected
  boundary, qualification-only workflow, isolated publisher and minimal A-only
  probe. Reject implementing later phases before provider measurements: doing so
  assumes unqualified routes and budgets. Only BR-015 changed an existing rule
  in v1 (v7 → v8); v2 revisions below retain all deferred scope.
- **D2 — Bound direct calls, never product traffic.** BR-467's bounds are probe
  policy, not a change to product deadlines.
  The first allocation fits `128 × 6,200 + 60,000 = 853,600 ms`; cleanup fits
  `48 × 6,200 = 297,600 ms`, or `357,600 ms` with the post-429 quiet period,
  within its 600,000 ms reserve. No baseline, consumer, measurement-run or release
  budget exists in v2.
  Reject the former 1,000 ms service-time premise and product-hook pacing:
  neither is established by measurement, and v2 does not drive product traffic.
- **D3 — Minimal journal qualification and safe probe cleanup.** Use the CI-created canonical
  provider-side disposable anchor in the fixed prefix to measure direct
  read/write/read-back; use disposable probe-created children for A-only
  version/share/trash routes, with observed item-to-trash disposal as fallback.
  Keep only bounded probe intents
  privately for this execution; this is not the future durable fixture operator.
  Permit only read-only lost-create reconciliation by verified parent ID plus
  intent's fixed bootstrap name or run-unique child name; reject blind name-based recreation,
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
  published SDK dependency resolution is needed. A dedicated identity, exactly
  one reachable drive and the owner-created marker bound trusted runtime
  exposure.
- **D6 — Deferred beyond v2, to settle from measured facts.** A later reviewed/frozen
  F-057 version must choose fixture/journal protocols, cleanup/restart semantics,
  baseline allocation, consumer/client matrix, independent timestamp expectations,
  product-call pacing and measurement budgets, schedule and release/activation
  policy. It needs qualified concrete route/hop/completeness and ownership
  predicates, journal read-back/uncertainty behavior, A-only share/trash/version
  and setter results, latency distributions, all 429/contradictions and cleanup
  outcomes. B-to-A facts remain unmeasured until separately qualified. No v2
  result silently authorizes those later operations or reuses old budget arithmetic.

- **D7 — Token-only marker boundary (87-decision-4-owner, 2026-12-02).**
  Exactly one reachable drive plus one owner-created folder named
  `kdrive-mcp-acceptance-marker` across root and optional `Private` replaces
  secret allowlists. Reject one drive
  without a marker: accidental production-drive targeting lacks owner intent.
  Reject a marker file with secret content: it reintroduces secret provisioning
  and content handling. When init user ID is present it must equal marker
  owner before any write. When absent, marker `String(created_by)` supplies a
  provisional actor; a definite successful response to this run's first confined
  create (prefix at bootstrap, otherwise its single disposable child) and exact
  read-back of its returned ID must match before any anchor
  creation/mutation or candidate route other than BR-466's read-only `trash-read`
  inspection and its unfiltered fallback or pre-create cross-check. A mismatched/missing/null/invalid
  read-back owner stops as a contradiction; fixed-name prefix reconciliation
  never binds and requires BR-471 owner recovery. Only a
  proven disposable child may be disposed, never prefix/anchor. Marker presence
  alone does not bind the token.
- **D8 — Separate observed snapshot and paginated lists.** Init uses its
  recorded projected non-paginated JSON, not its declared length or v1's
  impossible has_more requirement;
  folder lookup uses observed explicit terminal-page semantics. No search-based
  uniqueness or short-page inference is admitted. Root visibility, marker
  ownership/ancestry, missing identity and unobserved scoped-trash semantics
  qualify at runtime and fail closed. Repeating an init GET would not prove
  completeness and is rejected as substitute evidence.
- **D9 — Canonical persistent bootstrap state.** Choose fixed names, bytes and
  timestamp instead of capturing arbitrary found content/metadata as baseline.
  Setter qualification precedes anchor creation/mutation; lost writes reconcile
  read-only, with one finalizer pass, never replay. Later changed anchor state
  refuses even if plausibly left by a prior run. Persistent prefix/anchor survive
  successful cleanup; only disposable children are removed. A failed bootstrap
  requires BR-471's owner prefix-and-trash recovery; automatic repair is excluded.
- **D10 — Version and evidence migration.** BR-015 v8 → v9 and BR-461, BR-462,
  BR-464–467, BR-469–471 v1 → v2 retain their purposes; BR-460/463/468 remain v1.
  BR-472/473 are new, using the next free IDs in the current repository (recheck
  on main before freeze/PR). Implementation updates pending histories and tests;
  this draft changes only F-057. Summary schema v2 adds the closed
  `identityBinding` enum, fixed presence booleans
  and B always `pending setup`; older schema cannot attest v2. Historical
  stress-test entries
  below are preserved as v1 decisions, not exceptions to this v2 contract.

- **D11 — The official client's public share link (v3).** Chosen, by
  `87-decision-5-owner` (2026-12-03): the body the official client sends on
  create, `{"right":"public","can_download":true,"can_edit":false,"can_see_stats":null}`,
  with `valid_until` omitted, on this run's disposable child (synthetic
  content) only, qualified on the documented `ShareLink` fields `file_id`
  (equal to the child) and `right` (equal to `public`), and removed in the
  same run by DELETE, proven absent in a recognized absence form. The client
  emits `valid_until: null` only off the kSuite free tier and omits it on
  that tier; the drive tier is unknown to the probe, so it sends the
  client's free-tier form, with no expiry, rather than a null the client
  never sends to a free-tier drive. Residual risk, accepted by the owner: if share
  cleanup fails or the runner is lost, an anonymously reachable public link
  to the child's synthetic content stays active until BR-471 owner recovery
  removes it. Mitigations: the content is synthetic, the child is disposable,
  share cleanup always runs after a dispatched create and deletes on the
  child's own link route unless absence is proven or an object with a valid,
  normalized `file_id` that differs is shown (BR-466 v3), and the link URL is never logged, recorded or rendered
  (BR-472 v2 publishes presence flags only). Rejected, by
  `87-decision-5-owner`: `right: "inherit"` (the v3 draft's restricted
  body), because the client never sends it on create (it exists only as an
  enum mapping; restricted access is a DELETE of the link), so a probable
  second `not qualified` would follow; dropping share from the A-only scope,
  because the owner keeps the share probe. Also rejected: `right: "password"`,
  because it requires generating and holding a secret; a finite
  `valid_until`, because its semantics are unmeasured (API observations
  "Not measured"), it adds a clock dependency and the client does not send
  one on create; `valid_until: null`, because the client omits it on the
  free tier and the tier is unknown; the v2 `{enabled: true}` body and
  `enabled` predicate, because the public client source has no such field and
  the real run's create failed. Rejected: PUT on the link route, because an
  update probe needs an existing link and adds surface without a v3 need.
  The absence form on GET is unmeasured: v3 admits only 404 and `null-data`,
  measures which one occurs before any create (or the class of any other
  outcome) and never infers absence from another form.
- **D12 — Timestamp through a confined versioned upload (v3).** Chosen: the
  documented client mechanism, `last_modified_at` as a query member of the
  versioned upload, through the confined `upload` validation and a probe-only
  route builder; qualified by exact read-back on the child and failing closed
  to `not qualified` when the provider ignores it. Rejected: keeping
  `POST /2/drive/{d}/files/{f}`, because the public client source has no
  route that sets an existing file's modification time and the real run's
  call failed; adding the member to the product route in
  `src/kdrive/routes.ts`, because it would change F-018's shipped upload
  contract for a probe-only need; sending `created_at`, because nothing in v3
  needs it. Anchor bootstrap: create first with the observed `create` (no
  `last_modified_at`) and fixed placeholder bytes distinct from the canonical
  bytes, then one `timestamp` upload of the canonical bytes, so the anchor
  uses the different-content predicate qualified on the child and used by
  restoration, at no extra call. Rejected: creating with the canonical bytes
  and timestamp-uploading the same bytes, because whether an
  identical-content versioned upload applies `last_modified_at` is
  unmeasured and on the anchor any mismatch is a contradiction that would
  wedge the first bootstrap until owner recovery; adding a same-content
  timestamp upload on the child to qualify that predicate, because it costs
  8 probe attempts for no v3 need.
  Rejected: setting the time at creation, because whether `create`
  (`conflict=error`) honours the member is a separate unmeasured predicate
  that the child qualification does not test, and adding a member to the
  create alias would change the route that binds identity (BR-465 v2). The
  extra bootstrap version stays in anchor history, outside canonical state.
- **D13 — Sanitized status classes (v3).** Chosen: the closed class set of
  BR-474 for the first failed attempt of each failed mutation alias.
  Rejected: raw status numbers (an open numeric domain that BR-462 admits
  only as bounded numbers and that adds nothing over the classes needed to
  diagnose 4xx contract errors), any body, header, message or provider error
  code (free-form and possibly identifying), and recording read failures in
  the same object (out of the v3 scope; the share absence read is measured by
  `shareAbsence`).
- **D14 — Version migration (v3).** BR-464 v2 → v3, BR-466 v2 → v3,
  BR-471 v2 → v3 and BR-472 v1 → v2 keep their purposes; BR-474 is new, using
  the next free ID (recheck on main before freeze and PR). All other rules
  keep their v2 text and version. Summary schema v3 supersedes v2; v2
  evidence stays valid as v2 evidence but cannot attest v3.

  The caps of BR-467 v2 are unchanged, and the probe and cleanup allocations
  are counted separately: unused cleanup reserve never offsets a probe call.
  Worst-case attempts per allocation follow from the spec's own bounds:
  every mutation re-reads the chain (marker, `Private`, prefix) and its exact
  target (BR-466); a listing has at most 8 pages (BR-465); at most 7 retained
  trash entries precede the child and 8 follow it, each confirmed at its
  exact reference (BR-466); a download is the API GET plus one storage hop
  (BR-467, charged separately); every other alias is one attempt, redirects
  being refused. The costliest path has the marker under `Private`, prefix
  and anchor bootstrapped in the run, the anchor probed and restored, a share
  create dispatched and a link removed, the filtered positive control
  answering 4xx, and the purge qualified. The figures below are derived from
  these rules and from the v2 call sequence in
  `scripts/real-acceptance/probe-discovery.ts` and `probe-protocol.ts`; they
  are not measurements.

  | Allocation — step (attempts, hops included) | v2 | v3 |
  | --- | ---: | ---: |
  | Probe — init | 1 | 1 |
  | Probe — marker discovery (root and `Private` listings 8 + 8, `Private` and marker reads) | 18 | 18 |
  | Probe — prefix (marker listing 8; create: chain 2, POST, item read; prefix listing 8) | 20 | 20 |
  | Probe — capacity (filtered and unfiltered `trash-read`, each 1 + 7 exact reads) | 16 | 16 |
  | Probe — child create (chain 3, POST, item read, download 2) | 7 | 7 |
  | Probe — child timestamp (chain 3, target read, POST, item read; v3 adds download 2) | 6 | 8 |
  | Probe — anchor bootstrap (create 7; timestamp 6 or 8; v2 separate anchor read 3) | 16 | 15 |
  | Probe — anchor probe upload (chain 3, target read, POST, download 2) | 7 | 7 |
  | Probe — child version upload (7) and versions GET (1) | 8 | 8 |
  | Probe — share pre-create GET | 0 | 1 |
  | Probe — share create (chain 3, target read, POST, read-back GET) | 6 | 6 |
  | Probe — version-delete (chain 3, target read, DELETE, versions GET) | 6 | 6 |
  | **Probe total (cap 128)** | **111** | **113** |
  | Cleanup — share (GET; `share-delete`: chain 3, target read, DELETE, removal GET) | 7 | 7 |
  | Cleanup — item-to-trash (chain 3, target read, DELETE, trash exact read) | 6 | 6 |
  | Cleanup — positive control (filtered 4xx, unfiltered, 8 exact reads) | 10 | 10 |
  | Cleanup — purge (chain 3, trash exact read, DELETE, trash read) | 6 | 6 |
  | Cleanup — anchor restore (content check download 2; v2 upload 7 + setter 6 + anchor read 3; v3 one timestamp upload 8) | 18 | 10 |
  | Cleanup — final prefix listing (restored anchor not re-read) | 8 | 8 |
  | **Cleanup total (cap 48)** | **55** | **47** |
  | **Whole operator (cap 176)** | **166** | **160** |

  The finalizer-reconciliation path (a lost create reconciled in the
  finalizer: listing 8, item read, download 2) replaces the share cleanup and
  the anchor restore and stays at or below 44 cleanup attempts in both
  versions; probe-phase failure paths stop earlier than the totals above.
  Time: probe `113 × 6,200 + 60,000 = 760,600 ms` (cap 900,000); cleanup
  `47 × 6,200 + 60,000 = 351,400 ms` with the post-429 quiet period (cap
  600,000); whole `160 × 6,200 + 120,000 = 1,112,000 ms` (cap 1,500,000).

  **Per-action reservations (v3).** Each action reserves the figures below
  under BR-467 v2 before its first request; a refusal sends nothing for that
  action. They replace v2's fixed blocks 112 (prefix bootstrap), 64 (child
  phase), 24 (create) and 12 (other mutations). Every figure is a sum of
  rows of the table above. A probe-phase reservation checks its probe
  figure against the probe cap and the cleanup figure against the cleanup
  cap and the whole time budget; a cleanup-phase reservation checks its
  figure against the cleanup cap and cleanup time.

  | Action (reserved before) | Probe | Cleanup | Derivation from the table |
  | --- | ---: | ---: | --- |
  | Single attempt, as a per-attempt guard (its dispatch) | 1 (download 2) | 47 | the attempt; the cleanup total |
  | Read-only listing or exact-read set (its first page or read) | 8 per listing, 1 per other read, 2 per download | 47 | marker discovery, marker listing, capacity, prefix listing rows |
  | Prefix bootstrap (the `directory` chain reads; probe count ≤ 27) | 86 | 47 | 113 − 27 (init 1, marker discovery 18, marker listing 8): prefix remainder 12 (create 4, prefix listing 8), capacity 16, child phase 58 |
  | Child phase (the child create; probe count ≤ 55 after a bootstrap, ≤ 51 otherwise) | 58 | 47 | 113 − 55: child create 7, child timestamp 8, anchor bootstrap 15, anchor probe upload 7, child version upload and versions GET 8, share 7, version-delete 6 |
  | `directory` mutation (its chain reads) | 13 | 47 | chain 2, POST, item read; reconciliation listing 8 and item read |
  | `create` mutation, child or anchor (its chain reads) | 18 | 47 | chain 3, POST, item read, download 2; reconciliation listing 8, item read, download 2 |
  | `timestamp` mutation, child or anchor bootstrap (its chain reads) | 8 | 47 | chain 3, target read, POST, item read, download 2 |
  | `upload` mutation, anchor probe or child version (its chain reads) | 7 | 47 | chain 3, target read, POST, download 2 |
  | Share action (the pre-create GET) | 7 | 7 | pre-create GET 1, share create 6; share cleanup 7 |
  | `share` mutation (its chain reads) | 6 | 47 | chain 3, target read, POST, read-back GET |
  | `version-delete` mutation (its chain reads) | 6 | 47 | chain 3, target read, DELETE, versions GET |
  | Finalizer reconciliation of a lost create (its listing) | — | 11 | listing 8, item read, download 2 |
  | Share cleanup (its leading GET) | — | 7 | GET 1, `share-delete` 6 |
  | `share-delete` mutation (its chain reads) | — | 6 | chain 3, target read, DELETE, removal GET |
  | Item-to-trash, `trash` mutation (its chain reads) | — | 6 | chain 3, target read, DELETE, trash exact read |
  | Positive control (its filtered read) | — | 10 | filtered 1, unfiltered 1, exact reads 8 |
  | `trash-purge` mutation (its chain reads) | — | 6 | chain 3, trash exact read, DELETE, trash read |
  | Anchor restore (its content-check download) | — | 10 | download 2, `timestamp` 8 |
  | Final prefix listing (its first page) | — | 8 | listing 8 |

  Consistency: in the probe phase no cleanup attempt has been spent, so the
  cleanup figure 47 checked at every probe attempt also covers the share
  action's 7. After a bootstrap reserved at count ≤ 27 (27 + 86 = 113), the
  child phase is reserved at count ≤ 55 (55 + 58 = 113), so it always fits;
  without a bootstrap it is reserved at count ≤ 51 (109). Inside the child
  phase the mutation rows sum to 58; a create's 11 reconciliation attempts
  are spent only when that create fails, after which no later probe step
  runs, so the highest probe count after a reconciliation is 70 + 7 + 11 =
  88. The share action is reserved at count ≤ 100 (107) and version-delete
  at ≤ 107 (113). In cleanup the actions run in the order above and their
  figures sum to 47 on the costliest path, the last one (final listing 8)
  being reserved at count ≤ 39; the finalizer-reconciliation path replaces
  share cleanup and anchor restore and stays at or below 44. Every reachable
  request therefore belongs to an action whose whole worst case was
  reserved before its first request.

  Finding: v2's worst-case cleanup demand (55) exceeded the cap; the operator
  would have refused fail-closed (`unresolved`), never sent more than 48. The
  v2 claim of a fit was not backed by this derivation, and the v2
  implementation's fixed block reservations are not it. V3 fits with no cap change, because the
  restoration becomes one timestamp upload whose own read-back is the anchor
  verification (BR-466 v3), at the cost of a one-attempt cleanup margin. Any
  later cleanup call needs a new decision on the caps or on the cleanup
  path; none is raised here. The decision-pass fixes (placeholder anchor
  bytes, unconditional share delete after an unresolved leading read) add no
  attempt: the anchor create keeps its 7 attempts with other bytes, and the
  share cleanup keeps its GET plus `share-delete` 6 within the reserved 7.
  The share action reserves its 7 probe and 7
  cleanup attempts before the pre-create GET (BR-464 v3), and AC-08 asserts
  the concrete v3 maxima and the per-action reservation boundaries.

## Open questions

## Stress-test

### v1 (preserved)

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

### v2

- 87-spec-review-11-opus F1 (major) — retained — BR-465 removes unknown-key and recorded declared-length/framing refusal for projected init, retaining explicit continuation/count completeness checks; BR-472 adds `initUnknownKeys`; AC-06 re-serializes fixture JSON and recomputes Content-Length.
- 87-spec-review-11-opus F2 (major) — retained — BR-465 looks up direct children of root and its unique optional `Private` folder with the same completeness predicate and one directory marker across both; BR-471 documents personal-space web UI setup; AC-06 covers root, Private, both and neither.
- 87-spec-review-11-opus F3 (minor) — retained — Marker setup explicitly requires signing in as account A; AC-07 asserts zero writes, including finalization, for another user's marker `created_by`.
- 87-spec-review-11-opus F4 (minor) — retained — BR-466 names the `trash-read` scoped route and its unmeasured satisfiability; unqualified inspection after prefix creation reports `not qualified` and blocks dependent writes, covered by AC-07.
- 87-spec-review-11-opus F5 (minor) — retained — BR-466 caps disposable children at one per run and reserves retained capacity, allowing eight fallback runs from empty trash; BR-471 and AC-12 require targeted owner-side purge guidance and reinspection; AC-07 covers capacity refusal.
- 87-spec-review-11-opus F6 (minor) — retained — This review uses only `87-spec-review-11-opus` identifiers under v2; v1 entries remain unchanged to preserve evidence identity.
- 87-spec-review-12-opus F1 (minor) — retained — The traceability row and AC-06 "Verified by" now cite BR-472 v1 and `TestBR472_field_presence_schema_and_canaries` (`initUnknownKeys` case).
- 87-spec-review-12-opus F2 (minor) — retained — BR-465 verifies the selected `Private` folder by an exact item GET (drive, parent 1, exact name, `dir`, live) before listing its children; otherwise refuse.
- 87-spec-review-12-opus F3 (minor) — retained — BR-466 wording now says the run's single disposable child, matching the one-child-per-run cap.

- 87-spec-decision-4-fable F1 (major) — retained — BR-465/466 and D7 bind an absent-init actor from marker ownership through the first confined create's exact read-back; present init identity must match before writes. AC-06/07 cover both branches, contradiction disposal and candidate/anchor ordering without inventing recorded identity support.
- 87-spec-decision-4-fable F2 (minor) — retained — BR-466 and AC-07 require a post-trash positive control finding exactly this run's child and a bounded unfiltered fallback on filtered 4xx, preserving completeness and per-entry checks; failure is not qualified and runtime unsuccessful, with BR-461's observed-401 stop preserved.
- 87-spec-decision-4-fable F3 (minor) — retained — BR-466 and AC-06/07 terminate ancestry at root ID 1 without reading its parent, accepting the recorded self-parent while still refusing non-root cycles.
- 87-spec-decision-4-fable F4 (minor) — retained — BR-461, status assertions and D10 make B always pending setup with zero calls, including legacy presence; historical v1 decisions remain preserved.
- 87-spec-decision-4-fable F5 (minor) — retained — BR-464 closes mutation aliases, methods, templates, evidence classes and exact targets, with only explicit journaled bootstrap/create exceptions; AC-05/14 reject off-table dispatch and confine purge/version-delete to this run's child.
- 87-spec-decision-4-fable F6 (minor) — retained — BR-471, BR-466, D9 and AC-12 define owner recovery signed in as A: permanently delete the prefix including its trash entries after interrupted bootstrap, changed anchor or token loss, then re-bootstrap under the preserved marker.
- Orchestrator (author report after 87-spec-decision-4-fable) — retained — Resolved the circularity where an existing-prefix binding needs the child create, whose capacity check needs the candidate `trash-read`: read-only `trash-read` and its unfiltered fallback may precede binding; every candidate mutation and any other candidate read still wait for it.
- 87-spec-review-13-opus F1 (minor) — retained — D7 now states the same binding exception as BR-464/BR-465/AC-07: before any anchor creation/mutation or candidate route other than the read-only `trash-read` inspection and its fallback.
- 87-spec-review-13-opus F2 (minor) — retained — BR-471 and AC-12 add the identity-binding contradiction (kept prefix whose owner mismatches) to the owner recovery triggers.
- 87-spec-decision-5-fable F1 (minor) — retained — BR-466 and AC-07 add one unfiltered positive control when the filtered control misses this run's child, using identical predicates; BR-471 and AC-12 add failed positive control to owner recovery triggers.
- 87-spec-decision-5-fable F2 (minor) — retained — BR-465/466 and AC-06/07 require a definite successful create response and exact returned-ID read-back for binding; fixed-name prefix reconciliation stays unqualified and requires owner recovery, while missing/null/invalid read-back created_by is a contradiction.
- 87-spec-decision-5-fable F3 (minor) — retained — BR-466 and AC-07 classify 401 on either trash-read form as candidate not qualified with no fallback or tokenLost, covered by the named BR-461 test.
- 87-spec-decision-5-fable F4 (minor) — retained — BR-471 and AC-12 require verifying A's token and marker, correcting either as needed before prefix deletion; a repeat contradiction after verified recovery is a BR-468 measured contradiction for the next F-057 version, never another recovery cycle.
- 87-spec-decision-5-fable F5 (minor) — retained — BR-472 adds the mandatory closed identityBinding enum with AC-06/13 and named-test assertions; BR-465 reports contradictions through it, and BR-465/AC-07 explicitly include the unfiltered read-only fallback before binding.
- 87-spec-review-14-opus N1 (minor) — retained — BR-466 cross-checks a zero-selection filtered pre-create inspection once with the unfiltered route (capacity bound applies to it), and a child found only by the unfiltered control reports the filter `not qualified` and the run unsuccessful; AC-07 adds the always-empty-filter nine-run case.
- 87-spec-review-15-opus N2 (minor) — retained — BR-464, BR-465, AC-07 and D7 name the pre-create cross-check beside the unfiltered fallback as read-only inspection allowed before binding. The reviewer's residual risk (a filter returning only some retained children) is removed: the unfiltered cross-check runs once before every disposable-child create, whatever the filtered selection.
- 87-spec-review-16-opus (3 minor) — retained — Removed the duplicate clause; the 4xx fallback response serves as the cross-check with no second call; capacity uses the unfiltered selection and a filtered entry absent from it is `not qualified`; AC-07 adds the partial-filter double.

### v3

- 87-spec-review-17-opus F1 (major) — retained — D14 now carries a per-allocation worst-case table (probe and cleanup counted separately, chain and target reads, 8-page listings, 8 trash exact reads and storage hops included), derived from the spec's bounds and the v2 call sequence: probe 111 → 113 (cap 128), cleanup 55 → 47 (cap 48), whole 166 → 160 (cap 176). The derivation shows v2's cleanup worst case exceeded its cap; v3 fits without raising any cap because restoration is one timestamp upload whose own read-back is the anchor verification (BR-466 v3, no extra anchor read, margin one cleanup attempt). BR-464 v3 reserves the whole share action (7 probe + 7 cleanup attempts) before the pre-create GET; AC-05 and AC-08 assert the refusal and the concrete v3 maxima.
- 87-spec-review-17-opus F2 (minor) — retained — BR-474 v1 excludes a 2xx (including 204) with an empty body on the bodyless DELETE aliases from failed attempts, leaving the outcome to the read-back; BR-466 v3 defines a failed share delete as a non-2xx, timed-out or errored attempt; AC-07 and AC-15 cover the empty-body cases.
- 87-spec-review-17-opus F3 (minor) — retained — BR-464 v3 and BR-466 v3 accept either recognized absence form (`http-404` or `null-data`) as removal proof and for the leading cleanup read; the form that proved absence is reported in the new closed BR-472 v2 enum `shareCleanupAbsence` (`not-run | http-404 | null-data | not-proven`), so a mismatch with `shareAbsence` is a measured observation, not `unresolved`; AC-07 and AC-13 cover it.
- 87-spec-review-17-opus F4 (minor) — retained — BR-466 v3 now says cleanup removes shares per the v3 share cleanup, qualified versions and scoped trash, removing the contradiction with the dispatched-create trigger.
- 87-spec-review-17-opus F5 (minor) — retained — D11 states the `inherit` access scope as a client-source assumption, unmeasured, and records the residual risk with its mitigations (read-back `right` check, always-run share cleanup) and their limit (label, not effective access).
- 87-spec-review-17-opus F6 (minor) — retained — The v3 revision context states that "setter" in retained v2 text means BR-464 v3's timestamp mechanism and its child qualification, never the removed route.
- 87-spec-review-18-opus F1 (major) — retained — BR-464 v3 and D14 now state per-action reservations derived from the D14 table (prefix bootstrap 86 probe = 113 − 27, child phase 58 = 113 − 55, share 7 probe + 7 cleanup, each mutation its row count, each create including its reconciliation: `directory` 13, `create` 18; cleanup actions 11/7/6/6/10/6/10/8; per-attempt guard 1 or 2 with cleanup 47), replacing v2's blocks 112/64/24/12, with a consistency paragraph showing every reachable request is covered by an action reserved before its first request; AC-08 adds boundary cases (exactly 7 left runs the full share action; prefix bootstrap at 42/43, child phase at 70/71, each mutation at its figure and one fewer, cleanup `trash` at 6/5).
- 87-spec-review-18-opus F2 (minor) — retained — D14 now says v2's worst-case cleanup demand (55) exceeded the cap and the operator would have refused fail-closed (`unresolved`), never sending more than 48.
- 87-spec-review-18-opus F3 (minor) — retained — BR-474 v1 states that on the link template only the `share` POST and the `share-delete` DELETE set keys, and a failed GET link (pre-create, read-back, cleanup leading or removal read) never does despite the implementation's `share` metrics alias; AC-15 covers a failed GET link at each of those reads.
- 87-decision-5-owner (2026-12-03) — applied — The share create body is the official client's public body `{"right":"public","can_download":true,"can_edit":false,"can_see_stats":null}` with `valid_until` omitted (drive tier unknown; the client omits it on the free tier), on the disposable child, qualified on `file_id` and `right: "public"` and removed in the same run; Context and D11 now describe the client accurately; `inherit` and dropping share are rejected by the owner; the residual risk (a public link to synthetic content until owner recovery) is accepted and recorded in D11 and BR-471 v3; the link URL is never logged, recorded or rendered, presence flags only.
- 87-spec-decision-6-fable F1 (major) — retained — BR-466 v3, D12 and AC-07: the anchor is created with fixed placeholder bytes `kdrive-mcp-acceptance-anchor-placeholder\n`, distinct from the canonical bytes, then timestamp-uploaded with the canonical bytes, the same different-content predicate as the child qualification and the restoration, with no added call; a placeholder anchor is non-canonical and needs owner recovery. The alternative (a same-content child upload, +8 probe) is rejected in D12.
- 87-spec-decision-6-fable F2 (major) — retained — Settled by 87-decision-5-owner (line above): Context and D11 corrected from the client source; the body is the client's public create body with `valid_until` omitted and its omission justified.
- 87-spec-decision-6-fable F3 (minor) — retained — BR-466 v3 and AC-07: after a dispatched create, share cleanup sends the one `share-delete` on the child's confined link route unless the leading GET proves absence or shows a present, different `file_id`; a timed-out or unrecognized leading GET or an object without `file_id` now gets the delete; child trash and purge proceed after an unresolved share cleanup. The path stays GET 1 + `share-delete` 6 within the reserved 7; D14 figures and reservations unchanged.
- 87-spec-decision-6-fable F4 (minor) — retained — BR-464 v3, BR-472 v2 and AC-05/AC-13: `shareAbsence` replaces `unrecognized` with the closed classes `http-4xx | http-5xx | object-data | other-2xx | other-status | none` (`other-status` added so 1xx/3xx stay closed), nine values in all.
- 87-spec-decision-6-fable F5 (minor) — retained — BR-464 v3 defines a definite 2xx for `share` and `timestamp` as a 2xx with a parseable `result: success` envelope (BR-474 v1's success test); any other 2xx is a failed create or upload, `not qualified`; AC-05 covers both.
- 87-spec-review-20-opus F1 (minor) — retained — `object-data` requires a JSON-object `data`, never an array; an array `data` is `other-2xx`.
- 87-spec-review-20-opus F2 (minor) — retained — BR-471 owner recovery is triggered by `shareCleanupAbsence: not-proven` or cleanup `unresolved` after a dispatched share create; the owner identifies the child by its run-unique qualification name in the prefix or its trash and deletes it permanently (link removal on a trashed item is unmeasured).
- 87-spec-decision-7-fable F1 (minor) — retained — BR-471 link recovery: the owner permanently deletes every disposable qualification child of the prefix, live or trashed (names are private, BR-462); a run ending without a published summary is also a trigger.
- 87-spec-decision-7-fable F2 (minor) — retained — `shareCleanupAbsence: not-proven` covers a dispatched create whether or not share cleanup ran; AC-13 covers the token-loss stop.
- 87-spec-decision-7-fable F3 (minor) — retained — only a valid, normalized `file_id` that differs blocks the cleanup delete or makes a read-back contradiction; an absent, null or invalid `file_id` sends the delete and reads back `not qualified`.
- 87-spec-decision-7-fable F4 (minor) — retained — the different-content claim is scoped to bootstrap and restoration after an applied probe write; otherwise the exact read-back decides.
- 87-spec-review-21-opus F1 (minor) — retained — AC-07 and the BR-466 v3 unresolved list use the valid, normalized `file_id` wording; an absent, null or invalid `file_id` gets the delete.
- 87-spec-review-21-opus F2 (minor) — retained — AC-05 separates a valid differing `file_id` (contradiction) from an absent, null or invalid one (`not qualified`).
- 87-spec-review-22-opus (minor, optional) — retained — the D11 mitigation sentence uses the valid, normalized `file_id` wording.
