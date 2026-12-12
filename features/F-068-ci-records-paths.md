---
id: F-068
title: CI records paths without BACKLOG.md
ticket: "#220"
status: draft
version: 1
---

## Context

`scripts/ci-changes.sh` classifies the changed paths of a CI run (BR-226 v2).
A pull request whose paths are all records paths gets `heavy=false` and skips
the costly jobs. The records paths still include `BACKLOG.md`, although that
file was removed from this repository (#6, PROJECT.md D-12). This is harmless
today but leaves a dead entry in a CI contract: a pull request that recreated
`BACKLOG.md` would skip the heavy jobs for a file the project no longer keeps.
The users affected are the maintainers whose pull requests run CI.

Split from #81. This is the light full path, as directed for #220, and is not
security-sensitive: the change only removes a path from the list that can turn
`heavy` to `false`, so every affected pull request runs more jobs, never fewer.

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
4. Records, as pending acceptance for #220: BR-226 v3 (rule, example,
   verification, history), its `business-rules/README.md` row, the
   `docs/spec-index.md` row for F-068, and an Unreleased `CHANGELOG.md` line
   under Changed.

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

- **AC-01** (BR-226 v3) — Given a `pull_request` listing only `BACKLOG.md`,
  When `scripts/ci-changes.sh pull_request` runs, Then it prints
  `heavy=true` then `image=false`. Verified by:
  `BR-226 v3 BACKLOG.md is not a records path` in `tests/ci-changes.test.ts`.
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
  pull requests skip the costly jobs) is unchanged; only its path list
  narrows.

## Open questions

## Stress-test
