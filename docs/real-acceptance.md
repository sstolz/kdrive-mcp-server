# Protected phase-1 real qualification

F-057 (#87) is token-only A-only qualification. Release gating remains disabled.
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
   The complete inventory includes received drives; extra reachable drives refuse
   before any write. Issue a token with product-wide `drive` scope only. Store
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
   state through secrets, inputs, variables or files. B is not provisioned or
   called in v2. Every B-dependent item remains exactly `pending setup`, even
   when legacy B setup exists; its credential is never loaded.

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
| Whole operator                 | 176      | 1,500,000 ms                      |

Preparation has 10 minutes, runtime finalization 5 and overhead 5; runtime job
has 45 minutes and isolated evidence 5. Unused cleanup reserve never enlarges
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
for 30 days. Schema version 3 is bounded to 64 KiB with only fixed enums, numbers,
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
runtime success. B pending setup and measured unsupported routes remain explicit.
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

Only summary schema 3 is accepted at runtime, checkpoints and publication;
schema 2 is refused. `shareUrl`, `shareFileId`, `shareRight`, `shareValidUntil`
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
