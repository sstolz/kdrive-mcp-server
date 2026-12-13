---
id: F-072
title: The acceptance entry script refuses an invalid port before the build
ticket: "#237"
status: done
version: 1
---

This version was accepted on main `1d80edc` on 2026-12-13
([#237 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/237#issuecomment-7667969719)).

## Context

`make http-acceptance` calls `scripts/http-acceptance-entry.sh` (BR-171 v3).
The Makefile passes `HTTP_ACCEPTANCE_PORT` (default `3000`) to the script,
which reads `port=${HTTP_ACCEPTANCE_PORT:-3000}`, runs the `build` target,
then one `compose run` with `--publish "127.0.0.1:$port:$port"` and
`-e "MCP_HTTP_PORT=$port"`. The value is never checked: a malformed one
reaches `docker compose run` after the build, and fails there with a Docker
message, or inside the container with a configuration error (#80, split
into #237).

The secrets and state directory selections are checked before any Docker
command or Make prerequisite, each failure with one fixed stderr line
(BR-171 v2 clause 6; v3 and BR-397 for the state directory). This version
adds the port to those checks.

The users affected are maintainers who run `make http-acceptance`. This is
the light full path, as directed for #237 (path set at start). It is not
security-sensitive: the port stays published on `127.0.0.1` only, and the
check refuses only values that are not a canonical decimal from 1 to 65535.

Sources: [BR-171 v3](../business-rules/BR-171.md),
[F-012](F-012-authenticated-http.md), [F-029](F-029-acceptance-launcher-oauth-state.md),
`scripts/http-acceptance-entry.sh`, `tests/http/acceptance-entry.test.ts`,
`src/config-schema.ts` (`integer`), `src/config-values.ts` (`httpPort`
maximum 65535).

## Scope

1. In `scripts/http-acceptance-entry.sh`, after the BR-397 state directory
   checks and before the `build` target, the script checks the port. An
   unset or empty `HTTP_ACCEPTANCE_PORT` still selects `3000`. The script
   accepts the value only when it is one to five ASCII digits, with no
   leading zero, and at most 65535. The digit test uses the explicit class
   `[0123456789]`, not a range, so the locale cannot widen it. Otherwise
   the script exits with status 1 and writes exactly one stderr line,
   `Set HTTP_ACCEPTANCE_PORT to a decimal port from 1 to 65535.` No Docker
   command and no Make prerequisite runs. The header comment
   (line 2) cites BR-171 v4; the comment on the run arguments (line 108)
   still cites v3, whose clause (7) is unchanged. Nothing else in the
   script changes.
2. Version BR-171 to v4 as specified below.
3. In `tests/http/acceptance-entry.test.ts`, add the AC-01 to AC-05 tests;
   the existing tests stay unchanged.
4. Records, as pending acceptance for #237, following the F-069 precedent
   (`ce56138`). BR-171 gets the frontmatter `version: 4`,
   `status: pending acceptance` and `source: F-012 v2 / F-029 v2 / F-072 v1`,
   a v4 paragraph, one example per AC, and Verification and History lines.
   The other records are
   `business-rules/README.md` (count line, F-072 section, F-071 next free
   IDs in the past tense); `docs/spec-index.md` (F-072 row and section,
   F-071 line in the past tense); `docs/oauth-proxy.md` (the port sentence
   says the check accepts 1 to 65535, without promising that Docker can
   bind every port in that range); an Unreleased `CHANGELOG.md` line under
   Fixed. `capability-map.md` does not change.

### Out of scope

- The Makefile's `HTTP_ACCEPTANCE_PORT ?= 3000` line and its quoting.
- Every other check of the script, its order and its messages.
- `MCP_HTTP_PORT` parsing in the server configuration.

## Business rules

- **BR-171 v4** — v3 holds, and clause (6) gains a last check, after the
  BR-397 state directory checks and before any Docker command or Make
  prerequisite. A set, non-empty `HTTP_ACCEPTANCE_PORT` is accepted only
  when it is one to five ASCII digits, with no leading zero, and at most
  65535. Otherwise the script exits with status 1 and writes exactly
  `Set HTTP_ACCEPTANCE_PORT to a decimal port from 1 to 65535.` on stderr.
  An unset or empty value selects `3000`. An accepted value reaches the
  `compose run` unchanged, in `--publish 127.0.0.1:<port>:<port>` and
  `MCP_HTTP_PORT=<port>`. Verified by: AC-01 to AC-05.

## Acceptance criteria

- **AC-01** (BR-171 v4) — Given a valid secrets directory and
  `HTTP_ACCEPTANCE_PORT` set to each of `0`, `65536`, `99999`, `123456`,
  `03000`, `-1`, `+80`, `3000 `, ` 3000`, `3000` followed by a newline,
  `3000` followed by a tab, `30a0`, `abc` and `３０００` (full-width
  digits), When the script runs directly, Then it exits 1. Its stderr is
  exactly the BR-171 v4 line and a newline, and its stdout is empty. The
  fake `docker` records no call, so neither the build nor the run starts. Verified by:
  `TestBR171_v4_an_invalid_port_is_refused_before_the_build_%s`.
- **AC-02** (BR-171 v4) — Given a valid secrets directory and
  `HTTP_ACCEPTANCE_PORT` set to each of `1`, `3000` and `65535`, When the
  script runs directly, Then the build runs, then exactly one `compose run`
  whose arguments are the v3 ones with that value in
  `--publish 127.0.0.1:<port>:<port>` and `MCP_HTTP_PORT=<port>`. Given it
  unset or empty, the value is `3000`. Verified by:
  `TestBR171_v4_a_valid_port_reaches_the_run_%s`.
- **AC-03** (BR-171 v4, handoff) — Given a valid secrets directory and
  `HTTP_ACCEPTANCE_PORT` set to each of `1` and `65535`, When the script
  runs, Then the test reads the `MCP_HTTP_PORT=<value>` argument of the
  recorded `compose run` call. It passes `{ MCP_HTTP_PORT: <value> }` to
  the real `environmentSource`, then the resulting `httpPort` entry, with
  source `env`, to the real `validateValues`. The result is `httpPort`
  equal to that number. Verified by:
  `TestBR171_v4_an_accepted_port_is_a_valid_server_port_%s`.
- **AC-04** (BR-171 v4) — Given a valid secrets directory, When
  `make http-acceptance` runs with `HTTP_ACCEPTANCE_PORT=0` on the Make
  command line, Then it exits non-zero, its stderr contains the BR-171 v4
  line, and the fake `docker` records no call. When it runs with
  `HTTP_ACCEPTANCE_PORT=` (empty) or `HTTP_ACCEPTANCE_PORT=65535`, Then the
  one `compose run` uses `3000` or `65535` in `--publish` and
  `MCP_HTTP_PORT`. Verified by:
  `TestBR171_v4_make_passes_the_port_to_the_check_%s`.
- **AC-05** (BR-171 v4, order) — Given `HTTP_ACCEPTANCE_PORT=0` and
  `HTTP_ACCEPTANCE_SECRETS_DIR` unset, When the script runs directly, Then
  its stderr is exactly
  `Set HTTP_ACCEPTANCE_SECRETS_DIR to an absolute directory outside the checkout.`
  and a newline: the earlier check wins. Verified by:
  `TestBR171_v4_the_port_check_runs_last`.

## Handoffs

The script produces the port; two consumers read it. Docker reads it in
`--publish 127.0.0.1:<port>:<port>`; the server configuration reads it from
`MCP_HTTP_PORT` through `integer` (`^\d+$`, 1 to 65535). Joint invariant:
every value the script accepts is a canonical decimal integer from 1 to
65535, so the configuration accepts it and reads the same number, and
Docker receives the same digits. When the value cannot meet the invariant,
the script refuses it before the build, and neither consumer runs. AC-03
sends the script's real output at both boundaries through the real
environment mapping and configuration validation. Docker's own parsing of
`--publish` is not run: the fake `docker` checks only the exact argument
string (AC-02, AC-04).

## Decisions

- Refuse leading zeros, although the configuration accepts them. Each
  accepted value then has one spelling, the same for Docker and the
  configuration. Rejected: accepting `^\d+$` like the configuration,
  because the meaning of `03000` for Docker's port parser is not checked
  here.
- Keep an empty value as `3000`, as v3 does with `:-3000`. Rejected:
  refusing an empty value, because `make http-acceptance
  HTTP_ACCEPTANCE_PORT=` works today and nothing needs it to fail.
- Run the check last, after the state directory checks. The earlier checks
  keep their order and lines, so no existing test changes.

## Open questions

## Stress-test

Spec review round 1 (`237-spec-review-1-opus`, changes):

- major — no Make-run case, and the empty-value decision was untested.
  Retained: AC-04 runs `make http-acceptance` with `0`, empty and `65535`.
- minor — "only refuses values that already failed" contradicts the
  leading-zero decision. Retained: Context reworded.
- minor — a `[0-9]` range can depend on the locale. Retained: Scope 1
  requires the class `[0123456789]`; AC-01 adds a trailing newline, a tab
  and full-width digits.
- minor — no AC for the check order. Retained: AC-05.
- minor — AC-03 skipped the `MCP_HTTP_PORT` mapping, and Docker parsing is
  not exercised. Retained: AC-03 goes through `environmentSource` at both
  boundaries; Handoffs states Docker is checked by argument string only.
- minor — BR-171 frontmatter values unstated. Retained: Scope 4 names them.
- minor — writing rules: three long sentences, and "acceptance launcher"
  beside "the script". Retained: the sentences are split, and the title and
  Context use "the acceptance entry script" and `make http-acceptance`.

Spec review round 2 (`237-spec-review-2-opus`, approve, five minors):

- Context overstated what the script checks and cited only v2. Retained:
  it names the secrets and state directory checks and their versions.
- the security sentence left out out-of-range values. Retained: "not a
  canonical decimal from 1 to 65535".
- the comment update was ambiguous. Retained: Scope 1 names lines 2 and 108.
- no statement on `capability-map.md`. Retained: Scope 4 says it does not
  change.
- ports below 1024 may not bind under rootless Docker (hypothesis, not
  tested). Retained: the docs sentence makes no binding promise.
