---
id: F-055
title: Harden content consumption bounds and failure classification
ticket: "#74"
status: done
version: 1
---

## Context

This version was accepted on main `8161e4e` on 2026-11-28
([#74 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/74#issuecomment-7246640440)).

Issue #74 items 2–5 affect raw downloads, resource readers and extracted-content
callers. This is a **full-path, security-sensitive** ticket: an overly broad
uncharged port can bypass operation accounting, fragmented bodies can delay
cancellation, and failure handling must preserve fresh policy and fixed errors.
Source inspection identifies the control flow. Pre-freeze runtime measurements
P-1–P-3 are recorded in #74 as `74-probe-1-orchestrator` (Node v26.13.0,
dev container, 2026-11-28) and reconciled below. Review status: strong-tier
approve `74-spec-review-2-opus` (`aed0afc`), decision pass approve
`74-spec-decision-1-fable` (`66fac55`), minor findings folded at freeze.

**Freeze:** autonomous freeze (PROJECT.md D-1), 2026-11-28, reviewed heads
`aed0afc` and `66fac55`, evidence on [PR #146](https://github.com/sstolz/kdrive-mcp-server/pull/146).
Implementation and actual-main acceptance are complete; see the acceptance evidence above.

## Scope

- Narrow the uncharged body-read interface in `src/content.ts` and its
  `src/navigation.ts` composition to consumption of an already-open body.
- Add periodic macrotask yields to body consumption, including complete-source
  extraction, without charging fragments or introducing a fragment cap.
- Classify worker `error` and unexpected `exit` by receipt of `started` in
  `src/extraction-lifecycle.ts`, preserving `LIMIT_EXCEEDED` for
  `ERR_WORKER_OUT_OF_MEMORY` before or after `started`.
- Skip the outer `kdrive_read` authorization after any recognized branded
  `ContentFailure("ACCESS_DENIED")`, including policy denial, dependency errors
  mapped to that code and non-file items; retain final authorization for other
  content-dependent failures under the existing liveness rules.
- Allow an internal yield-scheduler injection seam for deterministic tests
  (including the large AC-04 fixture). Production defaults to awaiting Node
  `setImmediate`; AC-02 exercises that default without replacing the scheduler.
  No public option or configuration is added.

### Out of scope

- Item 1: F-040 AC-04 early termination grace. Owner decision
  **74-decision-1-owner (2026-11-28)** keeps settlement pinned at the invocation
  deadline; no new grace, earlier detach or change to BR-118 v3 / BR-426 v1.
- New byte, fragment, operation, admission or timeout limits; retries, parser
  compatibility, error payloads, transport-wide physical-request accounting,
  configuration, release or changes to unrelated content consumers.
- This authoring deliverable creates no BR files, code, tests, commits or
  acceptance markers. Only this spec and the spec index are edited.

## Business rules

BR-449–BR-451 v1 are new. BR-109 v2 is a proposed same-purpose version.
BR-424 v2 only removes the worker-classification clause from its rationale;
its admission rule remains unchanged. Inherited clauses hold except for the
explicit deltas below.
Recheck sequential IDs on main before freeze and again before opening the PR.

- **BR-449 v1** — The uncharged runtime read accepts only an already-open,
  validated body of the opaque branded type returned by `bodyOf` and a bounded
  read size, never an arbitrary operation callback or unbranded object literal;
  request-issuing operations use the charged operation interface. Verified by:
  AC-01.
- **BR-450 v1** — Each body-consumption loop awaits a `setImmediate` yield after
  every 1,024 successful data reads before any further data or EOF read, with
  liveness checked before and after the yield. P-1 in
  `74-probe-1-orchestrator` establishes this scheduling boundary. Verified by:
  AC-02–AC-04.
- **BR-451 v1** — A worker resource-limit `error` with code
  `ERR_WORKER_OUT_OF_MEMORY` maps to `LIMIT_EXCEEDED` before or after the
  parent accepts the exact `{started:true}` message; any other worker `error`
  or unexpected `exit` initiating failure before that message maps to
  `CONTENT_UNAVAILABLE`, and after it maps to `LIMIT_EXCEEDED`. An `error`
  followed by `exit` settles once; earlier abort or timeout keeps its selected
  `ACCESS_DENIED` or `REQUEST_TIMEOUT`. P-2 in `74-probe-1-orchestrator`
  measured the non-resource-limit pre-start paths.
  `74-probe-2-orchestrator` measured a pre-start heap-limit failure as
  `ERR_WORKER_OUT_OF_MEMORY` then `exit:1` with old 16 MB / young 4 MB
  limits; production uses 128/16 MB (`src/extraction-owner.ts:21-25`).
  Verified by: AC-05–AC-06.
- **BR-109 v2** — Each read download attempt and each final publication passes
  the existing fresh owner-drive/file read policy, with no protected content
  call or content disclosure after denial. A live `kdrive_read` whose content
  outcome is already a recognized `ContentFailure("ACCESS_DENIED")` returns
  `ACCESS_DENIED` without another authorization; all other content-dependent
  outcomes retain the existing final authorization, except the existing
  timeout/liveness bypasses.
  P-3 in `74-probe-1-orchestrator` measured one redundant outer call after
  policy denial and the retained outer calls for other outcomes. Verified by:
  AC-07–AC-09.

Unchanged dependencies: F-038 and BR-070 v5 / BR-384 v2 exclude body and EOF
reads from the 512-operation budget, preserve the deadline and forbid a
fragment cap. BR-084 / BR-089 retain byte evidence and exactly-once body
cleanup; BR-111 / BR-117 retain complete-source and cumulative bounds.
BR-118 v3 / BR-426 v1 retain termination, detach and permit ownership.
BR-120 retains fixed redacted errors. BR-123 v2 already specifies unavailable
content dependencies and does not pin worker-event classification; it is not
versioned. BR-451 v1 replaces the blanket contract clause in
[F-009:209](F-009-bounded-content-reading.md#contract-details), “Worker
heap/abnormal exit is `LIMIT_EXCEEDED`”, while retaining its heap-limit result.
BR-451 v1 also supersedes the blanket clause in
[F-040:331](F-040-process-wide-extraction-admission.md#contract-details),
“Size limits and worker error/exit retain `LIMIT_EXCEEDED`”, for worker-event
classification; size limits and F-040's post-start `worker-error` AC row remain
valid. F-009 and F-040 remain historical done specs. BR-424 v2 removes only
“and worker error/exit” from its rationale's final `LIMIT_EXCEEDED` sentence, leaving
“Size limits retain `LIMIT_EXCEEDED`” and its Rule, admission examples and
verification unchanged. Implementation will add a History line:
`v2 — <implementation date> — F-055 v1 (#74) — removed worker error/exit
classification from the rationale; Rule text unchanged and TestBR424_v1_*
names stay valid; classification now defined by BR-451 v1`. No BR record is
changed during this freeze-fix phase.

## Contract details

Replace `Runtime.read<T>(port)` with a body-specific operation, for example
`read(body, max)`, where the body is obtained only after validating the opened
response envelope. `bodyOf` returns an opaque branded body type whose brand
cannot be supplied by callers; a structural `{read, close}` literal is not
assignable to it. Navigation builds the guarded body-read closure itself;
content callers cannot supply a generic thunk to select uncharged execution.
Keep any generic `kind: "body"` selection private to that adapter. This narrows
the trusted composition; it does not prove that a malicious body implementation
performs no network I/O. An adapter that issues or resumes a request must use
the charged admission boundary. Describe, open, authorization and admitted
retry attempts retain their existing charging points and the 513th operation
is refused before invocation. Body reads are never retried and remain guarded
before/after completion and while pending, including EOF.

The 1,024-read counter is per consumed body and does not reset the invocation
deadline. Yielding means awaiting a promise resolved by Node `setImmediate`,
not merely `Promise.resolve()` or `queueMicrotask`. It consumes no operation or list quota.
Keep byte checks on every chunk, requested chunk sizes at most 16,384 bytes,
the final one-byte EOF probe, deadlines and abort races. No read or publication
starts after liveness fails; cleanup remains exactly once. There is no new
wall-clock response guarantee on a blocked event loop. The bound is on reads
between scheduling opportunities, never on total fragments accepted.

Worker classification uses the explicit `ERR_WORKER_OUT_OF_MEMORY` code for
resource-limit failures and parent-observed `started` order for other events,
not thread creation or a guessed cause. Treat the `error` payload as `unknown`:
only an own data property `code` strictly equal to
`"ERR_WORKER_OUT_OF_MEMORY"` selects resource-limit classification. Invoke no
accessor. Null, primitives, inherited or accessor properties, missing or other
codes, and exotic objects whose property inspection throws are non-resource-limit
errors. An `error` followed by `exit` settles
once; exit caused by termination after an already-selected outcome does not
replace that outcome.
Malformed/duplicate messages, constructor failure, declared worker result
codes, timers, abort, termination rejection and deadline detach keep existing
behavior and precedence. For the event-mapping ACs, authorization succeeds and
termination confirms exit before the invocation deadline.

For AC-07/AC-08, use module-mock counting of the content reader's
`authorize(target)`, delegating to the real implementation, with no production
seam; do not count underlying policy inspections. In a nonempty, no-retry source
fixture the complete-source stages 1–4 are initial, before describe, before open and after
complete body receipt, with outer final publication counted separately after
extraction. A denial at complete-source stage N returns the fixed denial with
N complete-source calls, zero outer calls and N total authorize calls; it cannot
be replaced by a later successful policy result or operation-budget failure.
Intended changes also include retaining `ACCESS_DENIED` where the skipped outer
call would have replaced it with `READ_UNAVAILABLE` (branded upstream failure
during policy inspection), or with `REQUEST_TIMEOUT` / suppressed output if
liveness failed during that call. Liveness failures already present before
settlement still take precedence under the existing checks.
For other failures the outer authorization still runs, and denial there takes
precedence over the content failure. Existing abort/deadline/close checks run
first and never start a fresh policy call after liveness fails; the existing
`REQUEST_TIMEOUT` bypass stays. Recognize the branded failure, not an arbitrary
exception message supplied by a dependency.

## Acceptance criteria

All names below are planned tests, not execution claims. `E(code)` means exactly
`{isError:true,content:[{type:"text",text:code}]}`. Error shapes stay unchanged:
resource reads reject with `ProtocolError(-32000, code)` rather than `E(code)`.
Use synthetic ports and controlled scheduling except for AC-02's real default
yield; the separate real-runtime premises are established by
`74-probe-1-orchestrator` and do not constitute execution of these planned ACs.
Keep the unchanged F-038 boundary tests as characterization controls.

- **AC-01** (BR-449 v1) — Given runtime type
  `Parameters<typeof createContentReader>[3]` from `src/content.ts` and a
  validated opened body of the opaque branded type returned by `bodyOf`,
  When compiling calls using that body, an arbitrary operation callback and an
  unbranded `{read, close}` object literal (including a `read` that calls
  `content.describe`), Then the branded body call typechecks and both the
  callback and object-literal calls are rejected (negative type assertions);
  given a charged-operation fixture, When operations 1–513
  are attempted, Then operations 1–512 start; operation 513 does not and returns
  `E("LIMIT_EXCEEDED")`, while consuming an admitted body's data and EOF adds
  zero operations and performs no retry. Verified by planned
  `TestBR449_v1_body_only_runtime` in `tests/content-runtime.test.ts` (included
  in typecheck) and `TestBR449_v1_charged_operations_and_uncharged_body`
  in `tests/navigation-boundaries.test.ts`.
- **AC-02** (BR-450 v1) — Given valid immediately-resolved one-byte data reads,
  When consuming 1,023, 1,024 and 1,025 bytes then EOF in separate invocations,
  Then there are respectively 0, 1 and 1 awaited macrotask yields, the first
  yield is after data read 1,024 and before the next read (EOF included), all
  exact expected bytes are returned and the body closes once. For each fixture
  of at least 1,024 bytes, arm a real `setImmediate` callback before read 1
  without injecting a scheduler. Count yields with a wrapper delegating to
  real Node `setImmediate`, or from armed-callback observations at each yield
  boundary; neither substitutes the scheduler. The callback must run after
  data read 1,024 and before the next data or EOF read. A microtask-only yield variant must fail this
  assertion; the production default uses real Node `setImmediate`. Verify
  through
  raw download, resource read and complete-source `kdrive_read` paths with
  their unchanged output projections. Verified by planned
  `TestBR450_v1_yield_boundary_all_consumers` in
  `tests/content-runtime.test.ts`.
- **AC-03** (BR-450 v1) — Given an immediately-resolved one-byte body longer
  than 1,024 bytes with cancellation or deadline expiry scheduled during its
  first yield, When that macrotask runs, Then the following unchanged error
  shapes hold for each consumer:

  | Consumer | Cancellation | Deadline expiry |
  | --- | --- | --- |
  | Raw `kdrive_download` | `E("ACCESS_DENIED")` | `E("REQUEST_TIMEOUT")` |
  | Resource read | `ProtocolError(-32000, "ACCESS_DENIED")` | `ProtocolError(-32000, "REQUEST_TIMEOUT")` |
  | Complete-source `kdrive_read` | `E("ACCESS_DENIED")` | `E("REQUEST_TIMEOUT")` |

  Each row performs no read 1,025, closes once and publishes no partial result.
  Session close during the yield also prevents read 1,025, closes once and
  suppresses wire output for every consumer. Verified by planned
  `TestBR450_v1_yield_allows_abort_deadline_and_close` in
  `tests/content-runtime.test.ts`.
- **AC-04** (BR-450 v1, BR-449 v1) — Given an authorized 8,388,608-byte ASCII
  text source delivered as one-byte immediately-resolved reads,
  `config.maxReadBytes` ≥ 8,388,608 (the complete-source cap is
  `min(config.maxReadBytes, 8388608)`), valid range and version evidence and
  time kept within existing deadlines, When
  `kdrive_read` requests one text character, Then all 8,388,608 bytes plus EOF
  are consumed, with 8,192 yields, one open, one close and the unchanged
  one-character result, without fragment or operation-budget refusal.
  Given a declared source of 8,388,609 bytes, Then `E("LIMIT_EXCEEDED")`
  occurs before open; an oversized chunk, empty chunk, early EOF or extra
  byte on EOF retains `E("CONTENT_UNAVAILABLE")`. Verified by planned
  `TestBR450_v1_fragmentation_keeps_byte_bounds` in
  `tests/read-boundaries.test.ts`; use a controlled yield scheduler for the
  large fixture, not millions of real timers. The orchestrator sets this
  test's timeout from a bounded timing measurement of the guarded read path
  taken when the tests are written and records the measurement and timeout on
  #74; execution in the gate must not exceed that timeout. P-1's bare-loop
  timing is not a measurement of this guarded path.
- **AC-05** (BR-451 v1) — Given a worker and successful authorization,
  When the following parent-observed event sequences occur, Then each returns
  the stated exact result once, retains its permit until confirmed exit and
  publishes no worker details:

  | Accepted `started` | Event sequence | Expected result |
  | --- | --- | --- |
  | No | Import failure or throw, `error` then `exit:1` (P-2) | `E("CONTENT_UNAVAILABLE")` |
  | No | `process.exit(3)`, only `exit:3` (P-2) | `E("CONTENT_UNAVAILABLE")` |
  | No | Unexpected `exit:0`, no `error` | `E("CONTENT_UNAVAILABLE")` |
  | No | `error` with `null` or a code-less value, then `exit` | `E("CONTENT_UNAVAILABLE")` |
  | No | `error` with `ERR_WORKER_OUT_OF_MEMORY`, then `exit` | `E("LIMIT_EXCEEDED")` |
  | Yes | `error` with `ERR_WORKER_OUT_OF_MEMORY`, then `exit` | `E("LIMIT_EXCEEDED")` |
  | No | Abort selected, then non-resource-limit `error`/`exit` | `E("ACCESS_DENIED")` |
  | No | Timeout selected, then non-resource-limit `error`/`exit` | `E("REQUEST_TIMEOUT")` |
  | No | Abort selected, then `ERR_WORKER_OUT_OF_MEMORY`/`exit` | `E("ACCESS_DENIED")` |
  | No | Timeout selected, then `ERR_WORKER_OUT_OF_MEMORY`/`exit` | `E("REQUEST_TIMEOUT")` |

  For every row, late duplicate events cannot settle again or replace the
  selected outcome. P-2 paths cite `74-probe-1-orchestrator`.
  `74-probe-2-orchestrator` measured the pre-start resource-limit row as
  `error` with `ERR_WORKER_OUT_OF_MEMORY` then `exit:1` using old 16 MB /
  young 4 MB limits, rather than production's 128/16 MB
  (`src/extraction-owner.ts:21-25`). The post-start resource-limit and
  precedence rows remain planned coverage, not measured probe claims. Verified
  by planned `TestBR451_v1_before_started_error_and_exit` in
  `tests/read-worker-lifecycle.test.ts`.
- **AC-06** (BR-451 v1) — Given the same fixture after accepting
  `{started:true}`, When `error` then `exit:1`, exit-only `exit:3`, unexpected
  `exit:0`, or `ERR_WORKER_OUT_OF_MEMORY` then `exit` occurs, Then return
  exactly `E("LIMIT_EXCEEDED")` once with unchanged exit-before-release
  ownership; an earlier abort or timeout instead retains `ACCESS_DENIED` or
  `REQUEST_TIMEOUT`, including for `ERR_WORKER_OUT_OF_MEMORY`. Verified by
  planned `TestBR451_v1_after_started_mapping_and_precedence` in
  `tests/read-worker-lifecycle.test.ts`.
- **AC-07** (BR-109 v2) — Given the no-retry nonempty source fixture with
  policy denial at stage 1, 2, 3 or 4 and successful policy answers configured
  thereafter, the measured unchanged-code baseline (P-3,
  `74-probe-1-orchestrator`) is respectively complete=1/2/3/4, outer=1,
  total=2/3/4/5, returning `E("ACCESS_DENIED")`. When `content.complete`
  rejects after the change, Then `kdrive_read` returns exactly
  `E("ACCESS_DENIED")` with respectively complete=1/2/3/4, outer=0,
  total=1/2/3/4, no subsequent authorization and no extraction; after stage 4
  the body has closed once. Include these additional rows:

  - `open` throws an unrecognized dependency error while live: the existing
    bounded wrapper maps it to branded `ACCESS_DENIED`; complete=3, outer=0,
    total=3, result `E("ACCESS_DENIED")`, no extraction. No opened body exists.
  - A branded denial at complete-source stage N after exactly 512 charged
    operations have started, with the skipped outer authorization otherwise
    requiring operation 513: complete=N, outer=0, total=N, result
    `E("ACCESS_DENIED")`; operation 513 never starts and cannot replace the
    denial with `LIMIT_EXCEEDED`. Use a controller-level construction like
    `tests/navigation-boundaries.test.ts:409-452`: synthetic received-root
    pages and fresh inspections consume the real controller budget (two
    nonempty pages + 255 discovery inspections + 255 fresh anchor reads =
    512), adapting the counts to include the charged read path before stage
    N's denial settles. Invoke through `createNavigationController` so the
    outer authorization and its absence are observable; do not preset a
    content-reader runtime's budget.
  - A branded denial at stage N with the otherwise-next outer policy inspection
    configured to fail with branded `READ_UNAVAILABLE`: complete=N, outer=0,
    total=N, result `E("ACCESS_DENIED")`; the configured inspection never
    starts and cannot replace the denial with `READ_UNAVAILABLE`.

  Skipping the outer call for dependency-mapped or non-file-item branded
  denial retains the fixed denial result, with the intended replacements of
  outer-call `LIMIT_EXCEEDED`, `READ_UNAVAILABLE`, `REQUEST_TIMEOUT` or
  suppressed output described above. Verified by planned
  `TestBR109_v2_existing_denial_is_terminal` in `tests/read-review1.test.ts`.
- **AC-08** (BR-109 v2) — Given the no-retry nonempty source fixture, P-3 in
  `74-probe-1-orchestrator` establishes these unchanged-code baselines, which
  are also the exact expected counts after the change:

  - Descriptor version failure after stage 2: complete=2, outer=1, total=3,
    both when outer authorization permits (`E("VERSION_UNAVAILABLE")`) and
    when it denies (`E("ACCESS_DENIED")`).
  - Worker `CONTENT_UNAVAILABLE` after four successful source authorizations:
    complete=4, outer=1, total=5, both when outer authorization permits
    (`E("CONTENT_UNAVAILABLE")`) and when it denies (`E("ACCESS_DENIED")`).
  - Successful extraction with outer authorization permitting: complete=4,
    outer=1, total=5, retaining the successful publication.

  When each outcome reaches final authorization after the change, Then the
  stated counts and results hold; the outer call still authorizes publication
  after successful extraction. Verified by planned
  `TestBR109_v2_other_outcomes_keep_final_authorization` in
  `tests/read-review1.test.ts`.
- **AC-09** (BR-109 v2) — Given a pending non-denial content outcome, When
  cancellation, deadline or close occurs before outer authorization, Then
  zero outer authorization calls start and existing settlement is
  `ACCESS_DENIED`, `REQUEST_TIMEOUT` or suppressed wire output respectively;
  a content `REQUEST_TIMEOUT` while otherwise live also starts zero outer
  calls. Verified by planned `TestBR109_v2_liveness_precedes_final_policy`
  in `tests/read-review1.test.ts`.

## Decisions

- **D-1 — Preserve invocation-deadline settlement.** Owner decision
  `74-decision-1-owner` (2026-11-28) excludes item 1. Reject early termination
  grace and early detach; BR-118 v3 / BR-426 v1 remain unchanged.
- **D-2 — Opaque branded body interface.** Choose the validated opaque
  branded body returned by `bodyOf` plus size instead of an unrestricted
  callback or structurally assignable object literal. Reject a comment-only
  exemption and charging every fragment: neither enforces F-038's accounting boundary.
- **D-3 — Await `setImmediate` every 1,024 data reads.** P-1 in
  `74-probe-1-orchestrator` used 8,388,608 already-resolved one-byte reads
  with `setTimeout(0)` armed before the loop: without yields the timer did
  not fire before completion (695 ms); with `setImmediate` every 1,024 or
  65,536 reads it fired at read 1,024 or 65,536 respectively. Choose the
  measured 1,024-read interval to provide the earlier measured scheduling
  opportunity, with liveness checks. Reject the longer 65,536 interval,
  microtask-only yielding (no event-loop scheduling boundary), per-fragment
  timers (unnecessary scheduling overhead) and a fragment cap (forbidden by
  F-038). The measurement supports scheduling opportunities, not a throughput
  or wall-clock response guarantee. AC-04's test timeout is set by the
  orchestrator from a bounded guarded-path timing measurement when the tests
  are written, recorded on #74, and must not be exceeded in the gate.
- **D-4 — Separate worker classification from admission.** Choose BR-451 v1
  for worker events and BR-424 v2 solely to remove the rationale clause, with
  its admission rule unchanged and a History line planned. BR-451 replaces
  F-009:209's blanket worker heap/abnormal-exit classification and
  F-040:331's blanket worker error/exit classification; F-040's post-start
  `worker-error` AC row stays valid. Parent-observed
  `started` distinguishes non-resource-limit startup unavailability from the
  retained post-start limit result. Keep `LIMIT_EXCEEDED` for explicit
  `ERR_WORKER_OUT_OF_MEMORY` before or after `started`. Evidence:
  74-probe-2-orchestrator — a real Worker with resourceLimits (old 16 MB,
  young 4 MB) allocating before any postMessage emits error with code
  ERR_WORKER_OUT_OF_MEMORY, then exit:1 (Node v26.13.0, dev container).
  Production uses 128/16 MB (`src/extraction-owner.ts:21-25`). Reject
  mapping that pre-start resource-limit failure to `CONTENT_UNAVAILABLE`,
  because it weakens the F-009 contract. Reject keeping all non-resource-limit
  startup events as limits. P-2 in `74-probe-1-orchestrator` measured
  startup/import failure and a pre-start throw as `error` then `exit:1`,
  pre-start `process.exit(3)` as `exit:3` alone, and a post-start throw as
  `message`, `error`, `exit:1`. Handling only `error` would miss the measured
  exit-only path. Resource-limit classification uses the explicit code and
  preserves earlier liveness outcomes.
- **D-5 — Denial is already final.** Version BR-109 to omit only the redundant
  authorization after recognized denial. Reject deleting final authorization
  for other content failures, which could reveal content-dependent outcomes
  after revocation, and matching untrusted error strings. P-3 in
  `74-probe-1-orchestrator` measured one extra outer call after each denial
  at stages 1–4; descriptor failure, worker failure and success retain their
  measured one outer call, as specified in AC-07/AC-08.

## Open questions

## Stress-test

Review `74-spec-review-1-opus` returned `changes`. Dispositions in this
never-frozen v1 revision:

- **Finding 1 (major) — Retained with orchestrator decision.** Allocate
  BR-451 v1 for worker-event classification; BR-424 v2 only removes the
  rationale clause, preserving its Rule and planning a History line. Cite
  F-009:209 as the replaced contract clause; advance the next free ID to BR-452.
- **Finding 2 (major) — Retained.** AC-03 now gives each consumer its expected
  error shape, including resource `ProtocolError(-32000, code)`, and explicitly
  preserves existing shapes.
- **Finding 3 (major) — Retained with orchestrator decision.** BR-451, D-4 and
  AC-05 preserve `LIMIT_EXCEEDED` for `ERR_WORKER_OUT_OF_MEMORY` before and
  after `started`. Mapping the pre-start resource-limit failure to unavailable
  is rejected because it weakens F-009's contract.
- **Finding 4 (minor) — Retained.** AC-05 adds earlier abort and timeout rows
  before pre-start error/exit, including resource-limit errors; the selected
  liveness outcome remains authoritative.
- **Finding 5 (minor) — Retained.** Scope covers every recognized branded
  denial. AC-07 adds unrecognized `open` error mapping and a stage-N denial
  with the skipped outer call otherwise requiring operation 513.
- **Finding 6 (minor) — Retained.** Scope declares the internal test seam;
  AC-02 observes a real callback armed before read 1 with the production
  scheduler and rejects a microtask-only variant. AC-04 uses the controlled
  seam for the large fixture.
- **Finding 7 (minor) — Retained.** AC-01 names
  `Parameters<typeof createContentReader>[3]` as the runtime type source and
  states that operations 1–512 start while 513 does not.

Every disposition above cites `74-spec-review-1-opus`.

Review `74-spec-review-2-opus` returned `approve` with six minor findings.
Dispositions in this never-frozen v1 revision:

- **Finding 1 (minor) — Retained (`74-spec-review-2-opus`).** Correct the
  spec-index row to allocate BR-449–BR-451 v1.
- **Finding 2 (minor) — Retained (`74-spec-review-2-opus`).** Cite
  `74-probe-2-orchestrator` in BR-451, D-4 and AC-05 for the measured
  pre-start heap-limit `ERR_WORKER_OUT_OF_MEMORY` then `exit:1`; distinguish
  the probe's old 16 MB / young 4 MB limits from production's 128/16 MB.
- **Finding 3 (minor) — Retained (`74-spec-review-2-opus`).** Correct the
  historical clause citation to F-009:209 and also supersede F-040:331's
  blanket worker-event clause with BR-451 v1; retain F-040's post-start
  `worker-error` AC row.
- **Finding 4 (minor) — Retained (`74-spec-review-2-opus`).** Write the full
  BR-109 v2 Rule, preserving fresh policy on each read download attempt and
  final publication and no protected content call or disclosure after denial,
  with the terminal-denial exception.
- **Finding 5 (minor) — Retained (`74-spec-review-2-opus`).** Set AC-04's Given
  to `config.maxReadBytes` ≥ 8,388,608 for the complete-source cap
  `min(config.maxReadBytes, 8388608)`.
- **Finding 6 (minor) — Retained (`74-spec-review-2-opus`).** List AC-06's
  post-start rows explicitly: `error` then `exit:1`, exit-only `exit:3`,
  unexpected `exit:0`, and `ERR_WORKER_OUT_OF_MEMORY` then `exit`.

Decision pass `74-spec-decision-1-fable` returned `approve` at `66fac55`,
with seven minor findings folded at freeze:

- **Finding 1 (minor) — Retained (`74-spec-decision-1-fable`).** List the
  intended replacement of outer-call `READ_UNAVAILABLE`, `REQUEST_TIMEOUT`
  and suppressed output alongside operation 513; add the AC-07
  `READ_UNAVAILABLE` row and retain pre-settlement liveness precedence.
- **Finding 2 (minor) — Retained (`74-spec-decision-1-fable`).** Require the
  opaque branded body type returned by `bodyOf`; AC-01 rejects both callbacks
  and unbranded object literals with negative type assertions.
- **Finding 3 (minor) — Retained (`74-spec-decision-1-fable`).** Read only an
  own data `code` property strictly equal to `"ERR_WORKER_OUT_OF_MEMORY"`,
  invoke no accessor, classify other unknown payloads as non-resource-limit,
  and add a pre-start null/code-less error row to AC-05.
- **Finding 4 (minor) — Retained (`74-spec-decision-1-fable`).** Name the
  controller-level budget construction in
  `tests/navigation-boundaries.test.ts:409-452`, adapted for the charged read
  path, so the real outer call and 512-operation boundary are observable.
- **Finding 5 (minor) — Retained (`74-spec-decision-1-fable`).** Specify
  module-mock authorization counting with no production seam. AC-02 counts
  yields through a wrapper delegating to real `setImmediate` or armed-callback
  observations, retaining the production scheduler.
- **Finding 6 (minor) — Retained with orchestrator timing deferred
  (`74-spec-decision-1-fable`).** No new runtime premise is added at freeze.
  When writing tests, the orchestrator takes a bounded guarded-path timing
  measurement, records it and the derived AC-04 timeout on #74, and ensures
  gate execution does not exceed it; P-1's bare-loop timing is not substituted.
- **Finding 7 (minor) — Retained (`74-spec-decision-1-fable`).** Record
  strong-tier approve `74-spec-review-2-opus` (`aed0afc`), decision pass approve
  `74-spec-decision-1-fable` (`66fac55`), minor findings folded at freeze;
  update the index and specify in BR-424's planned History line that Rule text
  is unchanged and `TestBR424_v1_*` names stay valid.

### Acceptance — 2026-11-28

F-055 v1 is done. AC-01–AC-09 hold on actual main `8161e4e`;
`make check` exited 0 (7,170 passed, 9 skipped), and the targeted verbose
AC run exited 0 ([#74 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/74#issuecomment-7246640440), `74-acceptance-1-orchestrator`).
BR-449–BR-451 v1 and BR-109/BR-424 v2 are active; BR-424's Rule text and
`TestBR424_v1_*` names are unchanged. Freeze and closure token evidence remain
in #74. The follow-up from `74-code-decision-1-fable` finding 2 is tracked
in #147.
