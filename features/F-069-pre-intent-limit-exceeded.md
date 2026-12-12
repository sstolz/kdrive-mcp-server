---
id: F-069
title: Pre-intent bound failures in the mutation rules
ticket: "#219"
status: done
version: 1
---

This version was accepted on main `ce56138` on 2026-12-12
([#219 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/219#issuecomment-7651971181)).

## Context

A mutation run decides through the guarded policy facade `dispatch`
(BR-246 v1). Before the intent append starts, a navigation interruption ends
the run with no record and no attempt: BR-250 v2 names two interruption
codes, `REQUEST_TIMEOUT` for the navigation deadline and `CANCELLED` for a
client cancellation or session close.

F-041 v1 (#47 lot E) added a third interruption code, required by its frozen
AC-08: when a navigation call of the invocation fails with a `LIMIT_EXCEEDED`
bound before the intent append, the run returns
`{result:"failed",op:O,code:"LIMIT_EXCEEDED",attempts:0}` with no record.
The code implements it. `src/navigation.ts` records the bound failure and
reports `LIMIT_EXCEEDED` through the gate's `interrupted` callback, after its
cancellation and deadline checks. `src/mutation-gate.ts` reads that callback
when `dispatch` calls `execute` and again when `dispatch` settles. No active
rule states it: BR-250 v2 names only the two other codes, and BR-246 v1 says
that every denial attempts one `denied` record. Two reviews of #47 lot E
recorded this gap (47e-code-review-1 finding 1, 47e-code-decision-1-fable
finding 1).

The users affected are MCP clients whose mutation hits a navigation bound,
and operators reading the audit log. This ticket records existing behaviour;
it changes no code.

Split from #81. This is the light full path, as directed for #219, and is not
security-sensitive: the rules gain a statement of behaviour that main already
has and that F-041 AC-08 already tests, and no result, record or attempt
changes.

Terms: the **invocation call budget** is the BR-070 limit of 512 navigation
calls per invocation; a **bound failure** is a navigation call that fails with
`LIMIT_EXCEEDED` because it exceeds or would exceed the invocation call
budget, the list-page bound or the 256-entry page bound; an **interruption code** is
`REQUEST_TIMEOUT`, `CANCELLED` or `LIMIT_EXCEEDED`.

Sources: [BR-250 v2](../business-rules/BR-250.md),
[BR-246 v1](../business-rules/BR-246.md),
[BR-070](../business-rules/BR-070.md),
[F-041 v1](F-041-configured-root-ancestors.md) AC-08,
`src/navigation.ts`, `src/mutation-gate.ts`, `tests/mutation-gate.test.ts`,
`tests/invocation-queue.test.ts`.

## Scope

1. Version BR-250 to v3 and BR-246 to v2 as specified below.
2. In `tests/mutation-gate.test.ts`, add the AC-01 and AC-02 tests. They pin
   behaviour that main already has, so they pass on their first run; the PR
   states this instead of a failing run.
3. Records, as pending acceptance for #219, following the F-067 precedent
   (`f9f5497`):
   - `business-rules/BR-250.md` and `business-rules/BR-246.md`: frontmatter
     (`version`, `status: pending acceptance`, `source` with `F-069 v1`), a
     version paragraph headed "vN (F-069 v1, #219, pending acceptance; the
     previous version stays the accepted rule until then)", one example per
     AC mapped to its test, and Verification and History lines. BR-250
     Verification also cites the F-041 AC-08 `budget-exhaustion` row of
     `TestBR427_AC08_root_reads_share_existing_invocation_bounds` in
     `tests/invocation-queue.test.ts` as evidence of a bound failure in
     navigation. BR-246
     Verification also cites the existing
     `TestBR250_a_navigation_%s_at_dispatch_settle_makes_zero_records_denied_%s`
     and `TestBR250_a_cancellation_before_the_intent_makes_zero_records`.
   - `business-rules/README.md`: the count line, a per-feature section for
     F-069 with its table and the next free IDs, and the past tense for the
     F-068 next free IDs.
   - `docs/spec-index.md`: the F-069 row and a `## F-069 v1` section with its
     next-free-IDs line, and the past tense for the F-068 line.
   - `CHANGELOG.md`: no line, since the ticket changes no behaviour.
   - `capability-map.md`: no change. Its only BR-250 citation (v2) belongs to
     the F-037 entry on rate-limited mutations, whose behaviour v3 keeps.

### Out of scope

- Any change to `src/`: the behaviour exists and F-041 accepted it.
- The numeric bounds themselves (512 calls, list pages, 256 entries per
  page), which BR-070 and the navigation rules define.
- BR-427 and BR-278, which cite BR-246 for their refusals. Their own text
  already gives the invocation interruption results precedence ("Existing
  invocation interruption/admission results retain precedence"), so they
  need no new version.
- The order among the interruption codes when more than one applies at the
  same read. The navigation callback checks cancellation and the deadline
  before a bound failure, but no test pins that order, and pinning it needs
  a navigation fixture that hits a bound and is interrupted in the same run.
  BR-250 v3 leaves it unspecified; a later ticket may specify it.

## Business rules

- **BR-250 v3** — v2 holds, and: a bound failure of the invocation before the
  intent append starts is a third interruption, with code `LIMIT_EXCEEDED`;
  like the two others, it makes zero records (no `denied` record, overriding
  BR-246) and zero attempts, and the caller gets `failed` with that code.
  The gate reads the interruption code at two points: when `dispatch` calls
  `execute` with the run's operation, before any intent append, and when
  `dispatch` settles, denied, allowed or thrown, if no intent append has
  started. A code
  read at `execute` is kept and returned, and no later interruption replaces
  it; otherwise the code read at settle is returned. Without an interruption
  code, a denial still returns `denied` with code `ACCESS_DENIED` and one
  `denied` record (BR-246). Verified by: AC-01, AC-02.
- **BR-246 v2** — v1 holds, except that a run that BR-250 ends before the
  intent append returns `failed` with the interruption code and makes no
  `denied` record. Verified by: AC-01, and the existing BR-250 tests named in
  Scope 3.

## Acceptance criteria

- **AC-01** (BR-250 v3, BR-246 v2) — Given a gate run whose `interrupted`
  callback starts reporting `LIMIT_EXCEEDED` while `dispatch` runs, before
  it calls `execute`, When `dispatch` then allows the operation (calling
  `execute`), denies it, or throws, Then in each case the run returns
  `{result:"failed",op:OP,code:"LIMIT_EXCEEDED",attempts:0}`, the audit sink
  holds zero lines and the mutator is never called. Verified by:
  `TestBR250_v3_BR246_v2_a_bound_failure_before_the_intent_makes_zero_records_%s`
  in `tests/mutation-gate.test.ts` (one case per `dispatch` outcome).
- **AC-02** (BR-250 v3) — Given a gate run whose `interrupted` callback
  reports `LIMIT_EXCEEDED` when `dispatch` calls `execute` and `CANCELLED`
  from then on, When the run settles, Then it returns `failed` with code
  `LIMIT_EXCEEDED`, zero lines and no mutator call: the code read at
  `execute` is kept. Verified by:
  `TestBR250_v3_the_code_read_at_execute_is_kept` in
  `tests/mutation-gate.test.ts`.

## Decisions

- Record the behaviour rather than change it. Rejected: making a bound
  failure a `denied` outcome with a record, because F-041 AC-08 froze the
  current result and main accepted it.
- Version BR-250 rather than write a new BR: its purpose (interruptions
  before the intent append end the run without records) is unchanged; it
  gains a third interruption code.
- Version BR-246 too, so that read alone it no longer contradicts BR-250.
  Rejected: leaving it, because its v1 text says every denial attempts a
  record.

## Open questions

## Stress-test

Spec review round 1 (`219-spec-review-1-opus`, changes):

- major — the trigger was "the budget is spent", but the code reacts to a
  refused navigation call, including the page bounds. Partly retained:
  BR-250 v3 names the bound failure and the Context defines it. The
  examples on each side of the 512 boundary are rejected: the numeric
  bounds belong to BR-070 (Out of scope), and the BR-250 boundary is
  between a bound failure and none, which AC-01 and the existing BR-246
  tests cover.
- major — the rule did not say when the gate reads the interruption code.
  Retained: BR-250 v3 states both read points and that the code read at
  `execute` is kept; AC-02 tests it.
- minor — BR-246 v2 also covers the two other codes. Retained: BR-246
  Verification cites the existing BR-250 tests.
- minor — the mutation's own `execute` call can be the refused call.
  Partly retained: BR-250 Verification cites the F-041 AC-08 row as
  evidence of a bound failure in navigation. That row cannot tell a bound
  failure on a read from one on `execute`, so no test pins the `execute` path; an
  example for it is rejected and this is a documented residual risk. Its
  impact is low: the code takes the same settle read for both.
- minor — the order among codes. Retained: left unspecified, with the
  kept-at-`execute` sentence in BR-250 v3.
- minor — capability-map. Retained: Scope 3 states why it does not change.
- minor (writing rules) — four names for the budget; "result" for both the
  field and a code. Retained: one term each, defined under Terms.
- minor — number agreement in Scope 2. Retained: fixed.

Spec review round 2 (`219-spec-review-2-opus`, approve, four minors):

- the `execute` path claim. Retained: reworded as above, residual risk.
- "Retained" for partly applied findings. Retained: marked "partly
  retained" with the reasons.
- the `execute` read point. Retained: BR-250 v3 says "with the run's
  operation, before any intent append", and the settle read applies only
  if no intent append has started.
- "would exceed" for the 256-entry bound. Retained: "exceeds or would
  exceed".

Spec review round 3 (`219-spec-review-3-opus`, approve, one minor):

- writing rules — "a refused read" and "a refused `execute`" renamed the
  defined bound failure. Retained: the Stress-test line now says "a bound
  failure on a read from one on `execute`".

Frozen on 2026-12-12 at the approved contract of `b293406`, after
`219-spec-review-3-opus` (#219).
