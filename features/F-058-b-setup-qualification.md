---
id: F-058
title: Account-B setup and B-to-A share qualification in protected CI
ticket: "#87"
status: draft
version: 1
---

## Context

F-057 v3 (accepted on main `57b3736`, 2026-12-03) qualifies the A-only probes
in the protected `real-acceptance` workflow. Every B-dependent item is
`pending setup` with zero calls (BR-461 v2). The later full acceptance (F-014
AC-25/AC-26, received-share consumer scenarios) needs a second synthetic
account B that shares a folder to account A. This feature sets B up and
qualifies, with bounded probes, that B can share a test folder to A with write
right, that A sees it, that B can revoke it through the API, and that nothing
remains afterwards.

Users affected: the owner (one-time setup of B, recovery), maintainers reading
the sanitized evidence, and later F-057/F-058 versions that build heavy
fixtures on a qualified B-to-A share.

F-058 reuses the F-057 machinery unchanged unless a BR below versions it:
provider transport and headers (BR-473 v1), admission (BR-460 v1), secret
lifetime and sanitization (BR-462 v2), the workflow (BR-463), pacing and call
reservations (BR-467), evidence publication (BR-469 v2), the rehearsal
(BR-470 v2), intent/ACK journal and cleanup predicates (BR-466 v3) and the
marker/identity predicates (BR-465).

### Facts and their standing

Measured (in this repository's records):

- M1 — Drive init carries no user ID for account A; A's identity is bound
  `first-create-bound` from the marker's `created_by` and the read-back of the
  first confined create ([API observations](../docs/observations/kdrive-api.md),
  2026-12-03, runs 47084847613 and 47169323273).
- M2 — A token of the default application with `drive` scope only is the scope
  the token UI offers for kDrive; no other scope is needed by the product
  (same file, "kDrive token scope", 2026-11-17).
- M3 — `GET /3/drive/files/shared_with_me` (without drive ID) lists received
  shares; each item carries the owner's `drive_id` (a drive of role
  `external`) and is readable on that drive with the usual routes;
  `with=capabilities` gives `can_write`. The drive-scoped form returned an
  empty list. Init lists received drives with role `external` beside owned
  drives (role `admin`). Historical GET samples of 2026-10-31 on another
  account ([api-notes](../docs/api-notes.md), "Partages reçus", "Drives
  accessibles"); the product's `sharedWithMe` route uses that form.
- M4 — Create folder, trash and an item-to-trash purge were qualified on A's
  drive (runs above); an inaccessible drive answers 401 `not_authorized`.

Documented, not measured (official Infomaniak API reference, read
2026-12-03 by the orchestrator):

- D1 — `POST /2/drive/{d}/files/{f}/access/invitations` gives access by e-mail:
  body `{emails: [string] (max 100), right: manage|none|read|write,
  message?}`; HTTP 201 with `data[]` items `{id, result, access: {id, access:
  user|team|invitation, name, right, status:
  pending|accepted|rejected|cancelled}, message}` (for example
  `error_already_exist`).
- D2 — `POST /2/drive/{d}/files/{f}/access/users` takes `user_ids`, documented
  as "only user in the same Infomaniak group". A and B are separate accounts,
  so this route is presumed unusable for B to A and is not used.
- D3 — `GET /2/drive/{d}/files/{f}/access` lists the file's accesses.
  `DELETE /2/drive/{d}/files/{f}/access/users/{user_id}` answers 200
  `{data: boolean}`. No file-level invitation DELETE is documented;
  drive-level invitations have `GET/PUT/DELETE
  /2/drive/{d}/users/invitation/{invitation_id}`.
- D4 — No "accept invitation" endpoint is documented. `GET /2/profile` needs
  scope `user_info`, which M2 suggests the token UI does not offer.

Public client source (Infomaniak `android-kDrive`, commit `a43d7f7`, read
2026-12-03): the share dialog sends `emails`, `user_ids` and `team_ids` with
`right`; `user_ids` come only from the members of the sharer's own drive; the
access listing model has `id`, `right`, `status` (`active`, `pending`, …) and
`email`. This is source, not a measurement.

Assumed (unmeasured; every consequence fails closed and the first Real run
decides): an e-mail invitation from B to an existing kDrive user A may stay
`pending` until A accepts it; the user ID of an accepted access equals A's
bound actor (M1); A sees B's drive in its init as `external` with the same
drive ID B sees; the access routes accept the drive-scope token; revocation
removes A's visibility without delay.

## Scope

| Deliverable | Rules | Acceptance |
| --- | --- | --- |
| Three-secret boundary and B setup states | BR-015 v10, BR-461 v3, BR-463 v2 | AC-01, AC-02 |
| A inventory tolerating B's shared drive | BR-465 v3 | AC-03 |
| B boundary, identity and distinctness | BR-475 | AC-04 |
| Sequencing and preconditions | BR-476 | AC-05 |
| Invitation and A-side visibility | BR-464 v4, BR-477 | AC-06 |
| Revocation and cleanup proof | BR-478 | AC-07 |
| Call reservations and time caps | BR-467 v3, BR-463 v2 | AC-08 |
| Schema v4 and B failure status classes | BR-472 v3, BR-474 v2 | AC-09 |
| Whole-procedure rehearsal including B | BR-470 v2 (unchanged) | AC-10 |
| Owner setup docs, records and result status | BR-471 v4 | AC-11 |

Implementation adds B probe code beside the F-057 probe (outside the shipped
package), its Double scenarios, the workflow secret mapping and the operator
documentation in `docs/real-acceptance.md`. The implementation PR prepares
pending BR records, the README index, a provisional capability entry and an
Unreleased line; none is promoted before acceptance.

### Out of scope

Deferred to a later version, from this feature's measured results:

- Heavy fixtures: a received root with 257 or more children, persistent
  received-share fixtures and their manifest.
- Writes by A inside the received share (upload, rename, move, trash).
- F-014 AC-25 revoke/recreate and AC-26 version-overwrite full acceptance,
  the MCP client matrix and any product behaviour change.
- Automated acceptance of an invitation by A, if the provider leaves it
  `pending` (see Decisions D-58-4).
- Teams, public links on B's drive, `manage` right, the `access/users` route,
  `user_info` scope, and any B access to A's drive.

Also excluded: schedule, release gating, `release.yml`, OAuth login of A or B,
rate-ceiling discovery, and broad trash or drive clean-up.

## Business rules

### Versioned rules

- **BR-015 v10** (from v9) — All v9 clauses remain, except the admitted
  provider-secret references: exactly `ACCEPTANCE_A_TOKEN`,
  `ACCEPTANCE_B_TOKEN` and `ACCEPTANCE_A_EMAIL`, each admitted only in
  BR-463's protected runtime provisioning, run and finalizer steps of the
  `real-acceptance` job. Any of the three in another job, workflow or event
  (including `pull_request`), and any other B or identity secret reference,
  is rejected. Verified by: AC-01; `TestBR015_v10_acceptance_secret_policy`.
- **BR-461 v3** (from v2) — The protected provider secrets are
  `ACCEPTANCE_A_TOKEN` (synthetic account A), `ACCEPTANCE_B_TOKEN` (synthetic
  account B), both `drive` scope only, and `ACCEPTANCE_A_EMAIL` (A's sign-in
  e-mail, used only as BR-477's invitation addressee and private comparison
  value). No other identity, drive, selector, prefix or state secret, input
  or variable is accepted. The B setup state `bSetup` is `absent` (neither B
  secret), `partial` (exactly one), `invalid` (both present, e-mail not
  3–254 characters with exactly one `@` and no whitespace or control
  character) or `present`. Only `present` loads the B token and the e-mail;
  any other state makes zero B calls and zero A-side B calls, and B reports
  `pending setup`. `partial` and `invalid` also make runtime unsuccessful.
  The A-token rules of v2 (missing token refusal, `tokenLost` on the first
  unexpected 401 of a repository-observed route, candidate-route 401 as
  `not qualified`, deliberate-denial exemption) apply to each token
  separately on its own calls; a `tokenLost` on either token stops all further
  non-cleanup calls, emits the v2 diagnostic unchanged and records
  `tokenLostAccount` `A` or `B`. Verified by: AC-02;
  `TestBR461_v3_three_secret_admission_and_b_setup`.
- **BR-463 v2** (from v1) — All v1 clauses remain, except the
  `real-acceptance` job timeout is 52 minutes (BR-467 v3). Verified by:
  AC-01, AC-08; `TestBR463_v2_closed_qualification_workflow`.
- **BR-464 v4** (from v3) — All v3 clauses remain; the closed mutation table
  is extended only by BR-477's and BR-478's B table, whose rows target B's
  drive and B's single disposable folder only. Verified by: AC-06;
  `TestBR464_v4_closed_mutation_tables`.
- **BR-465 v3** (from v2) — All v2 clauses remain, except A's inventory
  predicate: A's complete init snapshot contains exactly one drive whose role
  is not `external` (A's drive, on which every A write and marker lookup
  happens) plus zero or more drives of role `external`. With `bSetup` not
  `present`, zero `external` drives are admitted. With `bSetup` `present`,
  each `external` drive's ID must equal B's sole drive ID from BR-475's B
  init in this run, and at most one such drive is admitted. Any other
  `external` drive, a missing or non-string role, or two non-`external`
  drives refuses before any write. Verified by: AC-03;
  `TestBR465_v3_inventory_with_b_external_drive`.
- **BR-467 v3** (from v2) — All v2 clauses remain (including at most 50
  requests per rolling 60 seconds across all tokens combined, 1,200 ms
  spacing, 5,000 ms timeout, 6,200 ms per reserved attempt), with this
  allocation table:

  | Allocation | Attempt cap | Time cap |
  | --- | --- | --- |
  | A identity/enumeration, anchor and A-only probes (v2) | 128 | 900,000 ms incl. 60,000 ms quiet start |
  | A probe cleanup and final verification (v2) | 48 | 600,000 ms |
  | B probes, including A-side B reads and reconciliation | 48 | 300,000 ms |
  | B cleanup and final verification | 16 | 100,000 ms |
  | Whole operator | 240 | 1,900,000 ms |

  The B rows are reserved only when `bSetup` is `present` and never increase
  the A rows; unused B reserve never increases any probe cap. The B probe
  worst case is: B init 1; B marker discovery 18 (root up to 8 pages,
  `Private` item 1, `Private` up to 8 pages, marker item 1); marker children
  check 1; A `shared_with_me` pre-check up to 4 pages; folder create 1,
  reconciliation page 1, read-back 1; invitation 1; access read-back 1; A
  `shared_with_me` up to 4 pages; A item read 1; revocation 1; access
  read-back 1; A `shared_with_me` up to 4 pages; A item denial read 1; A init
  1 — 44 attempts. The B cleanup worst case is: access read 1, user-access
  DELETE 1, invitation DELETE 1, access read 1, trash 1, trash read 1, purge
  1, trash read 1, A `shared_with_me` up to 4 pages — 12 attempts. Time caps
  are `attempts × 6,200 ms` rounded up. Verified by: AC-08;
  `TestBR467_v3_direct_call_pacing_and_budget_bounds`.
- **BR-471 v4** (from v3) — All v3 clauses remain, plus: the docs give the
  owner's one-time B setup (section "Owner setup") and nothing else manual;
  runtime success additionally requires `bSetup` `absent` with B `pending
  setup`, or `bSetup` `present` with B `qualified`; any other B result makes
  runtime unsuccessful and valid partial evidence stays publishable. B
  `qualified` never claims full acceptance or closes #87. The docs give the
  owner recovery for B: when B cleanup is `unresolved`, `revocation` is
  `not-proven` or no summary is published after `bSetup` `present`, the
  owner, signed in as B, removes every access of A and every pending
  invitation on the disposable folders directly under B's marker and
  permanently deletes those folders, live or trashed, keeping the marker;
  signed in as A, the owner leaves any remaining share received from B.
  Verified by: AC-11; `TestBR471_v4_records_and_result_status`.
- **BR-472 v3** (from v2) — Summary schema version 4 keeps every version-3
  field and adds: `results.B` widened to `pending setup | qualified |
  not qualified | failed | not run`; mandatory `bSetup` (BR-461 v3 enum);
  mandatory `tokenLostAccount` `none | A | B`; mandatory `bQualification`
  object with exactly these keys and closed enums:
  `boundary` `not-run | qualified | refused`;
  `identityBinding` (the A enum of v2);
  `distinctAccounts` `not-run | yes | no`;
  `invitation` `not-run | accepted | pending | rejected | cancelled |
  already-exists | refused | uncertain | contradiction`;
  `actorMatch` `not-run | yes | no`;
  `aVisibility` `not-run | visible-write | visible-no-write | absent |
  contradiction`;
  `revocation` `not-run | proven | not-proven`;
  `cleanup` `not-run | clean | unresolved`.
  `fieldPresence` gains `accessId`, `accessKind`, `accessRight`,
  `accessStatus` (D1 fields on the invitation response or access listing),
  `sharedDriveId` (`shared_with_me` `data[].drive_id`) and `capCanWrite`
  (`capabilities.can_write`), with v2 presence semantics. Runtime,
  checkpoints and publisher accept only version 4. No e-mail, user ID,
  invitation ID, drive ID, name or provider message crosses the boundary;
  canaries include the e-mail value. Verified by: AC-09;
  `TestBR472_v3_b_schema_and_canaries`.
- **BR-474 v2** (from v1) — All v1 clauses remain; the allowed
  `mutationFailureStatus` keys add exactly BR-477's and BR-478's B aliases
  `b-directory`, `b-invitation`, `b-access-delete`, `b-invitation-delete`,
  `b-trash`, `b-trash-purge`. A 2xx invitation response whose `data[].result`
  is not success is a failed attempt classed `other`. Verified by: AC-09;
  `TestBR474_v2_b_mutation_failure_status_class`.

BR-460 v1, BR-462 v2, BR-466 v3, BR-468 v1, BR-469 v2, BR-470 v2 and BR-473 v1
keep their text: their clauses are account-neutral and already cover the B
token, the e-mail (an account identifier under BR-462) and B's journal.

### New rules

- **BR-475** — B's boundary and identity use BR-465 v2's predicates on B's
  token unchanged: B's init snapshot holds exactly one drive (no `external`
  drive); one live directory `kdrive-mcp-acceptance-marker` exists among the
  direct children of B's root or of B's `Private` folder; B's actor is the
  marker's `created_by`, bound by the read-back of B's first confined create
  (BR-477's folder). B's drive ID must differ from A's drive ID before any B
  write, and B's bound actor must differ from A's bound actor before the
  invitation; equality reports `distinctAccounts: no`, B `failed`, and
  disposes only the proven B folder. Any BR-465 refusal on B reports
  `boundary: refused` and B `not run` with zero B writes. Verified by: AC-04;
  `TestBR475_b_boundary_identity_and_distinctness`.
- **BR-476** — With `bSetup` `present`, B's init runs after BR-460 admission
  and before A's first write; all other B work runs after A's probe phase and
  A's cleanup end. B writes start only if A's `identityBinding` is
  `init-match` or `first-create-bound`, no 429, contradiction or `tokenLost`
  occurred, B's boundary is qualified, B's marker has zero live direct
  children (one complete page with `has_more` false and no entry), and A's
  complete `shared_with_me` listing (at most 4 pages, BR-465 v2 page
  predicate) contains no item whose `drive_id` equals B's drive ID. Otherwise
  B reports `not run` (`boundary: refused` for a marker child or a
  pre-existing share) with zero B writes. Verified by: AC-05;
  `TestBR476_b_sequencing_and_preconditions`.
- **BR-477** — B creates one run-unique folder directly under its verified
  marker (`b-directory`: `POST /3/drive/{dB}/files/{marker}/directory`,
  observed route) and sends exactly one invitation (`b-invitation`:
  `POST /2/drive/{dB}/files/{folder}/access/invitations`, candidate, body
  exactly `{"emails": [<ACCEPTANCE_A_EMAIL>], "right": "write"}`). It then
  reads `GET /2/drive/{dB}/files/{folder}/access` (candidate) once. The
  invitation is `accepted` only when the listing holds exactly one access to
  the folder other than B's own, of kind `user`, right `write`, status
  `accepted` or `active`, whose e-mail equals the secret privately; then
  `actorMatch` is `yes` only if its user ID equals A's bound actor, else `no`
  and B `failed`. A status `pending`, `rejected` or `cancelled`, a 2xx item
  `result` other than success (`already-exists` for `error_already_exist`),
  or a 4xx response (`refused`) makes B `not qualified`; a missing, duplicate
  or contradictory access is `contradiction` and B `failed`; a send without
  definite outcome is `uncertain`, settled only by that one listing read,
  never resent. After `accepted` with `actorMatch: yes`, A reads its
  `shared_with_me` (at most 4 pages) and `GET /3/drive/{dB}/files/{folder}`
  with `with=capabilities`: `visible-write` requires exactly one listed item
  with B's drive ID and the folder ID, type `dir`, and `can_write` true on
  the item read; `can_write` not true is `visible-no-write` (B `not
  qualified`); no listed item is `absent` (B `not qualified`); several items
  or a mismatching item is `contradiction` (B `failed`). Verified by: AC-06;
  `TestBR477_b_invitation_and_a_visibility`.
- **BR-478** — After `visible-write`, B revokes with `b-access-delete`
  (`DELETE /2/drive/{dB}/files/{folder}/access/users/{userA}`, candidate,
  `{userA}` the matched access ID). `revocation: proven` requires all of: the
  next access listing has no access other than B's own; A's complete
  `shared_with_me` has no item with B's drive ID; A's read of the folder
  answers 401, 403 or 404 (deliberate denial, BR-461 v2 exemption); A's
  init shows no `external` drive. Any other outcome is `not-proven` and B
  `failed`. Cleanup always runs for any B intent that reached dispatch,
  within the B cleanup reserve and in order: listing read; `b-access-delete`
  for a remaining A access; `b-invitation-delete`
  (`DELETE /2/drive/{dB}/users/invitation/{id}`, candidate) for a remaining
  invitation whose ID came from the invitation response; listing read; then
  `b-trash` and `b-trash-purge` of the proven folder with BR-466 v3's
  exact-item trash and purge read-back predicates on B's drive. `cleanup:
  clean` requires the folder purged and no A access or invitation left;
  otherwise `unresolved`, B `failed`, BR-471 v4 owner recovery. The
  finalizer applies the same steps from B's journal; no B write is replayed.
  Verified by: AC-07; `TestBR478_b_revocation_and_cleanup_proof`.

## Acceptance criteria

All tests run against the F-057 provider, GitHub-policy and evidence Doubles
in normal PR CI; no test calls the real provider.

- **AC-01** (BR-015 v10, BR-463 v2) — Given parsed workflows with each of
  the three secrets placed in the protected runtime steps, in another job,
  in a `pull_request` workflow, through `toJSON(secrets)` or `secrets:
  inherit`, and an extra `ACCEPTANCE_B_EMAIL` reference, When workflow policy
  runs, Then only the protected-step placements pass and the job timeout is
  52 minutes. Verified by: `TestBR015_v10_acceptance_secret_policy`,
  `TestBR463_v2_closed_qualification_workflow`.
- **AC-02** (BR-461 v3) — Given `bSetup` `absent`, `partial`, `invalid` and
  `present` and a 401 on a B observed route, When qualification runs, Then
  non-present states make zero B and A-side B calls with B `pending setup`
  (runtime unsuccessful for `partial`/`invalid`), `present` loads both B
  values read-only after admission, and the B 401 stops further non-cleanup
  calls with `tokenLostAccount: B`. Verified by:
  `TestBR461_v3_three_secret_admission_and_b_setup`.
- **AC-03** (BR-465 v3) — Given A init snapshots with no `external` drive, one
  `external` drive equal or unequal to B's drive, two `external` drives, two
  non-`external` drives and a missing role, under `bSetup` `present` and
  `absent`, When A discovery runs, Then only the admitted shapes reach A's
  first write and every other shape refuses before it. Verified by:
  `TestBR465_v3_inventory_with_b_external_drive`.
- **AC-04** (BR-475) — Given B snapshots with zero or two drives, zero or two
  markers, equal and different drive IDs and actors, When B discovery and
  binding run, Then refusals make zero B writes, an equal drive ID refuses
  before the folder create, and an equal actor disposes only the proven
  folder with `distinctAccounts: no`. Verified by:
  `TestBR475_b_boundary_identity_and_distinctness`.
- **AC-05** (BR-476) — Given A identity `unresolved`, an A-phase 429, a live
  child under B's marker and a pre-existing share from B's drive in A's
  listing, When the run reaches the B phase, Then B is `not run` with zero B
  writes; with none of them, the call order is B init, A phase, A cleanup,
  B phase. Verified by: `TestBR476_b_sequencing_and_preconditions`.
- **AC-06** (BR-477, BR-464 v4) — Given invitation outcomes `accepted` with
  matching and mismatching user ID, `pending`, `rejected`, `cancelled`,
  `error_already_exist`, 403, 422, timeout with access present and absent,
  and A-side listings with zero, one and two matching items and `can_write`
  true, false and absent, When the B phase runs, Then each outcome maps to the
  BR-477 enum and B result, the invitation body is exactly the fixed body, and
  no route outside the extended table is dispatched. Verified by:
  `TestBR477_b_invitation_and_a_visibility`,
  `TestBR464_v4_closed_mutation_tables`.
- **AC-07** (BR-478) — Given a revocation that succeeds, one whose listing
  still holds A, one where A still lists the share or reads the folder with
  200, a pending invitation left by `not qualified`, a failed purge and an
  operator loss after the invitation, When revocation, cleanup and the
  finalizer run, Then `revocation` and `cleanup` take their BR-478 values, the
  cleanup order holds, and no B write is sent twice. Verified by:
  `TestBR478_b_revocation_and_cleanup_proof`.
- **AC-08** (BR-467 v3, BR-463 v2) — Given virtual time and worst-case B
  scripts, When the operator reserves, Then the B rows are reserved only for
  `bSetup` `present`, the 49th B probe attempt and the 17th B cleanup attempt
  refuse before dispatch, the computed worst cases are 44 and 12, A caps are unchanged, the rolling cap counts both
  tokens, and the whole run fits 1,900,000 ms. Verified by:
  `TestBR467_v3_direct_call_pacing_and_budget_bounds`.
- **AC-09** (BR-472 v3, BR-474 v2) — Given summaries with every new enum value,
  unknown values, missing keys, a version-3 summary, B mutation failures and
  planted canaries (e-mail, user ID, invitation ID, drive ID, folder name),
  When runtime, checkpoint and publisher validate, Then only valid version-4
  summaries pass, failure classes map per BR-474 v2, and no canary appears in
  any artifact, log or rendering. Verified by:
  `TestBR472_v3_b_schema_and_canaries`,
  `TestBR474_v2_b_mutation_failure_status_class`.
- **AC-10** (BR-470 v2) — Given the normal PR checkout with synthetic A and B
  credentials and e-mail, When the whole-procedure rehearsal runs, Then it
  covers B `qualified`, `not qualified` (pending invitation), `failed`
  (unresolved cleanup), `not run` and `pending setup` end to end through the
  real launcher, admission, sanitizer and publisher. Verified by:
  `TestBR470_v2_whole_qualification_procedure_rehearsal`.
- **AC-11** (BR-471 v4) — Given the docs and results for each B result value,
  When records and status checks run, Then the owner setup and B recovery
  sections exist, runtime success follows BR-471 v4, and no success claims
  full acceptance. Verified by: `TestBR471_v4_records_and_result_status`.
- **AC-12** (all) — Given main after merge and the owner setup done, When one
  real dispatch of `real-acceptance.yml` runs, Then a version-4 summary is
  published to #87 with `bSetup: present`, every B field set, and B cleanup
  `clean` or the BR-471 v4 recovery documented in the ticket. Verified by:
  the sanitized summary comment on #87 (real-environment acceptance).

## Owner setup

One-time steps, in this order. Nothing else is manual; no e-mail, name or ID
goes into any public record.

1. Create a dedicated synthetic Infomaniak account B with its own kDrive,
   holding no real data, distinct from A and from the owner's own accounts.
2. Signed in as B in the kDrive web UI, create one folder named exactly
   `kdrive-mcp-acceptance-marker` at the top level of the personal files
   space. Put nothing in it. Share nothing with A by hand.
3. Signed in as B, create an API token in "Tokens API → Créer un token" with
   application "Application par défaut" and scope `drive` only (no other
   scope); note its expiry in the private setup record.
4. In the repository's existing `real-acceptance` environment (main-only
   policy), add secret `ACCEPTANCE_B_TOKEN` with that token and secret
   `ACCEPTANCE_A_EMAIL` with account A's sign-in e-mail. Never as repository
   or organisation secrets.
5. Check that account A has no received share from anyone.

## Decisions

- **D-58-1 — Separate spec** (`87-decision-6-owner`, 2026-12-03): F-058, not
  F-057 v4; it reuses the F-057 machinery and versions only the BRs it
  changes. Rejected: F-057 v4 (an already 1,700-line accepted spec).
- **D-58-2 — B qualification first** (`87-decision-6-owner`): bounded probes
  only; heavy fixtures, A writes in the received share and AC-25/AC-26 are
  deferred. Rejected: one large fixture version (unmeasured share path).
- **D-58-3 — B owns its drive and shares to A with write right**
  (`87-decision-6-owner`); token in `ACCEPTANCE_B_TOKEN` in `real-acceptance`.
- **D-58-4 — Address A by e-mail invitation.** D2 restricts `user_ids` to
  the same Infomaniak group; A's user ID is absent from init (M1) and
  `/2/profile` needs `user_info` (D4). The invitation route (D1) is the only
  documented B-to-A path, so A's e-mail becomes `ACCEPTANCE_A_EMAIL`. A
  `pending` invitation is measured as `not qualified` and the run fails
  closed; automating acceptance is out of scope until measured. Confirmed by
  the owner (`87-decision-7-owner`, 2026-12-03), who chose this option over
  same-group accounts and deferring B. Rejected: `access/users` (D2); the multi-access
  `POST …/access` (undocumented response predicate); a `user_info` token
  (unavailable per M2).
- **D-58-5 — Per-run disposable folder** under B's marker, revoked, trashed
  and purged each run. Rejected: a persistent owner-shared folder (revocation
  by API would destroy it every run).
- **D-58-6 — B runs after A's phase and cleanup**, with only B's init before
  A's writes (needed by BR-465 v3). Rejected: interleaving (shares the A
  journal and complicates recovery).
- **D-58-7 — Tolerate B's drive in A's inventory** rather than requiring
  zero `external` drives: a pending or leftover share must not block A's
  phase-1 probes. Rejected: unchanged sole-drive rule (a B leftover would stop
  all A qualification).
- **D-58-8 — Cross-check A's actor**: the accepted access's user ID must equal
  A's `first-create-bound` actor, turning assumption A-ID-equality into a
  measured fact or a fail-closed `failed`.
- **D-58-9 — Caps**: 48/16 B attempts from the worst case of BR-467 v3; job
  timeout 52 minutes = 10 preparation + 32 operator + 5 finalization + 5
  margin. Rejected: sharing the A reserve.
- **D-58-10 — Contingency, not an open question**: if the first Real run
  measures `pending`, `refused` or `actorMatch: no`, a later F-058 version
  chooses the fallback (owner one-time acceptance of a persistent share,
  same-group accounts with `access/users`, or another measured path) from
  that evidence.

## Open questions

None. Q1 (A's e-mail as a protected secret) was resolved by
`87-decision-7-owner` on 2026-12-03: option (a), the e-mail invitation
(D-58-4).

## Stress-test
