---
id: F-068
title: CI records paths without BACKLOG.md
ticket: "#220"
status: done
version: 1
---

This version was accepted on main `be241e3` on 2026-12-12
([#220 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/220#issuecomment-7650084503)).

## Context

`scripts/ci-changes.sh` classifies the changed paths of a CI run (BR-226 v2).
A pull request whose paths are all records paths gets `heavy=false` and skips
the heavy jobs. The records paths still include `BACKLOG.md`, although that
file was removed from this repository (#6, PROJECT.md D-12). This is harmless
today but leaves a dead entry in a CI contract: a pull request that recreated
`BACKLOG.md` would skip the heavy jobs for a file the project no longer keeps.
The users affected are the maintainers whose pull requests run CI.

Split from #81. AGENTS.md §1 sends a change to the CI contract to the full
path; #220 directs the light full path instead. That is acceptable because the
change only removes a path from the list that can turn `heavy` to `false`: it
fails closed, so every affected pull request runs more jobs, never fewer. For
the same reason the ticket is not security-sensitive: `image` is unchanged,
and the workflow skips a job only when its value is `false`.

Sources: [BR-226 v2](../business-rules/BR-226.md),
[F-015 v1](F-015-self-hosted-runner.md), `scripts/ci-changes.sh`,
`tests/ci-changes.test.ts`.

## Scope

1. In `scripts/ci-changes.sh`, remove `BACKLOG.md` from the records-path
   pattern. Nothing else in the script changes.
2. Version BR-226 to v3 as specified below.
3. In `tests/ci-changes.test.ts`, replace `BACKLOG.md` with `CHANGELOG.md` in
   the "records-only PR" case and in the `make ci-changes` fixture, remove it
   from the "every records path" case, and add the AC-01 test.
4. Records, as pending acceptance for #220, following the F-067 precedent
   (`f9f5497`):
   - `business-rules/BR-226.md`: frontmatter `version: 3`,
     `status: pending acceptance`, `source: F-015 v1 / F-034 v2 / F-068 v1`;
     a v3 paragraph headed "v3 (F-068 v1, #220, pending acceptance; v2 stays
     the accepted rule until then)"; the v1 example listing `runs/x.md` and
     `BACKLOG.md` marked "superseded by v3"; a v3 example (`runs/x.md` and
     `BACKLOG.md` give `heavy=true`, `image=false`) mapped to the AC-01 test;
     Verification and History lines for v3.
   - `business-rules/README.md`: the count line (one pending successor
     version), a per-feature section for F-068 with its table and the next
     free IDs, and the BR-226 row.
   - `docs/spec-index.md`: the F-068 table row and a `## F-068 v1` section
     with its next-free-IDs line.
   - `CHANGELOG.md`: an Unreleased line under Changed.

### Out of scope

- The `runs/` records path. This repository has no `runs/` directory either
  (D-9), but #220 names only `BACKLOG.md`; `runs/` gets its own ticket if
  the owner wants it removed.
- The image-input list and the `make ci-changes` target, which stay as in
  BR-226 v2.
- Mentions of `BACKLOG.md` in historical specs, `AGENTS.md` and `PROJECT.md`,
  which describe past or generic practice.

## Business rules

- **BR-226 v3** — v2 holds, except that `BACKLOG.md` is not a records path: a
  `pull_request` list that contains `BACKLOG.md` gets `heavy=true`. The
  records paths are the paths under `runs/`, `features/`, `business-rules/` or
  `architecture-decisions/`, and exactly `learnings.md`, `CHANGELOG.md` and
  `capability-map.md`. Verified by: AC-01, AC-02, AC-03.

## Acceptance criteria

- **AC-01** (BR-226 v3) — Given a `pull_request` listing either only
  `BACKLOG.md`, or `runs/x.md` and `BACKLOG.md`, When
  `scripts/ci-changes.sh pull_request` runs, Then it prints `heavy=true` then
  `image=false` in both cases. Verified by:
  `BR-226 v3 BACKLOG.md is not a records path` (one case per input) in
  `tests/ci-changes.test.ts`.
- **AC-02** (BR-226 v3) — Given a `pull_request` listing every remaining
  records path (`runs/a.md`, `features/F-1.md`, `business-rules/BR-1.md`,
  `architecture-decisions/ADR-1.md`, `learnings.md`, `CHANGELOG.md`,
  `capability-map.md`), When the script runs, Then it prints `heavy=false`
  then `image=false`. Verified by: `BR-226 classifies every records path`.
- **AC-03** (BR-226 v3) — Given `make ci-changes` on `pull_request` with a
  diff listing `runs/x.md` and `CHANGELOG.md`, When it runs, Then it appends
  `heavy=false` then `image=false` to `$GITHUB_OUTPUT`. Verified by:
  `BR-226 feeds the PR diff to the classifier and appends to GITHUB_OUTPUT`.

## Decisions

- Remove the entry rather than keep it for a possible return of the file.
  Rejected: keeping it, because D-12 replaced the backlog file with forge
  issues, and a dead entry in a fail-closed list only widens what can skip CI.
- Version BR-226 rather than write a new BR: the rule's purpose (records-only
  pull requests skip the heavy jobs) is unchanged; only its path list
  narrows.

## Open questions

## Stress-test

Spec review round 1 (`220-spec-review-1-opus`, changes):

- major — the v1 example `runs/x.md` + `BACKLOG.md` becomes false under v3.
  Retained: Scope 4 marks it superseded and adds the inverted v3 example.
- minor — the record list was incomplete next to the F-067 precedent.
  Retained: Scope 4 lists the frontmatter, README and spec-index items.
- minor — AC-01 did not pin a records path mixed with `BACKLOG.md`.
  Retained: AC-01 has both inputs. Case variants and renames need nothing:
  the `case` match is case-sensitive and they already give `heavy=true`.
- minor — the light full path for a CI-contract change was not justified.
  Retained: the Context now states why it fails closed.
- minor (writing rules) — "costly jobs" and "heavy jobs" named one concept.
  Retained: "heavy jobs" throughout, Decisions included.

Spec review round 2 (`220-spec-review-2-opus`, approve):

- minor (writing rules) — the BR-226 item of Scope 4 is one sentence of about
  65 words. Rejected: it is a checklist of record items separated by
  semicolons, with no condition or logical link to split; the approved
  wording is kept.

Frozen on 2026-12-12 at the approved contract of `8e23c94`, after
`220-spec-review-2-opus` (#220).
