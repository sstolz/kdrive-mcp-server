---
id: F-070
title: Printable leak-check locations of the recording sanitizer
ticket: "#221"
status: done
version: 1
---

This version was accepted on main `489b2f0` on 2026-12-12
([#221 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/221#issuecomment-7661597379)).

## Context

`scripts/kdrive-sanitize.ts` writes a sanitized kDrive recording only after a
leak check (BR-213 v4). When the check finds a real ID, its failure message
gives the JSON location of each one, never the value. In a location, a member
name is printed only when the rule allows it; any other name prints as
`<member>`, so the message cannot carry a name taken from the recorded data.

BR-213 v4 allows the names of the Recorded-members list, the header
allowlist, the route-table path placeholders and the recording schema
(`exchanges`, `template`, `params`, `query`, `range`, `hops`, `status`,
`headers`, `json`, `body`). The sanitizer prints three more fixed names:

- `format` and `origin`, the two top-level members of every recording
  (`format` is always `kdrive-recording/1`; `origin` is `recorded` or
  `synthetic`). The check searches both values and reports them at the
  literal locations `format` and `origin`; these two locations do not go
  through the printable-name check.
- `drives`, the member of the `/2/drive/init` data that holds the drive list
  (the Recorded-members list names the `id` and `role` of each drive, not the
  list itself).

All three are in the sanitizer's `PRINTABLE_MEMBERS` set, so they also
print wherever a walked member has one of these names (for example a nested
`format` key), and none can carry
recorded data: they are names the sanitizer itself writes. The gap was noted
during the archive 70 reviews (#81 item, split into #221).

The users affected are maintainers who read a failed leak check. This ticket
aligns the rule with the code; it changes no code.

#221 asks for a new F-014 version. The printable-names sentence is no longer
F-014's: F-061 v1 versioned BR-213 to v4 and its text is the active rule. A
new F-014 version would amend a done 1,600-line spec for one list, so this
short spec versions BR-213 instead, and F-014 is not edited. This is the
light full path, as directed for #221. It is not security-sensitive: the
three names are fixed strings written by the sanitizer, and no printed value
changes.

Sources: [BR-213 v4](../business-rules/BR-213.md),
[F-014 v7](F-014-production-kdrive-adapter.md) (Recorded members),
[F-061 v1](F-061-acceptance-tooling-hardening.md), `scripts/kdrive-sanitize.ts`,
`tests/kdrive/sanitize.test.ts`.

## Scope

1. Version BR-213 to v5 as specified below.
2. In `tests/kdrive/sanitize.test.ts`, add the AC-01 test. It pins behaviour
   that main already has, so it passes on its first run; the PR states this
   instead of a failing run.
3. Records, as pending acceptance for #221, following the F-069 precedent
   (`ce56138`, a test-only BR versioning):
   - `business-rules/BR-213.md`: frontmatter (`version: 5`,
     `status: pending acceptance`, `source` with `F-070 v1`), a v5 paragraph
     headed "v5 (F-070 v1, #221, pending acceptance; v4 stays the accepted
     rule until then)", one example per AC case mapped to its test, and
     Verification and History lines.
   - `business-rules/README.md`: the count line (one pending successor
     version), a per-feature section for F-070 with its table and the next
     free IDs, and the past tense for the F-069 next free IDs. The F-061
     row of BR-213 v4 keeps "Active (v4)" until the acceptance sync, which
     points it to v5.
   - `docs/spec-index.md`: the F-070 row and a `## F-070 v1` section with its
     next-free-IDs line, and the past tense for the F-069 line.
   - `CHANGELOG.md`: no change, since no behaviour changes.
   - `capability-map.md`: its BR-213 v4 citation (line 6) moves to v5 at the
     acceptance sync, not in the feature PR.

### Out of scope

- Any change to `scripts/` or `src/`.
- F-014, whose Recorded-members list stays as it is.
- Other names in `PRINTABLE_MEMBERS` (`code`, `role`, `d`, `f`): they already
  fall under the Recorded-members list or the route-table path placeholders.

## Business rules

- **BR-213 v5** — v4 holds, and: a real ID found in the top-level
  `format` or `origin` value is reported at the location `format` or
  `origin`; and a failure location also prints the member names `format`,
  `origin` and `drives` wherever a walked member has them, in addition to
  the names v4 allows. Every other member name still prints as `<member>`.
  Verified by: AC-01, and the existing
  `TestBR213v2_a_member_name_outside_the_allowlists_prints_as_member` for
  `<member>`.

## Acceptance criteria

- **AC-01** (BR-213 v5) — Given a recording passed to the leak check that
  holds a real ID in the `format` value, the `origin` value, or the `id` of a
  drive in the `/2/drive/init` data; When the leak check runs with that ID;
  Then the failure message names the real ID's digit count at the
  location `format`, `origin` or `exchanges[0].hops[0].json.data.drives[0].id`
  respectively, with no `<member>` in it. Verified by:
  `TestBR213v5_a_real_ID_location_prints_%s` in
  `tests/kdrive/sanitize.test.ts` (one case per place).

## Decisions

- Version BR-213 through a new short spec rather than F-014 v8, as the
  Context explains.
- Record the behaviour rather than remove the names from the code. Rejected:
  printing them as `<member>`, because they are fixed names that help locate
  a leak and carry no recorded data.

## Open questions

## Stress-test

Spec review round 1 (`221-spec-review-1-opus`, approve, five minors):

- the parentheticals read as limits, and the top-level locations do not go
  through the printable-name check. Retained: Context and BR-213 v5 now
  separate the literal `format`/`origin` locations from the printable names.
- "a sanitized recording" in AC-01. Retained: "a recording passed to the
  leak check".
- the `<member>` clause had no test. Retained: BR-213 v5 cites the existing
  v2 test.
- incomplete records list. Retained: the F-069 precedent, the pending count,
  the F-061 row and the capability-map citation are now stated.
- the AC-01 sentence was about 62 words. Retained: split into two sentences.

Spec review round 2 (`221-spec-review-2-opus`, approve, two minors):

- the AC-01 Given clause ended as a fragment. Retained: Given, When and Then
  are now joined by semicolons.
- a closer test for the `<member>` clause. Retained: BR-213 v5 cites
  `TestBR213v2_a_member_name_outside_the_allowlists_prints_as_member`.

Frozen on 2026-12-12 at the approved contract of `6cf0da2`, after
`221-spec-review-2-opus` (#221). The two round-2 minors were applied after
approval: a punctuation change in AC-01 and a narrower existing-test citation
in BR-213 v5, with no change of meaning.
