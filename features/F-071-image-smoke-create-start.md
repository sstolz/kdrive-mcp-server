---
id: F-071
title: Image smoke records each container before starting it
ticket: "#236"
status: done
version: 1
---

This version was accepted on main `6575326` on 2026-12-13
([#236 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/236#issuecomment-7662830290)).

## Context

`scripts/image-smoke.sh` runs the container smoke test of one platform's
local images (F-013). Its `start()` helper launches each container with
`docker run -d <flags> <args>` and records the printed ID for cleanup; on
every exit path, `cleanup` removes (`docker rm -f`) the recorded containers
(BR-182 v1).

When `docker run -d` creates a container that then fails to start, the
command fails, so `start()` returns before it records the ID: that container
is left behind (code review archive 62 round 1, minor; #80, split into #236).

BR-180 v2 states that the smoke container is started "exactly as
`docker run -d <those flags> …`" and that the runtime checks run as
`docker run <flags> …`; BR-182 v1 removes "only the containers it started".
Both texts name the launch command, so the fix needs a version of each.

The users affected are maintainers and CI runs that use `make image-smoke`.
This is the light full path, as directed for #236 (path set at start). It
is not security-sensitive: the hardening flags, images and arguments do not
change, and cleanup still removes only containers the script made.

Sources: [BR-180 v2](../business-rules/BR-180.md),
[BR-182 v1](../business-rules/BR-182.md),
[F-013](F-013-http-image.md), `scripts/image-smoke.sh`,
`tests/image-smoke-script.test.ts`.

## Scope

1. In `scripts/image-smoke.sh`, `start()` runs `docker create <flags>
   <args>`, records the printed ID, then runs
   `"$docker" start "$id" > /dev/null`, so the ID that `docker start` prints
   does not reach the script's stdout. A failed `docker create` returns
   failure with nothing recorded; a failed `docker start` returns failure
   after the ID is recorded. The `start()` comment describes create-then-start,
   and the comments citing BR-180 v2 cite v3. Nothing else in the script
   changes.
2. Version BR-180 to v3 and BR-182 to v2 as specified below.
3. In `tests/image-smoke-script.test.ts`:
   - the stub `docker` handles `create` (what `run` did) and `start`, which
     prints its argument as Docker does; `create` fails with no output when
     the chosen check is `create-failure`, and `start` fails when it is
     `start-failure`;
   - `runSmoke` reads a missing `started` file as an empty list;
   - the two tests that assert the launch call expect `create` with the same
     arguments minus `-d`, and their index-based asserts shift by one
     (`smoke[1 + FLAGS.length]`, `slice(2 + FLAGS.length, …)`);
   - add the AC-01, AC-02 and AC-03 tests.
4. Records, as pending acceptance for #236, following the F-069 precedent
   (`ce56138`): BR-180 and BR-182 (frontmatter with `F-071 v1`, version
   paragraphs, one example per AC, Verification and History lines);
   `business-rules/README.md` (count line, F-071 section, F-070 next free
   IDs in the past tense); `docs/spec-index.md` (F-071 row and section,
   F-070 line in the past tense); an Unreleased `CHANGELOG.md` line under
   Fixed.

### Out of scope

- The checks themselves, their order, flags, settings and messages.
- `docker run` calls outside `start()` (there are none in the script).

## Business rules

- **BR-180 v3** — v2 holds, except that every container the script launches
  is created with `docker create` and the same arguments v2 gives to
  `docker run`, without `-d`, then started with `docker start <id>`; the
  script makes no `docker run` call.
  Verified by: AC-01.
- **BR-182 v2** — v1 holds, except that the containers removed on every exit
  path are all the containers the script created, including one whose
  `docker start` failed; it still removes no image, volume or other
  container. Verified by: AC-02, AC-03, and the existing BR-182 failure tests.

## Acceptance criteria

- **AC-01** (BR-180 v3) — Given the stub `docker`, When the script
  passes, Then every container launch is a `create` call whose arguments
  start with the BR-180 hardened flags; the next docker call after each
  `create` is `start cidN`, with the ID that `create` printed; no call is
  `run`; and `result.stdout` is exactly
  `image-smoke linux/amd64: all checks passed` and a newline. Verified by:
  `TestBR180_v3_every_container_is_created_then_started`, and the two
  launch tests updated to expect `create`, in
  `tests/image-smoke-script.test.ts`.
- **AC-02** (BR-182 v2) — Given the stub `docker` whose `start` fails for
  the first container, When the script runs, Then it exits non-zero,
  names the check `runtime-version` once on stderr, makes no `wait` or
  `logs` call for that container, and removes exactly its ID with
  `docker rm -f`. Verified by:
  `TestBR182_v2_a_container_that_fails_to_start_is_removed`.
- **AC-03** (BR-182 v2) — Given the stub `docker` whose `create` fails with
  no output for the first container, When the script runs, Then it
  exits non-zero, names the check `runtime-version` once on stderr, and
  makes no `rm` call. Verified by:
  `TestBR182_v2_a_failed_create_records_nothing`.

## Decisions

- `docker create` then `docker start`, as the original finding proposed.
  Rejected: naming each container with `--name` and removing by name,
  because it needs unique names per run and leaves a name collision as a
  new failure mode; and `docker run -d --cidfile`, because the file adds
  state on disk that cleanup must also handle.

## Open questions

## Stress-test

Spec review round 1 (`236-spec-review-1-opus`, changes):

- major — `docker start` prints the ID, which would reach the script's
  stdout. Retained: Scope 1 redirects it; the stub's `start` prints its
  argument; AC-01 asserts the exact stdout.
- minor — the order of `start` after `create`. Retained: AC-01 requires the
  next call after each `create` to be its `start`.
- minor — index-based asserts shift without `-d`. Retained: Scope 3 names
  the two updates.
- minor — no AC for a failed `create`, and a missing `started` file.
  Retained: AC-03, and `runSmoke` reads a missing file as empty; AC-02 also
  asserts no `wait` or `logs` call.
- minor — stale comments. Retained: Scope 1 updates them.

Spec review round 2 (`236-spec-review-2-opus`, approve, two minors):

- the comment update could be read as a version bump only. Retained: the
  `start()` comment describes create-then-start.
- writing rules — "the smoke runner" and "the script" named one concept.
  Retained: "the script" throughout.

Frozen on 2026-12-13 at the approved contract of `a601789`, after
`236-spec-review-2-opus` (#236). The two round-2 minors were applied after
approval, as wording changes with no change of meaning.
