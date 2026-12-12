# ADR-008 — Built-in SQLite store for the OAuth proxy state

Status: accepted (2026-12-12). Written after the fact for the choice that
[F-019 v1](../features/F-019-persistent-oauth-state.md) made on 2026-11-11
(decision D-2, archive ticket 103), whose implementation was accepted on
main `68209fe` on 2026-11-11. F-019 promised this ADR in its feature PR; it
was not written then (#81, #222). It records that decision and adds no new
one.

## Context

In `proxy` mode the OAuth proxy keeps registered clients and refresh-token
families. Before F-019 they lived in memory, so every restart made clients
register again and users log in again. F-019 persists only these two kinds of
rows (its D-1). The store must:

- keep the existing guarantees that a change is committed before the first
  `await` of the request that makes it (BR-137, BR-140);
- survive a crash without a half-written state, and refuse a second process
  on the same file;
- write one row per change rather than the whole state. Before F-019 a
  refresh family kept every rotated token hash until it ended (BR-139 v1),
  about 720 hashes in 30 days at one refresh per hour; F-019 keeps only the
  hash of the family's current secret (BR-139 v2);
- add no dependency to the Docker-only toolchain (F-001 v2) and fit the
  hardened container, whose only writable location is the mount used for the
  audit log (BR-184, BR-239).

A file format written in the field cannot be withdrawn: every later release
must read it. The choice is therefore costly to reverse.

## Decision

Store the state in one SQLite file through Node's built-in `node:sqlite`
module, with the synchronous `DatabaseSync` API (`src/auth/proxy/store.ts`).
Synchronous transactions commit before the request's first `await`, so the
BR-137 and BR-140 guarantees hold with no new asynchronous race. SQLite gives
atomic commits, recovery from its journal and row-level writes. The store
opens the file with `locking_mode=EXCLUSIVE` and `journal_mode=DELETE`, so a
second process gets `database is locked` (SQLite `errcode` 5), and records
its format version in `user_version` (BR-295).

F-019 D-2 bounds the store to a narrow part of the module: `DatabaseSync`
with its `readOnly` and `timeout` options (the store opens with
`timeout: 0`), prepared statements and their `changes`
result, `exec`, `close`, and the `errcode` of a thrown error. It sits behind a
port, so a later feature can reimplement it without changing the file format.

When F-019 was written, the module's Node v26.13.1 documentation gave
"Stability: 1.2 - Release candidate" (since v25.7.0), and it no longer needed
`--experimental-sqlite` (since v23.4.0 and v22.13.0). On the pinned Node
v26.13.0 it loaded with no `ExperimentalWarning` and reported SQLite 3.54.0
(probe of 2026-11-11, F-019 Context). The residual risk of a release
candidate was accepted: it changes only for serious issues, Node is pinned by
digest so a change arrives only through an explicit Node upgrade, and that
upgrade runs the full gate, store tests included.

## Options rejected

- **A JSON file rewritten with an atomic rename.** Each refresh would
  rewrite and `fsync` the whole file and its directory, a separate lock file
  would be needed to enforce one process, writes would be asynchronous or
  block on whole-file I/O, and crash and corruption handling would be the
  project's own code.
- **A third-party database package.** It adds a supply-chain dependency and,
  for most SQLite bindings, a native build in the Docker-only toolchain.
- **Stateless sealed refresh tokens** (F-019 D-3). A self-contained token
  survives restarts without a store, but it cannot detect reuse after
  rotation, cannot be revoked early (BR-301), and turns the signing or
  sealing key into a long-lived bearer secret.

## Consequences

- When `oauthStateFile` is set, the state survives restarts: clients keep their registration and users
  keep their refresh families until these expire or are revoked.
- The file is not encrypted at rest (F-019 D-4).
- One process per state file. A second process on the same file fails at
  startup instead of sharing or corrupting the state.
- A Node upgrade that changes `node:sqlite` must pass the full gate before it
  ships; the narrow API surface bounds what the upgrade can break.
- The file format is versioned by `user_version`, and every later release
  must read the formats it has written.
  [ADR-011](ADR-011-oauth-state-format-v2-cimd.md) builds on this store: it
  defines format version 2 for CIMD families.
