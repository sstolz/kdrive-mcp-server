---
id: F-069
title: Pre-intent budget exhaustion in the mutation rules
ticket: "#219"
status: draft
version: 1
---

## Context

A mutation run decides through the guarded policy facade `dispatch`
(BR-246 v1). Before the intent append starts, a navigation interruption ends
the run with no record and no attempt: BR-250 v2 names two such results,
`REQUEST_TIMEOUT` for the navigation deadline and `CANCELLED` for a client
cancellation or session close.

F-041 v1 (#47 lot E) added a third pre-intent result, required by its frozen
AC-08: when the invocation's shared 512-call navigation budget is spent before
the intent append, the run returns
`{result:"failed",op:O,code:"LIMIT_EXCEEDED",attempts:0}` with no record.
The code implements it: `src/navigation.ts` reports `LIMIT_EXCEEDED` through
the gate's `interrupted` callback, after the deadline and cancellation
checks, and `src/mutation-gate.ts` returns that code at dispatch settle. No
active rule states it: BR-250 v2 names only the two other codes, and BR-246 v1
says that a denial always attempts one `denied` record. Two reviews of #47
lot E recorded this gap (47e-code-review-1 finding 1,
47e-code-decision-1-fable finding 1).

The users affected are MCP clients whose mutation spends the navigation
budget, and operators reading the audit log. This ticket records existing
behaviour; it changes no code.

Split from #81. This is the light full path, as directed for #219, and is not
security-sensitive: the rules gain a statement of behaviour that main already
has and that F-041 AC-08 already tests, and no result, record or attempt
changes.

Sources: [BR-250 v2](../business-rules/BR-250.md),
[BR-246 v1](../business-rules/BR-246.md),
[F-041 v1](F-041-configured-root-ancestors.md) AC-08,
`src/navigation.ts`, `src/mutation-gate.ts`, `tests/mutation-gate.test.ts`,
`tests/invocation-queue.test.ts`.

## Scope

1. Version BR-250 to v3 and BR-246 to v2 as specified below.
2. In `tests/mutation-gate.test.ts`, add the AC-01 test. They pin
   behaviour that main already has, so they pass on their first run; the
   PR states this instead of a failing run.
3. Records, as pending acceptance for #219, following the F-067 precedent
   (`f9f5497`):
   - `business-rules/BR-250.md` and `business-rules/BR-246.md`: frontmatter
     (`version`, `status: pending acceptance`, `source` with `F-069 v1`), a
     version paragraph headed "vN (F-069 v1, #219, pending acceptance; the
     previous version stays the accepted rule until then)", one example per
     AC mapped to its test, and Verification and History lines.
   - `business-rules/README.md`: the count line, a per-feature section for
     F-069 with its table and the next free IDs, and the past tense for the
     F-068 next free IDs.
   - `docs/spec-index.md`: the F-069 row and a `## F-069 v1` section with its
     next-free-IDs line, and the past tense for the F-068 line.
   - `CHANGELOG.md`: no line. The ticket changes no behaviour, and
     Keep a Changelog records only user-visible changes.

### Out of scope

- Any change to `src/`: the behaviour exists and F-041 accepted it.
- BR-427 and BR-278, which cite BR-246 for their refusals. Their own text
  already gives the invocation interruption results precedence ("Existing
  invocation interruption/admission results retain precedence"), so they
  need no new version.
- The order among `REQUEST_TIMEOUT`, `CANCELLED` and `LIMIT_EXCEEDED` when
  more than one applies. The code checks cancellation and the deadline
  before the budget, but no test pins that order, and pinning it needs a
  navigation fixture that spends the budget and is interrupted in the same
  run. BR-250 v3 leaves the order unspecified; a later ticket may specify it.

## Business rules

- **BR-250 v3** — v2 holds, and: when the invocation's shared navigation
  call budget is spent and no intent append has started, the run makes zero
  records (no `denied` record, overriding BR-246) and zero attempts, and the
  caller gets `failed` with code `LIMIT_EXCEEDED`, whether `dispatch` settles
  denied, settles allowed or throws. Verified by: AC-01.
- **BR-246 v2** — v1 holds, except that a run that BR-250 ends before the
  intent append (`REQUEST_TIMEOUT`, `CANCELLED` or `LIMIT_EXCEEDED`) returns
  that result and makes no `denied` record. Verified by: AC-01.

## Acceptance criteria

- **AC-01** (BR-250 v3, BR-246 v2) — Given a gate run whose `interrupted`
  callback starts reporting `LIMIT_EXCEEDED` while `dispatch` runs, before
  it calls `execute`, When `dispatch` then allows the operation (calling
  `execute`), denies it, or throws, Then in each case the run returns
  `{result:"failed",op:OP,code:"LIMIT_EXCEEDED",attempts:0}`, the audit sink
  holds zero lines and the mutator is never called. Verified by:
  `TestBR250_v3_BR246_v2_a_spent_budget_before_the_intent_makes_zero_records_%s`
  in `tests/mutation-gate.test.ts` (one case per `dispatch` outcome).

## Decisions

- Record the behaviour rather than change it. Rejected: making budget
  exhaustion a `denied` result with a record, because F-041 AC-08 froze the
  current result and main accepted it.
- Version BR-250 rather than write a new BR: its purpose (interruptions
  before the intent append end the run without records) is unchanged; it
  gains a third interruption.
- Version BR-246 too, so that read alone it no longer contradicts BR-250.
  Rejected: leaving it, because its v1 text says every denial attempts a
  record.

## Open questions

## Stress-test
