---
id: F-059
title: Automated info metadata observation in protected real acceptance
ticket: "#75"
status: frozen
version: 1
---

## Context

F-050 v1 is frozen and remains pending acceptance. Its AC-09 needs a real
observation of independently known file bytes and modification seconds,
folder size nullability and, when available, received-share metadata.
The numeric-seconds source remains an inference until that observation.
The owner decision `75-deferral-1-orchestrator` (2026-11-24) requires this
observation inside #87's protected automated acceptance, without a manual
owner acceptance run. This feature supplies that deferred part; it does not
close #87 or enable full acceptance or release gating.

[F-057 v3](F-057-real-acceptance-in-ci.md) explicitly excluded this work.
[F-058 v5](F-058-b-setup-qualification.md), now done, supplies a B-to-A
run-folder share whose direct readability is independent of received-list
presence. Existing timestamp qualification supplies a disposable child with
known bytes and seconds before subsequent version operations modify it.
The baseline of this authoring worktree is `9b56c66`.

This is security-sensitive because the protected runtime holds real tokens
and a new consumer handles private provider responses. Before freeze it needs
independent strong spec approval and a strongest-tier decision pass; the code
needs the corresponding reviews before merge. This draft is not a freeze.
F-059 v1 is amended before freeze.

## Scope

1. Add an info observation to the existing protected `qualification` dispatch
   in `.github/workflows/real-acceptance.yml` and `scripts/real-acceptance/`.
   Reuse its existing admission, A token, operator, journal, finalizer,
   checkpoints and isolated evidence publication. No workflow edit, BR-015
   version, secret, configuration or provisioning change is needed.
2. Select these three samples, retaining their raw responses only privately
   in memory until classified:
   - **File:** the exact child metadata read-back inside `stamp()` in
     `probe-discovery.ts`, after the existing timestamp upload of UTF-8
     `qualification-timestamp` (23 bytes), seconds `1700000001`, and its
     existing content verification. Compare before `probeVersion()` uploads
     different bytes. Require definite upload success and verified identity,
     parent, type and content before calling a sample qualified. No anchor
     mutation, extra upload, timestamp fallback or extra content read is added.
   - **Folder:** reuse the exact verified live A prefix metadata read in
     `ancestry()` immediately before the child timestamp mutation in `stamp()`,
     under the marker. Its size must convert to null even if raw size is
     numeric; require its raw `last_modified_at`, interpreted as whole Unix
     seconds, inside the inclusive wall-clock window
     `1700000002..operatorClockSeconds + 86400`, where `operatorClockSeconds`
     is the operator clock captured at that folder read. The floor is above
     both harness-set stamps. A date outside this window is `unsupported`
     unless a conversion mismatch takes precedence. No independently set
     folder date is assumed.
   - **Received:** reuse BR-477 v4's direct `b-item` response for B's exact run
     folder, read with A's token after `share: granted` and before revocation.
     Require the existing `visible-write` identity/capability proof, without
     requiring `aListing: listed`. Read no B item with B's token for this check.
3. Run the real compiled adapter inspection on each same-response sample as
   specified below. Add at most one bounded A `init` read after B's share is
   granted and before revocation, solely for received-role normalization;
   require it for eligible received inspection and never use it for discovery,
   identity binding or revocation proof. The sample
   includes the parsed JSON envelope, re-serialized without edits, not merely
   two extracted fields. The bridge synthesizes status and headers; the real
   run does not evidence transport or header handling.
   Existing proofs select targets; no snapshot creates a product grant.
4. Emit only schema-v7 closed status fields and retain existing qualification,
   refusal, rate-limit and cleanup policy. Unsupported real metadata keeps
   F-050 AC-09 open even if the existing qualification run otherwise succeeds;
   received `unavailable` or `role-unattainable` alone does not block it, with
   the explicit residual risk defined below.
5. Extend normal secret-free PR-CI rehearsal through the existing external
   doubles (BR-470 v2), including actual admission, launcher, runtime,
   sanitizer, checkpoint recovery, publisher and finalizer. No Real run is
   requested until rehearsal and the implementation gate/CI have passed.
6. In the implementation PR, amend F-050 to v2 by review and freeze: replace
   Scope 9 and AC-08/AC-09's manual command/procedure with this automated
   procedure and its rehearsal. F-050 v2 AC-09 explicitly counts
   `role-unattainable` as not available for comparison, with unverified received
   metadata and authorization residual risk recorded. This changes acceptance
   meaning as well as procedure. A second F-050 v2 AC-09 meaning change
   requires the A prefix folder date to pass the wall-clock window above; v1
   required only folder size nullability. Preserve all product rules and prior
   evidence. Keep `scripts/kdrive-info-acceptance.ts` and
   `tests/kdrive/info-acceptance.test.ts` as synthetic-only regression, without
   deletion, and retain the BR-436/BR-437 Verification mappings. Reword
   README guidance and Makefile help in the implementation PR to state that
   the retained command is synthetic-only regression, not an acceptance
   procedure; it owns no real-token acceptance AC.
   Update its provisional capability and guidance to remove the obsolete manual
   owner acceptance requirement. This draft does not rewrite a frozen spec.
7. Prepare pending BR-479 v1, BR-480–BR-481 v1, BR-464 v5, BR-467 v6 and
   BR-472 v7, the relevant indexes, capability entry and Unreleased entry in the implementation PR.
   After successful actual-main acceptance, a subsequent reviewed records PR
   marks F-050 done, promotes BR-063 v2, BR-428 v2, BR-436 v1 and BR-437 v1,
   and synchronizes this feature's accepted records. Close #75 only after
   all F-050 ACs are evidenced on actual main and the sanitized observation
   is recorded. Do not equate a successful dispatch with all-AC acceptance.
   No release or VERSION change is authorized.

### Production conversion and same-response bridge

Use `createKdriveAdapter()` from compiled `dist/kdrive/adapter.js`, calling
`dependencies.inspect(ref, "live")` for A's file/folder and
`dependencies.received.inspect(ref, "live")` for B's folder. These paths
execute the actual `liveInfo()` used by `kdrive_info`, not an acceptance copy
of its date converter. Load compiled modules as the other scripts do; source
`.js` specifiers are not remapped by running TypeScript scripts directly.

A probe-only external transport bridge, using the existing adapter
`lookup`/`connect` composition seams, serves the captured response to this
adapter in-process. It permits only the selected exact item GET and, for the
received adapter, one replay of A's post-grant init response. Build the
bridged adapter with the fixed non-secret token `info-snapshot-placeholder`;
the bridge asserts that every request carries only that placeholder and
refuses any other credential. A's real token is never passed to the bridge.
The bridge performs no upstream forwarding, admits no mutation/download/listing route and fails
closed on any unmatched request, duplicate request or different target. No
provider scalar, identity, ancestry, capability or role is invented or filled
in. This is read-response reuse within this execution, not persisted provider
state or replay of a mutation. Raw snapshots never enter the journal,
checkpoints, evidence artifacts or public logs. Bridge resources are disposed
in finally blocks without interrupting the existing provider cleanup.

Across three samples the bridge admits at most four local exchanges (three
item GETs and one received-role init GET); all inspection/bridge work has one
shared 5,000 ms wall-clock ceiling inside the existing operator time cap.
Local exchanges are not upstream requests and must not inflate provider route
metrics. The three original provider reads retain their existing charged
aliases; the single additional post-grant A init uses the existing `init`
alias, charged once to the B probe row under BR-467 v6. No new mutation,
retry or route alias is authorized. When B is present, run all three
inspections after the post-grant init and before revocation. If the B probe
ends without that init (including a share not granted, an ineligible share,
or a B probe interrupted by a 429 or another stop), still run file/folder inspection at B-probe end, before B cleanup, subject to the
do-not-start rule; received follows
its eligibility outcome below. Both schedules charge the shared 5,000 ms
local ceiling to the same single B probe row. Reserve the init's 6,200 ms
attempt and that local ceiling in this row before starting. When B is absent, run file/folder inspection after the A
probes, charging and reserving the shared 5,000 ms ceiling in the A probe row
before starting. In either case apply the existing do-not-start rule and
never borrow cleanup reserve.
The B worst case rises from 51 to 52 attempts: 52 × 6,200 + 60,000 =
382,400 ms; including local inspection gives 387,400 ms, within 420,000 ms.
When B is absent, A's conservative bound is 128 × 6,200 + 60,000 =
853,600 ms; including local inspection gives 858,600 ms, within 900,000 ms.
The local ceiling is charged once, never to both rows.
The existing 60-attempt B cap leaves 8 attempts of margin; whole-operator
252 attempts/2,080,000 ms and all cleanup and workflow bounds remain unchanged.
If the reserve cannot fit, do not start this check. On restart do not re-read
samples or the post-grant init: retain only completed closed outcomes;
unsampled or interrupted checks remain `not-run`. The new read follows existing
pacing, timeout, 429 and A token-loss policy; a failed/invalid init is
`unsupported`, never evidence of role absence. It cannot change discovery,
identity binding, B share qualification or the post-denial liveness check.

This qualifies the production adapter's actual info scalars. It is not a
claim that the public MCP tool can currently authorize the B folder when the
received listing omits it (#168). Mandatory synthetic tests additionally drive
`infoPolicy()` and the MCP handler with the same fixtures, proving adapter-to-
seven-field-output parity in configured and received namespaces. Do not create
a fake listing, broaden configured roots to B or bypass a product refusal to
claim real received-namespace MCP authorization. The bridge and its injection
remain outside the shipped package; no product origin, TLS or CA override is
introduced. No production source change is required.

### Comparison and outcome definitions

Use an independent assertion oracle, not the production converter as its own
expected value. Check exact identity/type first. For files the size oracle
accepts only numeric non-negative safe integers through `9007199254740991`,
normalizing negative zero; folders always expect null. The date oracle accepts
only numeric whole Unix seconds in `0..253402300799` and compares the exact
whole-second UTC string in years 1970–9999. Missing, null, wrong-type,
fractional, negative, unsafe and out-of-range values independently expect null;
no alternate date field, unit inference or rounding is allowed. The file's
known-fixture oracle is 23 bytes and `2023-11-14T22:13:21Z`, checked against
both raw fields and converted output. The bytes independently evidence size;
the harness-written file timestamp evidences the field name, numeric shape
and write/read symmetry, not the unit independently. Unit evidence comes
from the A prefix folder's raw `last_modified_at`: in addition to the generic
date oracle, qualification requires the inclusive wall-clock window
`1700000002 <= raw <= operatorClockSeconds + 86400`, using the operator
clock captured at that folder read. Millisecond-now, centisecond-now and
zero values fail that window and are `unsupported` if conversion matches
the generic oracle; a conversion mismatch still takes precedence. The
received folder retains the generic date oracle without this A-prefix window.

After the received eligibility/role outcomes below are resolved, classification
order for an inspectable eligible sample is:

1. `mismatch`: identity/type contradiction, a supported file scalar differing
   from the known fixture, or either converted field differing from its oracle.
   This includes a non-null conversion where F-050 requires null. A conversion
   mismatch takes precedence over an unsupported raw field.
2. `unsupported`: no mismatch, but an optional raw scalar needed for a
   non-null qualification is absent or unsupported, or complete real adapter
   inspection cannot be obtained. For the file this requires supported size
   and date; for both folders the date must be supported, and the A prefix
   folder must additionally pass the wall-clock window. A folder's
   absent or invalid raw size never prevents its expected null qualification.
3. `qualified`: valid identity, both converted fields match the oracle and
   the preceding non-null requirements hold.

`not-run` means no eligible complete comparison was made (including missing
file/folder proof, stop, interruption or time reserve). The received check
alone is `unavailable` if B setup is absent or a completed B share/visibility
qualification establishes that no eligible active item is available. If B
work was interrupted or not attempted despite present setup, received stays
`not-run`, not unavailable.

For every otherwise identity/type-verified eligible received response, always
call `dependencies.received.inspect(ref, "live")`; the harness's raw role/path
predicate never bypasses the adapter. If the adapter returns complete output,
classify it normally in the order above, even when that predicate says the
role/path is unattainable. Allow `role-unattainable` only when the adapter
refuses (incomplete inspection) and either (a) a complete successful post-grant
init does not list B's drive as `external`, or (b) the direct response's
path/parents cannot meet `receivedItem()`'s shared-prefix and consistent-chain
requirements. The adapter refusal is required in either case. This closed outcome records
unverified received metadata and #168's authorization risk; it never fabricates
a role, path, chain or listing. Identity/type contradictions or an observed
scalar conversion mismatch remain `mismatch` and take precedence.
A complete successful post-grant init must satisfy the production adapter
`roles()` validity: a successful data envelope with a `drives` array, each
entry an object with a positive safe-integer `id`, no duplicate IDs, and a
string `role`. An empty drives array is valid; malformed entries or duplicate
IDs invalidate the entire init, even if a raw scan suggests B is absent.
Missing/invalid init, bridge failure or inspection failure for another reason
is `unsupported` and takes precedence over a path-only role refusal;
interruption is `not-run`. A supported role/path with invalid required metadata
is `unsupported`, never `role-unattainable`. Record only the closed enum
publicly, with an explicit sanitized residual-risk statement in acceptance
evidence, never the raw role/path/chain. Under the planned F-050 v2 AC-09,
received `unavailable` or `role-unattainable` counts as not available for
comparison, with that explicit residual risk.

An info outcome does not downgrade or upgrade A/B results or the runtime exit
status; existing upstream failures, contradictions, 429 and cleanup failures
retain all their original effects. Metadata comparison failure never skips
revocation, trash, purge, final verification or secret removal.

For acceptance, a qualified protected dispatch means `success: true`, every
A-only probe qualified (timestamp and anchor included), `tokenLostAccount: none`,
no 429 and clean A cleanup; if B setup is present it also requires `results.B:
qualified` with every retained BR-472 v6 invariant and B cleanup `clean`. B
absent may use `results.B: pending setup`. B present but not qualified cannot
satisfy F-050 AC-09, even if received is `unavailable` or `role-unattainable`.

## Business rules

- **BR-479 v1** — The protected info check selects only the timestamp child read-back before its next mutation, the verified A prefix ancestry read immediately before that child timestamp mutation, and the active B-to-A run-folder direct read made with A's token; it creates no fixture and adds at most one post-grant pre-revocation A init request solely for received-role normalization within BR-467 v6. Verified by: AC-01, AC-04, AC-05.
- **BR-480 v1** — Each selected sample is converted in-process by the compiled production adapter live-inspection path using the parsed JSON envelope obtained with A's token, re-serialized without edits (transport and header handling are not evidenced by the real run), and its resulting size_bytes and modified_at are checked against BR-436 v1 and BR-437 v1 without a replacement converter. The A prefix folder date qualifies only if raw last_modified_at is whole seconds in the inclusive 1700000002..operatorClockSeconds + 86400 window, where operatorClockSeconds is the operator clock captured at that read; otherwise it is unsupported unless conversion mismatch takes precedence. Verified by: AC-02, AC-03.
- **BR-481 v1** — Info outcomes alone do not change provider qualification or cleanup policy; F-050 AC-09 passes only after successful rehearsal and one protected dispatch on actual main with success true, all A-only probes including timestamp and anchor qualified, no token loss or 429, clean cleanup, B qualified when present or pending setup when absent, file and folder qualified, and received qualified or unavailable or role-unattainable with an explicit residual risk for either latter outcome. Verified by: AC-04, AC-06, AC-07.
- **BR-464 v5** — BR-464 v5 retains v4 and its retained clauses, except that the prohibition on a product/client run permits only BR-480 v1's read-only in-process production adapter snapshot inspection for F-050 AC-09 and one post-grant pre-revocation A init read solely for received-role normalization within BR-467 v6; no live MCP client run or additional mutation is authorized. Verified by: AC-05.
- **BR-467 v6** — BR-467 v6 retains v5 and its retained clauses except its probe worst-case calculation, adding at most one post-grant pre-revocation A init attempt to the B probe row solely for received-role normalization: the probe worst case is 52 attempts with 8 attempts of margin under the unchanged 60-attempt cap, and 52 × 6,200 + 60,000 = 382,400 ms plus at most 5,000 ms of local inspection fits the unchanged 420,000 ms cap; with B present all inspection runs after post-grant init before revocation, or file/folder inspection runs at B-probe end before B cleanup if that init never runs, under the same single B probe-row reservation; with B absent file/folder inspection runs after A probes in the A probe row, where 128 × 6,200 + 60,000 + 5,000 = 858,600 ms fits 900,000 ms, with the shared local ceiling reserved once in the applicable row under the do-not-start rule; whole-operator 252 attempts/2,080,000 ms, pacing, timeouts, cleanup reserves and workflow bounds remain unchanged, and the added read is never retried or repeated on resume. Verified by: AC-05.
- **BR-472 v7** — Summary schema version 7 retains every version-6 field and invariant and adds exactly one mandatory info object with exactly file, folder and received; file and folder accept qualified, mismatch, unsupported or not-run, and received additionally accepts unavailable or role-unattainable; runtime, checkpoints, sanitizer and publisher accept only version 7 and emit no raw metadata or item identifiers. Received role-unattainable denotes a verified eligible item for which the required received adapter inspection refuses (incomplete) and either its complete successful post-grant A init (valid under adapter roles(): a drives array of positive unique safe-integer ids and string roles) lacks B's external role or its direct path/parents cannot meet received normalization requirements; complete adapter output is classified normally even if the raw role/path predicate says unattainable; missing or invalid init is unsupported and takes precedence over path-only role refusal; unavailable and role-unattainable require an explicit residual risk in acceptance evidence and do not by themselves block F-050 AC-09. Verified by: AC-06.

## Acceptance criteria

The following test names are implementation targets, not passing-test claims.
Before changing touched runtime, sample timing or publisher behavior, pin it
with characterization tests on the unchanged base. Then observe new tests fail
before implementation. Run `make check`, PR CI and relevant verbose tests on
actual main before Real; the orchestrator supplies command results and SHAs.

- **AC-01 (BR-479 v1)** — Given the qualified timestamp child, an exact prefix
  proof and a granted B-to-A share, when info samples are taken, then the file
  is sampled before its next upload, expects 23 bytes and seconds 1700000001,
  the folder is the verified A prefix and received is B's exact active folder
  read with A's token, even with an empty received listing. Then the mutation
  trace is unchanged and the request trace adds only the single post-grant
  pre-revocation A init charged to the B probe row. Verified by planned
  `tests/real-acceptance/info.test.ts`, `TestBR479_v1_sample_identity_and_timing`.
- **AC-02 (BR-480 v1)** — Given those captured responses and A's post-grant
  init, when the compiled production adapter is invoked through the bridge,
  then each output is produced by its real live inspection from the same raw
  response, with at most four local exchanges; only the separately budgeted
  post-grant init is added upstream. Every bridge request uses only the fixed placeholder
  token; any other credential is refused without forwarding or logging it.
  Given an unexpected route, repeated GET, missing init snapshot or expired
  shared 5,000 ms ceiling, then no upstream fallback occurs and no false
  qualification is emitted. Given synthetic configured/received items, when
  real `infoPolicy()` and the MCP handler run, then their seven-field output
  contains exactly the same two converted scalars. Verified by
  `TestBR480_v1_adapter_same_response_and_tool_parity` in
  `tests/real-acceptance/info.test.ts`, retaining F-050 AC-05/AC-06 regressions.
- **AC-03 (BR-480 v1, BR-436 v1, BR-437 v1)** — Given raw size and date
  boundary matrices from F-050 AC-02/AC-03, when comparison runs, then valid
  file scalars convert exactly, every folder size is null and invalid scalars
  independently yield null. Given unsupported input and an incorrect non-null
  conversion, then mismatch wins; given a supported but wrong known file
  scalar, then mismatch is reported. Correct nulls on unsupported required
  fields report unsupported, never qualified. Verified by
  `TestBR480_v1_oracle_boundaries_and_precedence` in
  `tests/real-acceptance/info.test.ts`; explicitly include epoch, negative zero,
  the maximum year, numeric strings, milliseconds outside range, fractional,
  missing, null, NaN and infinity in synthetic in-memory cases. For the A
  prefix folder, assert both inclusive wall-clock boundaries qualify with
  matching conversion, values just outside report unsupported, and
  millisecond-now, centisecond-now and 0 report unsupported with correct
  generic conversion; incorrect conversion still reports mismatch.
- **AC-04 (BR-479 v1, BR-481 v1)** — Given B absent, a completed unavailable
  share, an interrupted present-B probe, a missing A proof and an eligible
  received sample with an invalid date, when status is finalized, then outcomes
  respectively distinguish unavailable, unavailable, not-run, not-run and
  unsupported. Given each info failure class, when provider cleanup runs,
  then the existing revocation/disposal/secret-removal trace still executes
  and only existing provider policy decides runtime success. Verified by
  `TestBR481_v1_outcomes_do_not_control_cleanup` and
  `TestBR479_v1_missing_samples` in `tests/real-acceptance/info.test.ts`.
  Given a complete post-grant init without B external, or a verified direct
  item without a shared-prefixed consistent path/parents chain, when the
  required received adapter call refuses with incomplete inspection, then
  received is `role-unattainable`. Given the same raw unattainable predicate
  but an adapter returning complete output, then normal classification applies:
  matching supported output is qualified and incorrect conversion is mismatch.
  Given an init with missing/non-array drives, non-object entries, invalid
  or duplicate IDs or non-string roles, even when B appears absent, then
  received is `unsupported`, never `role-unattainable`; an empty drives
  array is valid. Invalid init and unrelated inspection failure are
  `unsupported`, and identity/scalar mismatch wins. Given B present and
  the probe ending without post-grant init (share not granted, share
  ineligible, or interrupted by a 429 or another stop), then available
  file/folder samples are inspected at B-probe end before B cleanup, under
  the single B-row reservation, or remain `not-run` under the do-not-start
  rule; received is `not-run` for the 429/stop-interrupted case and otherwise
  follows the completed-unavailable or interrupted/not-run distinction. Cover
  each boundary in
  `TestBR481_v1_received_role_outcomes` in that same file.
- **AC-05 (BR-464 v5, BR-467 v6, BR-479 v1)** — Given admitted qualification
  and the existing provider operator caps, when the new observation runs or its local
  time reserve is exhausted, then no new mutation and at most one post-grant
  pre-revocation A init is sent,
  no provider metric is double-counted, no counter/time reserve is reset and
  cleanup reserves remain intact. Given any attempted live MCP client run or
  bridge forwarding, then it is refused. Verified by
  `TestBR464_v5_scope_exception` and `TestBR479_v1_single_added_provider_attempt`
  in `tests/real-acceptance/info.test.ts`, plus
  `TestBR467_v6_direct_call_pacing_and_budget_bounds` in that same file.
  Assert the 52-attempt/382,400 ms provider worst case, 387,400 ms with local
  work, 8-attempt margin, and the B-present schedule after post-grant init and
  before revocation. With B present but no post-grant init (share not granted,
  ineligible, or interrupted by a 429 or another stop), assert file/folder
  inspection at B-probe end before B cleanup under the same single B-row
  reservation, or `not-run` under the do-not-start rule, with no added init or
  second local reservation; received is `not-run` for the 429/stop-interrupted
  case. With B absent assert inspection after A probes, the
  853,600 ms A provider bound plus 5,000 ms = 858,600 ms within 900,000 ms,
  single-row local reservation and do-not-start when that row cannot fit it.
  Assert refusal at the unchanged cap plus one, and unchanged
  cleanup/whole-operator bounds. The init is neither retried nor repeated on
  resume and never substitutes for the post-denial liveness init.
- **AC-06 (BR-472 v7, BR-481 v1)** — Given success, mismatch, unsupported,
  unavailable, role-unattainable, interruption and cleanup-failure doubles,
  when normal secret-free CI drives the real launcher through finalizer and isolated publisher, then
  every produced/checkpointed/rendered summary is schema v7 and contains all
  three closed info keys. Given v6, missing/extra info keys, unknown values or
  unavailable or role-unattainable on file/folder, then validation refuses.
  Canary raw bodies,
  scalars, identity values, names, credentials and provider messages never
  enter checkpoints, artifacts, output or publication. Completed enums survive
  finalizer resumption without re-reading provider snapshots. Verified by
  `TestBR472_v7_info_schema_and_canaries` in
  `tests/real-acceptance/info.test.ts` and
  `TestBR481_v1_whole_info_procedure_rehearsal` in
  `tests/real-acceptance/rehearsal.test.ts`, extending BR-470 v2's existing
  external-double procedure. Rehearsal must prove the bridge actually calls
  production adapter inspection, not substitute a conversion stub.
- **AC-07 (BR-481 v1, BR-436 v1, BR-437 v1)** — Given successful rehearsal,
  reviewed/frozen F-050 v2 procedure and the merged actual-main SHA, when one
  protected qualification dispatch meets every qualified-dispatch condition
  defined above and `info.file`/`info.folder` are qualified, then F-050 AC-09 is
  satisfied only if received is qualified, or unavailable or role-unattainable
  with an explicit unverified received-metadata and authorization residual risk.
  B present but not qualified cannot satisfy it, even with either latter enum.
  Any mismatch, unsupported or not-run keeps it open without a manual run.
  The same acceptance truth table is rehearsed by
  `TestBR481_v1_acceptance_conditions` in `tests/real-acceptance/info.test.ts`.
  Verified by the protected workflow dispatch and a #75 acceptance comment
  recording actual SHA, date, invocation, per-AC verdicts and evidence identifier
  `75-acceptance-<round>-<author>`. Record a sanitized observation in
  `docs/observations/kdrive-api.md`: method, field names, numeric whole-second
  shape and write/read symmetry from the file sample, unit from the A prefix
  folder wall-clock window, conversion outcomes, same-response adapter method
  and its received-authorization limitation, with a link to the comment. No private
  scalar values or identifiers are published. Record inconclusive runs too;
  never promote their records. Confirm all other F-050 ACs before #75 closure.

## Decisions

- **D-59-1 — Reuse existing samples.** Choose the disposable timestamp child
  over the anchor: its known bytes and seconds are available before the next
  mutation, without relying on restoration. Choose the verified prefix for
  folder semantics. Reject separate fixtures, a manual manifest and new
  timestamp writes: qualification already supplies the required oracles.
- **D-59-2 — Actual adapter, same response.** Choose bounded snapshot inspection
  through production adapter code, using the same read originally authorized
  with A's token. Reject the old operator's separate raw GET plus live MCP
  call: they can see different revisions, consume unbudgeted policy reads and
  the received listing may hide the folder. Reject merely importing a copied
  converter or using the production converter as its own assertion oracle.
  The file sample evidences field name, numeric shape and write/read symmetry;
  only the A prefix folder wall-clock window independently evidences the
  seconds unit. Accept the liveness risk that unmeasured directory
  `last_modified_at` provenance (null or a propagated child mtime) can leave
  every run `unsupported`; the floor/window changes only through a new spec
  version and review, never in implementation.
  The parsed JSON envelope is re-serialized without edits;
  transport and header handling are not evidenced by this real run.
  Real adapter conversion plus mandatory synthetic MCP parity is the accepted
  F-050 v2 evidence boundary, not a received authorization claim.
- **D-59-3 — One bounded role refresh.** Reuse exact item responses, with
  one post-grant pre-revocation A init for received normalization only. Charge
  it under BR-467 v6 without changing caps, aliases or cleanup reserves.
  Bridge inspection uses a fixed placeholder credential and no networking.
  Reject relying on pre-share init or manufacturing an external role. Both
  F-058 v5 real runs had `aListed: not-listed` before sharing; whether the share
  makes B's drive external in A's init is unmeasured. Use the closed
  `role-unattainable` outcome rather than presume it does.
- **D-59-4 — Record info independently.** Version BR-472 to v7; retain all v6
  fields and invariants. Info mismatch/unsupported never changes existing
  provider qualification policy, but blocks F-050 acceptance; received
  unavailable or role-unattainable alone does not, with an explicit residual risk. Reject failing
  cleanup on an info assertion and silently accepting unsupported nulls.
- **D-59-5 — One successful real observation.** One qualifying actual-main
  dispatch suffices for scalar conversion. F-058 AC-12's two dispatches tested
  repeated share lifecycle behavior; this feature adds no fixture mutation or
  new lifecycle. Reject importing that two-run requirement without a new risk.
  Unavailable or role-unattainable received metadata requires an explicit
  residual risk;
  present-but-interrupted is not unavailable.
- **D-59-6 — Preserve rule purposes.** Allocate BR-479–BR-481 for sample
  selection, same-response conversion and metadata acceptance policy. Version
  BR-464 to v5 for its existing no-product-run restriction and BR-472 to v7
  for the summary contract. Amend never-merged BR-464 v5, BR-479 v1,
  BR-472 v7 and BR-481 v1 drafts in place, each with one draft History line
  noting amendment before freeze. Bump BR-467 once from main v5 to v6 for
  the added role read and recomputed bounds; retain BR-470 v2's launcher rehearsal.
  Keep F-050's
  scalar/output BR versions unchanged; its procedure and explicit received
  comparison-availability allowance and A prefix folder-date wall-clock
  requirement need F-050 v2. BR-480 v1 is also amended before freeze without
  a version bump.
  No ADR: the probe-only bridge introduces no shipped architecture decision.

## Open questions

## Stress-test

- **75-spec-review-2-reviewer #1 (major) — retained, both proposals.** Add
  one post-grant pre-revocation A init for normalization only; BR-479 v1,
  BR-467 v6 and BR-464 v5 authorize it. Recompute 52 attempts/382,400 ms,
  387,400 ms with local work, within unchanged caps. BR-472 v7 and BR-481
  close `role-unattainable` with explicit residual risk; F-050 v2 AC-09 must
  explicitly extend comparison availability as recorded in review 3 #2.
  Both F-058 v5 real runs reported pre-share
  `aListed: not-listed`; post-share external membership remains unmeasured,
  covered by the closed outcome rather than assumed feasible.
- **75-spec-review-2-reviewer #2 (major) — resolved.** Reviewer-confirmed
  `adapter.ts:160–172,298–312` inspection paths execute real `liveInfo`;
  `provider.ts:153–164` maps item/b-item/init to production routes exactly.
  The Duplex/secureConnect connect seam supports the in-process bridge without
  a TLS override. Child sampling precedes version upload and matches 23 bytes,
  seconds 1700000001. Finding #1 resolves received feasibility without a
  synthetic grant. These are resolved design facts; implementation tests above
  verify response preservation, bounds, no forwarding and real adapter use.
- **75-spec-review-2-reviewer #3 (minor, security) — retained.** Use only the
  fixed non-secret placeholder in the bridged adapter and assert it on every
  local request; the real token never enters the bridge. AC-02 covers refusal.
- **75-spec-review-2-reviewer #4 (minor) — retained.** Define qualified dispatch
  with success, A probes/timestamp/anchor, token/429 and cleanup conditions;
  B must qualify when present. Received unavailable with B not qualified does
  not satisfy acceptance. AC-07 rehearses this truth table.
- **75-spec-review-2-reviewer #5 (minor) — retained.** Select the prefix read
  from ancestry immediately before the child timestamp mutation, not any
  earlier prefix read; BR-479 v1 and AC-01 pin deterministic timing.
- **75-spec-review-2-reviewer #6 (minor) — retained.** Align BR-464 verification
  to AC-05 and BR-472 to AC-06. BR-479/BR-480 list only their named info tests;
  the whole launcher rehearsal is attributed to BR-481 in AC-06.

- **75-spec-review-3-reviewer #1 (minor) — retained.** Always call received
  adapter inspection for an eligible sample; role-unattainable requires both
  adapter refusal and the raw role/path condition. Complete output follows
  normal classification. AC-04 covers a raw unattainable predicate with
  complete correct output and with incorrect conversion.
- **75-spec-review-3-reviewer #2 (minor) — retained.** Scope 6 explicitly
  requires reviewed/frozen F-050 v2 AC-09 to treat role-unattainable as not
  available for comparison and record residual risk; this changes acceptance
  meaning, not merely the command/procedure.
- **75-spec-review-3-reviewer #3 (minor) — retained.** Amend never-merged
  drafts in place: BR-464 v5, BR-479 v1, BR-472 v7 and BR-481 v1 each retain
  one amended-before-freeze draft History line. BR-467 bumps once from main
  v5 to v6. Rule references, ACs and planned test names use those versions.
- **75-spec-review-3-reviewer #4 (minor) — retained.** With B present all
  inspection follows post-grant init before revocation in B's row:
  52 × 6,200 + 60,000 + 5,000 = 387,400 ≤ 420,000 ms. With B absent it
  follows A probes in A's row: 128 × 6,200 + 60,000 + 5,000 =
  858,600 ≤ 900,000 ms. Reserve the local ceiling once in the applicable
  row under the do-not-start rule; whole-operator caps remain unchanged.

- **75-decision-pass-spec-fable #1 (MAJOR-1) — retained.** Require the A
  prefix raw last_modified_at as whole seconds inside the inclusive
  1700000002..operatorClockSeconds + 86400 window, otherwise unsupported
  unless conversion mismatch wins. AC-03 adds millisecond-now,
  centisecond-now and zero, plus boundary cases. AC-07 and D-59-2 attribute
  unit evidence to that window and field name, numeric shape and write/read
  symmetry to the file sample. Scope 6 names the folder-date requirement as
  the second F-050 v2 AC-09 meaning change; freeze notification must name
  both meaning changes explicitly. Draft amended before freeze.
- **75-decision-pass-spec-fable #2 (minor-1) — retained.** When B is present
  but its probe ends without post-grant init, inspect file/folder at B-probe
  end before B cleanup under the same single B-row reservation. AC-04 and
  AC-05 cover shares not granted and ineligible shares. This also retains
  **75-spec-review-4-reviewer finding 1**, consistently with this schedule.
- **75-decision-pass-spec-fable #3 (minor-2) — retained, orchestrator choice per the decision-pass recommendation.** Keep
  the existing script and tests as synthetic-only regression, without
  deletion, and keep BR-436/BR-437 Verification mappings. Scope 6 assigns
  README and Makefile help rewording to implementation: the command is not
  an acceptance procedure and owns no real-token acceptance AC.
- **75-decision-pass-spec-fable #4 (minor-3) — retained.** Describe the parsed
  JSON envelope, re-serialized without edits; the bridge synthesizes status
  and headers. BR-480 and D-59-2 explicitly exclude transport and header
  handling from the real-run evidence.
- **75-decision-pass-spec-fable #5 (minor-4) — retained.** Complete successful
  init uses adapter roles() validity: drives array, positive unique safe-integer
  ids and string roles. Invalid init is unsupported, never role-unattainable.
  AC-04 covers malformed entries and duplicate IDs as well as valid empty
  drives. BR-472 uses the same validity definition. Draft amended before freeze.
- **75-decision-pass-spec-fable-2 #A (minor-A) — retained.** AC-04 and AC-05
  cover a B probe interrupted by a 429 or another stop before post-grant init:
  inspect available file/folder samples before B cleanup under the single
  B-row reservation, or keep them `not-run` under the do-not-start rule;
  received remains `not-run`.
- **75-decision-pass-spec-fable-2 #B (minor-B) — retained.** D-59-2 records
  the accepted liveness risk from unmeasured directory `last_modified_at`
  provenance: null or a propagated child mtime can leave every run
  `unsupported`. Changing the floor/window requires a new spec version and
  review, never an implementation adjustment.
