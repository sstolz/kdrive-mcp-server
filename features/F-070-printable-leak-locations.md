---
id: F-070
title: Printable leak-check locations of the recording sanitizer
ticket: "#221"
status: draft
version: 1
---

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
  locations `format` and `origin`.
- `drives`, the member of the `/2/drive/init` data that holds the drive list
  (the Recorded-members list names the `id` and `role` of each drive, not the
  list itself).

All three are in the sanitizer's `PRINTABLE_MEMBERS` set, and none can carry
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
3. Records, as pending acceptance for #221, following the F-067 precedent
   (`f9f5497`):
   - `business-rules/BR-213.md`: frontmatter (`version: 5`,
     `status: pending acceptance`, `source` with `F-070 v1`), a v5 paragraph
     headed "v5 (F-070 v1, #221, pending acceptance; v4 stays the accepted
     rule until then)", one example per AC case mapped to its test, and
     Verification and History lines.
   - `business-rules/README.md`: the count line, a per-feature section for
     F-070 with its table and the next free IDs, and the past tense for the
     F-069 next free IDs.
   - `docs/spec-index.md`: the F-070 row and a `## F-070 v1` section with its
     next-free-IDs line, and the past tense for the F-069 line.
   - `CHANGELOG.md` and `capability-map.md`: no change, since no behaviour
     changes.

### Out of scope

- Any change to `scripts/` or `src/`.
- F-014, whose Recorded-members list stays as it is.
- Other names in `PRINTABLE_MEMBERS` (`code`, `role`, `d`, `f`): they already
  fall under the Recorded-members list or the route-table path placeholders.

## Business rules

- **BR-213 v5** — v4 holds, except that a failure location may also print
  the member names `format` and `origin` (the top-level recording members)
  and `drives` (the `/2/drive/init` drive list), in addition to the names v4
  allows. Every other member name still prints as `<member>`. Verified by:
  AC-01.

## Acceptance criteria

- **AC-01** (BR-213 v5) — Given a sanitized recording that holds a real ID
  in one of three places, the `format` value, the `origin` value, or the `id`
  of a drive in the `/2/drive/init` data, When the leak check runs with that
  ID, Then the failure message names the real ID's digit count at the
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
