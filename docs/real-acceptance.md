# Protected phase-1 real qualification

F-058 v4 (#87, pending acceptance) extends the accepted F-057 A-only qualification
with protected B-to-A share qualification. Release gating remains disabled.
It does not establish full real acceptance, #75/#87 closure, a fixture baseline,
product latency, client compatibility or activation. F-057 v3 was accepted on
main `57b3736` on 2026-12-03 ([#87 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7387867115)); B remains
`pending setup`.

## Owner setup

1. Explicitly create the `real-acceptance` environment with a main-only custom
   deployment policy for exactly branch `main`, without wildcard admission or
   per-run approval, **before storing** any secret. The job token must be able
   to read the environment and deployment-branch-policy endpoints. There is no
   fallback credential.
2. Dispatch the secret-free policy/admission check on canonical current main,
   mode `qualification`, before provisioning A. Inspect the sanitized policy
   result. Missing A then refuses qualification; this is expected, not success.
3. Prepare dedicated synthetic account A with exactly one reachable test drive.
   The complete inventory includes received drives. A tolerates external drives
   without reading them when B is absent. Issue a token with product-wide `drive` scope only. Store
   only `ACCEPTANCE_A_TOKEN` in the protected environment. Keep expiry, revocation
   and rotation instructions in private owner setup records. Replace the token
   and update that expiry record when needed; CI never refreshes it.
4. Create `kdrive-mcp-acceptance-marker` once as a directory, signed in as account A,
   at the top level of the personal files space in the web UI. The API can expose
   that location below its hidden `Private` folder. Discovery examines direct
   children of root ID 1 and its unique optional direct child folder `Private`;
   exactly one marker across both locations is required. CI never creates,
   repairs, renames or deletes the marker. Do not pre-create the prefix or anchor.
5. Supply no private identity, drive allowlist/selector, prefix, anchor or initial
   state through secrets, inputs, variables or files.

### Owner setup for B (F-058 v4)

Perform these one-time steps in order; record only placeholders publicly.
No owner step makes or keeps A a user of B's drive.

1. Create dedicated synthetic account B, distinct from A and the owner's accounts,
   with its own kDrive and no real data. B's drive has no user other than B,
   except A as an External user, listed or not; no team.
2. Signed in as B in the kDrive web UI, create the empty directory
   `kdrive-mcp-acceptance-marker` at the top level of personal files. Put nothing
   in it and never share it.
3. Create B's API token in "Tokens API → Créer un token", with application
   "Application par défaut" and scope `drive` only. Keep its expiry privately.
4. Keep secret `ACCEPTANCE_B_TOKEN`, with private value `<B_TOKEN>`, only in the
   existing main-only `real-acceptance` environment, never at repository or
   organization scope.
5. Signed in as B, check that user management lists B and at most A (External),
   no other user and no team, and that the marker has no share, invitation or
   child. Signed in as A, check that shared-with-me holds no item from B.
   Invitations on other files may remain, but none on B's drive root or on
   `Private`, and none without a file: cancel every pending invitation in B's
   user management that is not tied to a file.
6. `ACCEPTANCE_A_EMAIL` may stay in the environment for later use, unreferenced
   by any workflow. BR-015 v11 rejects every reference, so it is never exposed
   to a run. Delete it only if the owner chooses to, after this version merges;
   v1 on main still reads it before then.

No B token gives `bSetup: absent`, B `pending setup` and zero B calls or A-side B
calls. A B token gives `present`. No e-mail or identity input is accepted.

## Discovery and binding

The fixed non-paginated `GET /2/drive/init?with=drives` snapshot must be terminal
HTTP 200 with a bounded valid success envelope and unique drive IDs/roles.
Explicit continuation and count contradictions refuse; unknown envelope/data
keys only set `initUnknownKeys`. Projected recording Content-Length values are
not provider framing predicates. Folder lists require explicit `has_more`,
unseen bounded cursors, and terminal false within eight pages/400 entries.
Both marker locations are completely scanned before uniqueness is decided.
Every selected object is confirmed by an exact item read.

Ownership uses normalized `created_by`. A present init `data.user.id` must be
valid and match the marker owner before any write. When absent, that owner is
provisional. A definite successful first confined create and exact returned-ID
read-back must bind the token to that owner: prefix creation at bootstrap,
otherwise creation of the run's one disposable child. Reconciliation cannot
bind identity. Missing, invalid or mismatched create ownership is a contradiction.
No candidate route except read-only trash inspection/fallback/cross-check, and
no anchor create or mutation, precedes binding. Root ID 1 terminates ancestry;
its recorded self-parent is valid and is never followed.

CI creates or finds `kdrive-mcp-acceptance-probe` directly under the marker.
The canonical file `kdrive-mcp-acceptance-anchor.txt` directly inside it contains
exact UTF-8 bytes `kdrive-mcp-acceptance-anchor-v2\n` and whole Unix timestamp
`1700000000`. Every target/parent and its chain through prefix and marker is
reverified before mutation. The persistent prefix/anchor are never disposal
or purge targets. Existing canonical state must match entirely; CI never adopts
a changed baseline or repairs it.

The probe first creates a disposable child and qualifies its timestamp setter.
Only a qualified setter permits writing the run marker to the anchor.
An unavailable setter leaves the anchor probe `not run`; a missing anchor stays
absent. A qualified setter allows bootstrap and exact canonical read-back.
The same one disposable child is reused for timestamp, version, share and trash
qualification. Unsupported routes remain independently `not qualified`.

## Run, private state and bounds

Dispatch only on canonical current main with mode `qualification`. The launcher
verifies the clean selected SHA against freshly fetched canonical main and reads
policy before materializing credentials. Install/build run without provider
secrets. Make/Compose use the prepared image, with no runtime install, shared
cache or Docker socket. Secrets are read-only outside checkout/build contexts;
private intent/dispatch/ACK state is owner-only and flushed before dependence.
Runtime writes an unsuccessful unresolved checkpoint before provider work.
Always-run finalization removes local credentials/state while execution remains
available; runner loss never proves provider cleanup.

The serial ledger covers every direct call, including storage hops and cleanup:
60-second quiet start, at least 1,200 ms after the preceding terminal attempt,
at most 50 attempts per rolling 60 seconds. Each attempt reserves 6,200 ms,
including its complete 5,000 ms upload/body deadline. Reserve each whole bounded
action and cleanup before dispatch; unknown/unbounded routes refuse.

| Allocation                     | Attempts | Elapsed limit                     |
| ------------------------------ | -------- | --------------------------------- |
| Boundary/probes/reconciliation | 128      | 900,000 ms, including quiet start |
| Cleanup/final verification     | 48       | 600,000 ms                        |
| B probes (present setup only)  | 48       | 300,000 ms                        |
| B cleanup (shared finalizer)   | 16       | 160,000 ms                        |
| Whole operator                 | 240      | 1,960,000 ms                      |

Preparation has 10 minutes, the operator step 33, finalization 5 and overhead 5;
the runtime job has 53 minutes and isolated evidence 5. Unused cleanup reserve never enlarges
probes. A 429 stops qualification without retry; cleanup first spends 60 quiet
seconds from its reserve. A cleanup 429 is definite non-execution, never clean.
Pacing never changes the product deadline or introduces product-request waits.

## Disposal, capacity and owner recovery

Before dependent writes, inspect the complete live prefix and scoped trash.
Require at most 8 retained children, each with exact prefix parent, matching
owner, run-unique qualification name and trashed status, confirmed by exact
reference. Malformed/incomplete inspection refuses even after prefix bootstrap.
A filtered 4xx other than 401/429 permits one bounded unfiltered fallback.
Before every disposable create, always cross-check the unfiltered page; a
fallback already performed supplies that cross-check. Filtered entries missing
from it refuse; capacity is measured from the unfiltered selection. Eight
retained children permit inspection but reserve no new child slot.

After item-to-trash, a positive control must find exactly this run's child
under the same predicates before any purge. If the filtered control misses it,
one unfiltered control is permitted. Finding it only there proves disposal but
makes filter semantics `not qualified` and runtime unsuccessful. An exact trash
GET alone cannot substitute for the control. Candidate 401 on either trash list
is `not qualified` with no fallback and no tokenLost.

A run creates at most one disposable child. From empty scoped trash, fallback
allows eight runs, retaining one child per run; the ninth refuses. At capacity,
the owner must manually purge only the verified disposable qualification children
in the provider interface, signed in as A. Identify each exact prefix parent,
owner, run-unique name and trashed status. Preserve marker, prefix, anchor and
unrelated items. If exact identification is unavailable, stop for owner
reconciliation. A subsequent read-only inspection must verify capacity before
writes resume. Manual purge cannot bypass an unqualified trash inspection.

For interrupted bootstrap, a changed anchor, token loss, a failed positive control
or an identity-binding contradiction, use owner recovery rather than replaying
writes. For an identity contradiction, verify the stored token belongs to A
and the marker was created signed in as A **before deleting** the prefix;
replace the token or recreate the marker as needed. Then, signed in as A,
permanently delete only the exactly identified dedicated prefix, including its
anchor, disposable children and all its trash entries, preserving the marker
and unrelated items. If the prefix or its trash cannot be identified exactly,
stop for owner reconciliation. This is owner recovery, never CI deletion or
automatic repair. With a valid replacement token when necessary, the next run
rediscovers the marker, verifies absence of old state and re-bootstraps using
the same boundary and binding checks. A repeat contradiction after verified
recovery is a BR-468 measured contradiction for the next F-057 version; do not
start another recovery cycle.

Lost creates receive bounded parent/name reconciliation, never another create.
An unresolved probe create gets exactly one further bounded read-only finalizer
pass; only a uniquely verified disposable child may then be disposed. Persistent
bootstrap objects remain. Other uncertain writes use exact proven references.
Unknown disposal/restore or runner loss stays unresolved.

The first unexpected 401 on a repository-observed method/route stops further
calls without retry and emits only:

```text
ACCEPTANCE_TOKEN_INVALID_OR_ACCESS_LOST: token invalid or access lost; verify test-drive access or replace the affected account token in the protected real-acceptance environment and update its expiry setup record
```

Unobserved candidate routes, including GET versions/link and trash lists, remain
exploratory after synthetic success: their 401 is `not qualified`, never token
loss. Known-target teardown stays bounded; deliberate denial assertions are exempt.

## Public evidence and interpretation

Only `real-acceptance-summary-<run_id>-<run_attempt>-<SHA>/summary.json` is uploaded
for 30 days. Schema version 7 is bounded to 64 KiB with only fixed enums, numbers,
SHA/run/attempt/date and exactly the BR-472 boolean presence fields. Its mandatory
`identityBinding` is `init-match`, `first-create-bound`, `contradiction`,
`unresolved` or `not-attempted`. Presence means a raw property exists, including
null/invalid values; it never establishes qualification or publishes a provider
value, dynamic key, identifier, URL, content or raw error. Fixed rendering shows
presence as yes/no. Checkpoints use the same schema.

Metrics exclude pacing, include terminal body completion, use nearest-rank
percentiles and six fixed buckets, mark maximum-rank estimates low sample and
censor timeouts. No-sample routes are `not measured`; there is no latency pass
threshold. The maximum rolling count is not achieved throughput or a #77
product-traffic measurement. API requests use product headers and API-only bearer;
storage has no bearer/Cookie. DELETE has no body or Content-Type.

The isolated built-ins-only publisher uses no account secret/environment and
executes no artifact content. Actions metadata independently binds canonical
repository/workflow/main-dispatch, runtime job, run/attempt and head SHA. Artifact
creation must lie in exactly one complete runtime-job window, belonging to this
attempt. Compare `<SHA>...main` must be `identical` or `ahead`. Missing, ambiguous
or unreadable provenance refuses publication. Fixed rendering writes workflow
summary and only open #87, identified by
`87-qualification-<run_id>.<run_attempt>-real-acceptance-workflow`.

Supported A-only assertions, bound identity and verified cleanup must pass for
runtime success. B additionally requires absent setup with `pending setup`, or
present setup with `qualified`; every other B result is unsuccessful. Measured
unsupported routes remain explicit.
The sole successful dependency skip is anchor `not run` with timestamp
`not qualified` and verified disposal/restoration. Contradictions, uncertainty,
429, assertion failures and incomplete cleanup make runtime unsuccessful.
Valid partial evidence remains publishable without changing runtime failure.
Curate reusable measured facts into a reviewed observation update linked to
#87 evidence; never add per-run files or claim full acceptance/activation.

## F-057 v3 qualification

V3 retains token-only discovery, confinement and the 128/48/176 attempt caps.
The D14 worst case is 113 probe attempts, 47 cleanup attempts and 160 total;
per-action reservations replace the v2 blocks. The accepted run qualified
share, timestamp and anchor; no full acceptance is claimed and B remains
`pending setup`.

The share pre-create GET admits only HTTP 404 or a successful envelope with
`data: null`. The public create body is exactly
`{"right":"public","can_download":true,"can_edit":false,"can_see_stats":null}`.
The official client omits `valid_until` on the free tier; the probe omits it
because the tier is unknown. This can create a public link to disposable
synthetic content. The owner accepted this residual risk for qualification.
Only matching `file_id` and `right: "public"` qualify it; effective access is
unmeasured. The URL is never logged, recorded or rendered. Cleanup runs after
any dispatched share create, including failed or uncertain responses. It reads
the link, then sends one confined bodyless delete unless absence is proven or
a valid normalized `file_id` identifies a different item, and proves removal
by HTTP 404 or `data: null`. Child disposal proceeds even if link removal is
unresolved; trashing a child is not proof that its public link was removed.

Timestamp qualification uses `conflict=version` direct upload with
`last_modified_at=1700000001` and different fixed child bytes
`qualification-timestamp`. The probe-only builder appends that parameter to
the validated product route; the product upload behavior is unchanged.
Exact item/content read-back must preserve ID, parent, name, live file type and
the requested timestamp. An ignored child timestamp is `not qualified`, with
anchor `not run`. After child qualification, anchor creation first writes
`kdrive-mcp-acceptance-anchor-placeholder\n` (UTF-8, final newline), then a
single timestamp upload writes canonical `kdrive-mcp-acceptance-anchor-v2\n`
and `1700000000`. Probe restoration is that same single canonical upload and
its own exact read-back. A placeholder anchor is non-canonical and requires
owner recovery; CI never repairs an interrupted bootstrap on a later run.

F-057 originally emitted schema 3. F-059 accepts only schema 7 at runtime,
checkpoints and publication; earlier schemas are refused. `shareUrl`, `shareFileId`, `shareRight`, `shareValidUntil`
and `shareAccessBlocked` are presence booleans, replacing `shareEnabled`.
`shareAbsence` is `not-run | http-404 | null-data | http-4xx | http-5xx |
object-data | other-2xx | other-status | none`. `shareCleanupAbsence` is
`not-run | http-404 | null-data | not-proven`. `mutationFailureStatus` records
only the first failed dispatched attempt per mutation alias, as
`400 | 401 | 403 | 404 | 405 | 409 | 413 | 415 | 422 | 429 | 5xx | other | none`.
GET link failures never set mutation keys; empty-body successful DELETEs do
not set them either. Read-back failures remain result/cleanup evidence.

### Owner recovery for a residual public link

If a run reports `shareCleanupAbsence: not-proven`, cleanup `unresolved`, or
publishes no summary, stop dispatching qualification. In the web UI, signed in
as account A, first verify the dedicated token's sole-drive access and the exact
owner-created marker boundary. Under that verified marker's dedicated prefix,
permanently delete every disposable qualification child, whether live or trashed.
This includes every run-unique `qualification-` child in the prefix and its
scoped trash, even if the run reported successful child trash/purge. Deleting
only the link or only a live child is insufficient for this recovery procedure.
Never broadly purge the drive, adopt another owner's objects, or delete the
marker. Keep evidence private and sanitized. Restore a non-canonical anchor
only through the existing owner recovery procedure, preserving the marker;
repeat contradictions require the next F-057 version before another dispatch.

## B qualification and recovery (F-058 v4, pending acceptance)

B init precedes A's first write; all other B work follows A's cleanup. A admits
exactly one non-external drive. With present B setup, known B init permits at
most one external drive equal to B's. With absent B setup or a B init fault,
received external drives are tolerated without phase-1 reads. B faults leave
A's phase-1 results intact.

B writes require bound A identity, no contradiction, token loss or 429 and B's
verified unique marker. Four checks run in order: empty complete marker children;
B's drive users; B's drive invitations; A's complete shared-with-me with no item
from B's drive. The two drive listings each request `page=1&per_page=100` and
must prove a complete listing of fewer than 100 entries. Users must contain B's
single active admin and at most A as External, with any status. A's user ID is
A's bound actor in positive safe integer form; a listed External user must match
it. Invitations require an integer `file_id` and a string `status`; an invitation
on the marker, a live marker child, the root or `Private` refuses, regardless of
status. Other-file invitations are tolerated. If the user check fails, the
invitation read still runs once for diagnostics, with zero writes.

B creates one disposable directory, binds its actor from read-back and checks
that both drive IDs and actors differ. It sends exactly one user share with
right `write`, whether or not A is listed among B's drive users. Its private
intent/ACK journal records the recipient before dispatch. Only a boolean `true`
share result and the qualified access listing with exactly one matching A user
can grant the share. A pending share is `not qualified`. A's direct exact directory read with
`capabilities.can_write === true` proves visible write access. The unscoped
received listing is informational: `aListing` records `listed`, `not-listed`,
`unverified`, or a real `contradiction`. An empty or unavailable listing does
not veto a successful direct read. A duplicate or another B directory does.
The precondition listing guards only against listed contradictions: absence
cannot exclude older unlisted shares. The dedicated empty setup, live marker
and invitation checks, prior exact cleanup proof and owner recovery bound that
residual risk; no B-wide access or trash scan is performed.

Revocation requires the own-access-only listing and A's direct exact item denial
(401/403/404), followed by one A init 2xx proving token liveness. `denialClass`
records only that accepted probe denial, even if liveness fails. The init's
membership snapshot does not prove revocation. A single monotonic 60-second
window permits at most 12 denial reads, dispatched at least 5 seconds apart,
with timeouts clipped to the remaining window. Exact visible responses,
timeouts, transport errors and 5xx retry within those same bounds; contradictions,
malformed responses and other statuses stop. No 429 retries. The window is a
chosen bound with unmeasured provider convergence, not a timing guarantee.
Every A item read of B's drive is exempt from A token loss. The informational
post-share listing also exempts 401; the precondition listing and liveness init
retain token-loss detection. After A token loss, B disposal continues but the
final A denial is skipped and cleanup remains unresolved. B token loss stops
every B call, finalizer included. A and B loss is `tokenLostAccount: both`.

F-059's pending info extension raises the B probe worst case to 52 of 60
attempts (8 attempts of margin): 382,400 ms provider time plus one 5,000 ms
local ceiling is 387,400 ms within 420,000 ms. Cleanup has 12 single-pass attempts, 14 with uncertain-create recovery.
Operator plus one finalizer share 16 attempts and 160,000 ms, including one
60-second quiet period after 429. At most one interrupted read and one fresh
exact validation add two attempts: two-pass bounds are 14/16 attempts and
146,800/159,200 ms. The whole operator has 252 attempts and 2,080,000 ms;
job/run/finalizer timeouts are 55/35/5 minutes. A allocations stay unchanged.

Cleanup keeps this order: access listing; delete the sole matching journaled A
user if present; access listing; trash once and exact proof, filtered then
unfiltered controls; exact re-read, purge once, exact 404; invitations; one A
direct item denial. Completed results, failures, proof and reservations survive
operator loss and are skipped on resumption. Before an unsent purge the finalizer
makes one fresh exact validation. It reserves remaining purge work before any
missing diagnostic, preserving the step order. No mutation is replayed; an
uncertain purge is checked only by exact read. No second finalizer pass is allowed.
Access and control failures cannot suppress exact-proven disposal. Unrelated
control metadata never authorizes another target; control contradictions and
other run-like residues prevent clean but do not veto this folder's purge.
An exact-read identity conflict prevents purge. A's trash controls stay unchanged.
An invitation on the run folder, or without integer `file_id`, prevents `clean`;
other-file invitations are tolerated. No drive-user mutation is performed.

### B recovery

Recover when B cleanup is `unresolved`, revocation is `not-proven`,
(`share` is `granted`, `contradiction` or `uncertain` and `revocation` is not
`proven`), B is `failed` with `tokenLostAccount` `B` or `both`,
`bQualification.preconditions` is `marker-check-failed`, `user-check-failed`,
`invitation-check-failed` or `share-check-failed`, or no summary is published
after `bSetup: present`.

Signed in as B, use "Cancel the sharing" to remove every access other than B's
own and every invitation on B's marker and on disposable folders directly under
it. Permanently delete those folders, live or trashed, preserving the marker.
In every recovery case, then check B's kDrive user management: remove every user
other than B and A (External), and every team. A, listed or not, is never re-added
or re-invited for the run.

Whenever `invitationListing` is `entry-field`, regardless of `preconditions`,
also cancel every pending invitation in B's user management that is not tied to
a file. Whenever it is `subtree`, also cancel every invitation on B's drive root
or on `Private`. If the next run reports the same `invitationListing` value,
make no further owner attempt and open a D-58-10 follow-up.
Signed in as A, check that shared-with-me holds no item from B's drive; if one
remains, cancel it with "Cancel the sharing" while signed in as B.
Recovery is complete only when the next run passes BR-476 v3's preconditions.
Record only "recovery done" and the date in the ticket.

B `qualified` is exactly the schema-v6 conjunction of qualified boundary,
distinct accounts, met preconditions, granted share, matching actor,
visible write access, proven revocation, clean B cleanup, no token loss and
no 429; `aListing` must be `listed`, `not-listed` or `unverified`,
`cleanupBlocker` `none`, `disposal` `purged` and `denialClass` non-`none`.
Runtime succeeds only with B absent and `pending setup`, or B present
and `qualified`, alongside the existing A success conditions. Valid partial
evidence stays publishable. B qualification never claims full acceptance.
AC-12 remains two later Real dispatches: F-058 and its BR versions stay pending
until both have B qualified and clean, no token loss and unchanged accepted A
results. Each run records `aListed`; either membership case may stay unmeasured.

### B cleanup diagnostics and owner action

`cleanupBlocker` names the first unsatisfied proof in the fixed order below;
`disposal` independently records removal, even when access diagnostics failed.
Follow the B recovery procedure above for every unresolved result. Never retry
an uncertain mutation manually through the script, and never broaden its target.

| `cleanupBlocker`   | Recovery focus                                                                                            |
| ------------------ | --------------------------------------------------------------------------------------------------------- |
| `none`             | No cleanup blocker; `not-run` means no B write dispatched. Check other recovery triggers above.           |
| `b-token`          | Restore B's drive-scoped token through protected provisioning, then recover as B.                         |
| `journal`          | Do not reconstruct IDs or replay intents; recover accesses and disposable folders as B.                   |
| `folder-proof`     | Identify disposable children under the marker in B's UI; remove them while keeping the marker.            |
| `access-check`     | Cancel every non-owner access and invitation on the marker and disposable folders.                        |
| `trash-identity`   | Inspect the live/trash disposable folders in B's UI; no script purge was authorized by that exact read.   |
| `trash-proof`      | Check live and trashed disposable folders, then permanently delete them as B.                             |
| `trash-control`    | Inspect run-like trash residue as B, even when this run's disposal is `purged`.                           |
| `purge-send`       | Check and permanently delete the disposable folder as B.                                                  |
| `purge-proof`      | Check whether the attempted purge removed the folder; permanently delete any remaining disposable folder. |
| `invitation-check` | Cancel invitations; also apply the `entry-field`/`subtree` recovery above when recorded.                  |
| `a-denial`         | Check A's received view and cancel any remaining B share while signed in as B.                            |
| `budget`           | Complete recovery in B's UI; a new run does not resume or enlarge the old reserve.                        |

| `disposal`                | Owner action                                                                            |
| ------------------------- | --------------------------------------------------------------------------------------- |
| `not-run`                 | No B write dispatched; apply any precondition recovery trigger above.                   |
| `purged`                  | Exact 404 proves this folder removed; resolve any independent cleanup blocker.          |
| `uncertain`               | Purge dispatched without exact 404 proof; inspect B's trash before any manual deletion. |
| `not-sent:b-token`        | Restore protected B provisioning and remove remaining disposable folders as B.          |
| `not-sent:journal`        | Recover manually as B without reconstructing or replaying journal intents.              |
| `not-sent:folder-proof`   | Locate only disposable folders under the marker in B's UI and remove them.              |
| `not-sent:trash-identity` | Inspect identity in B's UI and remove the disposable residue manually.                  |
| `not-sent:trash-proof`    | Check both live and trashed folders and permanently delete the disposable residue.      |
| `not-sent:purge-send`     | Permanently delete the disposable folder as B.                                          |
| `not-sent:budget`         | Complete manual recovery; do not extend or reset this run's counters.                   |

AC-12 records each run's `aListing`, `cleanupBlocker`, `disposal` and probe-only
`denialClass`. Aggregated `b-item` metrics do not identify the phase of a denial.
Two qualifying actual-main dispatches remain required; no acceptance is claimed here.

## Automated info observation (F-059 v1; pending acceptance)

No new secret, configuration or provisioning is required. After successful
secret-free PR-CI rehearsal, implementation gate/CI and F-050 v2 review/freeze,
one protected qualification dispatch on actual main can supply metadata
acceptance evidence for #75. The retained `make kdrive-info-acceptance` is
synthetic-only regression, not an acceptance procedure, and owns no real-token AC.

The observation reuses three exact parsed JSON envelopes obtained with A's token:
the timestamp child's identity/parent/type/content-verified read-back before its
next version upload, the verified A prefix ancestry response immediately before
the timestamp mutation, and the active B run-folder direct response after granted
share and visible-write proof. Received listing absence does not exclude it.
Only one extra A `init` is permitted after grant and before revocation, solely for
received-role normalization. It is charged once as `init` in the B probe row,
with existing pacing, 5,000 ms deadline, 429/stop and A token-loss policy.

A probe-only in-memory bridge re-serializes each whole parsed envelope without
edits and calls the compiled production adapter's actual live inspection. It
admits only the exact item GET and, for received, one init replay; credentials
must be the fixed non-secret placeholder. There is no forwarding, mutation,
listing or download. At most four local exchanges share one 5,000 ms ceiling.
Local exchanges never enter upstream request metrics. Synthesized HTTP status
and headers supply no real transport/header evidence. This proves scalar
conversion, not real received-namespace MCP authorization when listings omit
items (#168); synthetic policy/MCP parity remains mandatory.

With B present, reserve its init attempt and the local ceiling in B's probe row
before starting. All inspection follows the post-grant init and precedes
revocation. If no init runs (share not granted/ineligible or interrupted), inspect
available file/folder samples at B-probe end before cleanup, under the same single
reservation and do-not-start rule. Interrupted received remains `not-run`.
With B absent, inspect after A probes in A's row: the conservative provider bound
853,600 ms plus 5,000 ms is 858,600 ms within 900,000 ms. Charge local work once;
never borrow cleanup capacity or reset counters. Whole-operator caps stay
252 attempts/2,080,000 ms and B cleanup stays 16 attempts/160,000 ms.

Schema 7 retains schema 6's B conjunction and adds exactly `info.file`,
`info.folder` and `info.received`. File/folder values are `qualified`, `mismatch`,
`unsupported` or `not-run`. Received additionally permits `unavailable` for
absent setup or a completed unavailable share, and `role-unattainable` only after
adapter refusal with a complete valid init and absent external role or
unattainable shared path/consistent chain. Invalid init is `unsupported`, never
role absence. A complete adapter output always follows normal comparison even
when a raw role/path predicate says unattainable. Conversion/identity mismatch
wins over unsupported metadata. Required unsupported dates, or file sizes, cannot
qualify merely by converting to null. Every folder expects null size.

The file must match known bytes and harness-written seconds; this establishes
field name, numeric shape and write/read symmetry. Independent seconds-unit
evidence comes from the prefix folder date's inclusive
`1700000002..operatorClockSeconds + 86400` window, captured at that read.
Millisecond-now, centisecond-now, zero or propagated old timestamps cannot
qualify that window; unsupported provenance may keep this AC open indefinitely.
The received folder uses the generic whole-seconds oracle without this window.

Only completed closed enums are checkpointed and rendered. Raw snapshots never
enter journals, private durable B state, artifacts or logs; they are discarded
following inspection. Finalizer recovery retains completed outcomes and leaves
unsampled/interrupted checks `not-run`, without re-reading snapshots or repeating
init. Metadata outcomes alone never alter provider success, revocation or disposal.
If cleanup is unresolved, follow the existing A/B recovery procedures above.
A mismatch/unsupported outcome with clean cleanup needs a sanitized observation
and reviewed diagnosis, never a repeated timestamp write or changed window.

F-050 AC-09 additionally requires successful dispatch, every A-only probe
qualified (including timestamp and anchor), no token loss/429, clean A cleanup,
B qualified with clean cleanup when present or pending setup when absent,
file/folder qualified and received qualified or unavailable or role-unattainable.
Either latter outcome requires an explicit unverified received metadata and
authorization residual-risk statement. B present but not qualified cannot pass
this AC. Record actual SHA, date, invocation and every F-050 AC in #75, then
curate a sanitized observation with its evidence link. No observation or #75
closure is claimed by this implementation; unsupported or not-run stays open.
