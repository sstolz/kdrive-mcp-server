---
id: F-058
title: Account-B setup and B-to-A share qualification in protected CI
ticket: "#87"
status: frozen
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
  pending|accepted|rejected|cancelled}, message}`; `result` is documented as
  the enum `success|error|asynchronous`, and `message` carries the error
  code (for example `error_already_exist`).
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
removes A's visibility without delay; the `id` of a `user` entry in a file's
access listing is a user ID (D1 also shows a separate `access.id`); the
owner B appears in its own folder's access listing as a `user` entry.

## Scope

| Deliverable | Rules | Acceptance |
| --- | --- | --- |
| Three-secret boundary and B setup states | BR-015 v10, BR-461 v3, BR-463 v2 | AC-01, AC-02 |
| A inventory tolerating B's shared drive | BR-465 v3 | AC-03 |
| B boundary, identity and distinctness | BR-475 | AC-04 |
| Sequencing and preconditions | BR-476 | AC-05 |
| Invitation and A-side visibility | BR-464 v4, BR-477 | AC-06 |
| Revocation and cleanup proof | BR-478 | AC-07 |
| Call reservations and time caps | BR-467 v3, BR-463 v2 | AC-01, AC-08 |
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
  character) or `present`. The launcher checks presence and the e-mail
  predicate privately and emits only the `bSetup` enum; only `present` makes
  the B token and the e-mail available to B work; any other state makes
  zero B calls and zero A-side B calls, and B reports `pending setup`. `partial` and `invalid` also make runtime unsuccessful.
  The A-token rules of v2 (missing token refusal, `tokenLost` on the first
  unexpected 401 of a repository-observed route, candidate-route 401 as
  `not qualified`, deliberate-denial exemption) apply to each token
  separately on its own calls. Every A-side read that targets B's drive
  (BR-477's item read and BR-478's denial read) is exempt from A
  `tokenLost`: before revocation its 401, 403 or 404 gives `aVisibility:
  absent` (B `not qualified`); after revocation its 401, 403 or 404 is the
  expected denial. A `tokenLost` stays for A's init and A's
  `shared_with_me`. A `tokenLost` on A stops every further non-cleanup call
  of both accounts. After B's first write it makes B `failed`; B's cleanup
  still runs with B's token only and sends no A call (BR-478 step 7 is not
  sent), and cleanup is `unresolved`. A B fault bars only later B probe
  calls and A-side B reads; BR-478 cleanup still runs for any B intent that
  reached dispatch; A's phase-1 calls, A's cleanup and their results
  continue unchanged. The exception is a B `tokenLost`: after it no B call
  is sent (BR-478 cleanup and the finalizer included), and `cleanup` is
  `unresolved` if a B write intent reached dispatch, otherwise `not-run`.
  A B fault is a B `tokenLost` (B `failed`), a B init that times
  out, errors, answers a non-2xx other than 401 or 429, or returns a
  snapshot BR-475 does not qualify (`boundary: refused`, B `not qualified`),
  or a BR-475 or BR-476 B-side refusal (B `not qualified`, except
  BR-475's distinctness failure, B `failed`). A 429 on any
  call, B init included, stays a BR-467 v2 429 for the whole run. Each
  `tokenLost` emits the v2 diagnostic unchanged; `tokenLostAccount` records
  `A`, `B` or `both`. Verified by: AC-02;
  `TestBR461_v3_three_secret_admission_and_b_setup`.
- **BR-463 v2** (from v1) — All v1 clauses remain, except the
  `real-acceptance` job timeout is 53 minutes, its qualification run step
  (`make real-acceptance MODE=qualification`) has `timeout-minutes` 33 and
  its finalizer step (`make real-acceptance-finalize`) keeps
  `timeout-minutes` 5 (BR-467 v3). Verified by:
  AC-01, AC-08; `TestBR463_v2_closed_qualification_workflow`.
- **BR-464 v4** (from v3) — All v3 clauses remain; the closed mutation table
  is extended only by BR-477's and BR-478's B table, whose rows target B's
  drive and B's single disposable folder only. Verified by: AC-06;
  `TestBR464_v4_closed_mutation_tables`.
- **BR-465 v3** (from v2) — All v2 clauses remain, except A's inventory
  predicate: A's complete init snapshot contains exactly one drive whose role
  is not `external` (A's drive, on which every A write and marker lookup
  happens) plus zero or more drives of role `external`, which A never reads,
  probes or writes in phase 1. With `bSetup` not `present`, zero `external`
  drives are admitted (the v2 sole-drive rule). With `bSetup` `present` and
  B's drive ID known from a qualified B init of this run (BR-475), at most
  one `external` drive is admitted and its ID must equal B's drive ID. With
  `bSetup` `present` and B's drive ID unknown (a B init fault, BR-461 v3), A
  applies the v2 sole-drive rule to its non-`external` drive and tolerates
  every received `external` drive without reading it: a B fault never
  refuses A. Any other `external` drive, a missing or non-string role, or
  zero or two non-`external` drives refuses before any write. Verified by: AC-03;
  `TestBR465_v3_inventory_with_b_external_drive`.
- **BR-467 v3** (from v2) — All v2 clauses remain (including at most 50
  requests per rolling 60 seconds across all tokens combined, 1,200 ms
  spacing, 5,000 ms timeout, 6,200 ms per reserved attempt), except two:
  the v2 phase-1 allocation table is replaced by the table below, and the
  v2 time sentence is replaced by: preparation is at most 10 minutes, the
  operator step `timeout-minutes` 33 (1,960,000 ms rounded up), the
  runtime finalization step `timeout-minutes` 5, plus 5 minutes of job
  overhead margin: runtime job 53 minutes; isolated evidence job 5
  minutes. Allocation table:

  | Allocation | Attempt cap | Time cap |
  | --- | --- | --- |
  | A identity/enumeration, anchor and A-only probes (v2) | 128 | 900,000 ms incl. 60,000 ms quiet start |
  | A probe cleanup and final verification (v2) | 48 | 600,000 ms |
  | B probes, including A-side B reads and reconciliation | 48 | 300,000 ms |
  | B cleanup and final verification | 16 | 160,000 ms incl. 60,000 ms quiet period |
  | Whole operator | 240 | 1,960,000 ms |

  The B rows are reserved only when `bSetup` is `present` and never increase
  the A rows; unused B reserve never increases any probe cap. The operator
  and the finalizer share the B cleanup row's 16 attempts (BR-478). Every B route
  and A-side B read is a JSON API call with a hop maximum of 1: a redirect is
  never followed and the attempt fails (`not qualified` on a candidate
  route; on `b-invitation` it is `uncertain`, BR-477). The B probe worst case is: B init 1; B marker discovery 18 (root
  up to 8 pages, `Private` item 1, `Private` up to 8 pages, marker item 1);
  marker children check 1; A `shared_with_me` pre-check 4 (pages); folder
  create 1, reconciliation page 1, read-back 1; invitation 1; access listing
  1; A `shared_with_me` 4; A item read 1; revocation 1; access listing 1; A
  `shared_with_me` 4; A item denial read 1; A init 1 — 42 attempts. The B
  cleanup worst case is BR-478's steps: access listing 1; `b-access-delete`
  1; `b-invitation-delete` 1; access listing 1; `b-trash` 1 and exact trash
  read 1; trash positive control 2 (filtered `trash-read`, then the
  unfiltered read once, as 4xx fallback or as control, never both); exact
  trash read 1, `b-trash-purge` 1 and exact trash read 1; A
  `shared_with_me` 4 — 15 attempts. The B probe time cap is 48 × 6,200 ms
  rounded up; B init's attempt, although sent before A's first write, is
  charged to the B probe row as consumed attempt and time (6,200 ms), not
  as a separate wall-clock window; the B cleanup time cap is the v2 60,000
  ms quiet period after a 429 plus 16 × 6,200 ms, rounded up; the whole
  operator is the sum of the four rows. Verified by: AC-01, AC-08;
  `TestBR467_v3_direct_call_pacing_and_budget_bounds`.
- **BR-471 v4** (from v3) — All v3 clauses remain, plus: the docs give the
  owner's one-time B setup (section "Owner setup") and nothing else manual;
  runtime success additionally requires `bSetup` `absent` with B `pending
  setup`, or `bSetup` `present` with B `qualified`; any other B result makes
  runtime unsuccessful and valid partial evidence stays publishable. B
  `qualified` never claims full acceptance or closes #87. The docs give the
  owner recovery for B: when B cleanup is `unresolved`, `revocation` is
  `not-proven`, (`invitation` is `accepted`, `contradiction` or `uncertain`, and `revocation` is not `proven`), B is `failed` with `tokenLostAccount` `B` or `both`,
  `bQualification.preconditions` is `marker-check-failed` or
  `share-check-failed` (a BR-476 refusal for a live marker child or a
  pre-existing share), or no summary is published after `bSetup` `present`,
  the owner, signed in as B, removes every access of A and every pending
  invitation on the disposable folders directly under B's marker and
  permanently deletes those folders, live or trashed, keeping the marker;
  in every case the owner then checks B's kDrive sharing and user
  management for an external user or pending invitation of A and removes
  it; signed in as A, the owner checks A's shared-with-me view and leaves
  any remaining share received from B. Recovery is complete when the next
  run passes BR-476's preconditions; the ticket records only "recovery
  done" and the date. Verified by: AC-11;
  `TestBR471_v4_records_and_result_status`.
- **BR-472 v3** (from v2) — Summary schema version 4 keeps every version-3
  field and adds: `results.B` widened to `pending setup | qualified |
  not qualified | failed | not run`; mandatory `bSetup` (BR-461 v3 enum);
  mandatory `tokenLostAccount` `none | A | B | both`; mandatory `bQualification`
  object with exactly these keys and closed enums:
  `boundary` `not-run | qualified | refused`;
  `identityBinding` (the A enum of v2);
  `distinctAccounts` `not-run | yes | no`;
  `invitation` `not-run | accepted | pending | rejected | cancelled |
  already-exists | refused | uncertain | contradiction`;
  `actorMatch` `not-run | yes | no`;
  `aVisibility` `not-run | visible-write | visible-no-write | absent |
  unverified | contradiction`;
  `revocation` `not-run | proven | not-proven`;
  `cleanup` `not-run | clean | unresolved`;
  `preconditions` `not-run | met | marker-check-failed | share-check-failed`
  (BR-476);
  `invitationResult` `not-run | success | already-exists | asynchronous | other | missing`
  (BR-477);
  `accessListing` `not-run | qualified | transport | http-4xx | http-5xx |
  shape | paging | entry-field | own-access-missing | own-access-multiple`
  (BR-477);
  `listingForm` `not-run | array | keyed | other` (BR-477).
  `fieldPresence` gains `accessId`, `accessKind`, `accessRight`,
  `accessStatus` (D1 fields on the invitation response or access listing),
  `sharedDriveId` (`shared_with_me` `data[].drive_id`) and `capCanWrite`
  (`capabilities.can_write`), with v2 presence semantics. Runtime,
  checkpoints and publisher accept only version 4. No e-mail, user ID,
  invitation ID, drive ID, folder ID, access entry `name`, folder name,
  provider `message` or provider `result` text crosses the boundary (the
  enums above carry only classes); canaries include the e-mail value and
  its trimmed lowercase form. `results.B` is `qualified` only when all of
  these hold: `boundary` `qualified`, `distinctAccounts` `yes`,
  `preconditions` `met`, `invitation` `accepted`, `actorMatch` `yes`,
  `aVisibility` `visible-write`, `revocation` `proven`, `cleanup` `clean`,
  `tokenLostAccount` `none`, and no 429 in the run (every metric's
  `rateLimited` count is 0). Runtime, checkpoints and publisher reject any
  summary that claims `qualified` with any other combination. The
  implementation extends the closed metric route alias list with fixed
  aliases for each B route (B's init, B's marker, item and trash reads, the
  access listing and the six B write aliases of BR-474 v2) and for A's
  `shared_with_me`, and names each of them in the code; no other alias is
  accepted. Verified
  by: AC-09;
  `TestBR472_v3_b_schema_and_canaries`.
- **BR-474 v2** (from v1) — All v1 clauses remain; the allowed
  `mutationFailureStatus` keys add exactly BR-477's and BR-478's B aliases
  `b-directory`, `b-invitation`, `b-access-delete`, `b-invitation-delete`,
  `b-trash`, `b-trash-purge`. A 2xx invitation response whose `data[].result`
  is not exactly `success` is a failed attempt classed `other`. The v1
  bodyless-DELETE exception extends to `b-trash`, `b-trash-purge`,
  `b-access-delete` and `b-invitation-delete`: a 2xx with an empty body
  (204 included) on them is not a failed attempt, and the deletion's effect
  is decided solely by BR-478's following reads. Verified by: AC-09;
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
  disposes only the proven B folder. A B init fault (BR-461 v3) or any
  BR-465 refusal on B reports `boundary: refused` and B `not qualified` with
  zero B writes; A's calls and results are unaffected. A B init 429 is
  not a B init fault: it is a run-wide BR-467 v2 429, `boundary` stays
  `not-run` and B is `not run` (BR-476). Verified by: AC-04;
  `TestBR475_b_boundary_identity_and_distinctness`.
- **BR-476** — With `bSetup` `present`, B's init runs after BR-460 admission
  and before A's first write; all other B work runs after A's probe phase and
  A's cleanup end. B writes start only if A's `identityBinding` is
  `init-match` or `first-create-bound`, no 429, contradiction or `tokenLost`
  occurred, B's boundary is qualified, B's marker has zero live direct
  children (one complete page with `has_more` false and no entry), and A's
  complete `shared_with_me` listing (at most 4 pages, BR-465 v2 page
  predicate) contains no item whose `drive_id` equals B's drive ID.
  Otherwise B makes zero writes and reports: `not run` for an A-side cause
  (A identity not bound, a 429, an A-phase contradiction or an A
  `tokenLost`); `not qualified` with `boundary: refused` for a B-side cause
  (B boundary refused, a live marker child or a pre-existing share from B's
  drive, or a check that does not prove their absence); `failed` for a B
  `tokenLost`. The marker check runs before the
  share check. `bQualification.preconditions` is `not-run` when `bSetup` is
  not `present`, an A-side cause, B's boundary refusal or a BR-475 distinctness failure prevents the checks, or a 429 or a `tokenLost` of either account occurs before both
  checks complete; otherwise it is `marker-check-failed` when the marker
  children check does not prove zero live children (a child, or any other
  answer or shape), `share-check-failed` when the marker check passed and
  A's listing does not prove the absence of B's drive (an item with B's
  drive ID, or any other answer or shape), and `met` when both pass.
  Verified by: AC-05;
  `TestBR476_b_sequencing_and_preconditions`.
- **BR-477** — B creates one run-unique folder directly under its verified
  marker (`b-directory`: `POST /3/drive/{dB}/files/{marker}/directory`,
  observed route) and sends exactly one invitation (`b-invitation`:
  `POST /2/drive/{dB}/files/{folder}/access/invitations`, candidate, body
  exactly `{"emails": [<ACCEPTANCE_A_EMAIL>], "right": "write"}`), never
  resent. Unless the invitation answered 429, B then reads the access
  listing `GET /2/drive/{dB}/files/{folder}/access` (candidate) once.
  _Listing predicate._ The listing is qualified only when it answers 2xx
  with `data` either an array of entries or an object whose keys are only
  `users`, `invitations` and `teams`, each an array; no `has_more` other than
  `false` and no `cursor`, `next`, `page`, `pages` or `total` key appears at
  the top level or in `data` (one response holds every access); and every
  entry is an object with an integer `id`, a kind `user`, `invitation` or
  `team` (from its containing array, else from its `access` field; both
  present and different is unqualified), a string `right`, a string
  `status` and, on `user` and `invitation` entries, a string `email`. Any
  other answer or shape is unqualified. _Projection._ B's own access is the
  one `user` entry whose `id` equals B's bound actor; exactly one is
  required, else the listing is unqualified. Every other entry is an A entry. E-mails compare privately after
  trimming ASCII whitespace and ignoring ASCII case. _Mapping._ After a 2xx
  invitation response whose single `data[]` item has `result` exactly
  `success`, a
  qualified listing decides: exactly one A entry, of kind `user`, right
  `write`, status `accepted` or `active`, with A's e-mail, is `accepted`;
  then `actorMatch` is `yes` only if its `id` equals A's bound actor, else
  `no` and B `failed`. Exactly one A entry with A's e-mail, right `write`
  and status `pending`, `rejected` or `cancelled` gives that value and B
  `not qualified`. Zero or several A entries, a `team` entry, another
  e-mail, another right or another status is `contradiction` and B
  `failed`. A 2xx single item with `result` exactly `error` and `message`
  exactly `error_already_exist` is `already-exists`; any other string item
  `result` (`error` with another `message`, or any other value except `asynchronous`) or a 4xx (a 401 included, as a candidate route) is `refused`; both make B `not qualified`. After `refused` or `already-exists`, a qualified listing that holds an A entry turns `invitation` into `contradiction` and B `failed`; BR-478's cleanup handles that entry from its own listing 1 (steps 2–3), and any A entry left in listing 4 makes cleanup `unresolved`. A timeout,
  transport error, 5xx, redirect (never followed), any other non-2xx
  status outside 4xx and 5xx, or 2xx body without exactly one `data[]` item or
  whose single item has no string `result` or has `result` exactly `asynchronous`, is `uncertain`, settled by the same single listing
  read: an A entry with A's e-mail and status `pending` gives `pending`, no
  A entry leaves `uncertain`, both B `not qualified`; an A entry with status
  `accepted` or `active`, or any other A entry, is `contradiction`, B
  `failed`. A 429 follows BR-467 v2: `uncertain`, no further B probe call, B
  `not qualified`. An unqualified listing after a success or `uncertain`
  send gives `uncertain` and B `not qualified`. After `accepted` with
  `actorMatch: yes`, A reads its `shared_with_me` (at most 4 pages) and
  `GET /3/drive/{dB}/files/{folder}` with `with=capabilities`:
  `visible-write` requires exactly one listed item with B's drive ID and the
  folder ID, type `dir`, and `can_write` true on the item read; `can_write`
  not true is `visible-no-write` (B `not qualified`); no listed item, or an
  item read answering 401, 403 or 404 (BR-461 v3 exemption, never A
  `tokenLost`), is `absent` (B `not qualified`); several items or a
  mismatching item is `contradiction` (B `failed`). Any other answer of
  A's `shared_with_me` or of the item read is `unverified` (B `not
  qualified`): a timeout, a transport error, a 5xx, a 429 (which still
  follows BR-467 v2), a redirect (never followed), any other non-2xx not
  mapped above (the item read's 401, 403 and 404 stay `absent`; a
  `shared_with_me` 401 stays A `tokenLost`, BR-461 v3), a `shared_with_me` page that fails the BR-465 v2 page predicate, or
  a listing not complete within 4 pages; BR-478 cleanup still runs.
  _Diagnostics._
  `invitationResult` is `not-run` when no invitation answered 2xx (not
  sent, 4xx, 5xx, 429, redirect, other non-2xx, timeout or transport
  error); on a 2xx it is
  `missing` when the body has not exactly one `data[]` item or that item
  has no string `result`, else `success` for `result` exactly `success`,
  `already-exists` for the `already-exists` case above, `asynchronous` for `result` exactly `asynchronous`, and `other` for any other value. `accessListing` and `listingForm` describe the first access
  listing of the run (BR-477's or BR-478's) that is not qualified, else the
  first listing read. `accessListing` is `not-run` when no listing was
  sent; `transport` for a timeout, a transport error, a redirect (never
  followed) or any other non-2xx status outside 4xx and 5xx; `http-4xx`
  for a 4xx (a 429 included); `http-5xx` for a 5xx; on a 2xx, the first
  failing check in this order: `shape` (body not JSON, or `data` neither
  form of the listing predicate), `paging` (a `has_more` other than
  `false` or a paging key), `entry-field` (an entry failing the entry
  predicate), `own-access-missing` (no `user` entry with B's bound actor),
  `own-access-multiple` (several); `qualified` when every check passes.
  `listingForm` is `array` or `keyed` when that listing's 2xx `data` has
  one of the two forms of the listing predicate, `other` for any other 2xx
  body, and `not-run` when that listing did not answer 2xx. Verified by:
  AC-06; `TestBR477_b_invitation_and_a_visibility`.
- **BR-478** — After `visible-write`, B revokes with `b-access-delete`
  (`DELETE /2/drive/{dB}/files/{folder}/access/users/{user_id}`, candidate,
  `{user_id}` the `id` of the A `user` entry of the latest qualified access
  listing, equal to A's bound actor). `revocation: proven` requires all of:
  the next access listing is qualified (BR-477) and holds only B's own
  access; A's complete `shared_with_me` has no item with B's drive ID; A's
  read of the folder answers 401, 403 or 404 (expected denial, BR-461 v3
  exemption, never A `tokenLost`); A's init shows no `external` drive. Any
  other outcome is `not-proven` and B `failed`. Cleanup always runs for any
  B intent that reached dispatch, including after any B fault other than
  a B `tokenLost`, within the single 16-attempt B cleanup
  reserve (BR-467 v3) that the operator and the finalizer share: the
  finalizer gets only the attempts the operator left, and exhausting the
  reserve before `clean` is proven makes cleanup `unresolved`. After an A
  `tokenLost` (BR-461 v3), cleanup uses B's token only, step 7 is not sent
  and cleanup is `unresolved`. After a B `tokenLost` (BR-461 v3), neither
  the operator nor the finalizer sends any B call, and `cleanup` is
  `unresolved` if a B write intent reached dispatch, otherwise `not-run`.
  The order is: (1) access
  listing read; (2) `b-access-delete` for the single A `user` entry of
  listing 1, `{user_id}` its `id`; (3) `b-invitation-delete`
  (`DELETE /2/drive/{dB}/users/invitation/{id}`, candidate, documented for
  drive-level invitations only, D3) for the single A `invitation` entry of
  listing 1, `{id}` its `id`, never an ID from the invitation response; a
  4xx on it reports the route `not qualified`; (4) access listing read; (5)
  `b-trash` of the proven folder, its exact trash read and BR-466 v3's
  trash positive control (filtered `trash-read` with `directory_id` B's
  marker, then the unfiltered read once, as 4xx fallback or as control,
  never both), with BR-466 v3's per-entry predicates; (6) exact trash read
  of the folder in trashed state, `b-trash-purge`, then an exact trash read
  answering 404; (7) A's complete `shared_with_me` (at most 4 pages).
  Several A entries of one kind in listing 1 skip that delete; an
  unqualified listing 1 skips steps 2 and 3. `cleanup:
  clean` requires all of: listing 4 qualified and holding only B's own
  access; steps 5 and 6 proven; step 7 with no item of B's drive ID.
  Residual invitation evidence (an A entry in listing 4, or listing 4
  unqualified) makes cleanup `unresolved`: the documented API (D3) gives no
  read that proves a file-level invitation absent once its folder is purged
  (a 404 on the purged folder's access listing proves only the folder's
  absence), so no post-purge read counts as proof, and steps 5–7 still run.
  Any other failed predicate is also `unresolved`. `unresolved` makes B
  `failed` and applies BR-471 v4 owner recovery. The finalizer applies the
  same steps from B's journal; no B write is replayed. Step 2's
  `b-access-delete` is a new journal intent, even after the revocation sent
  the same route; "replayed" means a journal intent dispatched again. Verified by: AC-07;
  `TestBR478_b_revocation_and_cleanup_proof`.

## Acceptance criteria

All tests run against the F-057 provider, GitHub-policy and evidence Doubles
in normal PR CI; no test calls the real provider.

- **AC-01** (BR-015 v10, BR-463 v2, BR-467 v3) — Given parsed workflows with each of
  the three secrets placed in the protected runtime steps, in another job,
  in a `pull_request` workflow, through `toJSON(secrets)` or `secrets:
  inherit`, and an extra `ACCEPTANCE_B_EMAIL` reference, When workflow policy
  runs, Then only the protected-step placements pass, the job timeout is
  53 minutes, the qualification run step has `timeout-minutes` 33 and the
  finalizer step `timeout-minutes` 5, and a workflow with the run step at
  25 or 34 minutes or the job at 45 minutes is rejected. Verified by:
  `TestBR015_v10_acceptance_secret_policy`,
  `TestBR463_v2_closed_qualification_workflow`,
  `TestBR467_v3_direct_call_pacing_and_budget_bounds`.
- **AC-02** (BR-461 v3) — Given `bSetup` `absent`, `partial`, `invalid` and
  `present`; with `present`, a B init answering 401, timing out, answering
  503, answering 429 or returning two drives, a 401 on a later B observed route, a 401 on
  an A observed route, and an A 401 after a B 401, When qualification runs,
  Then non-present states make zero B and A-side B calls with B `pending
  setup` (runtime unsuccessful for `partial`/`invalid`); `present` loads
  both B values read-only after admission; a B 401 gives `tokenLostAccount:
  B` and B `failed`; the B init timeout, 503 and two-drive cases give
  `boundary: refused` and B `not qualified`; the B init 429 gives a run-wide
  BR-467 v2 429, `boundary: not-run`, B `not run`, `preconditions:
  not-run` and zero B writes (A follows the BR-467 v2 429 rule,
  so it is not a B-fault case); in every B-fault case no later B
  probe call or A-side B read is sent and A's calls and results equal those
  of the same script without the B fault; an A 401 stops every non-cleanup call of both
  accounts with `tokenLostAccount: A` and B `not run`; the A 401 after a B
  401 gives `both`. Also given an A item read of B's folder answering 401,
  403 or 404 before revocation, an A denial read answering 401 after
  revocation, and an A `shared_with_me` answering 401 after B's folder
  create, Then the item-read cases give `aVisibility: absent`, B `not
  qualified` and `tokenLostAccount: none`; the denial-read 401 counts as the
  expected denial with `tokenLostAccount: none`; the `shared_with_me` 401
  gives `tokenLostAccount: A`, B `failed`, no A call in B cleanup, B cleanup
  steps 1–6 run with B's token, step 7 is not sent and cleanup is
  `unresolved`. Also given a B 401 on the B marker discovery (before any B
  write), a B 401 on the folder read-back (`GET /3/drive/{dB}/files/{folder}`, a repository-observed route) after the folder create, and an equal B
  actor after the folder create, Then the first gives `cleanup: not-run`
  and the second `cleanup: unresolved`, both with no B call after the 401
  in the operator or the finalizer; the equal-actor case still runs
  BR-478 cleanup on the proven folder. Given `bSetup` `invalid`, Then the
  launcher emits only the enum and no artifact or log holds the e-mail.
  Verified by: `TestBR461_v3_three_secret_admission_and_b_setup`.
- **AC-03** (BR-465 v3) — Given A init snapshots with no `external` drive, one
  `external` drive equal or unequal to B's drive, two `external` drives,
  zero or two non-`external` drives and a missing role, under `bSetup`
  `absent`, `present` with a qualified B init and `present` with a B init
  fault, When A discovery runs, Then `absent` admits only the snapshot with
  no `external` drive; `present` with a qualified B init admits no
  `external` drive or exactly one equal to B's drive; `present` with a B init
  fault admits one non-`external` drive with zero, one or two `external`
  drives, reads none of them, and gives A admission and A probe results
  equal to each row's fixed expected script (A admitted, every A result as
  scripted), never compared with a run without the fault; every other shape
  refuses before A's first write.
  Verified by: `TestBR465_v3_inventory_with_b_external_drive`.
- **AC-04** (BR-475) — Given B snapshots with zero or two drives, zero or two
  markers, equal and different drive IDs and actors, When B discovery and
  binding run, Then refusals make zero B writes with `boundary: refused` and
  B `not qualified`, an equal drive ID refuses before the folder create
  with zero B writes, `boundary: qualified`, `distinctAccounts: no`, `preconditions: not-run` and B `failed`, and
  an equal actor disposes only the proven folder with `distinctAccounts:
  no` and B `failed`. Verified by:
  `TestBR475_b_boundary_identity_and_distinctness`.
- **AC-05** (BR-476) — Given A identity `unresolved`, an A-phase 429, an
  A-phase contradiction, a live child under B's marker, a marker children
  page with `has_more` true, a pre-existing share from B's drive in A's
  listing and an A listing answering 503, When the run reaches the B phase,
  Then each makes zero B writes, the first three with B `not run` and
  `preconditions: not-run`, the two marker cases with B `not qualified`,
  `boundary: refused` and `preconditions: marker-check-failed`, and the two
  share cases with B `not qualified`, `boundary: refused` and
  `preconditions: share-check-failed`; with none of them, `preconditions`
  is `met` and the call order is B init, A phase, A cleanup, B phase. Verified by: `TestBR476_b_sequencing_and_preconditions`.
- **AC-06** (BR-477, BR-464 v4, BR-472 v3) — Given invitation outcomes `accepted` with
  matching and mismatching user ID, `pending`, `rejected`, `cancelled`,
  `result` `error` with `message` `error_already_exist`, `result` `error`
  with another message, `result` `asynchronous`, an unknown `result`, an
  item without `result`, 401, 403, 422, 503,
  429, a 2xx with two `data[]` items, a 422 and an `error_already_exist`
  each followed by a listing holding an A entry, and a timeout followed by a listing
  with a pending entry, no A entry, an accepted entry and an unqualified
  listing; listings answering
  401 and 503, and listings in the array and the three-array shapes, with a `has_more: true`, a `total` key,
  an unknown `data` key, an entry without `email`, disagreeing kinds, no or
  two entries with B's actor, A's e-mail differing only by ASCII case and
  surrounding spaces, another e-mail, a `team` entry and right `read`; and
  A-side listings with zero, one and two matching items, `can_write`
  true, false and absent, and an A item read answering 401, 403 and 404;
  an invitation answering a redirect; and A `shared_with_me` and A item
  reads that time out, fail in transport, answer 503, 429 or a redirect,
  and a `shared_with_me` page failing the page predicate or still
  incomplete after 4 pages,
  When the B phase runs, Then each case maps to the
  BR-477 enum and B result, the item-read 401, 403 and 404 give `absent`
  with B `not qualified` and no A `tokenLost`, the invitation redirect is
  not followed and gives `uncertain` settled by the listing with
  `invitationResult` `not-run`, each A-side timeout, transport error, 503,
  429, redirect, unqualified page and incomplete listing gives
  `aVisibility: unverified`, B `not qualified` and BR-478 cleanup still
  run (the 429 also applies BR-467 v2), the 422 and the `error_already_exist`
  with an A entry each give `contradiction`, B `failed` and a cleanup that
  handles that entry from its own listing 1, every
  unqualified listing after a success or timeout send gives `uncertain` and B `not qualified`,
  only `result` exactly `success` reaches the success mapping
  (the unknown value gives `refused`; `asynchronous` and the item without `result` give `uncertain`, settled by the listing, with `invitationResult` `asynchronous` and `missing`), `invitationResult` takes its BR-477 value in
  every case, each listing shape case gives its `accessListing` and
  `listingForm` value (`has_more: true` and `total` give `paging`, the
  unknown `data` key `shape` with `other`, the missing `email` and the
  disagreeing kinds `entry-field`, no and two B entries
  `own-access-missing` and `own-access-multiple`, the 401 and 503 listings
  `http-4xx` and `http-5xx` with `not-run`), the 429 sends no listing read,
  the invitation body is exactly the fixed body, and no route outside the
  extended table is dispatched. Verified by:
  `TestBR477_b_invitation_and_a_visibility`,
  `TestBR464_v4_closed_mutation_tables`.
- **AC-07** (BR-478) — Given a revocation that succeeds, one whose listing
  still holds A, one where A still lists the share or reads the folder with
  200, one where A's init still shows an `external` drive; and cleanups
  where listing 1 holds two A `user` entries, where listing 1 is
  unqualified, where a B 401 on the folder read-back (repository-observed) follows B's first write intent, where a B 401
  occurs before any B write, where a pending invitation is deleted and listing 4
  holds only B's access, where the invitation delete answers 404 and the
  invitation stays listed, where listing 4 is unqualified, where the
  post-purge exact trash read answers 200, where A's final `shared_with_me`
  still lists B's drive, an operator loss after the invitation, and a
  partial operator cleanup (steps 1–3 sent) followed by an operator loss,
  When revocation, cleanup and the finalizer run, Then the finalizer uses
  only the attempts left in the shared 16-attempt B cleanup reserve and,
  when they run out before `clean` is proven, cleanup is `unresolved`;
  `revocation` and `cleanup`
  take their BR-478 values (the deleted invitation gives `clean`; the 404
  reports `b-invitation-delete` `not qualified`; each other cleanup case is
  `unresolved` with steps 5–7 still run and no post-purge read taken as
  invitation proof; the `external` drive gives `not-proven` and B
  `failed`; the two A entries skip `b-access-delete` and give `unresolved`;
  the unqualified listing 1 sends neither step 2 nor step 3; the B 401
  after a write intent sends no later B call from the operator or the
  finalizer and gives `unresolved`, the one before any write gives
  `not-run`), the `{user_id}` and `{id}` come from listing 1's
  entries, the cleanup order holds, and no journal intent is dispatched twice (step
  2 after a revocation whose listing still holds A is a new intent). Verified
  by: `TestBR478_b_revocation_and_cleanup_proof`.
- **AC-08** (BR-467 v3, BR-463 v2) — Given virtual time and worst-case B
  scripts, including a 429 before B cleanup, a redirect on a B route and a
  partial operator cleanup followed by a loss and the finalizer's B pass,
  When the operator reserves, Then the B rows are reserved only for `bSetup`
  `present`, the 49th B probe attempt and the 17th B cleanup attempt
  (operator and finalizer counted together) refuse before dispatch with
  cleanup `unresolved`, the computed worst cases are 42 and 15, B cleanup with
  the 60,000 ms quiet period fits 160,000 ms, the redirect is not followed,
  A caps are unchanged, the rolling cap counts both tokens, and the whole
  run fits 1,960,000 ms. Verified by:
  `TestBR467_v3_direct_call_pacing_and_budget_bounds`.
- **AC-09** (BR-472 v3, BR-474 v2) — Given summaries with every new enum value,
  unknown values, missing keys, a version-3 summary, B mutation failures and
  planted canaries (e-mail and its trimmed lowercase form, user ID,
  invitation ID, drive ID, run-unique folder ID, folder name, access entry
  display `name`, provider `message` text and an unknown provider `result`
  string), When runtime, checkpoint and publisher validate, Then only valid
  version-4 summaries pass (each of `preconditions`, `invitationResult`,
  `accessListing` and `listingForm` accepts exactly its BR-472 v3 values
  and rejects an unknown value or a missing key), a summary with `results.B`
  `qualified` passes only with the full BR-472 v3 conjunction and each
  summary that breaks one conjunct (for example `aVisibility` `not-run` or
  `unverified`, `revocation` `not-run`, or a recorded 429) with
  `qualified` is rejected by each of the three, failure classes map per
  BR-474 v2 (a 204 with an empty body on `b-trash`, `b-trash-purge`,
  `b-access-delete` and `b-invitation-delete` sets no key), the metric
  route list accepts exactly the fixed B and A `shared_with_me` aliases
  BR-472 v3 adds, and no canary appears in any artifact, log or rendering. Verified by: `TestBR472_v3_b_schema_and_canaries`,
  `TestBR474_v2_b_mutation_failure_status_class`.
- **AC-10** (BR-470 v2) — Given the normal PR checkout with synthetic A and B
  credentials and e-mail, When the whole-procedure rehearsal runs, Then it
  covers B `qualified`, `not qualified` (pending invitation), `failed`
  (unresolved cleanup), `not run` and `pending setup` end to end through the
  real launcher, admission, sanitizer and publisher. Verified by:
  `TestBR470_v2_whole_qualification_procedure_rehearsal`.
- **AC-11** (BR-471 v4) — Given the docs and results for each B result value,
  When records and status checks run, Then the owner setup and B recovery
  sections exist, the recovery section names every BR-471 v4 trigger
  (including B `failed` with `tokenLostAccount` `B` or `both`,
  `preconditions` `marker-check-failed` or `share-check-failed`, and
  `invitation` `accepted`, `contradiction` or `uncertain` without
  `revocation` `proven`) and the unconditional check of B's sharing and user
  management, runtime success follows BR-471 v4, and no success
  claims full acceptance. Verified by: `TestBR471_v4_records_and_result_status`.
- **AC-12** (all) — Given main after merge and the owner setup done, When one
  real dispatch of `real-acceptance.yml` runs, Then a version-4 summary is
  published to #87 with `bSetup: present` and every B field set. AC-12
  passes only if B is `qualified`, `cleanup` is `clean`, `tokenLostAccount`
  is `none` and every A result equals its value in the accepted F-057 v3
  run on main `57b3736`. Otherwise F-058 stays unaccepted, BR-475 to BR-478
  and the versioned BRs stay `pending acceptance`, the ticket records the
  measured result (and the BR-471 v4 recovery when cleanup is not `clean`),
  and a D-58-10 follow-up version is opened. Verified by: the sanitized
  summary comment on #87 (real-environment acceptance).

## Owner setup

One-time steps, in this order. Nothing else is manual; no e-mail, name or ID
goes into any public record.

1. Create a dedicated synthetic Infomaniak account B with its own kDrive,
   holding no real data, distinct from A and from the owner's own accounts.
   B's drive has no other user, team, invitation or share, so that a wrong
   ID sent to `b-invitation-delete` (a drive-level route) can only answer
   404.
2. Signed in as B in the kDrive web UI, create one folder named exactly
   `kdrive-mcp-acceptance-marker` at the top level of the personal files
   space. Put nothing in it. Share nothing with A by hand.
3. Signed in as B, create an API token in "Tokens API → Créer un token" with
   application "Application par défaut" and scope `drive` only (no other
   scope); note its expiry in the private setup record.
4. In the repository's existing `real-acceptance` environment (main-only
   policy), add secret `ACCEPTANCE_B_TOKEN` with that token and secret
   `ACCEPTANCE_A_EMAIL` with account A's sign-in e-mail, copied from A's
   account page, never typed; it must be A's dedicated synthetic address,
   never a real person's. Never as repository or organisation secrets.
5. Check that account A has no received share from anyone, and that B's
   drive still has no other user, team, invitation or share.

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
  phase-1 probes, even when a B init fault leaves B's drive ID unknown.
  Rejected: unchanged sole-drive rule (a B leftover would stop all A
  qualification).
- **D-58-8 — Cross-check A's actor**: the accepted access's user ID must equal
  A's `first-create-bound` actor, turning assumption A-ID-equality into a
  measured fact or a fail-closed `failed`.
- **D-58-9 — Caps**: 48/16 B attempts over the BR-467 v3 worst cases of
  42/15; B cleanup time 160,000 ms holds the 60,000 ms quiet period plus 16
  attempts; whole operator 1,960,000 ms; job timeout 53 minutes = 10
  preparation + 33 operator (1,960,000 ms rounded up) + 5 finalization + 5
  margin, written into BR-467 v3 and BR-463 v2 as step timeouts; B init's
  attempt is charged to the B probe row. Rejected: sharing the A reserve.
- **D-58-10 — Contingency, not an open question**: if the first Real run
  measures any result other than AC-12's pass condition (for example
  `pending`, `refused`, `actorMatch: no` or cleanup `unresolved`, including
  every listing unqualified because a listing entry's `id` is not a user ID
  or owner B is absent from the listing, both assumed facts), a later
  F-058 version chooses the fallback (owner one-time acceptance of a
  persistent share, same-group accounts with `access/users`, or another
  measured path) from that evidence.
- **D-58-11 — B faults are isolated from A** (orchestrator, 2026-12-03,
  review 23 F2; decision pass 8 F2): a B init failure, a B `tokenLost` or
  any B setup fault bars only B probe calls and A-side B reads; BR-478
  cleanup still runs, except after a B `tokenLost`, which sends no further
  B call and leaves `cleanup` `unresolved` or `not-run`; A's phase-1 probes and results continue
  unchanged; B reports `failed` for a B `tokenLost` and `not qualified`
  otherwise (BR-461 v3, BR-475, BR-476); BR-465 v3 never refuses A because
  of a B fault and, with B's drive ID unknown, tolerates received
  `external` drives without reading them. A 429 stays run-wide (BR-467 v2),
  because the rolling cap is shared. Rejected: failing the whole run on a B
  fault (an expired B token would stop A's qualification).
- **D-58-12 — AC-12 pass condition** (orchestrator, 2026-12-03, review 23
  F5): B `qualified`, cleanup `clean`, A's results unchanged; any other
  measured result leaves F-058 and its BRs pending and opens a D-58-10
  version. Rejected: accepting F-058 on any published B result.
- **D-58-13 — Invitation absence proof before purge** (orchestrator,
  2026-12-03, review 23 F4): only a qualified access listing read on the
  live folder proves the invitation gone; the documented API gives no
  post-purge proof, so residual invitation evidence makes cleanup
  `unresolved` with BR-471 v4 recovery. Manual recovery is needed only when
  the candidate invitation delete fails, not on every run. Rejected:
  treating a post-purge 404 as proof (it proves only the folder's absence).

## Open questions

None. Q1 (A's e-mail as a protected secret) was resolved by
`87-decision-7-owner` on 2026-12-03: option (a), the e-mail invitation
(D-58-4).

## Stress-test

- 87-spec-review-23-opus F1 (major) — retained — the B probe list sums to
  42 (AC-08 corrected); BR-478's cleanup now performs the counted A
  `shared_with_me` check; cleanup counts the exact trash reads, the
  filtered/unfiltered control (2) and the purge chain (3): 15; every B call
  has hop maximum 1 (no redirect followed); B cleanup time 160,000 ms with
  the quiet period; whole operator 1,960,000 ms; job timeout 53 minutes.
- 87-spec-review-23-opus F2 (major) — retained per D-58-11 — B faults bar
  only B calls; result mapping in BR-461 v3, BR-475 and BR-476; BR-465 v3
  fallback when B's drive ID is unknown; cases added to AC-02 and AC-03.
- 87-spec-review-23-opus F3 (major) — retained — BR-477 defines the listing
  predicate (shape, completeness, entry fields), B's own access by B's
  bound actor, the `uncertain`, 5xx, 429 and malformed-body mappings;
  AC-06 extended.
- 87-spec-review-23-opus F4 (major) — retained per D-58-13 — `{user_id}`
  and `{id}` are the `id` of listing 1's A entries; a 4xx on the
  drive-level invitation route reports it `not qualified`; post-purge reads
  are not accepted as invitation proof; AC-07 extended.
- 87-spec-review-23-opus F5 (major) — retained per D-58-12 — AC-12 states
  its pass condition and the pending/D-58-10 outcome otherwise.
- 87-spec-review-23-opus F6 (minor) — retained — e-mails compare after
  trimming, ignoring ASCII case; the trimmed lowercase form is a canary.
- 87-spec-review-23-opus F7 (minor) — retained — BR-461's legacy-B example
  is tagged v2 only.
- 87-spec-review-24-opus F1 (major) — retained — every A-side read of B's
  drive (item read, denial read) is exempt from A `tokenLost`: 401, 403 or
  404 is `absent` before revocation and the expected denial after it; A
  `tokenLost` stays for A init and `shared_with_me`; after B's first write
  it gives B `failed`, B-token-only cleanup and, stricter than proposed,
  no A step 7 and cleanup `unresolved` (BR-461 v3, BR-477, BR-478); AC-02
  and AC-06 extended.
- 87-spec-review-24-opus F2 (minor) — retained — AC-03's B-fault rows
  compare A admission and A results with a fixed expected script.
- 87-spec-review-24-opus F3 (minor) — retained — the listing `id` as user
  ID and owner B's presence in the listing are added to "Assumed" and
  named in D-58-10.
- 87-spec-review-24-opus F4 (minor) — retained — an A entry in the listing
  after `refused` is `contradiction` with B `failed`; cleanup deletes it from
  its own listing 1 (fresh read, no count change); AC-06 extended.
- 87-spec-review-24-opus F5 (minor) — retained — the operator and the
  finalizer share the 16-attempt B cleanup reserve; exhaustion before
  `clean` gives `unresolved` (BR-467 v3, BR-478); AC-07 and AC-08 extended;
  no total changes.
- 87-spec-review-25-opus F1 (minor) — retained — BR-477 now says BR-478's
  cleanup handles the A entry from its own listing 1 (steps 2–3) and any A
  entry left in listing 4 makes cleanup `unresolved`.
- 87-spec-review-25-opus F2 (minor) — retained — the `refused` rule also
  applies after `already-exists`; AC-06 adds an `error_already_exist` row
  with an A entry. Applied by the orchestrator.
- 87-spec-decision-8-fable F1 (major) — retained — BR-467 v3 replaces the
  v2 table and time sentence (preparation 10, operator step 33,
  finalization 5, margin 5: job 53); BR-463 v2 names the run step 33 and
  the finalizer 5; B init's 6,200 ms is charged to the B probe row; AC-01
  asserts both step timeouts. No total changes (42, 15, 240, 1,960,000 ms).
- 87-spec-decision-8-fable F2 (major) — retained — a B fault bars only B
  probe calls and A-side B reads and BR-478 cleanup still runs; after a B
  `tokenLost` no B call is sent and `cleanup` is `unresolved` or `not-run`
  (BR-461 v3, BR-478, D-58-11); BR-471 v4 adds the B `tokenLost` and
  BR-476 refusal triggers. Stricter than proposed: the new
  `preconditions` enum (BR-476, BR-472 v3) makes the BR-476 refusal
  observable in the summary; AC-02, AC-05, AC-07 and AC-11 extended.
- 87-spec-decision-8-fable F3 (major) — retained — `bQualification` adds
  `invitationResult`, `accessListing` (plus `transport`, for totality) and
  `listingForm`, each total with a fixed precedence and no identifier
  (BR-477 diagnostics, BR-472 v3); a listing without exactly one own access
  is now explicitly unqualified; AC-06 and AC-09 assert them.
- 87-spec-decision-8-fable F4 (minor) — retained, stricter — only `result`
  exactly `success` maps as success; `already-exists` needs `result`
  `error` with `message` `error_already_exist` (D1 shows the code in
  `message`); `asynchronous` and any other value are `refused`; a 2xx item
  without a string `result` is `uncertain` (BR-477, BR-474 v2).
- 87-spec-decision-8-fable F5 (minor) — retained — BR-471 v4 recovery
  checks B's sharing and user management when no folder remains and A's
  shared-with-me view; completion is the next run passing BR-476; the
  ticket records only "recovery done" and the date.
- 87-spec-decision-8-fable F6 (minor) — retained — Owner setup: A's e-mail
  is copied from A's account page and is A's dedicated synthetic address;
  B's drive has no other user, team, invitation or share (steps 1 and 5).
- 87-spec-decision-8-fable F7 (minor) — retained — BR-472 v3 names folder
  ID, entry `name`, provider `message` and `result` text as barred; AC-09
  plants them as canaries.
- 87-spec-decision-8-fable F8 (minor) — retained — (a) BR-461 v3: the
  launcher validates the e-mail privately and emits only the enum; (b)
  BR-478 states that an unqualified listing 1 skips steps 2–3; AC-05,
  AC-06 and AC-07 add the A-phase contradiction, unqualified listing after
  `uncertain`, A init still `external`, several A entries and unqualified
  listing 1 cases.
- 87-spec-review-26-opus F1 (major) — retained — the AC-02 and AC-07 B
  401 cases after the first write intent now hit the folder read-back, a
  repository-observed route, so they set B `tokenLost`; a 401 on the
  invitation (candidate route) stays `refused` as BR-477 and AC-06 state.
  Applied by the orchestrator.
- 87-spec-review-26-opus F2 (minor) — retained — `result` exactly
  `asynchronous` is `uncertain`, settled by the listing, and
  `invitationResult` gains `asynchronous` (BR-477, BR-472 v3, AC-06); this
  supersedes the `asynchronous` clause of the decision-8 F4 line. The
  documented enum `success|error|asynchronous` was read by the orchestrator
  in the API reference on 2026-12-03. Applied by the orchestrator.
- 87-spec-decision-9-fable F1 (major) — retained, all three parts — (a)
  BR-472 v3 defines `results.B: qualified` as the conjunction of
  `boundary` `qualified`, `distinctAccounts` `yes`, `preconditions` `met`,
  `invitation` `accepted`, `actorMatch` `yes`, `aVisibility`
  `visible-write`, `revocation` `proven`, `cleanup` `clean`,
  `tokenLostAccount` `none` and no 429; runtime, checkpoints and publisher
  reject any other combination claiming `qualified` (AC-09); (b) BR-477
  adds `aVisibility: unverified` for every unmapped answer of A's
  `shared_with_me` or item read (timeout, transport error, 5xx, 429 still
  under BR-467 v2, redirect, unqualified or incomplete page), with B `not
  qualified` and cleanup still run (AC-06); (c) a redirect or any other
  non-2xx outside 4xx/5xx on the invitation is `uncertain` (BR-477,
  BR-467 v3 redirect clause, AC-06). No call or time total changes.
- 87-spec-decision-9-fable F2 (minor) — retained — BR-471 v4 adds the
  trigger "`invitation` `accepted`, `contradiction` or `uncertain` and
  `revocation` not `proven`", and the check of B's sharing and user
  management is unconditional; AC-11 names both. No new call.
- 87-spec-decision-9-fable F3 (minor) — rejected for v1 — deferred to the
  D-58-10 follow-up version: `pending` is the likelier first Real result,
  and the later-stage diagnostics (`revocationCheck`, split `absent`,
  `accessEmail`) will be refined from that evidence.
- 87-spec-decision-9-fable F4 (minor) — retained — BR-474 v2 extends the
  v1 bodyless-DELETE exception to `b-trash`, `b-trash-purge`,
  `b-access-delete` and `b-invitation-delete`; AC-09 asserts a 204 sets no
  key.
- 87-spec-decision-9-fable F5 (minor) — retained — BR-478 states that
  step 2's `b-access-delete` is a new journal intent and that "replayed"
  means a journal intent dispatched again; AC-07 asserts that no journal
  intent is dispatched twice.
- 87-spec-decision-9-fable F6 (minor) — retained — BR-461 v3 names
  BR-475's distinctness failure as B `failed`; AC-04 pins the equal drive
  ID to `boundary: qualified`, `distinctAccounts: no`, B `failed` and zero
  B writes; BR-475 and AC-02 add the B init 429 (run-wide BR-467 v2 429,
  `boundary: not-run`, B `not run`).
- 87-spec-decision-9-fable F7 (minor) — rejected for v1 — deferred to
  implementation detail: BR-472 v3 states that the implementation extends
  the closed metric alias list with fixed aliases for B's routes and A's
  `shared_with_me` and names them in the code; AC-09 asserts the list
  accepts exactly those aliases.
- 87-spec-review-28-opus F1 (minor) — retained — the BR-471 v4 trigger on
  `invitation` and `revocation` is wrapped in parentheses so it reads as one
  trigger. Applied by the orchestrator.
- 87-spec-decision-10-fable F1 (minor) — retained — a BR-475 distinctness
  failure is a `preconditions: not-run` cause (BR-476) and AC-04 pins it, so
  it fires no needless recovery trigger. Applied by the orchestrator at
  freeze.
