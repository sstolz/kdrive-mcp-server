---
id: F-059
title: Automated info metadata observation in protected real acceptance
ticket: "#75"
status: draft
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
   - **Folder:** reuse an existing exact verified live A prefix metadata read
     under the marker. Its size must convert to null even if raw size is
     numeric; compare its date too. No independently set folder date is assumed.
   - **Received:** reuse BR-477 v4's direct `b-item` response for B's exact run
     folder, read with A's token after `share: granted` and before revocation.
     Require the existing `visible-write` identity/capability proof, without
     requiring `aListing: listed`. Read no B item with B's token for this check.
3. Run the real compiled adapter inspection on each same-response sample as
   specified below; add no upstream reads. The sample includes the exact
   response envelope, not merely two extracted fields. A's already-read init
   snapshot supplies any role lookup needed by the received adapter.
   Existing proofs select targets; no snapshot creates a product grant.
4. Emit only schema-v7 closed status fields and retain existing qualification,
   refusal, rate-limit and cleanup policy. Unsupported real metadata keeps
   F-050 AC-09 open even if the existing qualification run otherwise succeeds.
5. Extend normal secret-free PR-CI rehearsal through the existing external
   doubles (BR-470 v2), including actual admission, launcher, runtime,
   sanitizer, checkpoint recovery, publisher and finalizer. No Real run is
   requested until rehearsal and the implementation gate/CI have passed.
6. In the implementation PR, amend F-050 to v2 by review and freeze: replace
   only Scope 9 and AC-08/AC-09's manual command/procedure with this automated
   procedure and its rehearsal; preserve all product rules and prior evidence.
   Update its provisional capability and guidance to remove the obsolete manual
   owner acceptance requirement. This draft does not rewrite a frozen spec.
7. Prepare pending BR-479–BR-481 v1, BR-464 v5 and BR-472 v7, the relevant
   indexes, capability entry and Unreleased entry in the implementation PR.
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
received adapter, one replay of A's captured init response. The adapter uses
A's token, which the bridge never records or emits. The bridge performs no
upstream forwarding, admits no mutation/download/listing route and fails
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
aliases and BR-467 v5 counters. There is no new real read, attempt reserve,
retry, route alias or budget version. If the time reserve cannot fit, do not
start this check. On restart do not re-read samples: retain only completed
closed outcomes; unsampled or interrupted checks remain `not-run`.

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
independent oracle is 23 bytes and `2023-11-14T22:13:21Z`, checked against
both raw fields and converted output. It does not derive its known timestamp
from the server response.

Classification order for an eligible sample is:

1. `mismatch`: identity/type contradiction, a supported file scalar differing
   from the known fixture, or either converted field differing from its oracle.
   This includes a non-null conversion where F-050 requires null. A conversion
   mismatch takes precedence over an unsupported raw field.
2. `unsupported`: no mismatch, but an optional raw scalar needed for a
   non-null qualification is absent or unsupported, or complete real adapter
   inspection cannot be obtained. For the file this requires supported size
   and date; for both folders only the date must be supported. A folder's
   absent or invalid raw size never prevents its expected null qualification.
3. `qualified`: valid identity, both converted fields match the oracle and
   the preceding non-null requirements hold.

`not-run` means no eligible complete comparison was made (including missing
file/folder proof, stop, interruption or time reserve). The received check
alone is `unavailable` if B setup is absent or a completed B share/visibility
qualification establishes that no eligible active item is available. If B
work was interrupted or not attempted despite present setup, received stays
`not-run`, not unavailable. Once an eligible received response exists, failure
to inspect/compare it is unsupported or mismatch, never unavailable. An info
outcome does not downgrade or upgrade A/B results or the runtime exit status;
existing upstream failures, contradictions, 429 and cleanup failures retain
all their original effects. Metadata comparison failure never skips revocation,
trash, purge, final verification or secret removal.

## Business rules

- **BR-479 v1** — The protected info check selects only the timestamp child read-back before its next mutation, an already verified A folder, and the active B-to-A run-folder direct read made with A's token; it creates no fixture and adds no upstream request. Verified by: AC-01, AC-04.
- **BR-480 v1** — Each selected sample is converted in-process by the compiled production adapter live-inspection path using the exact upstream response obtained with A's token, and its resulting size_bytes and modified_at are checked against BR-436 v1 and BR-437 v1 without a replacement converter. Verified by: AC-02, AC-03.
- **BR-481 v1** — Info outcomes alone do not change provider qualification or cleanup policy; F-050 AC-09 passes only after successful rehearsal and one qualified protected dispatch on actual main with file and folder qualified and received either qualified or unavailable with an explicit residual risk. Verified by: AC-04, AC-06, AC-07.
- **BR-464 v5** — BR-464 v5 retains v4 and its retained clauses, except that the prohibition on a product/client run permits only BR-480 v1's read-only in-process production adapter snapshot inspection for F-050 AC-09; no live MCP client run, new upstream request or additional mutation is authorized. Verified by: AC-05.
- **BR-472 v7** — Summary schema version 7 retains every version-6 field and invariant and adds exactly one mandatory info object with exactly file, folder and received; file and folder accept qualified, mismatch, unsupported or not-run, and received additionally accepts unavailable; runtime, checkpoints, sanitizer and publisher accept only version 7 and emit no raw metadata or item identifiers. Verified by: AC-06.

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
  read with A's token, even with an empty received listing. Then the existing
  mutation/request trace is unchanged. Verified by planned
  `tests/real-acceptance/info.test.ts`, `TestBR479_v1_sample_identity_and_timing`.
- **AC-02 (BR-480 v1)** — Given those captured responses and A's captured
  init, when the compiled production adapter is invoked through the bridge,
  then each output is produced by its real live inspection from the same raw
  response, with at most four local exchanges and zero extra upstream calls.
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
  missing, null, NaN and infinity in synthetic in-memory cases.
- **AC-04 (BR-479 v1, BR-481 v1)** — Given B absent, a completed unavailable
  share, an interrupted present-B probe, a missing A proof and an eligible
  received sample with an invalid date, when status is finalized, then outcomes
  respectively distinguish unavailable, unavailable, not-run, not-run and
  unsupported. Given each info failure class, when provider cleanup runs,
  then the existing revocation/disposal/secret-removal trace still executes
  and only existing provider policy decides runtime success. Verified by
  `TestBR481_v1_outcomes_do_not_control_cleanup` and
  `TestBR479_v1_missing_samples` in `tests/real-acceptance/info.test.ts`.
- **AC-05 (BR-464 v5, BR-479 v1)** — Given admitted qualification and the
  existing provider operator caps, when the new observation runs or its local
  time reserve is exhausted, then no new mutation or upstream read is sent,
  no provider metric is double-counted, no counter/time reserve is reset and
  cleanup reserves remain intact. Given any attempted live MCP client run or
  bridge forwarding, then it is refused. Verified by
  `TestBR464_v5_scope_exception` and `TestBR479_v1_zero_added_provider_attempts`
  in `tests/real-acceptance/info.test.ts`, plus unchanged BR-467 v5 budget tests.
- **AC-06 (BR-472 v7, BR-481 v1)** — Given success, mismatch, unsupported,
  unavailable, interruption and cleanup-failure doubles, when normal secret-free
  CI drives the real launcher through finalizer and isolated publisher, then
  every produced/checkpointed/rendered summary is schema v7 and contains all
  three closed info keys. Given v6, missing/extra info keys, unknown values or
  unavailable on file/folder, then validation refuses. Canary raw bodies,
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
  protected qualification dispatch completes with existing provider probes
  qualified, clean cleanup and `info.file`/`info.folder` qualified, then
  F-050 AC-09 is satisfied only if received is qualified or unavailable with
  an explicit unverified received-metadata residual risk. Any mismatch,
  unsupported or not-run keeps it open without demanding an owner manual run.
  Verified by the protected workflow dispatch and a #75 acceptance comment
  recording actual SHA, date, invocation, per-AC verdicts and evidence identifier
  `75-acceptance-<round>-<author>`. Record a sanitized observation in
  `docs/observations/kdrive-api.md`: method, field names, numeric whole-second
  shape, unit, conversion outcomes, same-response adapter method and its
  received-authorization limitation, with a link to the comment. No private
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
  Real adapter conversion plus mandatory synthetic MCP parity is the accepted
  F-050 v2 evidence boundary, not a received authorization claim.
- **D-59-3 — Zero new provider reads.** Reuse exact responses and A init via a
  probe-only transport bridge rather than change adapter APIs or product
  deadlines. Keep BR-467 v5 and route aliases unchanged; the bounded local
  work consumes its existing time cap. Reject unpaced product networking,
  counter resets and borrowing cleanup reserve. If implementation cannot meet
  these bounds, revise/review/freeze the spec before adding any reads.
- **D-59-4 — Record info independently.** Version BR-472 to v7; retain all v6
  fields and invariants. Info mismatch/unsupported never changes existing
  provider qualification policy, but blocks F-050 acceptance. Reject failing
  cleanup on an info assertion and silently accepting unsupported nulls.
- **D-59-5 — One successful real observation.** One qualifying actual-main
  dispatch suffices for scalar conversion. F-058 AC-12's two dispatches tested
  repeated share lifecycle behavior; this feature adds no fixture mutation or
  new lifecycle. Reject importing that two-run requirement without a new risk.
  Unavailable received metadata is allowed only with an explicit residual risk;
  present-but-interrupted is not unavailable.
- **D-59-6 — Preserve rule purposes.** Allocate BR-479–BR-481 for sample
  selection, same-response conversion and metadata acceptance policy. Version
  BR-464 to v5 for its existing no-product-run restriction and BR-472 to v7
  for the summary contract. Retain BR-470 v2's launcher rehearsal and BR-467
  v5's bounds, extending tests without changing those rules. Keep F-050's
  scalar/output BR versions unchanged; only its procedure needs F-050 v2.
  No ADR: the probe-only bridge introduces no shipped architecture decision.

## Open questions

## Stress-test

No independent review has run in this authoring phase. The following are
review targets, not reviewer findings or approval:

- Prove snapshot bridge feasibility through existing transport seams before
  freeze: exact response preservation, token non-retention, no forwarding,
  actual compiled adapter calls and a four-exchange/5,000 ms ceiling.
- Check that child sampling precedes version upload and that captured A init
  supports received-role normalization without manufacturing a listing.
- Distinguish adapter metadata qualification from #168's real MCP authorization
  limitation. Neither direct readability nor snapshot conversion fixes #168.
- Confirm unsupported dates cannot turn null parity into qualified evidence,
  and that acceptance uses info fields rather than runtime success alone.
- Verify BR-472 schema migration across every checkpoint/publisher/finalizer
  path and preserve historical accepted rules until actual-main acceptance.
- Recheck F-059 and BR-479–BR-481 allocation on current main before freeze and
  again before the PR; this phase used the supplied allocation and baseline.
