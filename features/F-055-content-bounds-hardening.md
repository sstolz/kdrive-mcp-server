---
id: F-055
title: Harden content consumption bounds and failure classification
ticket: "#74"
status: ready-for-freeze
version: 1
---

## Context

Issue #74 items 2–5 affect raw downloads, resource readers and extracted-content
callers. This is a **full-path, security-sensitive** ticket: an overly broad
uncharged port can bypass operation accounting, fragmented bodies can delay
cancellation, and failure handling must preserve fresh policy and fixed errors.
Source inspection identifies the control flow. Pre-freeze runtime measurements
P-1–P-3 are recorded in #74 as `74-probe-1-orchestrator` (Node v26.13.0,
dev container, 2026-11-28) and reconciled below. This v1 draft is ready for
independent review; it grants no freeze, implementation or acceptance status.

## Scope

- Narrow the uncharged body-read interface in `src/content.ts` and its
  `src/navigation.ts` composition to consumption of an already-open body.
- Add periodic macrotask yields to body consumption, including complete-source
  extraction, without charging fragments or introducing a fragment cap.
- Classify worker `error` and unexpected `exit` by receipt of `started` in
  `src/extraction-lifecycle.ts`.
- Skip the outer `kdrive_read` authorization after an existing policy
  `ACCESS_DENIED`; retain final authorization for other content-dependent
  failures under the existing liveness rules.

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

BR-449–BR-450 v1 are new. BR-424 v2 and BR-109 v2 are proposed same-purpose
versions; inherited clauses hold except for the explicit deltas below.
Recheck sequential IDs on main before freeze and again before opening the PR.

- **BR-449 v1** — The uncharged runtime read accepts only an already-open,
  validated body and a bounded read size, never an arbitrary operation callback;
  request-issuing operations use the charged operation interface. Verified by:
  AC-01.
- **BR-450 v1** — Each body-consumption loop awaits a `setImmediate` yield after
  every 1,024 successful data reads before any further data or EOF read, with
  liveness checked before and after the yield. P-1 in
  `74-probe-1-orchestrator` establishes this scheduling boundary. Verified by:
  AC-02–AC-04.
- **BR-424 v2** — A worker `error` or unexpected `exit` that initiates failure
  before the parent accepts the exact `{started:true}` message maps to
  `CONTENT_UNAVAILABLE`, both for `error` followed by `exit` and for `exit`
  alone without `error`; after that message it maps to `LIMIT_EXCEEDED`.
  P-2 in `74-probe-1-orchestrator` measured both pre-start paths. Verified by:
  AC-05–AC-06.
- **BR-109 v2** — A live `kdrive_read` whose content outcome is already a
  recognized `ContentFailure("ACCESS_DENIED")` returns `ACCESS_DENIED` without
  another authorization; all other content-dependent outcomes retain the
  existing final authorization, except the existing timeout/liveness bypasses.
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
versioned. BR-424 v1's rationale explicitly pins worker error/exit to
`LIMIT_EXCEEDED`, so v2 must update that clause and its examples/tests rather
than silently contradict it. No BR record is changed during this draft phase.

## Contract details

Replace `Runtime.read<T>(port)` with a body-specific operation, for example
`read(body, max)`, where the body is obtained only after validating the opened
response envelope. Navigation builds the guarded body-read closure itself;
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

Worker classification uses parent-observed event order, not thread creation
or a guessed cause. An `error` followed by `exit` settles once; exit caused by
termination after an already-selected outcome does not replace that outcome.
Malformed/duplicate messages, constructor failure, declared worker result
codes, timers, abort, termination rejection and deadline detach keep existing
behavior and precedence. For the event-mapping ACs, authorization succeeds and
termination confirms exit before the invocation deadline.

For authorization ACs, count calls to the content reader's `authorize(target)`,
not underlying policy inspections. In a nonempty, no-retry source fixture the
complete-source stages 1–4 are initial, before describe, before open and after
complete body receipt, with outer final publication counted separately after
extraction. A denial at complete-source stage N returns the fixed denial with
N complete-source calls, zero outer calls and N total authorize calls; it cannot
be replaced by a later successful policy result or operation-budget failure.
For other failures the outer authorization still runs, and denial there takes
precedence over the content failure. Existing abort/deadline/close checks run
first and never start a fresh policy call after liveness fails; the existing
`REQUEST_TIMEOUT` bypass stays. Recognize the branded failure, not an arbitrary
exception message supplied by a dependency.

## Acceptance criteria

All names below are planned tests, not execution claims. `E(code)` means exactly
`{isError:true,content:[{type:"text",text:code}]}`. Use synthetic ports and
controlled scheduling; the separate real-runtime premises are established by
`74-probe-1-orchestrator` and do not constitute execution of these planned ACs.
Keep the unchanged F-038 boundary tests as characterization controls.

- **AC-01** (BR-449 v1) — Given the runtime type and a validated opened body,
  When compiling calls using that body and an arbitrary operation callback,
  Then the body call typechecks and the callback call is rejected (negative
  type assertion); given a charged-operation fixture, When operations 512 and
  513 are attempted, Then only 512 starts and the latter returns
  `E("LIMIT_EXCEEDED")`, while consuming an admitted body's data and EOF adds
  zero operations and performs no retry. Verified by planned
  `TestBR449_v1_body_only_runtime` in `tests/content-runtime.test.ts` (included
  in typecheck) and `TestBR449_v1_charged_operations_and_uncharged_body`
  in `tests/navigation-boundaries.test.ts`.
- **AC-02** (BR-450 v1) — Given valid immediately-resolved one-byte data reads,
  When consuming 1,023, 1,024 and 1,025 bytes then EOF in separate invocations,
  Then there are respectively 0, 1 and 1 awaited macrotask yields, the first
  yield is after data read 1,024 and before the next read (EOF included), all
  exact expected bytes are returned and the body closes once. Verify through
  raw download, resource read and complete-source `kdrive_read` paths with
  their unchanged output projections. Verified by planned
  `TestBR450_v1_yield_boundary_all_consumers` in
  `tests/content-runtime.test.ts`.
- **AC-03** (BR-450 v1) — Given an immediately-resolved one-byte body longer
  than 1,024 bytes with cancellation or deadline expiry scheduled during its
  first yield, When that macrotask runs, Then return respectively
  `E("ACCESS_DENIED")` or `E("REQUEST_TIMEOUT")`, perform no read 1,025, close
  once and publish no partial result; session close suppresses wire output.
  Run each row through all AC-02 consumers. Verified by planned
  `TestBR450_v1_yield_allows_abort_deadline_and_close` in
  `tests/content-runtime.test.ts`.
- **AC-04** (BR-450 v1, BR-449 v1) — Given an authorized 8,388,608-byte ASCII
  text source delivered as one-byte immediately-resolved reads, valid range
  and version evidence and time kept within existing deadlines, When
  `kdrive_read` requests one text character, Then all 8,388,608 bytes plus EOF
  are consumed, with 8,192 yields, one open, one close and the unchanged
  one-character result, without fragment or operation-budget refusal.
  Given a declared source of 8,388,609 bytes, Then `E("LIMIT_EXCEEDED")`
  occurs before open; an oversized chunk, empty chunk, early EOF or extra
  byte on EOF retains `E("CONTENT_UNAVAILABLE")`. Verified by planned
  `TestBR450_v1_fragmentation_keeps_byte_bounds` in
  `tests/read-boundaries.test.ts`; use a controlled yield scheduler for the
  large fixture, not millions of real timers.
- **AC-05** (BR-424 v2) — Given a worker with no accepted `started`, When it
  emits `error` then `exit`, or exits without `error`, Then the read returns
  exactly `E("CONTENT_UNAVAILABLE")` once, retains its permit until confirmed
  exit and publishes no worker details. Include the measured P-2 paths from
  `74-probe-1-orchestrator`: import failure and throw before `started` each emit `error` then `exit:1`, while
  `process.exit(3)` before `started` emits only `exit:3`. Also test exit code
  0 and late duplicate events. Verified by planned
  `TestBR424_v2_before_started_error_and_exit` in
  `tests/read-worker-lifecycle.test.ts`.
- **AC-06** (BR-424 v2) — Given the same fixture after accepting
  `{started:true}`, When worker error/exit occurs in the AC-05 rows, Then
  return exactly `E("LIMIT_EXCEEDED")` once with unchanged exit-before-release
  ownership; an earlier abort or timeout instead retains `ACCESS_DENIED` or
  `REQUEST_TIMEOUT`. Verified by planned
  `TestBR424_v2_after_started_mapping_and_precedence` in
  `tests/read-worker-lifecycle.test.ts`.
- **AC-07** (BR-109 v2) — Given the no-retry nonempty source fixture with
  policy denial at stage 1, 2, 3 or 4 and successful policy answers configured
  thereafter, the measured unchanged-code baseline (P-3,
  `74-probe-1-orchestrator`) is respectively complete=1/2/3/4, outer=1,
  total=2/3/4/5, returning `E("ACCESS_DENIED")`. When `content.complete`
  rejects after the change, Then `kdrive_read` returns exactly
  `E("ACCESS_DENIED")` with respectively complete=1/2/3/4, outer=0,
  total=1/2/3/4, no subsequent authorization and no extraction; after stage 4
  the body has closed once. Verified by planned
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
- **D-2 — Structural body interface.** Choose a validated body plus size
  instead of an unrestricted callback. Reject a comment-only exemption and
  charging every fragment: neither enforces F-038's accounting boundary.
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
  or wall-clock response guarantee.
- **D-4 — Version existing failure rules.** Choose parent-observed `started`
  to distinguish startup unavailability from the retained post-start limit
  result. Reject mapping all events to unavailable or keeping all as limits.
  P-2 in `74-probe-1-orchestrator` measured startup/import failure and a
  pre-start throw as `error` then `exit:1`, pre-start `process.exit(3)` as
  `exit:3` alone, and a post-start throw as `message`, `error`, `exit:1`.
  Handling only `error` would miss the measured exit-only path. BR-424 v2
  changes its existing blanket clause; no duplicate rule is added.
- **D-5 — Denial is already final.** Version BR-109 to omit only the redundant
  authorization after recognized denial. Reject deleting final authorization
  for other content failures, which could reveal content-dependent outcomes
  after revocation, and matching untrusted error strings. P-3 in
  `74-probe-1-orchestrator` measured one extra outer call after each denial
  at stages 1–4; descriptor failure, worker failure and success retain their
  measured one outer call, as specified in AC-07/AC-08.

## Open questions

## Stress-test

Not independently reviewed. No review verdict, freeze or test result is claimed.
Freeze still requires fresh strong-tier approval and the security-sensitive
strongest-tier decision pass. The orchestrator records the reviewed SHA, freeze
evidence and exposed token counters in #74; author usage unavailable here is
reported as unavailable, never estimated. The orchestrator obtains fresh
reviews and records retained/rejected findings with reasons here before freeze. After freeze, characterize touched behavior,
write the AC tests first and record expected failures before implementation;
then run the Docker local gate, PR CI and actual-main acceptance. Implementation
prepares BR-109 v2 / BR-424 v2 histories and boundary examples plus new BR records
as pending acceptance; accepted markers wait for actual-main acceptance under
AGENTS.md §7.
