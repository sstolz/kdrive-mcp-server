---
id: F-058
title: Account-B setup and B-to-A share qualification in protected CI
ticket: "#87"
status: done
version: 5
---

This version was accepted on main `d6719b7` on 2026-12-05
([#87 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7438185898); `87-acceptance-7-orchestrator`).
Implemented in PR #170 after the [v5 freeze](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7436584230).
Both actual-main dispatches qualified B with clean cleanup
([first run](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7438098081),
[second run and AC-12 verdict](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7438185898)).
The local gate on that main SHA completed with `make check` exit 0
(8333 passed, 9 skipped). Historical standing and required procedures below
retain their version-specific text; this acceptance supersedes pending markers.

## Changes from v4

v4 was implemented but its Real run did not qualify B (M9). This draft
applies owner decision `87-decision-9-owner` of 2026-12-05 (D-58-23), using
M10's direct-read evidence; product received-list behavior is tracked in
#168 and is out of scope. No production or test code is changed in this phase.

- Direct A item read replaces listing presence as visibility proof;
  informational `aListing` preserves the listing outcome and real contradictions.
- Revocation uses item-local 401/403/404 denial, with at most 12 reads in
  60 seconds plus a subsequent A init 2xx for token liveness; listing
  absence no longer proves denial. Timing is unmeasured.
- Cleanup separates access diagnostics from disposal, confines purge to the
  exact proven trash item and reports `cleanupBlocker` plus independent
  `disposal`; completed cleanup results survive one finalizer resumption.
  M9's most likely failure path is documented as a hypothesis (D-58-24).
- Schema v6 adds four summary fields; v5 was published in M9 and is no
  longer changed in place. Rehearsal and two actual-main dispatches remain required.
- BR-015 v12 incorporates the diagnostic's exact pinned workflow exception,
  replacing its transitional deviation; the diagnostic remains a measurement tool.
- Versioned rules: BR-015 v12, BR-461 v5, BR-463 v3, BR-467 v5,
  BR-472 v6, BR-477 v4, BR-478 v4. No new BR. The bounded denial window
  requires 60/16 B attempt caps, 420,000/160,000 ms B time caps, operator
  2,080,000 ms, run step 35 minutes and job 55 minutes; A allocations stay unchanged.
- Historical Changes, decisions and stress-test entries below describe their
  own version; the current v5 rules and ACs supersede conflicting historical text.

## Changes from v3

v3 was frozen at `7c4701f` and not implemented. Owner decision
`87-decision-8-owner` (2026-12-04): the environment secret
`ACCEPTANCE_A_EMAIL` may stay in `real-acceptance` for later use. It is
not deleted. No workflow references it (BR-015 v11 still rejects any
reference), so it is never exposed to a run. Owner setup step 6, AC-11
and AC-12 change accordingly. No rule, bound or BR version changes.

## Changes from v2

v2 was frozen at `bd191bf` and not implemented. M8 falsifies its
assumption that A stays a durable External user of B's drive: with A no
longer listed, every v2 run would fail closed with `membership-count`. v3
applies the owner's go of 2026-12-04 (D-58-20 to D-58-22). Every v2 rule,
AC and decision not named here keeps its v2 text.

- **A's user ID.** It is A's bound actor from the A phase (the marker's
  `created_by` that binds A's identity, M1), in integer form, compared with
  `String()` and sent as a JSON integer in `user_ids`. B's drive user
  listing is no longer its source (BR-476 v3, BR-477 v3, D-58-20).
- **User check.** B's drive users are B (the single `admin`, `active`, `id`
  equal to B's marker's `created_by`) and at most A (`external`, any
  `status`, `id` equal to A's bound actor); A's absence passes. `actorMatch`
  compares A's bound actor with the user listing's `external` entry when
  there is one, and with the access listing's A entry after the share, as
  in v1 (BR-476 v3, BR-477 v3).
- **Invitations.** An invitation of any `status` is tolerated unless its
  `file_id` is B's marker, a live child of the marker, B's drive root or
  `Private`; an entry without
  an integer `file_id` fails closed. Cleanup step 6 fails on an invitation
  on the run's folder or without an integer `file_id`. Only `status` and
  `file_id` are read (BR-476 v3, BR-478 v3, D-58-21).
- **Evidence.** Schema version 5, never published, changes in place:
  `invitationListing` `pending` becomes `subtree`; a new `aListed`
  diagnostic and an `invitationFileId` presence flag (BR-472 v5, D-58-22).
- **Owner setup and recovery.** No owner step makes or keeps A a user of
  B's drive: v2's acceptance step, External check and re-add recovery
  leave (BR-471 v6); `ACCEPTANCE_A_EMAIL` is no longer read by the run,
  and from v4 it may stay in the environment, unreferenced. BR-465 v5 only
  rewords a parenthesis (F3).
- **AC-12.** Two dispatches, both B `qualified`; the case where A is not
  listed among B's users cannot be ordered by the run, so `aListed`
  records which case each run measured (D-58-22).
- **Bounds.** Unchanged: B probe worst case 43, B cleanup worst case 15,
  caps 48 and 16, every time bound (BR-467 v4).
- **Versioned in v3:** BR-465 v5, BR-471 v6, BR-472 v5, BR-476 v3, BR-477 v3, BR-478
  v3. Unchanged from v2: BR-015 v11, BR-461 v4, BR-463 v2, BR-464 v4,
  BR-467 v4, BR-474 v3, BR-475 v2. No new BR.

## Changes from v1

v1 was frozen and implemented on main `55b058b`; its first Real run (M5)
measured `invitation: refused` with `b-invitation: 422`. v2 applies the
D-58-10 fallback (D-58-14). Every v1 rule, AC and decision not named here
keeps its v1 text.

- **Addressing.** The e-mail invitation (`access/invitations`) leaves the
  run. A is made a durable External user of B's drive once, by the owner
  (Owner setup). Each run shares the disposable folder to A by user ID
  (`POST …/access/users`, alias `b-share`) and revokes it by user ID.
- **Secrets.** `ACCEPTANCE_A_EMAIL` leaves the workflow contract (BR-015 v11,
  BR-461 v4); `bSetup` narrows to `absent | present`.
- **A's user ID.** It is read from B's drive user listing as the single
  External user and cross-checked with A's bound actor before any B write;
  it is recorded privately with the `b-share` intent, and cleanup takes it
  from B's journal only;
  `actorMatch` moves from after the share to the preconditions (BR-476 v2).
- **Preconditions.** Two checks are added: B's drive users are exactly B
  and A (External), and B's drive has no pending invitation (BR-476 v2).
- **A's inventory.** With `bSetup` `absent`, A tolerates received
  `external` drives without reading them, as in the B-fault case, so A's
  durable External membership never refuses A once B's secret is removed
  (BR-465 v4, D-58-17).
- **Revocation and cleanup.** A's init no longer proves revocation (A stays
  External, so B's drive may stay in A's init). `b-invitation-delete` is
  removed; B's drive invitation listing becomes cleanup step 6 and gives
  the post-purge invitation proof v1 lacked (BR-478 v2, D-58-16).
- **Evidence.** Schema version 5: `invitation` → `share`,
  `invitationResult` → `shareResult`, new `userListing` and
  `invitationListing` diagnostics, wider `preconditions`, five B write
  aliases (BR-472 v4, BR-474 v3).
- **Bounds.** B probe worst case 43 (was 42), B cleanup worst case 15
  (unchanged); every cap and time bound is unchanged (BR-467 v4).
- **Versioned in v2:** BR-015 v11, BR-461 v4, BR-467 v4, BR-471 v5, BR-472
  v4, BR-465 v4, BR-474 v3, BR-475 v2, BR-476 v2, BR-477 v2, BR-478 v2.
  Unchanged: BR-463 v2, BR-464 v4. No new BR.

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
- M5 — F-058 v1's first Real run (run 47400527957, main `55b058b`,
  2026-12-04, #87 `87-acceptance-3-orchestrator`): B's boundary, identity,
  distinctness and preconditions qualified, and the v1 access listing was
  `qualified` in the `keyed` form; `POST /2/drive/{d}/files/{f}/access/invitations`
  answered 422 (cause not established; only the status is kept), so
  `invitation: refused`, B `not qualified`, `cleanup: clean`, and every A
  result unchanged.
- M6 — Owner observations in the web UI (2026-12-04, no identifiers): an
  e-mail invitation from B to A stays pending, with nothing in A's
  shared-with-me view, until A accepts it from the e-mail; after one
  acceptance, A is listed in B's drive user management as an External user
  without licence; a second share, made by choosing A in B's list of
  external users, appeared at once for A with no new acceptance.
- M7 — Owner observations in the web UI (2026-12-04, no identifiers):
  "Cancel the sharing" on a folder removes that share only, and A stays
  listed as an External user of B's drive with no active share. "Remove
  access to the drive" removes all of A's shares, and A disappears from
  B's drive user list; after that, a new share from B to A appears for A
  with no acceptance, because A is still offered among the external users
  in B's sharing dialog.
- M8 — Owner observations in the web UI (2026-12-04, #87
  `87-observation-owner-2`, no identifiers): after its shares were
  cancelled, A is no longer listed among the External users of B's drive,
  and no share is active. The owner's reading, unconfirmed, is that an
  External user disappears some time after its last share is removed; the
  cause and the delay are not established. Earlier invitation e-mails
  remain in A's mailbox; whether the matching invitations are still
  pending on B's side is unknown. M7 still holds: a new share from B to A
  appears for A with no acceptance even after A left B's users, and A stays
  offered among the externals in B's sharing dialog.

- M9 — F-058 v4 Real run 47445093815, main `565df42` (2026-12-05,
  #87 `87-acceptance-4-orchestrator`): preconditions met, `aListed:
  not-listed`, share by user ID `success`, access listing matching A
  (`actorMatch: yes`), but `aVisibility: absent`. A's unscoped listing
  completed 4 pages, all 200, without the folder. `revocation: not-run`,
  `cleanup: unresolved`: one successful `b-access-delete`, one successful
  `b-trash`, six 2xx `b-trash-read`, zero `b-trash-purge` dispatches;
  `b-access` had three successes and two 4xx errors, `accessListing:
  http-4xx`. The owner manually purged the folder. No response payload
  identifies which trash validation failed.
- M10 — Share diagnostic (`scripts/share-diagnostic/`), runs 47502505729
  and 47504650589 (2026-12-05, #87 `87-diagnostic-1-orchestrator` and
  `87-diagnostic-2-orchestrator`): API share by user ID, right `write`,
  B access status `active` in both. With A still External on B's drive,
  A's unscoped listing found the folder at 1 s and A's direct
  `GET /3/drive/{B}/files/{f}` returned it at 2 s. With A no longer a
  drive user, unscoped listing never found it within 180 s, while the
  direct read returned it at 2 s. Scoped
  `/3/drive/{A}/files/shared_with_me` never listed it. Over the whole run,
  A direct-read status classes included 401, with phase not recorded;
  no 403/404 was seen within 180 s. This does not measure denial onset
  or prove a 60-second convergence bound. In both runs the diagnostic
  trashed B's folder, purged it and verified exact-item 404, using exact
  per-item proof and no control listing (`scripts/share-diagnostic/cleanup.ts:66-99`;
  #87 comments 7435494810 and 7435809574). Product consequence: #168.

Documented, not measured (official Infomaniak API reference, read
2026-12-03 by the orchestrator; D2 and D5–D8 reread 2026-12-04):

- D1 — `POST /2/drive/{d}/files/{f}/access/invitations` gives access by e-mail:
  body `{emails: [string] (max 100), right: manage|none|read|write,
  message?}`; HTTP 201 with `data[]` items `{id, result, access: {id, access:
  user|team|invitation, name, right, status:
  pending|accepted|rejected|cancelled}, message}`; `result` is documented as
  the enum `success|error|asynchronous`, and `message` carries the error
  code (for example `error_already_exist`).
- D2 — `POST /2/drive/{d}/files/{f}/access/users` takes a required query
  `lang` (`de|en|es|fr|it|nl|pt`) and the body `{right, user_ids,
  message?}`; `user_ids` is documented as "only user in the same Infomaniak
  group". HTTP 201 with `data[]` items `{id, result, access, message}`,
  where `id` echoes the identifier sent, `result` is a boolean ("the
  invitation send"), `access` is an object or null, and `message` explains
  a failure. v1 presumed this route unusable for B to A; v2 uses it for A
  as an External user of B's drive (M6), unmeasured, failing closed; v3
  sends A's bound actor whether or not A is listed among B's drive users
  (M7, M8), unmeasured, failing closed.
- D3 — `GET /2/drive/{d}/files/{f}/access` lists the file's accesses.
  `DELETE /2/drive/{d}/files/{f}/access/users/{user_id}` answers 200
  `{data: boolean}`. No file-level invitation DELETE is documented;
  drive-level invitations have `GET/PUT/DELETE
  /2/drive/{d}/users/invitation/{invitation_id}`.
- D4 — No "accept invitation" endpoint is documented. `GET /2/profile` needs
  scope `user_info`, which M2 suggests the token UI does not offer.
- D5 — `GET /2/drive/{d}/users` lists the drive's users, with optional
  filters (`types`, `status`, `user_ids`, `search`) and pagination (`page`,
  `per_page`; `total`, `page`, `pages` and `items_per_page` are added to
  the response when `page` is sent). Each `data[]` item has an integer
  `id`, `email`, display fields, `role` `admin|external|user` (`external`:
  "can only access the files given by the others roles") and `status`
  `active|deleted_kept|deleted_removed|deleted_transferred|deleted_transferring|locked|pending`.
  `GET /2/drive/{d}/users/{user_id}` reads one user.
- D6 — `GET /2/drive/{d}/users/invitation` lists the drive's invitations
  (admin role required), with the same pagination and a `status` filter;
  each `data[]` item has an integer `id`, `type` `file|user`, `file_id`,
  `status` `accepted|cancelled|pending|rejected` (the filter's enum also
  has `expired`), `is_valid`, `email` and `url`.
- D7 — `POST /2/drive/{d}/users` creates a drive user (`emails`, required
  `role` `admin|external|user`, `file_id`, `right`, `send_email`).
- D8 — `POST /2/drive/{d}/users/invitation/{id}/send` only refreshes and
  resends an existing invitation.

Public client source (Infomaniak `android-kDrive`, commit `a43d7f7`, read
2026-12-03): the share dialog sends `emails`, `user_ids` and `team_ids` with
`right`; `user_ids` come only from the members of the sharer's own drive; the
access listing model has `id`, `right`, `status` (`active`, `pending`, …) and
`email`. This is source, not a measurement.

Assumed in v1 (unmeasured; every consequence fails closed and the first Real run
decides): an e-mail invitation from B to an existing kDrive user A may stay
`pending` until A accepts it (v1 only); the user ID of an accepted access
equals A's bound actor (M1; v1 only, v2 takes A's user ID from B's drive
user listing); A sees B's drive in its init as `external` with the same
drive ID B sees; the access routes accept the drive-scope token; revocation
removes A's visibility without delay; the `id` of a `user` entry in a file's
access listing is a user ID (D1 also shows a separate `access.id`); the
owner B appears in its own folder's access listing as a `user` entry.

Assumed in v2 (unmeasured; each consequence fails closed; items marked "v2
only" are dropped by v3): the `id` of a D5 drive user is the user ID that
`access/users` takes and that equals A's bound actor (v2 only; v3 checks
it when A is listed, BR-476 v3); B's drive user listing holds exactly B
(`admin`) and A (`external`), both `active` (v2 only; M8 contradicts it);
`access/users` accepts A as an External user of B's drive and grants
access without acceptance (M6, third observation); the per-run revocation
by `b-access-delete` has the effect of the web UI's "Cancel the sharing"
(M7): A stays an External user of B's drive after it (v2 only; M8
contradicts it); the D6 listing holds no `pending` entry once A accepted
(v2 only); `per_page=100` is accepted on D5 and D6; B's drive may stay in
A's init as `external` after revocation.

Assumed in v3 (unmeasured; each consequence fails closed): `access/users`
accepts A's bound actor in `user_ids` and grants A access without
acceptance whether or not A is listed among B's drive users (M7 shows it
in the web UI only; a 4xx or `result` `false` is `refused`, B `not
qualified`); A's bound actor has integer form (BR-476 v3); the `id` of the
A `user` entry in the access listing equals the user ID sent (`actorMatch`);
each D6 entry carries `file_id` as a JSON integer naming the shared file
(an entry without it fails closed); B's own `admin` entry is `active`.

Current standing after M9/M10: API share and A direct readability have
been observed with A absent from B's user listing. Received-list presence
is conditional, not a qualification premise. In particular M10 invalidates
A's precondition listing as proof of absence of earlier B shares while A
is not a drive user. BR-476 v3 check 4 detects listed contradictions only;
`preconditions: met` does not prove that no earlier B share exists.
B-side bounds are check 1 (no live marker child), check 3 (no invitation
on marker/root/Private), and prior cleanup's exact post-purge 404 plus
classified run-like trash residue (BR-478 v4). They do not form a complete
current inventory of all old B shares or trash: no new preflight trash
scan is added. Owner setup/recovery bounds state outside the marker.
Historical assumptions above
remain provenance; denial timing, real control-listing metadata and v5 cleanup
success remain unmeasured. M10 measured exact-proof disposal on B twice,
without control listings; it does not qualify the v5 cleanup procedure.
D-58-23/24 bound these risks and fail closed.

## Scope

| Deliverable | Rules | Acceptance |
| --- | --- | --- |
| Two-secret boundary and B setup states | BR-015 v12, BR-461 v5, BR-463 v3 | AC-01, AC-02 |
| A inventory tolerating B's shared drive | BR-465 v5 | AC-03 |
| B boundary, identity and distinctness | BR-475 v2 | AC-04 |
| Sequencing, preconditions and A's user ID | BR-476 v3 | AC-05 |
| Share by user ID and A-side visibility | BR-464 v4, BR-477 v4 | AC-06 |
| Revocation and cleanup proof | BR-478 v4 | AC-07 |
| Call reservations and time caps | BR-467 v5, BR-463 v3 | AC-01, AC-08 |
| Schema v6 and B failure status classes | BR-472 v6, BR-474 v3 | AC-09 |
| Whole-procedure rehearsal including B | BR-470 v2 (unchanged) | AC-10 |
| Owner setup docs, records and result status | BR-471 v6 | AC-11 |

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
- Automated acceptance of an invitation by A (D-58-4, D-58-14).
- The e-mail invitation route `…/access/invitations` (M5), drive user
  creation `POST /2/drive/{d}/users` (D7), invitation resend (D8),
  `b-invitation-delete`, and any API change of B's drive users (A's
  membership in B's drive is neither required nor changed by the run).
- Teams, public links on B's drive, `manage` right, `user_info` scope, and
  any B access to A's drive.

Also excluded: schedule, release gating, `release.yml`, OAuth login of A or B,
rate-ceiling discovery, and broad trash or drive clean-up.

## Business rules

### Versioned rules

- **BR-015 v12** (from v11) — All v9 clauses remain, except the admitted
  provider-secret references: exactly `ACCEPTANCE_A_TOKEN` and
  `ACCEPTANCE_B_TOKEN`, each admitted only in BR-463's protected runtime
  provisioning, run and finalizer steps of the `real-acceptance` job.
  One additional workflow is admitted only at path
  `.github/workflows/share-diagnostic.yml` and only when its entire parsed
  value equals `DIAGNOSTIC_WORKFLOW` in `scripts/share-diagnostic/workflow.ts`
  at base main `5f91049` (the exact pinned form, unchanged by v5). The
  parsed form is independently pinned by SHA-256
  `ed5d24165b0de5296f2f99feb5f8ea252da7580df3796e872e3ff78d0d78eac6`:
  canonical UTF-8 JSON, recursively lexicographically sorted object keys,
  array order preserved, no whitespace or trailing newline. Policy checks
  the workflow and TS constant against this frozen digest, never just against
  each other. Changing both together fails; changing the pin requires a
  versioned policy change. This
  includes main-only dispatch, protected `real-acceptance`, shared fixture
  concurrency, pinned checkout and upload, and exactly the two tokens in
  its sole diagnostic runtime step. No partial match, extra key, altered
  action pin, event, guard, step, permission or secret placement passes.
  It remains a measurement tool, confers no qualification, and does not
  extend BR-463 to the diagnostic. Changes under `scripts/share-diagnostic/`
  are security-sensitive and require a strongest-tier decision pass on the
  spec before freeze and on the code before merge, each after strong-tier
  approval. Outside these two exact contexts,
  either token in another job, workflow or event (including
  `pull_request`), and any other B or identity secret reference
  (`ACCEPTANCE_A_EMAIL` included), is rejected. Verified by: AC-01;
  `TestBR015_v12_acceptance_secret_policy`.
- **BR-461 v5** (from v4) — The protected provider secrets are
  `ACCEPTANCE_A_TOKEN` (synthetic account A) and `ACCEPTANCE_B_TOKEN`
  (synthetic account B), both `drive` scope only. No other identity,
  e-mail, user ID, drive, selector, prefix or state secret, input or
  variable is accepted. The B setup state `bSetup` is `absent` (no B token)
  or `present` (B token present). The launcher checks presence privately
  and emits only the `bSetup` enum; only `present` makes the B token
  available to B work; `absent` makes zero B calls and zero A-side B calls,
  and B reports `pending setup`.
  The A-token rules of v2 (missing token refusal, `tokenLost` on the first
  unexpected 401 of a repository-observed route, candidate-route 401 as
  `not qualified`, deliberate-denial exemption) apply to each token
  separately on its own calls. Every A-side read that targets B's drive
  (BR-477 v2's item read and BR-478 v2's denial read) is exempt from A
  `tokenLost`: before revocation its 401, 403 or 404 gives `aVisibility:
  absent` (B `not qualified`); after revocation its 401, 403 or 404 is the
  expected denial, but alone cannot prove revocation. After the accepted
  probe denial, BR-478 v4 requires one A init 2xx to establish token liveness;
  its 401 is A `tokenLost`, without the item-local exemption. A `tokenLost`
  stays for A's init and A's
  precondition `shared_with_me`; the post-share informational read is exempt. A `tokenLost` on A stops every further non-cleanup call
  of both accounts. After B's first write it makes B `failed`; B's cleanup
  still runs with B's token only and sends no A call (BR-478 v2 step 7 is not
  sent), and cleanup is `unresolved`. A B fault bars only later B probe
  calls and A-side B reads; BR-478 v2 cleanup still runs for any B intent that
  reached dispatch; A's phase-1 calls, A's cleanup and their results
  continue unchanged. The exception is a B `tokenLost`: after it no B call
  is sent (BR-478 v2 cleanup and the finalizer included), and `cleanup` is
  `unresolved` if a B write intent reached dispatch, otherwise `not-run`.
  A B fault is a B `tokenLost` (B `failed`), a B init that times
  out, errors, answers a non-2xx other than 401 or 429, or returns a
  snapshot BR-475 v2 does not qualify (`boundary: refused`, B `not qualified`),
  or a BR-475 v2 or BR-476 v2 B-side refusal (B `not qualified`, except
  BR-475 v2's distinctness failure and BR-476 v2's `actorMatch: no`, B
  `failed`). A 429 on any
  call, B init included, stays a BR-467 v2 429 for the whole run. Each
  `tokenLost` emits the v2 diagnostic unchanged; `tokenLostAccount` records
  `A`, `B` or `both`. After the share, A's informational `shared_with_me` read also
  exempts 401 from `tokenLost`: it gives `aListing: unverified` only.
  The precondition listing retains its existing 401 behavior. A 429 on
  any listing still invokes the run-wide rate-limit rule. Verified by: AC-02;
  `TestBR461_v5_two_secret_admission_and_b_setup`.
- **BR-463 v3** (from v2) — All v1 clauses remain, except the
  `real-acceptance` job timeout is 55 minutes, its qualification run step
  (`make real-acceptance MODE=qualification`) has `timeout-minutes` 35 and
  its finalizer step (`make real-acceptance-finalize`) keeps
  `timeout-minutes` 5 (BR-467 v5). Verified by:
  AC-01, AC-08; `TestBR463_v3_closed_qualification_workflow`.
- **BR-464 v4** (from v3) — All v3 clauses remain; the closed mutation table
  is extended only by BR-477's and BR-478's B table, whose rows target B's
  drive and B's single disposable folder only. Verified by: AC-06;
  `TestBR464_v4_closed_mutation_tables`.
- **BR-465 v5** (from v4) — All v2 clauses remain, except A's inventory
  predicate: A's complete init snapshot contains exactly one drive whose role
  is not `external` (A's drive, on which every A write and marker lookup
  happens) plus zero or more drives of role `external`, which A never reads,
  probes or writes in phase 1. With `bSetup` `present` and B's drive ID
  known from a qualified B init of this run (BR-475 v2), at most one
  `external` drive is admitted and its ID must equal B's drive ID. With
  `bSetup` `absent` (A may stay an External user of B's drive once B's secret
  is removed), or with `bSetup` `present` and B's drive ID unknown (a B init
  fault, BR-461 v4), A applies the v2 sole-drive rule to its non-`external`
  drive and tolerates every received `external` drive without reading it:
  neither a missing B secret nor a B fault refuses A. Any other `external`
  drive, a missing or non-string role, or zero or two non-`external` drives
  refuses before any write. Verified by: AC-03;
  `TestBR465_v5_inventory_with_b_external_drive`.

- **BR-467 v5** (from v4) — All v2 clauses remain (including at most 50
  requests per rolling 60 seconds across all tokens combined, 1,200 ms
  spacing, 5,000 ms timeout, 6,200 ms per reserved attempt), except two:
  the v2 phase-1 allocation table is replaced by the table below, and the
  v2 time sentence is replaced by: preparation is at most 10 minutes, the
  operator step `timeout-minutes` 35 (2,080,000 ms rounded up), the
  runtime finalization step `timeout-minutes` 5, plus 5 minutes of job
  overhead margin: runtime job 55 minutes; isolated evidence job 5
  minutes. Allocation table:

  | Allocation                                            | Attempt cap | Time cap                                |
  | ----------------------------------------------------- | ----------- | --------------------------------------- |
  | A identity/enumeration, anchor and A-only probes (v2) | 128         | 900,000 ms incl. 60,000 ms quiet start  |
  | A probe cleanup and final verification (v2)           | 48          | 600,000 ms                              |
  | B probes, including A-side B reads and reconciliation | 60          | 420,000 ms                              |
  | B cleanup and final verification                      | 16          | 160,000 ms incl. 60,000 ms quiet period |
  | Whole operator                                        | 252         | 2,080,000 ms                            |

  The B rows are reserved only when `bSetup` is `present` and never increase
  the A rows; unused B reserve never increases any probe cap. The operator
  and the finalizer share the B cleanup row's 16 attempts (BR-478 v2). Every B route
  and A-side B read is a JSON API call with a hop maximum of 1: a redirect is
  never followed. Redirects fail the relevant proof (`not qualified` on
  a candidate route; `uncertain` on `b-share`); on the informational A
  listing only they give `aListing: unverified` without failing B.
  The B probe worst case is: B init 1; B marker discovery 18;
  marker children 1; drive users 1; drive invitations 1; A precondition
  listing 4; folder create/reconciliation/read-back 3; share 1; access
  listing 1; informational A listing 4; A direct item read 1; revocation
  1; access listing 1; A denial reads 12; post-denial A init 1 — 51 attempts. There is no
  revocation listing read by A. The 60-attempt probe reserve covers these
  attempts with 9 attempts of margin; it cannot borrow cleanup attempts.
  The same 12 denial-read slots and 60,000 ms window cover retries after
  timeout, transport error or 5xx as well as exact-folder 2xx; they grant
  no extra reads or time. A 429 or contradiction is never retried.
  The 60,000 ms denial window includes all its waits and reads; conservatively
  51 × 6,200 + 60,000 = 376,200 ms fits the 420,000 ms B probe cap.
  Cleanup worst case: access listing 1, access delete 1, access listing 1,
  trash 1, exact trash read 1, positive-control reads 2, exact trash read 1,
  purge 1, exact 404 read 1, invitations 1, A final denial read 1 — 12
  attempts; uncertain-create recovery adds at most 2, making 14.
  For the operator plus one finalizer pass, persist every completed read's
  result (failures included), proof, step cursor and charged reservation
  before the next dispatch; never re-read completed access/control/invitation/
  denial diagnostics. A lost read may be charged without a saved result:
  at most one such interrupted read is repeated, never a mutation. Before
  an unsent purge, the finalizer makes one fresh exact trash identity read,
  even if the operator saved its step-5 re-read; it supersedes that read.
  Resume missing purge-path work first (folder recovery, trash proof, fresh
  exact validation, unsent purge or uncertain-purge verification, exact 404). The finalizer keeps the step (1)–(7) order: "first" reserves
  capacity for purge-path work, it never reorders steps. A missing step-2
  access delete is sent once, before the trash, only when the journal user
  ID is known and the reserve left after it still covers the remaining
  purge path; otherwise it stays unsent and prevents `clean`.
  Reserve all remaining mandatory purge-path attempts/time before spending
  anything on missing diagnostic reads; read each remaining diagnostic at
  most once only if that reserve remains. An interrupted diagnostic may
  stay unresolved rather than consume disposal capacity. Saved failures
  remain failures; skipping a required diagnostic prevents `clean`.
  Thus the two-pass bound is 12 + 1 interrupted read + 1 fresh validation =
  14 attempts, or 14 + 1 + 1 = 16 with uncertain-create recovery. At full
  timeout these cost 86,800 or 99,200 ms; adding the one shared 60,000 ms
  quiet period gives 146,800 or 159,200 ms, both within 160,000 ms. Loss
  immediately before purge therefore cannot exhaust its reserve through
  repeated diagnostics. The finalizer never resets the counters, elapsed
  time or quiet-period state. No second finalizer pass is authorized.
  B init is charged to the B probe row even though
  it precedes A's writes. The whole operator cap is the sum of its rows.
  Verified by: AC-01, AC-08;
  `TestBR467_v5_direct_call_pacing_and_budget_bounds`.
- **BR-471 v6** (from v5) — All v3 clauses remain, plus: the docs give the
  owner's one-time B setup (section "Owner setup") and nothing else manual;
  no owner step makes or keeps A a user of B's drive; runtime success
  additionally requires `bSetup` `absent` with B `pending setup`, or
  `bSetup` `present` with B `qualified`; any other B result makes runtime
  unsuccessful and valid partial evidence stays publishable. B `qualified`
  never claims full acceptance or closes #87. The docs give the owner
  recovery for B: when B cleanup is `unresolved`, `revocation` is
  `not-proven`, (`share` is `granted`, `contradiction` or `uncertain`, and
  `revocation` is not `proven`), B is `failed` with `tokenLostAccount` `B`
  or `both`, `bQualification.preconditions` is `marker-check-failed`,
  `user-check-failed`, `invitation-check-failed` or `share-check-failed` (a
  BR-476 v3 refusal), or no summary is published after `bSetup` `present`,
  the owner, signed in as B, removes with "Cancel the sharing" every access
  other than B's own and every invitation on B's marker and on the
  disposable folders directly under it, and permanently deletes those
  folders, live or trashed, keeping the marker; in every case the owner
  then checks B's kDrive user management: any user other than B and A
  (External) and any team is removed; A, listed or not, is never re-added
  or re-invited for the run; when the run records `invitationListing`
  `entry-field` (an invitation without an integer `file_id`), whatever
  `preconditions` value it records, the owner also cancels every pending
  invitation in B's user management that is not tied to a file, and, for
  `invitationListing` `subtree`, every invitation on B's drive root or on
  `Private`; if the run after this recovery reports the same
  `invitationListing` value, no further owner attempt is made and a
  D-58-10 follow-up is opened. Signed in as A, the owner checks that A's
  shared-with-me view holds no item from B's drive and, if one remains,
  removes it with "Cancel the sharing" while signed in as B. Recovery is
  complete when the next run passes BR-476 v3's preconditions; the ticket
  records only "recovery done" and the date.
  Verified by: AC-11; `TestBR471_v6_records_and_result_status`.
- **BR-472 v6** (from v5) — Summary schema version 6 keeps every version-3
  field and adds: `results.B` widened to `pending setup | qualified |
  not qualified | failed | not run`; mandatory `bSetup` (BR-461 v5 enum);
  mandatory `tokenLostAccount` `none | A | B | both`; mandatory `bQualification`
  object with exactly these keys and closed enums:
  `boundary` `not-run | qualified | refused`;
  `identityBinding` (the A enum of v2);
  `distinctAccounts` `not-run | yes | no`;
  `share` `not-run | granted | pending | refused | uncertain | contradiction`
  (BR-477 v4);
  `actorMatch` `not-run | yes | no` (BR-476 v3);
  `aVisibility` `not-run | visible-write | visible-no-write | absent |
  unverified | contradiction`;
  `aListing` `not-run | listed | not-listed | contradiction | unverified`;
  `revocation` `not-run | proven | not-proven`;
  `denialClass` `none | 401 | 403 | 404` (strings, BR-478 v4);
  `disposal` `not-run | purged | uncertain | not-sent:b-token |
  not-sent:journal | not-sent:folder-proof | not-sent:trash-identity |
  not-sent:trash-proof | not-sent:purge-send |
  not-sent:budget` (BR-478 v4);
  `cleanup` `not-run | clean | unresolved`;
  `cleanupBlocker` `none | b-token | journal | folder-proof | access-check |
  trash-identity | trash-proof | trash-control | purge-send |
  purge-proof | invitation-check | a-denial | budget` (BR-478 v4);
  `preconditions` `not-run | met | marker-check-failed | user-check-failed |
  invitation-check-failed | share-check-failed` (BR-476 v3);
  `shareResult` `not-run | success | failure | other | missing`
  (BR-477 v4);
  `accessListing` `not-run | qualified | transport | http-4xx | http-5xx |
  shape | paging | entry-field | own-access-missing | own-access-multiple`
  (BR-477 v4);
  `listingForm` `not-run | array | keyed | other` (BR-477 v4);
  `userListing` `not-run | qualified | transport | http-4xx | http-5xx |
  shape | paging | entry-field | membership-count | membership-role-status |
  membership-admin-id` (BR-476 v3);
  `aListed` `not-run | listed | not-listed` (BR-476 v3);
  `invitationListing` `not-run | qualified | transport | http-4xx |
  http-5xx | shape | paging | entry-field | subtree` (BR-476 v3, BR-478 v4).
  `fieldPresence` gains `accessId`, `accessKind`, `accessRight`,
  `accessStatus` (D1 fields on the access listing), `sharedDriveId`
  (`shared_with_me` `data[].drive_id`), `capCanWrite`
  (`capabilities.can_write`), `userRole` and `userStatus` (D5 fields) and
  `invitationStatus` and `invitationFileId` (D6 fields), with v2 presence
  semantics. Runtime, checkpoints and publisher accept only version 6. They reject
  a missing new field, unknown enum, or `cleanupBlocker` inconsistent with
  `cleanup` as defined in BR-478 v4. They also reject `disposal` inconsistent
  with cleanup (`clean` requires `purged`, `not-run` requires `not-run`,
  `unresolved` forbids `not-run`), or `revocation: proven` with `denialClass:
  none`. `denialClass` records only the accepted probe denial, independently
  of the aggregated `b-item` metrics. `aListing` describes only the post-share
  read, never the precondition listing or a later listing. No
  e-mail, user ID, invitation ID, drive ID, folder ID or other file ID (an
  invitation `file_id` included), access entry or drive user `name`,
  `display_name`, `first_name`, `last_name` or `email`, invitation `url`
  or `key`, folder name, provider `message` or provider `result` text
  crosses the boundary (the enums above carry only classes); canaries
  include each e-mail value a provider Double returns and its trimmed
  lowercase form. `results.B` is `qualified` only when all of these hold:
  `boundary` `qualified`, `distinctAccounts` `yes`, `preconditions` `met`,
  `actorMatch` `yes`, `share` `granted`, `aVisibility` `visible-write`,
  `revocation` `proven`, `cleanup` `clean`, `tokenLostAccount` `none`, and
  `aListing` `listed`, `not-listed` or `unverified`, `cleanupBlocker`
  `none`, `disposal` `purged`, `denialClass` `401`, `403` or `404`, and
  no 429 in the run (every metric's `rateLimited` count is 0). Runtime,
  checkpoints and publisher reject any summary that claims `qualified`
  with any other combination. The implementation extends the closed metric
  route alias list with fixed aliases for each B route (B's init, B's
  marker, item and trash reads, the access listing, the drive user listing,
  the drive invitation listing and the five B write aliases of BR-474 v3)
  and for A's `shared_with_me`, and names each of them in the code; no
  other alias is accepted. Verified by: AC-09;
  `TestBR472_v6_b_schema_and_canaries`.
- **BR-474 v3** (from v2) — All v1 clauses remain; the allowed
  `mutationFailureStatus` keys add exactly BR-477 v2's and BR-478 v2's B
  aliases `b-directory`, `b-share`, `b-access-delete`, `b-trash`,
  `b-trash-purge`. A 2xx `b-share` response whose `data[]` does not hold
  exactly one item with `result` the JSON boolean `true` is a failed
  attempt classed `other`. The v1 bodyless-DELETE exception extends to
  `b-trash`, `b-trash-purge` and `b-access-delete`: a 2xx with an empty
  body (204 included) on them is not a failed attempt, and the deletion's
  effect is decided solely by BR-478 v2's following reads. Verified by:
  AC-09; `TestBR474_v3_b_mutation_failure_status_class`.

BR-460 v1, BR-462 v2, BR-466 v3, BR-468 v1, BR-469 v2, BR-470 v2,
BR-473 v1, BR-464 v4, BR-465 v5, BR-471 v6, BR-474 v3, BR-475 v2 and
BR-476 v3 retain their rules. References in retained rules to BR-461 v4,
BR-467 v4, BR-472 v5, BR-477 v2/v3 and BR-478 v2/v3 resolve to the v5
versions specified here for this feature; specifically, BR-478 v4 replaces the
listing-based visibility/revocation/cleanup predicates and its B-only trash
control override supersedes BR-466's per-entry prerequisite at that step.

### New rules

- **BR-475 v2** (from v1) — B's boundary and identity use BR-465 v2's predicates on B's
  token unchanged: B's init snapshot holds exactly one drive (no `external`
  drive); one live directory `kdrive-mcp-acceptance-marker` exists among the
  direct children of B's root or of B's `Private` folder; B's actor is the
  marker's `created_by`, bound by the read-back of B's first confined create
  (BR-477 v2's folder). B's drive ID must differ from A's drive ID before any B
  write, and B's bound actor must differ from A's bound actor before the
  share (BR-477 v2); equality reports `distinctAccounts: no`, B `failed`, and
  disposes only the proven B folder. A B init fault (BR-461 v4) or any
  BR-465 refusal on B reports `boundary: refused` and B `not qualified` with
  zero B writes; A's calls and results are unaffected. A B init 429 is
  not a B init fault: it is a run-wide BR-467 v2 429, `boundary` stays
  `not-run` and B is `not run` (BR-476 v2). Verified by: AC-04;
  `TestBR475_v2_b_boundary_identity_and_distinctness`.

- **BR-476 v3** (from v2) — With `bSetup` `present`, B's init runs after
  BR-460 admission and before A's first write; all other B work runs after
  A's probe phase and A's cleanup end. B writes start only if A's
  `identityBinding` is `init-match` or `first-create-bound`, no 429,
  contradiction or `tokenLost` occurred, B's boundary is qualified, and
  these four checks pass, in this order:
  (1) _marker check_: B's marker has zero live direct children (one
  complete page with `has_more` false and no entry);
  (2) _user check_: A's user ID has integer form, and B's drive user
  listing (`GET /2/drive/{dB}/users`, candidate, query exactly
  `page=1&per_page=100`) is qualified, holds one or two entries, exactly
  one of them with `role` `admin`, `status` `active` and an `id` that,
  normalized with `String()`, equals B's verified marker's normalized
  `created_by`, and any other entry has `role` `external`, any `status`,
  and `actorMatch` `yes`;
  (3) _invitation check_: B's drive invitation listing
  (`GET /2/drive/{dB}/users/invitation`, candidate, query exactly
  `page=1&per_page=100`) is qualified and holds no entry, whatever its
  `status`, whose `file_id` equals B's marker ID, the ID of a live direct
  child of the marker (check 1 proved there is none), B's drive root ID or
  the ID of B's `Private` folder when it exists (both known from B's marker
  discovery, no extra call);
  (4) _share check_: A's complete `shared_with_me` listing (at most 4
  pages, BR-465 v2 page predicate) contains no item whose `drive_id`
  equals B's drive ID.
  _A's user ID_ is A's bound actor: the verified marker's `created_by` that
  BR-465 v2 binds to A's token in the A phase (`init-match` or
  `first-create-bound`). It has _integer form_ when it is a positive safe
  JSON integer, or a string that is the canonical decimal form
  (`^[1-9][0-9]*$`) of a positive safe integer; it is then kept private as
  that JSON integer. No other source (B's drive user listing, the e-mail,
  the access listing, a user read) is used. When A's user ID lacks integer
  form, check 2 fails after its read with `actorMatch` `not-run`.
  _Drive listing predicate_ (checks 2 and 3, and BR-478 v3 step 6): the
  listing is qualified only when it answers 2xx with a JSON body whose
  `data` is an array of fewer than 100 entries; `has_more`, if present, is
  `false`; `page`, if present, is 1; `pages`, if present, is 0 or 1;
  `total`, if present, equals the number of entries; `items_per_page`, if
  present, is greater than the number of entries; no `cursor` or `next`
  key appears at the top level; and every entry is an object with, on the
  user listing, an integer `id`, a string `role` and a string `status`, and,
  on the invitation listing, a string `status` and a JSON integer
  `file_id`. No other invitation field is read. Any other answer or shape
  is unqualified.
  _actorMatch_ compares, normalized with `String()`, A's user ID, when it
  has integer form, with (a) the `id` of the `external` entry of check 2's
  listing, when that listing passes the predicate, holds two entries and its other entry is
  the `admin` entry above, and with (b) the `id` of the single A `user`
  entry of BR-477 v3's access listing after the share, when that listing
  is qualified and holds exactly one A entry, of kind `user`. It is `no`
  when a made comparison differs, `yes` when at least one comparison was
  made and each matched, else `not-run`. A `no` from (a) fails check 2; a
  `no` from (b) is BR-477 v3's `contradiction`.
  When check 2 fails for any cause other than a 429 or a `tokenLost` (`actorMatch` `no` included), B still makes zero writes; check 3's read is still sent once, for its diagnostic only; check 4 is not sent, and `preconditions` keeps naming the user check. A 429 on that diagnostic read applies BR-467 v2's 429 handling and records `invitationListing: http-4xx`, while `preconditions` (`user-check-failed`) and B's outcome still come from check 2. In every case B makes zero writes and reports: `not run` for an A-side cause
  (A identity not bound, a 429, an A-phase contradiction or an A
  `tokenLost`); `failed` for a B `tokenLost` or `actorMatch` `no`; `not
  qualified` with `boundary: refused` for any other B-side cause (B
  boundary refused, a live marker child, A's user ID without integer form,
  a user listing holding another user or not holding B as its single
  `admin`, an invitation on the marker, on a live marker child, on B's drive root or on `Private`, an
  invitation entry without an integer `file_id`, a pre-existing share from
  B's drive, or a check that does not prove their absence).
  `bQualification.preconditions` is `not-run` when `bSetup` is not
  `present`, an A-side cause, B's boundary refusal or a BR-475 v2
  distinctness failure prevents the checks, or a 429 or a `tokenLost` of
  either account occurs before the four checks complete; otherwise it
  names the first failing check, `marker-check-failed`,
  `user-check-failed` (an unqualified listing, another membership, A's
  user ID without integer form, or `actorMatch` `no`),
  `invitation-check-failed` or `share-check-failed`, and is `met` when all
  four pass. `aListed` is `listed` when check 2 passes with two entries,
  `not-listed` when it passes with B's entry only, else `not-run`.
  `userListing` and `invitationListing` describe check 2's read and the
  first of check 3's and BR-478 v3 step 6's reads that is not qualified,
  else the first read: `not-run` when no read was sent; `transport` for a
  timeout, a transport error, a redirect (never followed) or any other
  non-2xx status outside 4xx and 5xx; `http-4xx` for a 4xx (a 429
  included); `http-5xx` for a 5xx; on a 2xx, the first failing check in
  this order: `shape` (body not JSON, or `data` not an array), `paging` (a
  paging key failing the predicate, or 100 or more entries),
  `entry-field` (an entry failing the entry predicate), then, on the user
  listing, `membership-count` (zero entries, or more than two),
  `membership-role-status` (not exactly one entry with `role` `admin` and
  `status` `active`, or another entry whose `role` is not `external`) and
  `membership-admin-id` (the `admin` entry's normalized `id` is not B's
  marker's normalized `created_by`), or, on the invitation listing,
  `subtree` (an entry whose `file_id` is B's marker, a live marker child,
  B's drive root or B's `Private` folder in check 3, or the run's folder in BR-478 v3 step 6); `qualified` when
  every check passes. Verified by: AC-05;
  `TestBR476_v3_b_sequencing_and_preconditions`.

- **BR-477 v4** (from v3) — B creates one run-unique folder directly under
  its verified marker (`b-directory`: `POST /3/drive/{dB}/files/{marker}/directory`,
  observed route) and sends exactly one share (`b-share`:
  `POST /2/drive/{dB}/files/{folder}/access/users?lang=en`, candidate, body
  exactly `{"user_ids": [<A's user ID>], "right": "write"}`, A's user ID
  being BR-476 v3's (A's bound actor in integer form, after the four
  checks pass, whether or not A is listed among B's drive users), carried
  as a JSON integer), never resent. The
  `b-share` intent records A's user ID privately in B's journal before
  dispatch (an account identifier under BR-462 v2, BR-466 v3).
  Unless the share answered 429, B then reads the access listing
  `GET /2/drive/{dB}/files/{folder}/access` (candidate) once.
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
  required, else the listing is unqualified. Every other entry is an A
  entry. _Mapping._ After a 2xx share response whose single `data[]` item
  has `result` the JSON boolean `true`, a qualified listing decides:
  exactly one A entry, of kind `user`, `id` equal to A's user ID, right
  `write` and status `accepted` or `active`, is `granted`. Exactly one A
  entry of kind `user` with A's user ID, right `write` and status
  `pending` gives `pending` and B `not qualified`. Zero or several A
  entries, an `invitation` or `team` entry, another `id`, another right or
  another status is `contradiction` and B `failed` (a single A `user`
  entry with another `id` also gives `actorMatch` `no`, BR-476 v3). A 2xx single item
  with `result` the JSON boolean `false`, or a 4xx (a 401 included, as a
  candidate route), is `refused` and B `not qualified`; after `refused`, a
  qualified listing that holds an A entry turns `share` into
  `contradiction` and B `failed`; BR-478 v4's cleanup handles that entry
  from its own listing 1 (step 2), and any A entry left in listing 3 makes
  cleanup `unresolved`. A timeout, transport error, 5xx, redirect (never
  followed), any other non-2xx status outside 4xx and 5xx, or 2xx body
  without exactly one `data[]` item or whose single item's `result` is not
  a JSON boolean, is `uncertain`, settled by the same single listing read:
  an A entry of kind `user` with A's user ID, right `write` and status
  `pending` gives `pending`, no A entry leaves `uncertain`, both B `not
  qualified`; any other A entry is `contradiction`, B `failed`. A 429
  follows BR-467 v2: `uncertain`, no further B probe call, B `not
  qualified`. An unqualified listing after a success or `uncertain` send
  gives `uncertain` and B `not qualified`. After `granted`, A reads the unscoped
  `GET /3/drive/files/shared_with_me` (at most 4 pages) for information,
  then reads `GET /3/drive/{dB}/files/{folder}` with `with=capabilities`,
  alias `b-item`, using A's token even when the listing is empty or
  unverified (unless a run-wide stop forbids calls).
  `aListing` describes that single post-share listing: `listed` for one
  exact folder of B's drive, type `dir`; `not-listed` for a complete
  qualified listing with no item of B's drive; `contradiction` for a
  duplicate item or a listed item of B's drive with a different folder
  ID or type; `unverified` for transport, timeout, redirect, non-2xx,
  malformed or incomplete pages (including missing identity fields);
  `not-run` if not sent. Well-formed contradiction evidence on a fetched
  page is sticky even if a later page fails. No scoped listing is used.
  `listed`, `not-listed` and `unverified` do not decide visibility or B's
  qualification; a listing 401 is informational (BR-461 v5), while a 429
  retains its run-wide stop. A real listing contradiction overrides the
  direct-read result with `aVisibility: contradiction`, B `failed`.
  Otherwise `visible-write` requires a 2xx direct read with exact integer
  folder ID and B drive ID, type `dir`, and
  `capabilities.can_write === true`. An exact folder without that strict
  boolean true is `visible-no-write`, B `not qualified`. Direct-read
  401/403/404 is `absent`, B `not qualified`, never A `tokenLost`.
  A well-formed mismatching ID, drive or type is `contradiction`, B
  `failed`; missing or ill-typed identity fields or any other answer is
  `unverified`, B `not qualified`. Cleanup always runs after dispatch.
  _Diagnostics._ `shareResult` is `not-run` when no share answered 2xx
  (not sent, 4xx, 5xx, 429, redirect, other non-2xx, timeout or transport
  error); on a 2xx it is `missing` when the body has not exactly one
  `data[]` item or that item has no `result`, else `success` for the JSON
  boolean `true`, `failure` for the JSON boolean `false`, and `other` for
  any other value. `accessListing` and `listingForm` describe the first
  access listing of the run (BR-477 v4's or BR-478 v4's) that is not
  qualified, else the first listing read. `accessListing` is `not-run`
  when no listing was sent; `transport` for a timeout, a transport error, a
  redirect (never followed) or any other non-2xx status outside 4xx and
  5xx; `http-4xx` for a 4xx (a 429 included); `http-5xx` for a 5xx; on a
  2xx, the first failing check in this order: `shape` (body not JSON, or
  `data` neither form of the listing predicate), `paging` (a `has_more`
  other than `false` or a paging key), `entry-field` (an entry failing the
  entry predicate), `own-access-missing` (no `user` entry with B's bound
  actor), `own-access-multiple` (several); `qualified` when every check
  passes. `listingForm` is `array` or `keyed` when that listing's 2xx
  `data` has one of the two forms of the listing predicate, `other` for
  any other 2xx body, and `not-run` when that listing did not answer 2xx.
  Verified by: AC-06; `TestBR477_v4_b_share_and_a_visibility`.
- **BR-478 v4** (from v3) — After `visible-write`, B sends one
  `b-access-delete` (`DELETE /2/drive/{dB}/files/{folder}/access/users/{user_id}`),
  using A's user ID from the qualified access entry and the journaled share
  intent. Revocation is `proven` only if the next B access listing is
  qualified with only B's own access and A's direct `b-item` read of the
  exact shared folder on B's drive returns HTTP 401, 403 or 404. These
  statuses are expected item-local denial (never A `tokenLost`), not proof
  of token validity elsewhere. After accepting the first such denial, send
  exactly one A init on A's repository-observed route, charged to the B probe
  row. Revocation additionally requires that read to return 2xx; otherwise
  it is `not-proven`, B `failed`. A 401 on this init sets A `tokenLost` under
  BR-461 v5; timeout, transport, redirect or any other non-2xx cannot prove
  liveness, and 429 retains the global stop. Init snapshot membership never
  proves revocation. The liveness read follows the accepted denial, outside
  the denial window, and is not polled or repeated by the finalizer.
  `denialClass` starts `none`, becomes `401`, `403` or `404` only for that
  first accepted probe denial, and is never overwritten by visibility or
  cleanup step-7 reads sharing the `b-item` alias. It reports the denial
  even if liveness or B access proof fails. `revocation: proven` requires a
  non-`none` `denialClass` and the post-denial liveness success; no other
  status proves denial. Starting
  after the delete settles, a single 60,000 ms monotonic window allows at
  most 12 denial reads: first as soon as the access listing settles,
  subsequent dispatches at least
  5,000 ms apart, each timeout min(5,000 ms, remaining window), no dispatch
  at or after the deadline. Stop on the first denial; retry an exact-folder
  2xx, timeout, transport error or 5xx within these same 12 reads and
  60,000 ms, without resetting either bound. A mismatching identity is a
  contradiction and is never retried; malformed data, other HTTP status,
  429 or exhaustion of either bound gives `not-proven`, B `failed`;
  global stop rules still apply and 429 is never retried. The
  access listing's failure is retained, never retried into success. No
  shared-with-me presence/absence or init snapshot proves revocation.
  Cleanup runs after every dispatched B intent, using one shared operator/
  finalizer reserve of 16 attempts and 160,000 ms (BR-467 v5). No journal
  mutation intent is dispatched twice; saved proof and dispatched intents
  survive operator loss. A fresh cleanup access-delete intent is allowed
  after probe revocation only for the single matching A user still listed.
  Cleanup user ID comes solely from the share intent, never a drive user
  read. Missing journal user ID after a share forbids access deletion and
  prevents `clean`; no share intent means no access deletion is needed.
  If creation was uncertain and no folder ID is saved, recover only the
  sole exact journal-name/creator child under the verified marker using
  one bounded page and exact read, charged to the remaining reserve; no
  unique proven match leaves `folder-proof` and authorizes no deletion.
  Ordered steps are: (1) B access listing; (2) delete the sole matching A
  `user` access if present; (3) B access listing; (4) trash the proven run
  folder once, exact trash read, filtered then unfiltered trash control;
  (5) exact trash re-read, purge once, exact trash read requiring 404;
  (6) B invitation listing; (7) A direct `b-item` denial read, once, with
  the same 401/403/404 predicate. There is no cleanup A listing requirement.
  Steps 1–3 classify every failure, including post-delete/trash access
  4xx, and cannot prevent steps 4–7. An unqualified listing or multiple,
  mismatching, invitation or team entries forbids step 2; no drive-user
  mutation is allowed. A B observed-route 401 still stops B calls; a
  candidate access-route 401 is only `accessListing: http-4xx`.
  Trash proof requires the exact item's integer ID, B drive ID, marker
  parent ID, exact journaled run name, type `dir`, status `trashed`, and
  bound B creator to agree. Missing fields are unverified, conflicting
  well-formed fields from an exact read are `trash-identity` contradiction.
  Until exact trash proof, no purge is allowed. The positive-control reads retain
  BR-466 v3's bounds and never authorize another target. For this single
  already-proven B folder, unrelated trash entries, an unsupported filter,
  incomplete control pages or unavailable control metadata are classified
  diagnostics, not prerequisites for purge. This explicitly overrides
  v3's whole-list per-entry gate for B only; A's BR-466 contract is unchanged.
  Control-derived contradictions, including duplicate entries for the run's
  folder or well-formed fields disagreeing with its proven identity, block
  `clean` only as `trash-control`; they never veto purge of the exact-proven
  item. Other run-like residues cannot be adopted or purged and also
  prevent `clean` as `trash-control`.
  After exact trash proof and the step-5 exact re-read, send `b-trash-purge`
  unless an exact read establishes `trash-identity`, B credentials
  are lost, persistence cannot record intent, or cleanup attempts/time are
  exhausted. Failed access or invitation/listing diagnostics alone never
  suppress it. Persist proof before dispatch; an uncertain purge is never
  resent, only checked by the exact read for 404. A finalizer reuses saved
  proof but still validates the exact target before an unsent purge. It
  resumes exactly as BR-467 v5 specifies: completed results are persisted
  and skipped, purge-path work has priority, at most one interrupted read
  and one fresh target validation add attempts across the two passes.
  `clean` requires listing 3 qualified with only B's own access, valid
  journal user ID if shared, proven trash/purge with exact 404, qualified
  invitation listing with no run-folder entry and integer `file_id` on
  every entry, A's final direct denial, and no known contradiction or
  other run residue. Other-file invitations are tolerated at any status.
  Anything else is `unresolved`, B `failed`, with BR-471 v6 owner recovery.
  After A `tokenLost`, B disposal continues but step 7 is skipped and
  cleanup unresolved; after B `tokenLost`, no B call is made and cleanup
  is unresolved if an intent dispatched, otherwise `not-run`.
  Mandatory `cleanupBlocker` is `none` iff cleanup is `clean` or `not-run`;
  otherwise it names the earliest unsatisfied proof in this fixed order:
  `b-token`, `journal`, `folder-proof`, `access-check`, `trash-identity`,
  `trash-proof`, `trash-control`, `purge-send`,
  `purge-proof`, `invitation-check`, `a-denial`, `budget`. A budget refusal
  is `budget` when no earlier proof failed; an unsent mutation caused by
  persistence is `journal`. Mandatory `disposal` reports independently of
  `cleanupBlocker`:
  `not-run` iff no B write intent dispatched; `purged` iff exact post-purge
  404 proves removal; `uncertain` iff purge dispatched but removal is not
  proven; otherwise `not-sent:<cause>`, where cause is exactly one of
  `b-token | journal | folder-proof | trash-identity |
  trash-proof | purge-send | budget`. For multiple blockers choose the first
  in that order among actual causes that prevented purge dispatch; missing
  proof due solely to a budget refusal is `budget`, not `trash-proof`.
  `not-sent:trash-identity` names only a contradiction from an exact read,
  never control-listing data. Access, invitation and control diagnostics
  cannot mask this field. Cleanup `clean` requires `disposal: purged`; `not-run` requires `disposal: not-run`.
  Every step catches unexpected exceptions and records its closed failure:
  steps 1–3 `access-check`; folder recovery `folder-proof`; trash send/exact
  trash validation `trash-proof` (an exact-read identity contradiction uses
  `trash-identity`); control parsing and control-derived contradictions
  `trash-control`; purge before dispatch `purge-send`; purge after dispatch or its verification
  `purge-proof`; step 6 `invitation-check`; step 7 `a-denial`. Credential,
  journal and reservation failures retain `b-token`, `journal` and `budget`.
  A throw never skips later independent steps, including the unfiltered
  control after a filtered-control throw; proof-dependent writes still
  require their proof. A control-parsing throw alone therefore does not
  suppress the step-5 exact read or purge. Only constants cross the sanitizer,
  never exception text, URLs, identifiers or provider bodies. Proof failures
  remain recorded even when later steps succeed. Verified by: AC-07;
  `TestBR478_v4_b_revocation_and_cleanup_proof`.
## Acceptance criteria

All tests run against the F-057 provider, GitHub-policy and evidence Doubles
in normal PR CI; no test calls the real provider.

- **AC-01** (BR-015 v12, BR-463 v3, BR-467 v5) — Given the protected
  workflow and exact diagnostic workflow plus mutations of event, main
  guard, environment, concurrency, permission, action pin, checkout options,
  step order, run text, artifact options, secret placement, extra keys and
  either token in any other workflow/job, `toJSON(secrets)`, dynamic secret
  syntax or inherited secrets, When policy validates, Then only the two
  exact protected contexts pass; other identity secrets remain rejected.
  The diagnostic and its editable TS constant must each match BR-015 v12's
  frozen canonical-JSON digest from base `5f91049`. Mutating both together
  still fails; the test's literal expected digest is independent of the TS
  constant and the workflow. The unmodified base parsed form matches it.
  The qualification job/run/finalizer timeouts are exactly 55/35/5 minutes;
  old 53/33 and any altered value are rejected. Verified by:
  `TestBR015_v12_acceptance_secret_policy`,
  `TestBR463_v3_closed_qualification_workflow`,
  `TestBR467_v5_direct_call_pacing_and_budget_bounds`.

- **AC-02** (BR-461 v5) — Given `bSetup` `absent` and `present`; with
  `present`, a B init answering 401, timing out, answering
  503, answering 429 or returning two drives, a 401 on a later B observed route, a 401 on
  an A observed route, and an A 401 after a B 401, When qualification runs,
  Then `absent` makes zero B and A-side B calls with B `pending setup`;
  `present` loads the B token read-only after admission; a B 401 gives `tokenLostAccount:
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
  expected item-local denial, but proves revocation only after a subsequent
  A init 2xx, with `tokenLostAccount: none`. Given that same denial with
  A init 401, Then `revocation: not-proven`, B `failed`, A `tokenLost`, no
  later A call, and B-only disposal continues; given init timeout, transport,
  redirect, 403/404/503 or 429, Then revocation stays `not-proven` and the
  applicable global stop rules hold. The post-share `shared_with_me` 401
  gives `aListing: unverified` and `tokenLostAccount: none`, and the
  direct read and cleanup still run. The same 401 during the precondition
  retains A `tokenLost` with zero B writes. Also given a B 401 on the B marker discovery (before any B
  write), a B 401 on the folder read-back (`GET /3/drive/{dB}/files/{folder}`, a repository-observed route) after the folder create, and an equal B
  actor after the folder create, Then the first gives `cleanup: not-run`
  and the second `cleanup: unresolved`, both with no B call after the 401
  in the operator or the finalizer; the equal-actor case still runs
  BR-478 v4 cleanup on the proven folder. Given only `ACCEPTANCE_A_TOKEN`,
  Then the launcher emits `bSetup: absent` and nothing else about B.
  Verified by: `TestBR461_v5_two_secret_admission_and_b_setup`.
- **AC-03** (BR-465 v5) — Given A init snapshots with no `external` drive, one
  `external` drive equal or unequal to B's drive, two `external` drives,
  zero or two non-`external` drives and a missing role, under `bSetup`
  `absent`, `present` with a qualified B init and `present` with a B init
  fault, When A discovery runs, Then `present` with a qualified B init
  admits no `external` drive or exactly one equal to B's drive; `absent`
  and `present` with a B init fault each admit one non-`external` drive
  with zero, one or two `external` drives, read none of them, and give A
  admission and A probe results equal to each row's fixed expected script
  (A admitted, every A result as scripted), never compared with a run
  without the fault; in particular `absent` with one `external` drive
  admits A with zero requests naming that drive's ID; every other shape
  refuses before A's first write.
  Verified by: `TestBR465_v5_inventory_with_b_external_drive`.
- **AC-04** (BR-475 v2) — Given B snapshots with zero or two drives, zero or two
  markers, equal and different drive IDs and actors, When B discovery and
  binding run, Then refusals make zero B writes with `boundary: refused` and
  B `not qualified`, an equal drive ID refuses before the folder create
  with zero B writes, `boundary: qualified`, `distinctAccounts: no`, `preconditions: not-run` and B `failed`, and
  an equal actor disposes only the proven folder with `distinctAccounts:
  no` and B `failed`. Verified by:
  `TestBR475_v2_b_boundary_identity_and_distinctness`.
- **AC-05** (BR-476 v3) — Given A identity `unresolved`, an A-phase 429, an
  A-phase contradiction, a live child under B's marker, a marker children
  page with `has_more` true; B user listings with zero entries, B and A
  plus a second `external` entry, B plus a `user` entry, two `admin`
  entries, B's `admin` entry with `status` `pending`, an `admin` entry
  whose `id` differs from B's marker's `created_by`, `pages: 2`, `total`
  larger than the entries, `items_per_page` equal to the entry count, 100
  entries, an entry without `role`, a non-JSON body, answering 403 and
  503, timing out, with A's `external` `id` different from A's bound
  actor, and with A's bound actor lacking integer form (a non-decimal
  string, a leading-zero string `"042"` and a decimal string above the
  safe-integer limit `"9007199254740993"`, each giving `userListing:
  qualified`, `actorMatch: not-run`, B `not qualified` and zero B
  writes); B invitation listings with a `pending` and with a `cancelled`
  entry on B's marker, an entry without `file_id`, an entry whose
  `file_id` is a string, an entry on B's drive root, an entry on B's
  `Private` folder, an entry without `status`, `pages: 2`, a non-JSON
  body, answering 403 and 503, answering a redirect, and holding only a
  `pending`, an `accepted` and an unknown-`status` entry on other files; a
  pre-existing share from B's drive in A's listing and an A listing
  answering 503, When the run reaches the B phase, Then each makes zero B
  writes except the passing invitation listing, the first three with B
  `not run` and `preconditions: not-run`, the marker cases with
  `marker-check-failed`, the user-listing cases with `user-check-failed`,
  `actorMatch: not-run`, `aListed: not-run` and the `userListing` value of
  BR-476 v3 (`membership-count` for zero entries and the second
  `external` entry, `membership-role-status` for the `user` entry, the two
  `admin` entries and B `pending`, `membership-admin-id` for the `admin`
  `id` case, `paging`, `entry-field`, `shape`, `http-4xx`, `http-5xx`,
  `transport`), each with check 3's read sent once and its
  `invitationListing` value recorded, and no check 4 read; the mismatching
  `id` with `userListing: qualified`, `actorMatch: no`, `preconditions:
  user-check-failed`, `aListed: not-run`, B `failed` and check 3's read
  sent once; the bound actor without integer form with
  `userListing: qualified`, `actorMatch: not-run`, B `not qualified` with
  `boundary: refused` and check 3's read sent once; the invitation cases
  except the passing one with `invitation-check-failed` and their
  `invitationListing` value (`subtree` for both marker entries and for the root and `Private` entries,
  `entry-field` for the missing and string `file_id` and the missing
  `status`, `paging`, `shape`, `http-4xx`, `http-5xx`, `transport`, the
  redirect not followed), and the two share cases with
  `share-check-failed`; every B-side refusal other than `actorMatch: no`
  gives B `not qualified` with `boundary: refused`; the invitation listing
  with entries on other files only passes and none of its fields other
  than `status` and `file_id` is read. Also given a user listing and an
  invitation listing each answering 429, and each answering 401, Then each
  429 gives its listing value `http-4xx`, `preconditions: not-run`, B `not
  run`, the BR-467 v2 429 and zero B writes; each 401 gives its listing
  value `http-4xx`, `user-check-failed` or `invitation-check-failed`, B
  `not qualified` with `boundary: refused`, zero B writes and no B
  `tokenLost` (`tokenLostAccount: none`). With none of these cases, user
  listings holding B only and holding B plus A (`external`, with `status`
  `active` and with `status` `deleted_removed`) each give `preconditions:
  met`, `userListing` and `invitationListing` `qualified`, `aListed`
  `not-listed` and `listed` respectively, and `actorMatch` `yes` with A
  listed (also when the integer `id` equals A's bound actor only after
  `String()` normalization) and `not-run` before the share with B only;
  both listings are sent with query exactly `page=1&per_page=100`, and the
  call order is B init, A phase, A cleanup, marker, user, invitation and
  share checks, B writes. Also given a user check failing on
  `membership-count` and a 429 on check 3's diagnostic read, Then
  `invitationListing` is `http-4xx`, `preconditions` is
  `user-check-failed`, B is `not qualified` with `boundary: refused`, no
  further B call is sent and B makes zero writes. Verified by:
  `TestBR476_v3_b_sequencing_and_preconditions`.
- **AC-06** (BR-477 v4, BR-464 v4, BR-472 v6) — Given all v3 share-send,
  access-listing shape, actor and refusal/uncertain cases (boolean true/false,
  string/missing result, multiple result items, 401/403/422/503/429, redirect,
  timeout; zero/one/multiple recipients; wrong actor/right/status/kind;
  array/keyed shape, unknown keys, missing fields, paging and missing/duplicate
  own access), When the B phase
  runs, Then their mappings and closed mutation table remain unchanged.
  Given A's complete unscoped listing with no B item, one exact B folder,
  duplicates, another B item, wrong type, malformed/missing identity,
  timeout, transport failure, 401, 503, redirect or more than 4 pages,
  paired independently with direct-read exact identity and `can_write`
  true/false/missing/string, a mismatching identity, malformed identity,
  401/403/404, 503 or timeout, When visibility runs, Then `aListing`
  follows BR-477 v4; only a real listing contradiction overrides the
  direct result, and empty/unverified listing still sends the direct
  `b-item` read using A's token on B's exact folder. No scoped listing is
  sent. Exact identity with strict boolean true gives `visible-write`
  even with `not-listed` or `unverified`; false/missing/string gives
  `visible-no-write`; item-local denial gives `absent` without token loss;
  malformed/other failure gives `unverified`, mismatching identity gives
  `contradiction`. A contradiction on an earlier page remains sticky after
  a later-page failure. A listing 401 is informational; 429 retains the
  global stop and no later probe read is sent. No result or diagnostic
  emits identifiers or provider text. Verified by:
  `TestBR477_v4_b_share_and_a_visibility`,
  `TestBR464_v4_closed_mutation_tables`.

- **AC-07** (BR-478 v4) — Given revocation with B-only qualified access
  listing, A exact-folder 2xx reads followed by each of 401/403/404,
  perpetual 2xx, wrong identity, malformed body, transport failure, timeout,
  429 and other statuses, When virtual time advances, Then only the three
  denial statuses plus a subsequent A init 2xx prove revocation; a denial
  followed by init 401 (expired/revoked A token), other non-2xx, timeout or
  transport failure gives `not-proven` with BR-461 v5 token-loss handling.
  `denialClass` records the first accepted probe denial only, or `none`
  if none was accepted; visibility and step-7 responses cannot change it.
  At most 12 denial reads dispatch in the single
  60,000 ms window, at least 5,000 ms apart, with clipped timeouts and none
  at/after deadline. Test timeout, transport error and 5xx followed by denial
  within the same bounds, repeated transient failures exhausting each bound,
  and no retry after 429 or contradiction. Test denial on the final allowed
  read and its absence, and an unqualified access listing despite successful
  A denial; no
  shared-with-me read or init membership snapshot proves revocation; one
  post-denial A init 2xx is required solely for token liveness.
  Given cleanup with missing journal user ID, no share intent, multiple or
  wrong A users, invitation/team access, unqualified/4xx access listing,
  conflicting exact trash identity, missing trash fields, duplicate run
  folder in control, unrelated/malformed trash entries, unsupported filter,
  incomplete control, another run residue, failed purge or post-purge 200,
  invitation on the run folder or missing integer `file_id`, other-file
  invitations, A denial failure, A/B token loss, persistence failure,
  operator loss and budget exhaustion, When cleanup/finalizer runs, Then
  each outcome and constant blocker matches BR-478 v4, independent disposal
  proceeds after access errors; control-derived contradictions block only
  `clean` as `trash-control`. Only exact-read identity contradictions or
  explicit credential/journal/budget guards prevent an otherwise proven
  purge. No wrong target or drive-user write is dispatched, no intent is
  replayed, and the finalizer shares the remaining reserve and saved proof.
  Given the hypothesized M9 Double with three successful and two 4xx
  `b-access`, one access delete, one trash, six 2xx trash reads across the
  legacy operator/finalizer, and unrelated control data rejected by v4,
  When a separate characterization runs on base main `5f91049` (containing
  the v4 implementation), Then record the actual zero-purge/unresolved
  result and command in the PR. This has not yet been run; a reproducing
  synthetic script does not confirm the real M9 root cause. Keep only v5
  assertions in the new suite, with shared response-prefix/state fixtures,
  not a requirement for an identical legacy total trace.
  When v5 runs with exact target proof and access 4xx, Then exactly one
  purge and exact 404 verification occur, `cleanup: unresolved`,
  `cleanupBlocker: access-check`, `disposal: purged`; finalizer sends no
  second purge. Given access 4xx plus journal failure or exhausted purge
  reserve, Then `cleanupBlocker` may remain `access-check` but `disposal`
  is `not-sent:journal` or `not-sent:budget`, revealing the dispatch cause.
  Given a throw while parsing control data after exact trash proof, Then
  `trash-control` remains recorded, step-5 exact validation and purge still
  dispatch, exact 404 gives `disposal: purged`, and cleanup is unresolved.
  Given duplicate run-folder entries or conflicting identity fields in a
  control listing, with exact reads proving the target, Then one purge and
  exact 404 occur, `cleanupBlocker: trash-control`, `disposal: purged`,
  cleanup unresolved; no other item is purged. Given conflicting identity
  in the exact read itself, Then no purge is sent,
  `cleanupBlocker: trash-identity`, `disposal: not-sent:trash-identity`.
  Inject throws in every other cleanup step as well: assert its BR-478 v4
  constant, independent later steps, no raw exception output, and no
  proof-dependent mutation without proof.
  Also given all access proofs successful with the same unrelated control
  data, Then cleanup is clean after purge, invitations and A direct denial.
  Verified by: `TestBR478_v4_b_revocation_and_cleanup_proof`,
  `TestBR478_v4_m9_cleanup_regression`.

- **AC-08** (BR-467 v5, BR-463 v3) — Given virtual time, worst-case B
  enumeration and 12 denial reads (including timeout/transport/5xx retries
  within the same 60 s), 429 before cleanup, redirects and partial
  cleanup followed by operator loss, When reservations run, Then worst
  cases are 51 probe and 12 single-pass cleanup attempts (14 with
  uncertain-create recovery). Across operator plus one finalizer they are
  14 and 16 respectively, including at most one interrupted read and one
  fresh exact target validation before unsent purge; caps are 60 and 16, and
  attempts 61/17 refuse before dispatch. Denial waits and timeouts fit
  420,000 ms (376,200 ms conservative probe bound); two-pass cleanup costs
  at most 146,800/159,200 ms including the shared quiet period, within
  160,000 ms. Inject operator loss before/after each dispatch and result
  persistence, especially immediately before purge after both controls:
  saved results/failures are skipped, one interrupted read is bounded,
  purge-path work is reserved first, optional missing diagnostics cannot
  consume that reserve, and purge still sends when its guards hold.
  The full-reserve 16-attempt case leaves 800 ms; operator
  fits 2,080,000 ms. Finalizer cannot reset reserves/window or replay a
  mutation. A allocations, rolling 50/60 s and 1,200 ms pacing stay intact.
  Verified by: `TestBR467_v5_direct_call_pacing_and_budget_bounds`.

- **AC-09** (BR-472 v6, BR-474 v3) — Given summaries with every new enum
  value, unknown values, missing keys, version-3, version-4 and version-5 summaries,
  B mutation failures and planted canaries (an e-mail returned by a user,
  invitation or access listing Double and its trimmed lowercase form, user
  ID, invitation ID, invitation `file_id`, `url` and `key`, drive ID, run-unique
  folder ID, folder name, access entry `name`, drive user `display_name`,
  `first_name` and `last_name`, provider `message` text and an unknown
  provider `result` value), When runtime, checkpoint and publisher
  validate, Then only valid version-6 summaries pass (each of `bSetup`,
  `share`, `preconditions`, `shareResult`, `accessListing`, `listingForm`,
  `userListing`, `aListed`, `aListing`, `cleanupBlocker`, `disposal`,
  `denialClass` and `invitationListing` accepts exactly its BR-472 v6
  values and rejects an unknown value, a v1 value such as `invitation`,
  `invitationResult`, or `bSetup` `partial` or `invalid`, a v2 draft value
  such as `userListing` `membership` or `invitationListing` `pending`, or a
  missing key), a summary with `results.B`
  `qualified` passes only with the full BR-472 v6 conjunction and each
  summary that breaks one conjunct (for example `actorMatch` `not-run`,
  `aListing` `contradiction`, `cleanupBlocker` other than `none`,
  `disposal` other than `purged`, `denialClass` `none`,
  `aVisibility` `not-run` or `unverified`, `revocation` `not-run`, or a
  recorded 429) with `qualified` is rejected by each of the three, failure
  classes map per BR-474 v3 (a 204 with an empty body on `b-trash`,
  `b-trash-purge` and `b-access-delete` sets no key; `b-invitation` and
  `b-invitation-delete` keys are rejected), the metric route list accepts
  exactly the fixed B and A `shared_with_me` aliases BR-472 v6 adds, and no
  canary appears in any artifact, log or rendering. Each validator rejects
  `cleanup`/`cleanupBlocker` and `cleanup`/`disposal` inconsistencies,
  `revocation: proven` with `denialClass: none`, and raw exception text; accepts
  `qualified` with `aListing: not-listed` or `unverified` and all other
  conjuncts satisfied; and rejects new fields missing even from checkpoints. Verified by:
  `TestBR472_v6_b_schema_and_canaries`,
  `TestBR474_v3_b_mutation_failure_status_class`.
- **AC-10** (BR-470 v2) — Given the normal PR checkout with synthetic A and
  B credentials, When the whole-procedure rehearsal runs, Then it covers B
  `qualified`, `not qualified` (pending share), `failed` (unresolved
  cleanup), `not run` and `pending setup` end to end through the real
  launcher, admission, sanitizer and publisher. It includes M10
  not-listed/direct-write success, stale listing after revocation, delayed
  denial, the M9 regression with purge despite access 4xx, operator loss
  and all four new fields in checkpoints and schema-v6 publication. Verified by:
  `TestBR470_v2_whole_qualification_procedure_rehearsal`.
- **AC-11** (BR-471 v6) — Given the docs and results for each B result
  value, When records and status checks run, Then the owner setup and B
  recovery sections exist, the owner setup has no step that makes or keeps
  A a user of B's drive (no acceptance, no External check, no re-add) and,
  a final step 6 stating that `ACCEPTANCE_A_EMAIL` may stay in the
  environment, unreferenced by any workflow, the recovery section never
  re-adds or re-invites
  A, and it names every BR-471 v6 trigger (including B `failed` with
  `tokenLostAccount` `B` or `both`, `preconditions` `marker-check-failed`,
  `user-check-failed`, `invitation-check-failed` or `share-check-failed`,
  and `share` `granted`, `contradiction` or `uncertain` without
  `revocation` `proven`), the removal of every access and invitation on
  B's marker and its disposable folders, the cancellation of every pending
  invitation not tied to a file (for `invitationListing` `entry-field`)
  and of every invitation on B's drive root or on `Private` (for
  `subtree`), each keyed on that value alone and matched by Owner setup
  step 5, the unconditional check of B's user management that removes any user other than B and A and any team,
  runtime success follows BR-471 v6, and no success claims full
  acceptance. Verified by: `TestBR471_v6_records_and_result_status`.
- **AC-12** (all) — Given main after merge and the v5 owner setup done,
  When two real dispatches of `real-acceptance.yml` run one after the
  other, Then each publishes a version-6 summary to #87 with `bSetup:
  present` and every B field set. AC-12 passes only if both runs have B
  `qualified` (hence `cleanup` `clean`), `tokenLostAccount` `none` and
  every A result equal to its value in the accepted F-057 v3 run on main
  `57b3736`. One of the two runs is meant to measure the share to A while
  A is absent from B's drive user listing: at M8, A is absent, so the
  first run is expected to give `aListed: not-listed`, and the second,
  sent after the first run's revocation, may give either value (M8's
  delay is unknown). No run can force or prove that order, so the pass
  condition does not depend on it: the ticket records each run's
  `aListed`, and if neither run gives `not-listed`, it records that this
  case stays unmeasured, which does not fail AC-12. Only a `listed` run
  shows that D5 returns externals; if neither run gives `listed`, the
  ticket records that coverage as unmeasured. The ticket records
  both measured results, `aListing`, `cleanupBlocker`, `disposal` and the
  summary's `denialClass` (only the accepted probe denial, `none` otherwise),
  without deriving phase-specific denial classes from aggregated `b-item`
  metrics or making timing claims not supported by the summary. Otherwise F-058 stays unaccepted, BR-475 to BR-478 and the
  versioned BRs stay `pending acceptance`, the ticket records the
  measured result (and the BR-471 v6 recovery when cleanup is not
  `clean`), and a D-58-10 follow-up version is opened. Verified by: the
  two sanitized summary comments on #87 (real-environment acceptance).

## Owner setup

One-time steps, in this order. Nothing else is manual; no e-mail, name or ID
goes into any public record. Steps 1–4 were done before v2 (D-58-14); the
owner checks them against this list. v2's steps 5 and 6 (A's acceptance
and the check that A stays External) are removed: no owner step makes or
keeps A a user of B's drive (M8, D-58-20).

1. Create a dedicated synthetic Infomaniak account B with its own kDrive,
   holding no real data, distinct from A and from the owner's own accounts.
   B's drive has no user other than B, except A as an External user,
   listed or not (M8); no team.
2. Signed in as B in the kDrive web UI, create one folder named exactly
   `kdrive-mcp-acceptance-marker` at the top level of the personal files
   space. Put nothing in it and never share it.
3. Signed in as B, create an API token in "Tokens API → Créer un token" with
   application "Application par défaut" and scope `drive` only (no other
   scope); note its expiry in the private setup record.
4. In the repository's existing `real-acceptance` environment (main-only
   policy), keep secret `ACCEPTANCE_B_TOKEN` with that token, never as a
   repository or organisation secret.
5. Signed in as B, check that the drive user management lists B and at
   most A (External), with no other user and no team, and that the marker
   has no share, no invitation and no child; signed in as A, check that
   A's shared-with-me view holds no item from B. Invitations on other
   files of B may remain (D-58-21), but none on B's drive root or on
   `Private`, and none without a file (cancel every pending invitation in
   B's user management that is not tied to a file).
6. The environment secret `ACCEPTANCE_A_EMAIL` may stay for later use
   (`87-decision-8-owner`). No workflow from this version references it
   (BR-015 v12 rejects any reference), so it is never exposed to a run.
   Delete it only if the owner chooses to; not before the implementation
   of this version is merged. Historical v1 read it; v4 on main does not.

## Decisions

- **D-58-1 — Separate spec** (`87-decision-6-owner`, 2026-12-03): F-058, not
  F-057 v4; it reuses the F-057 machinery and versions only the BRs it
  changes. Rejected: F-057 v4 (an already 1,700-line accepted spec).
- **D-58-2 — B qualification first** (`87-decision-6-owner`): bounded probes
  only; heavy fixtures, A writes in the received share and AC-25/AC-26 are
  deferred. Rejected: one large fixture version (unmeasured share path).
- **D-58-3 — B owns its drive and shares to A with write right**
  (`87-decision-6-owner`); token in `ACCEPTANCE_B_TOKEN` in `real-acceptance`.
- **D-58-4 — Address A by e-mail invitation** (v1; superseded by D-58-14 in v2). D2 restricts `user_ids` to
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
- **D-58-8 — Cross-check A's actor** (v1; moved before the share by D-58-15 in
  v2; v3 checks it on the user listing when A is listed and on the access
  listing after the share, D-58-20): the accepted access's user ID must equal A's `first-create-bound` actor, turning assumption A-ID-equality into a
  measured fact or a fail-closed `failed`.
- **D-58-9 — Caps**: 48/16 B attempts over the BR-467 v3 worst cases of
  42/15 (v2: 43/15 under BR-467 v4, caps unchanged); B cleanup time 160,000 ms holds the 60,000 ms quiet period plus 16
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
- **D-58-13 — Invitation absence proof before purge** (v1; amended by D-58-16
  in v2) (orchestrator,
  2026-12-03, review 23 F4): only a qualified access listing read on the
  live folder proves the invitation gone; the documented API gives no
  post-purge proof, so residual invitation evidence makes cleanup
  `unresolved` with BR-471 v4 recovery. Manual recovery is needed only when
  the candidate invitation delete fails, not on every run. Rejected:
  treating a post-purge 404 as proof (it proves only the folder's absence).

- **D-58-14 — v2 fallback: owner one-time acceptance, then share by user
  ID** (orchestrator, 2026-12-04, from M5 and M6, under D-58-10; amended
  by D-58-20 in v3: M8 shows A's External membership is not durable, and
  the share by user ID no longer depends on it): A accepts
  one e-mail invitation from B once, so A is a durable External user of
  B's drive; each run shares the disposable folder with `b-share`
  (`access/users`, right `write`) and revokes it by user ID, with no
  acceptance. `ACCEPTANCE_A_EMAIL` and the e-mail route leave the run; the
  422 of M5 stays recorded with its cause unknown. Rejected: the e-mail
  invitation per run (M5: 422; M6: needs A's acceptance each time); drive
  user creation per run (D7: changes drive membership by API and still
  needs an unmeasured acceptance); invitation resend (D8: no new access);
  same-group accounts (owner setup outside kDrive, not needed after M6).
- **D-58-15 — A's user ID from B's drive user listing** (v2; superseded by
  D-58-20 in v3) (orchestrator, 2026-12-04): the single `active` `external` entry of D5's listing, bound
  fail-closed and cross-checked with A's bound actor before any B write, so
  no share is ever sent to an unchecked ID. Rejected: the access listing
  after the share (it needs a share to an unbound ID first); a user read
  by ID (needs the ID first); the e-mail secret.
- **D-58-16 — Drive invitation listing** (v2; its tolerated set is amended
  by D-58-21 in v3) (orchestrator, 2026-12-04): D6's
  listing is a precondition (no pending invitation) and cleanup step 6; it
  outlives the purged folder, so it closes the post-purge gap of D-58-13
  for invitations. An `invitation` entry in the folder's access listing is
  still `unresolved` (no delete route in the table). `accepted`,
  `cancelled`, `expired` and `rejected` entries are tolerated, since A's
  one-time acceptance may stay listed. Rejected: `b-invitation-delete`
  (no invitation is created per run; a candidate drive-level delete adds
  risk with no use).
- **D-58-17 — A's init leaves the revocation proof** (orchestrator,
  2026-12-04; v3: A may stay External for some time, M8, with the same
  effect): A stays External, so B's drive may stay in A's init after
  revocation and after B's secret is removed. BR-465 v3 admitted it only
  under `bSetup` `present`; BR-465 v4 also tolerates it, unread, under
  `absent`, so F-057's A-only qualification keeps running (D-58-7). The
  access listing, `shared_with_me` and the folder denial read remain the
  proof. Rejected: an owner setup and recovery step that removes A from
  B's drive before B's secret is removed (an extra owner duty, and a
  forgotten step would refuse every A run).
- **D-58-18 — Schema version 5** (orchestrator, 2026-12-04): v1's version-4
  summaries exist (M5), so the renamed and added enums get a new version
  rather than a silent change of version 4. Rejected: keeping version 4.
- **D-58-19 — Single-page drive listings** (orchestrator, 2026-12-04): D5 and
  D6 are read once with `page=1&per_page=100` and qualify only when fewer
  than 100 entries come back and, when `items_per_page` is present, fewer
  than it, which proves completeness when the page size is honoured or
  reported; B's drive holds one or two users by setup. Rejected:
  multi-page reads (more calls for an expected two-entry list).

- **D-58-20 — v3: A's user ID from A's bound actor** (owner go,
  2026-12-04, from M8): A's user ID is the `created_by` that binds A's
  identity in the A phase (measured, M1), required in integer form,
  compared with `String()` and sent as a JSON integer. B's drive user
  listing holds B (single `admin`, `active`, matching B's marker) and at
  most A (`external`, any `status`, `id` equal to A's bound actor);
  `actorMatch` compares that entry when present and the access listing's A
  entry after the share (as in v1), so a share is never sent to an ID
  other than A's bound actor and an ID mismatch still fails `failed`.
  Whether `access/users` accepts the ID of an External user no longer
  listed is unmeasured and fails closed (`refused` or `uncertain`, B `not
  qualified`); M7 shows the web UI does it. Rejected: B's drive user
  listing as the source (A may be absent, M8); an owner step that keeps A
  External before each run (an extra manual duty, with the cause of M8
  unknown); a user read by ID (an extra call that proves nothing more);
  the e-mail secret (removed in v2).
- **D-58-21 — v3: invitations tolerated outside the marker subtree** (owner
  go, 2026-12-04, from M8): earlier invitations may still be pending on
  B's side, so check 3 tolerates every invitation, whatever its `status`,
  whose `file_id` is neither B's marker, nor a live direct child of it,
  nor B's drive root or `Private`, all known from discovery with no extra
  call; any status on the marker, root or `Private` fails, because an accepted invitation there would expose every
  disposable folder. An entry without an integer `file_id` fails closed.
  Cleanup step 6 checks only the run's folder. Only `status` and
  `file_id` are read. Residual risk, accepted: an invitation on a folder
  of an earlier run, purged since, is indistinguishable from one on
  another file and is tolerated; no run since v2 creates an invitation
  (the e-mail route left in v2), M5's v1 invitation answered 422, and a
  purged folder exposes nothing. Residual case, closed: an invitation on
  an ancestor of the marker (B's drive root or `Private`) is outside the
  subtree and would cover the run's folder, so check 3 fails it closed as
  `subtree` using the two IDs already known from discovery; and were one
  accepted during the run, A's folder read (a 200 is `not-proven`) and the
  access listing still fail closed. Residual, accepted: if B's invitation listing keeps `cancelled`,
  `accepted` or `expired` entries (unmeasured), recovery, which only
  cancels, may not clear check 3; the run after recovery then reports the
  same `invitationListing` value, no further owner attempt is made and a
  D-58-10 follow-up is opened. Rejected: v2's no-pending rule (would
  fail every run on an old pending invitation); reading each invited file
  (extra unbudgeted calls); tolerating an entry without `file_id`
  (unmeasured form).
- **D-58-22 — v3: AC-12 order and `aListed`** (orchestrator, 2026-12-04):
  `not-listed` proves only that A is absent from B's drive user listing
  (D5 sends no `types` or `status` filter), not that A is no longer an
  External user; only a `listed` run shows that D5 returns externals, and
  if neither run gives `listed` that coverage stays unmeasured. The run
  cannot make A absent from B's users (no drive-user write, and
  M8's delay is unknown), so AC-12 asks two `qualified` runs and the
  summary records `aListed` per run, a class with no identifier. Schema
  version 5 changes in place (`aListed`, `invitationFileId`,
  `invitationListing` `subtree` for `pending`): no version-5 summary was
  ever published, so D-58-18's reason for a new version does not apply.
  Rejected: an owner step that removes A ("Remove access to the drive")
  between the runs (a manual duty, and AC-12 must stay automated);
  making `not-listed` a pass condition (it would depend on an unmeasured
  delay); schema version 6 (no published version 5 to protect).

- **D-58-23 — v5: direct visibility proof** (owner, 2026-12-05,
  `87-decision-9-owner`): A's exact folder read on B's drive, using A's
  token and strict `capabilities.can_write === true`, proves visible-write.
  The unscoped listing stays informational as `aListing`; duplicates or
  another B folder remain a real contradiction. M9/M10 invalidate listing
  presence as a prerequisite. Rejected: requiring A to stay External
  (uncontrollable, M8), or treating a successful listing as write proof.
- **D-58-24 — v5: purge failure hypothesis and confinement** (spec author,
  2026-12-05): M9's five access reads fit one post-share listing plus two
  cleanup passes of two listings. Six successful trash reads, one trash
  send and zero purge most plausibly mean each `cleanup → dispose` reached
  its first `exact(..., true, true)`, then read filtered and unfiltered
  controls, and `trashControl → validateTrash` threw on real control data
  before the second exact read and `trashProven = true`. Candidate checks
  are per-entry drive/parent/status fields, complete-page framing or
  positive membership; 2xx counters do not reveal which. An early
  `exact(..., trashed)` failure alone would normally give one trash read
  per pass, not three. `cleanupAccess → listing` maps 4xx without throwing
  and its false return does not guard `dispose`, so access 4xx is unlikely
  to explain zero purge. Save/operator failures or another trace remain
  possible; this is a code-based hypothesis, not a measured root cause.
  M10 independently measured B's folder trashed, purged and exact-404
  verified twice with exact per-item proof and no control listing. That
  supports the exact-proof disposal path, not the hypothesized M9 cause
  or v5 cleanup acceptance. Control-derived contradictions now block
  `clean` only as `trash-control`; exact-read identity contradictions
  retain the distinct `not-sent:trash-identity` disposal cause.
  Keep exact target/creator/parent/trash proof and final 404; make unrelated
  control metadata nonfatal to purge. Rejected: suppressing disposal after
  access 4xx, blindly purging after a trash 2xx, weakening A's trash rules,
  purging any other residue or replaying an uncertain purge.
- **D-58-25 — v5: bounded denial and budgets** (spec author, 2026-12-05):
  Keep 401/403/404 as item-local denial; M10 supports 401 but measures no
  denial onset. Item-local 401 can also mean token loss: require one A
  init 2xx after the accepted denial, otherwise `not-proven`; init 401
  sets A `tokenLost`. Budget 51/60 probes (376,200 ms) with that check.
  Use a 60-second window, at most 12 reads spaced at least
  5 seconds, clipped to deadline, retrying exact 2xx visibility, timeout,
  transport error or 5xx within the same bounds; never retry 429 or a
  contradiction. No extra reads or time are allocated.
  Enlarge the probe reservation and workflow timeouts explicitly (BR-467
  v5, BR-463 v3). Failure to converge fails qualification and invokes
  recovery; this is a chosen bound, not a provider guarantee. The window
  remains unmeasured and fails closed; the run reveals a miss through the
  count of `b-item` 2xx and lack of an accepted probe denial. Cleanup's
  final read is once, independently after purge. Rejected: immediate-only
  denial, unbounded polling, counting arbitrary 4xx as denial or hiding
  extra calls in the old reserve.
- **D-58-26 — v5: evidence and diagnostic lifecycle** (spec author,
  2026-12-05): M9 published v5, so schema v6 adds `aListing` and
  `cleanupBlocker`, independent `disposal` and probe-only `denialClass`
  with closed enums and validator invariants. BR-015 v12
  adopts the exact diagnostic workflow pinned in `workflow.ts` at base
  main `5f91049`, pinned independently by BR-015 v12's canonical-JSON
  digest, discharging the dated deviation without editing the tool.
  Any future change to that form requires a versioned policy change.
  Changes under `scripts/share-diagnostic/` are security-sensitive and
  require strongest-tier spec/code decision passes after strong approval.
  Rejected: changing published schema v5 in place, broad permission for
  diagnostic workflows, or removing a useful measured tool. #168 remains
  outside F-058's qualification contract.

- **D-58-27 — v5: precondition listing limit and residual risk** (spec
  author, 2026-12-05): M10 means A's empty precondition listing cannot
  exclude earlier B shares when A is not a drive user. Keep check 4 as
  a listed-contradiction guard, not a no-share proof. B's empty live marker
  child check, invitation check (including marker/root/Private), and prior
  cleanup's exact 404 and run-like trash-residue classification bound
  earlier synthetic state. They cannot exclude an unlisted old share on
  another B folder, a marker/ancestor user access, or old trash not covered
  by saved cleanup evidence. This residual risk is explicit: owner setup
  and recovery establish the dedicated empty state; `preconditions: met`
  proves only the four stated checks. Rejected: claiming A-list absence
  proves B-wide absence, or adding unbudgeted B-wide access/trash scans.

## Open questions

None.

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

### v2

- 87-spec-review-29-opus F1 (major) — retained (reviewer's first fix) —
  BR-465 v4: under `bSetup` `absent`, A applies the sole-drive rule to its
  non-`external` drive and tolerates received `external` drives unread, as
  in the B-fault case; AC-03 adds the `absent` plus one `external` row (A
  admitted, zero reads of it); D-58-17 amended. Rejected: an owner step
  removing A from B's drive before B's secret is removed.
- 87-spec-review-29-opus F2 (major) — retained — the `b-share` intent
  records A's user ID privately in B's journal (BR-477 v2); BR-478 v2
  cleanup takes it from there in the operator and the finalizer and never
  reads the user listing; a `b-share` intent without a recorded ID skips
  step 2 and gives `unresolved`; with no `b-share` intent, step 2 is not
  sent (no share exists). AC-07 asserts the journaled `{user_id}` and no
  `users` read; the cleanup worst case stays 15 of 16.
- 87-spec-review-29-opus F3 (minor) — retained — BR-476 v2's user check
  requires the `admin` entry's `id` to equal B's marker's `created_by`,
  else `membership`; AC-05 adds the case.
- 87-spec-review-29-opus F4 (minor) — retained — AC-05 adds non-JSON,
  timeout and redirect cases, invitation `pages: 2` and 503, and asserts
  `qualified` on the passing path and `actorMatch: not-run` on the user
  listing failures.
- 87-spec-review-30-opus F1 (minor) — retained — AC-07 adds a fault after
  `b-directory` and before any `b-share` intent: no step 2 from the
  operator or the finalizer, and `clean` when the listing and steps 4–7
  prove it. Applied by the orchestrator.
- 87-spec-decision-11-fable F1 (minor) — retained — BR-471 v5: A missing
  from B's users on the run after a `qualified` run is a D-58-10 measured
  result, and the recovery re-adds A by a web-UI share then "Cancel the
  sharing" (M7) instead of repeating steps 5 and 6, which removes the
  contradiction with "never re-invite"; AC-12 requires a second dispatch
  reaching `preconditions: met`; Owner setup step 6 follows.
- 87-spec-decision-11-fable F2 (minor) — retained — `membership` splits
  into `membership-count`, `membership-role-status` and
  `membership-admin-id` (BR-476 v2, BR-472 v4); check 3's read is still
  sent after a non-429, non-`tokenLost` user-check failure, and
  `preconditions` keeps naming the user check; AC-05 updated. The worst
  case stays 43: check 3's read is already counted and no B write follows
  a failed check.
- 87-spec-decision-11-fable F3 (minor) — retained — `actorMatch` compares
  `String()`-normalized values; `user_ids` carries the listing's JSON
  integer (BR-476 v2, BR-477 v2); AC-05 and AC-06 pin both.
- 87-spec-decision-11-fable F4 (minor) — retained — AC-05 adds a 429 on
  each listing (`http-4xx`, `preconditions: not-run`, B `not run`, zero B
  writes) and a 401 on each (`http-4xx`, no B `tokenLost`); AC-07 adds a
  step-6 429.
- 87-spec-decision-11-fable F5 (minor) — retained — AC-09 adds `bSetup`
  with the removed v1 values `partial` and `invalid`.
- 87-spec-decision-11-fable F6 (minor) — retained — the
  `ACCEPTANCE_A_EMAIL` deletion becomes final Owner setup step 7, after
  the v2 merge, with its reason; AC-11 pins it and AC-12's record states
  "secret deleted" with the date.
- 87-spec-decision-11-fable F7 (minor) — retained — the drive listing
  predicate requires fewer entries than `items_per_page` when present
  (BR-476 v2, D-58-19, AC-05 case); the v1 "Assumed" items on e-mail
  acceptance and the access-derived ID are marked v1 only.
- M7 (owner web-UI observations, 2026-12-04) — retained — recorded as a
  measured fact; BR-478 v2 states that no drive-user removal route is in
  the B table (AC-06, AC-07 assert it); BR-471 v5 recovery and Owner setup
  step 6 use "Cancel the sharing" and never "Remove access to the drive";
  the per-run revocation is presumed to match "Cancel the sharing" and the
  first two Real runs measure it (AC-12).
- 87-spec-review-31-opus F1 (minor) — retained — a 429 on check 3's
  diagnostic read applies BR-467 v2 and records `invitationListing:
  http-4xx`; `preconditions` and B's outcome still come from check 2;
  AC-05 case added. Applied by the orchestrator.
- 87-spec-review-31-opus F2 (minor) — retained — the diagnostic branch
  states "B still makes zero writes" and the outcome list now reads "In
  every case". Applied by the orchestrator.
- 87-spec-review-31-opus F3 (minor) — retained — BR-478 v2 claims only that
  no request targets B's drive users; that `b-access-delete` leaves A
  External is the M7 assumption measured by AC-12. Applied by the
  orchestrator.

### v3

- M8 (owner web-UI observation, 2026-12-04, `87-observation-owner-2`) —
  retained — recorded as a measured fact. It falsifies v2's assumption
  that A stays a durable External user of B's drive, on which v2's user
  check (exactly B and A), A's user ID source and owner steps 5–6
  depended: every v2 run would have failed with `membership-count`. v3
  takes A's user ID from A's bound actor (D-58-20), lets the user check
  pass with A absent or listed with any `status`, keeps `actorMatch` on
  both the user and the access listing, tolerates invitations outside
  the marker subtree (D-58-21), removes the owner steps and recovery that
  kept A External (BR-471 v6) and records `aListed` (BR-472 v5, D-58-22).
  The worst cases stay 43 and 15: no call is added or removed. Whether
  `access/users` accepts a former External user's ID stays unmeasured and
  fails closed; the owner's reading of M8's cause is not relied on.
- 87-spec-review-32-opus F1 (minor) — retained — an invitation without an
  integer `file_id` failed every run with no recovery step; BR-471 v6,
  owner step 5 and AC-11 now add the cancellation of every pending
  invitation not tied to a file, naming `invitation-check-failed` with
  `invitationListing` `entry-field`.
- 87-spec-review-32-opus F2 (minor) — retained — BR-477 v3's self-reference
  "BR-477 v2's" is now "BR-477 v3's" in the spec and in BR-477.md.
- 87-spec-review-32-opus F3 (minor) — retained — BR-465 is pending, so it
  moves to v5 (source F-058 v3) with the parenthesis "A may stay…"; the
  tolerance rule is unchanged; the list, table, History and README follow.
- 87-spec-review-32-opus F4 (minor) — retained — AC-05's mismatching-`id`
  case now states `preconditions: user-check-failed` and `aListed: not-run`.
- 87-spec-review-32-opus F5 (minor) — retained, optional fix applied —
  D-58-21 records the ancestor residual and why it fails closed; BR-476
  v3's check 3 fails an invitation on B's drive root or `Private` as
  `subtree` (IDs known from discovery, no extra call, no call count or
  bound changed), with one AC-05 case; BR-471 v6 recovery cancels such an
  invitation.
- 87-spec-decision-12-fable F1 (minor) — retained — AC-05 and a BR-476
  example add `"042"` and `"9007199254740993"` as non-integer-form actors
  (zero B writes).
- 87-spec-decision-12-fable F2 (minor) — retained — AC-11 now names both
  extra recovery steps and owner step 5's matching sentence.
- 87-spec-decision-12-fable F3 (minor) — retained — both steps are keyed on
  `invitationListing` alone; a repeat after recovery ends owner attempts
  with a D-58-10 follow-up; residual recorded in D-58-21.
- 87-spec-decision-12-fable F4 (minor) — retained — AC-12 and D-58-22 say
  "absent from B's drive user listing"; only a `listed` run shows D5
  returns externals, else unmeasured; no pass condition changed.
- 87-spec-decision-12-fable F5 (minor) — retained — the Invitations
  summary and D-58-21 name B's root and `Private`; D-58-19 says "one or
  two users".

### v4

- `87-decision-8-owner` (2026-12-04) — retained — `ACCEPTANCE_A_EMAIL` may
  stay in the environment, unreferenced; Owner setup step 6, AC-11 and
  AC-12 no longer require or record its deletion. The F6 entry of
  `87-spec-decision-11-fable` above is superseded on this point only.
- 87-spec-review-34-opus F1 (minor) — retained — BR-471 v6 is cited for the
  setup steps only; the v4 note on `ACCEPTANCE_A_EMAIL` stands alone; lines
  rewrapped. Applied by the orchestrator.

### v5

Author devil's-advocate findings and dispositions (not independent approval):

- F1 (major) — retained: listing-only visibility rejects M10's readable
  folder. Make exact direct read decisive and cover listed/not-listed and
  malformed listing independently in AC-06; preserve actual contradictions.
- F2 (major) — retained: polling could overrun the old reserve or reset on
  finalization. Budget 12 reads and all waits explicitly, share durable
  intent state, stop at the monotonic deadline; AC-07/08 test boundaries.
- F3 (major) — retained: trash 2xx alone cannot authorize purge. Exact
  journaled identity/trash proof plus fresh re-read remains mandatory;
  exact-read target contradictions suppress purge; control-derived ones
  block only `clean` as `trash-control`. Unrelated control metadata
  cannot authorize any other mutation; AC-07 covers wrong target/duplicates.
- F4 (major) — retained: access 4xx must neither prevent purge nor turn
  unresolved access proof into clean. Keep `access-check` after successful
  disposal; characterize the hypothesized legacy trace separately on base
  `5f91049`, keeping v5 assertions in the new suite (AC-07/10).
- F5 (major) — retained: informational-listing 401 would still fail via
  token-loss policy. Narrow BR-461 v5 exemption to post-share diagnostic;
  retain precondition/other observed-route auth guards and global 429.
- F6 (minor) — retained: v5 summary was published, invalidating D-58-22's
  historical rationale for in-place change. Version schema and all three
  validators together, including checkpoint invariants (AC-09).
- F7 (major) — retained: the diagnostic exception could admit arbitrary
  privileged workflows. Bind BR-015 v12 to whole pinned parsed form and
  mutate its boundaries in AC-01; remove only the expired deviation line.
- F8 (minor) — retained as risk: six 2xx reads are not payload evidence.
  Label the trash-control diagnosis as hypothesis and test one reproducing
  trace without asserting its payload was observed. M10 measured exact
  trash proof and disposal twice, without control listings; real control
  metadata and denial convergence still need rehearsal then AC-12.

- 87-spec-review-v5-1-reviewer #1 (major) — retained — independent closed
  `disposal` exposes purge outcome/cause even when `access-check` is first;
  per-step throw mappings preserve later independent work. BR-478/472 and
  AC-07/09 cover control-parsing throws and access-plus-purge blockers.
- 87-spec-review-v5-1-reviewer #2 (major) — retained — persist and skip
  completed results, prioritize purge-path reserve, allow one interrupted
  read and fresh validation. BR-467/478 and AC-08 bound two passes at
  14/16 attempts, 146,800/159,200 ms including quiet time; no cap increase.
- 87-spec-review-v5-1-reviewer #3 (major) — retained — one post-denial A
  observed-route init 2xx is mandatory; 401 is A token loss, never proven
  revocation. BR-461/467/478, D-58-25 and AC-02/07/08 use 51/60 probes.
- 87-spec-review-v5-1-reviewer #4 (major) — retained — Facts and D-58-27
  limit A's precondition listing to listed contradictions; name B's live
  marker, invitation and prior trash-cleanup checks and their residual
  risk. No new precondition or BR-476 version is introduced.
- 87-spec-review-v5-1-reviewer #5 (minor) — retained — BR-015 v12 and
  AC-01 independently pin the canonical parsed base workflow's SHA-256;
  changing the workflow and TS constant together must still fail.
- 87-spec-review-v5-1-reviewer #6 (minor) — retained — AC-07 requires the
  legacy characterization separately on base `5f91049`, actual result in
  the PR, and v5-only suite assertions; reproduction cannot prove cause.
- 87-spec-review-v5-1-reviewer #7 (minor) — retained — BR-478/472 add
  closed probe-only `denialClass` (`none|401|403|404`); AC-07/09/12 record
  it without inferring phase from aggregated `b-item` metrics.
- 87-spec-review-v5-1-reviewer #8 (minor) — retained — BR-463's v3 test
  now says `(v3, pending)`; its timeout example also follows v3's 55 minutes.
- 87-spec-review-v5-2-reviewer #1 (minor) — retained — BR-467 v5 states
  that the finalizer keeps the step (1)–(7) order and sends a missing step-2
  access delete once, before the trash, only with a known journal user ID
  and enough reserve left for the purge path.
- 87-spec-review-v5-2-reviewer #2 (minor) — retained — the draft History
  lines of BR-015 v12, BR-467 v5 and BR-478 v4 list this round's additions.

- 87-decision-pass-v5-spec-fable #1 (minor) — rejected as a change — keep
  the unmeasured 60 s denial window. It fails closed; the run reveals a
  miss via `b-item` 2xx counts and lack of an accepted probe denial.
- 87-decision-pass-v5-spec-fable #2 (minor) — retained — control-derived
  contradictions block `clean` only as `trash-control`, never exact-proven
  purge. Exact-read identity contradictions retain the distinct disposal
  cause `not-sent:trash-identity`; BR-478/472 and AC-07 match.
- 87-decision-pass-v5-spec-fable #3 (minor) — retained — M10 and D-58-24
  record two B-folder trash/purge/exact-404 successes with exact per-item
  proof and no control listing. The 401 aggregate is over the whole run,
  with phase unrecorded; denial onset remains unmeasured.
- 87-decision-pass-v5-spec-fable #4 (minor) — retained — AC-10 says
  "all four new fields" for schema-v6 checkpoints and publication.
- 87-decision-pass-v5-spec-fable #5 (minor) — retained — denial-read
  timeout, transport error and 5xx retry within the same 12 reads/60 s;
  never retry 429 or contradiction. BR-478/467 and AC-07/08 preserve
  51 probe attempts, 376,200 ms; whole operator 252 attempts/2,080,000 ms;
  cleanup 12/14 single-pass, 14/16 two-pass, 146,800/159,200 ms.
- 87-decision-pass-v5-spec-fable #6 (minor) — retained — BR-015 v12
  makes changes under `scripts/share-diagnostic/` security-sensitive,
  requiring strongest-tier spec/code decision passes after strong approval.
