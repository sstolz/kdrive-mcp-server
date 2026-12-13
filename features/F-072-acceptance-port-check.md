---
id: F-072
title: The acceptance launcher refuses an invalid port before the build
ticket: "#237"
status: draft
version: 1
---

## Context

`make http-acceptance` calls `scripts/http-acceptance-entry.sh` (BR-171 v3).
The Makefile passes `HTTP_ACCEPTANCE_PORT` (default `3000`) to the script,
which reads `port=${HTTP_ACCEPTANCE_PORT:-3000}`, runs the `build` target,
then one `compose run` with `--publish "127.0.0.1:$port:$port"` and
`-e "MCP_HTTP_PORT=$port"`. The value is never checked: a malformed one
reaches `docker compose run` after the build, and fails there with a Docker
message, or inside the container with a configuration error (#80, split
into #237).

Every other input of the script is checked before any Docker command or
Make prerequisite, with one fixed stderr line (BR-171 v2 clause 6). This
version adds the port to those checks.

The users affected are maintainers who run the acceptance launcher. This is
the light full path, as directed for #237 (path set at start). It is not
security-sensitive: the port stays published on `127.0.0.1` only, and the
check only refuses values that already failed later.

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
   leading zero, and at most 65535. Otherwise it exits with status 1 and
   writes exactly one stderr line,
   `Set HTTP_ACCEPTANCE_PORT to a decimal port from 1 to 65535.`, with no
   Docker command and no Make prerequisite run. The comments citing
   BR-171 v3 cite v4 where they describe the checks. Nothing else in the
   script changes.
2. Version BR-171 to v4 as specified below.
3. In `tests/http/acceptance-entry.test.ts`, add the AC-01 to AC-03 tests;
   the existing tests stay unchanged.
4. Records, as pending acceptance for #237, following the F-069 precedent
   (`ce56138`): BR-171 (frontmatter with `F-072 v1`, a v4 paragraph, one
   example per AC, Verification and History lines);
   `business-rules/README.md` (count line, F-072 section, F-071 next free
   IDs in the past tense); `docs/spec-index.md` (F-072 row and section,
   F-071 line in the past tense); `docs/oauth-proxy.md` (the port sentence
   states the accepted range); an Unreleased `CHANGELOG.md` line under
   Fixed.

### Out of scope

- The Makefile's `HTTP_ACCEPTANCE_PORT ?= 3000` line and its quoting.
- Every other check of the script, its order and its messages.
- `MCP_HTTP_PORT` parsing in the server configuration.

## Business rules

- **BR-171 v4** — v3 holds, and in addition clause (6) has one more check,
  after the BR-397 state directory checks and before any Docker command or
  Make prerequisite: when `HTTP_ACCEPTANCE_PORT` is set and not empty, and
  is not one to five ASCII digits with no leading zero and a value of at
  most 65535, the script exits with status 1 and writes exactly
  `Set HTTP_ACCEPTANCE_PORT to a decimal port from 1 to 65535.` on stderr.
  An unset or empty value selects `3000`. An accepted value reaches the
  `compose run` unchanged, in `--publish 127.0.0.1:<port>:<port>` and
  `MCP_HTTP_PORT=<port>`. Verified by: AC-01, AC-02, AC-03.

## Acceptance criteria

- **AC-01** (BR-171 v4) — Given a valid secrets directory and
  `HTTP_ACCEPTANCE_PORT` set to each of `0`, `65536`, `99999`, `123456`,
  `03000`, `-1`, `+80`, `3000 `, ` 3000`, `30a0` and `abc`, When the
  script runs directly, Then it exits 1, its stderr is exactly the BR-171
  v4 line and a newline, its stdout is empty, and the fake `docker` records
  no call, so neither the build nor the run starts. Verified by:
  `TestBR171_v4_an_invalid_port_is_refused_before_the_build_%s`.
- **AC-02** (BR-171 v4) — Given a valid secrets directory and
  `HTTP_ACCEPTANCE_PORT` set to each of `1`, `3000` and `65535`, When the
  script runs directly, Then the build runs, then exactly one `compose run`
  whose arguments are the v3 ones with that value in
  `--publish 127.0.0.1:<port>:<port>` and `MCP_HTTP_PORT=<port>`. Given it
  unset or empty, the value is `3000`. Verified by:
  `TestBR171_v4_a_valid_port_reaches_the_run_%s`.
- **AC-03** (BR-171 v4, handoff) — Given `HTTP_ACCEPTANCE_PORT=65535` and a
  valid secrets directory, When the script runs, Then the `MCP_HTTP_PORT`
  value read from the recorded `compose run` call, passed to the server's
  real configuration validation (`validateValues` with `httpPort` from the
  environment), yields `httpPort` 65535. Verified by:
  `TestBR171_v4_an_accepted_port_is_a_valid_server_port`.

## Handoffs

The script produces the port; two consumers read it. Docker reads it in
`--publish 127.0.0.1:<port>:<port>`; the server configuration reads it from
`MCP_HTTP_PORT` through `integer` (`^\d+$`, 1 to 65535). Joint invariant:
every value the script accepts is a canonical decimal integer from 1 to
65535, so the configuration accepts it and reads the same number, and
Docker receives the same digits. When the value cannot meet the invariant,
the script refuses it before the build, and neither consumer runs. AC-03
sends the script's real output at the upper boundary through the real
configuration validation.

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
