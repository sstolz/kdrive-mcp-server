---
id: F-063
title: CIMD completion errors reach the authorize request
ticket: "#190"
status: done
version: 1
---

# F-063 — CIMD completion errors reach the authorize request

Author: Claude Opus 5.5 (effort unknown), spec phase, 2026-12-07.
Base: branch `feat/190-cimd-completion-errors` (main `7c964d8`).
IDs: F-063; BR-486 v1 (new); BR-170 v1 and BR-309 v2 cited, unchanged;
AC-01–AC-09. No ADR: one failure branch in the resolver, nothing persisted,
cheap to reverse. Next free IDs checked on the base (`business-rules/`,
`docs/spec-index.md`, F-062 allocation note): F-063, BR-486.

## Context

This version was accepted on main `8eadbd8` on 2026-12-08
([#190 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/190#issuecomment-7500878174)).

F-028 (#3) and F-033 (#26) let a `proxy`-mode server resolve Client ID
Metadata Documents (CIMD) for authorization requests. Concurrent requests for
one URL share one fetch (a "flight", BR-309 v2) in
`src/auth/proxy/client-metadata.ts`.

When the port's outcome arrives, the continuation `void fetched.then(...)`
calls `release(outcomeToSettled(url, outcome))`. For a valid document,
`outcomeToSettled` stores it in the cache and then calls
`onFetched(cache.size)`, which the proxy wires to the raw logger
(`log("client_metadata_fetched", { status: 200, count })` in
`src/auth/proxy/proxy.ts`). If that call throws:

1. The detached `fetched.then(...)` promise rejects with no handler.
   `src/` installs no `unhandledRejection` handler, the Dockerfile
   entrypoint passes no flag and the engine is Node 26, so Node's default
   policy ends the process as soon as the microtask queue drains, long
   before the 5,000 ms timer, and drops every connection on the process. An
   unauthenticated authorize request reaches this path.
2. `release` never runs. The slot stays in `inflight` and the waiters stay
   pending. Where the rejection does not end the process (the test runner
   handles it), the 5,000 ms timer later aborts the signal and settles them
   as a `timeout` transient failure: a 503 page (or a stale client), not the
   500 that BR-170 v1 requires.

The ticket stays classified as not security-sensitive: the throw needs a
failure of the server's own logger, which a requester cannot cause.

The authorize request never sees the error: `authorizeCimd` awaits
`layer.resolve(clientId)`, which awaits the shared `flight.settled`, a
different promise. Checked on the base: a rejection of `layer.resolve` does
reach BR-170's boundary. `authorizeCimd` (async) rejects;
`proxy.authorize` returns that promise; `oauth()` in `src/http/handler.ts`
awaits it (`case "authorize"`); `dispatch` is awaited by `handle`, whose
`catch` returns `refuse(route, 500, "server_error")`. `refuse` emits
`request_refused` through `safeEmit`, which swallows logger failures.

Affected: every operator who lists a CIMD origin, and every client whose
authorization request shares a flight whose completion throws. The route is
unauthenticated.

## Scope

- BR-486 v1 (new): the failure path of a flight's completion: waiter
  settlement, slot and timer release, cache disposition, classification, the
  late-completion races and the absence of unhandled rejections.
- The resolver in `src/auth/proxy/client-metadata.ts`. `authorizeCimd` does
  not change.
- Tests in `tests/auth/proxy-cimd.test.ts`, plus test-only seams: an optional
  logger in `HarnessOptions` (`tests/helpers/proxy.ts`) and a spy on the
  resolver layer's `resolve` (a module mock in the style of the existing
  `createOAuthProxy` wrap).
- BR-486 record, capability-map and changelog lines prepared as pending
  (AGENTS.md §6).

### Out of scope

- BR-170 v1 and BR-309 v2: cited, not changed. Their tests stay green.
- A synchronous throw from `port.fetch` itself, before the flight exists.
  It propagates from `resolve()` today, before any slot or timer is held;
  not touched here.
- Making the proxy's `log` swallow logger failures (see Decisions).
- Logger failures on other proxy events, and the `request_refused` path
  (already `safeEmit`).
- The production logger's own failure modes.

## Business rules

- **BR-486 v1** — When the completion of a CIMD flight throws (the step that
  runs after the port's outcome arrives and before the waiters are settled:
  document validation, cache store and the `client_metadata_fetched` event),
  the resolver, at that moment and exactly once, (a) removes the flight from
  the in-flight set, so the slot is free for the next fetch, and clears its
  5,000 ms deadline timer without aborting the fetch signal; (b) settles
  every authorization request waiting on that flight with an internal error,
  so that each request's path throws and BR-170 v1 answers HTTP 500
  `server_error`; (c) leaves the cache as the completion left it: a document
  stored before the exception stays and is used under BR-309 v2, and no entry
  is deleted or restored because of the exception; (d) classifies the
  exception as neither a transient nor a terminal provider failure: no stale
  client is served for it, no 503 or 400 page, no `client_metadata_refused`
  or `authorization_refused` event and no pending consent result from it. A
  port outcome that arrives after the deadline fires or `close()` runs (the
  fetch signal is aborted) runs no validation, store or event. No promise created by a flight
  rejects without a handler, on any path (document, provider failure,
  internal exception, deadline, close). Verified by: AC-01–AC-09.

BR-170 v1 (500 `server_error` for an exception in the request path, nothing
of the error carried, later requests served) and BR-309 v2 (cache, at most
one fetch per URL and four in total, deadline, close) apply unchanged; BR-486
is the handoff between them.

## Acceptance criteria

Shared fixture for AC-01–AC-05 and AC-09 ("HTTP composition"): the
`listening()` server with `clientMetadataSeam` (scripted resolver,
`allowEveryAddress`, the CIMD test CA) and a `startDocumentServer` TLS
document server, as in the existing BR-169 v3 close test; a recording logger
whose `event` throws `new Error("CANARY-CIMD-LOGGER")` on the first
`client_metadata_fetched` event only ("one-shot throwing logger"); requests
sent with `exchange()`; a valid document is `cimdDocument(url)`. Every test
of this feature registers a `process.on("unhandledRejection", spy)` before
the scenario and removes it in `finally`.

- **AC-01** (BR-486 v1 (b), BR-170 v1) — Given the HTTP composition and the
  one-shot throwing logger, When one authorize request for CIMD URL A is
  sent and the document server answers it with a valid document, Then the
  response is 500 with the `server_error` body of BR-170, neither its headers
  nor its body contain `CANARY`, the log holds no `client_metadata_refused`
  and no `authorization_refused` event, and the proxy holds no pending
  consent. Verified by: `BR-486 AC-01 a throwing completion answers the
  authorize request with 500 server_error` in
  `tests/auth/proxy-cimd.test.ts`.
- **AC-02** (BR-486 v1 (a), (b)) — Given the HTTP composition, the one-shot
  throwing logger and a document server that holds its answer, When three
  authorize requests for URL A are sent, the `resolve` spy shows three calls
  pending and the document server, having received exactly one request,
  answers it with a valid document, Then all three responses are 500
  `server_error`, the log holds three `request_refused` events with status
  500 and error `server_error`, and no `client_metadata_refused` event with
  reason `timeout` is logged (the deadline did not settle them). Verified by:
  `BR-486 AC-02 every waiter of a throwing flight gets 500 before the
  deadline`.
- **AC-03** (BR-486 v1 (a), BR-309 v2) — Given the HTTP composition, the
  one-shot throwing logger and three other CIMD URLs whose fetches the
  document server holds, When an authorize request for URL A completes with
  a valid document and gets 500, and then an authorize request for a fifth
  URL E is sent, Then the document server receives a request for E, the
  response for E is the 200 consent page (not the 503 `busy` page), and the
  held fetches are then answered and their requests settled. Verified by:
  `BR-486 AC-03 a throwing flight frees its slot`.
- **AC-04** (BR-486 v1 (a)) — Given the HTTP composition, the one-shot
  throwing logger and spies on `globalThis.setTimeout` and
  `globalThis.clearTimeout`, When one authorize request for URL A completes
  with a valid document and gets 500, Then every handle returned by a
  `setTimeout` call with a 5,000 ms delay during the exchange has been passed
  to `clearTimeout` when the 500 is received. Verified by: `BR-486 AC-04 a
  throwing flight clears its deadline timer`.
- **AC-05** (BR-486 v1 (c), BR-170 v1) — Given AC-01's 500 for URL A (the
  logger no longer throws), When a second authorize request for URL A is
  sent, and then one for a distinct URL B, Then A gets the 200 consent page
  and the document server receives no new request for A (the stored entry
  was kept), and B gets the 200 consent page after exactly one request for B
  with the event `client_metadata_fetched` `{ status: 200, count: 2 }`.
  Verified by: `BR-486 AC-05 the next requests succeed and the validated
  entry is kept`.
- **AC-06** (BR-486 v1, late completion; BR-309 v2) — Given the proxy
  harness (`createOAuthProxy` with the real resolver and `FakeMetadata`, URL
  A served `"pending"`), fake `setTimeout`/`clearTimeout`, and a harness
  logger that throws on every `client_metadata_fetched` event, When an
  authorize request for A waits 5,000 ms and then the held fetch is settled
  with a valid document, Then the request gets the 503 page with the
  `client_metadata_refused` `timeout` event, the logger is never called with
  `client_metadata_fetched`, a next authorize request for A calls the port
  again (`meta.count(A) === 2`, nothing was stored) and is left waiting on
  its held fetch, `cancelFetches()` then ends it with the 503 page, and the
  `unhandledRejection` spy has no call after one macrotask turn. Verified by:
  `BR-486 AC-06 a completion after the deadline runs no store and no event`.
  Proxy level because the real port destroys its request on abort, so only a
  fake port can deliver an outcome after the deadline.
- **AC-07** (BR-486 v1, late completion; BR-169 v3, BR-309 v2) — Given the
  proxy harness, `FakeMetadata` with URL A `"pending"` and the logger of
  AC-06, When an authorize request for A is waiting, `cancelFetches()` runs,
  and then the held fetch is settled with a valid document, Then the request
  gets the 503 page, the proxy holds no pending consent, the logger is never
  called with `client_metadata_fetched`, and the `unhandledRejection` spy has
  no call after one macrotask turn. Verified by: `BR-486 AC-07 a completion
  after close runs no store and no event`.
- **AC-08** (BR-486 v1 (a), exactly once) — Given the proxy harness, fake
  `setTimeout`/`clearTimeout`, `FakeMetadata` with URL A `"pending"` and a
  one-shot throwing harness logger, When an authorize request for A is
  waiting, the held fetch is settled with a valid document, the request's
  promise rejects, the fake timers then advance 5,000 ms and then
  `cancelFetches()` runs, Then the fetch signal is not aborted, no
  `client_metadata_refused` event is logged, no pending fake timer remains
  (`vi.getTimerCount()` is 0, checked before the advance), the rejection was
  observed once by the test, and the `unhandledRejection` spy has no call. Verified by:
  `BR-486 AC-08 a throwing completion settles once and leaves no timer`.
- **AC-09** (BR-486 v1, no unhandled rejection) — Given the AC-02 scenario,
  When the last response has arrived, the HTTP server has closed and one
  macrotask turn has passed, Then the `unhandledRejection` spy has no call.
  Verified by: `BR-486 AC-09 a
  throwing completion leaves no unhandled rejection`; the same spy assertion
  closes AC-01–AC-08.

AC-01–AC-05, AC-08 and AC-09 fail on the base: the detached promise rejects
unhandled and, under the test runner, the waiters get the `timeout` 503 page
after 5,000 ms. AC-06 and AC-07 are regression guards that already pass on
the base (the `signal.aborted` guard in `client-metadata.ts`); they keep
that guard from regressing.

## Handoffs

**Resolver flight → authorize request.**

- **Producer:** the flight's completion in `start()` (the `fetched.then`
  continuation: `outcomeToSettled`, which validates, stores and calls
  `onFetched`), its deadline timer and `close()`.
- **Transformation:** the completion's result becomes one settlement of the
  shared `flight.settled`; each waiter's `resolve()` maps it to a
  `Resolution` (`fromStale`) or, under BR-486, throws.
- **Consumer:** `authorizeCimd` → `proxy.authorize` → `oauth()` →
  `dispatch` → `handle`'s `catch` (BR-170 v1), which writes the response.
- **Joint invariant, in the consumer's terms:** every `resolve()` call that
  joined a flight returns or throws exactly once, and in this order of state
  changes: cache written (if at all), then slot removed and timer cleared,
  then waiters settled. A throw reaches `handle` before any response byte is
  written, because the authorize route builds its whole `Response` only
  after `resolve()` returns; so the 500 branch of BR-170 applies, never its
  "connection closed" branch.
- **Which waiter receives the failure:** every waiter of that flight, each
  with its own 500; requests that join after the slot is freed start or use
  a new state (cache hit or a new flight) and are unaffected.
- **Where the held resource is released:** in the completion's failure
  branch, through the same once-only `release` that the document, provider
  failure, deadline and `close()` paths use. If the invariant cannot hold
  because the deadline fired or `close()` ran (signal aborted) first, the completion
  does nothing (AC-06, AC-07).
- **Boundary value through the real consumer:** AC-01–AC-05 send a real
  valid document from the TLS document server through the real port,
  resolver, proxy and router; AC-02 does it with three waiters on one flight.

## Decisions

- **New BR-486 rather than BR-309 v3.** Chosen: BR-486 v1. BR-309's purpose
  is caching and bounding provider fetches; its statements stay true word for
  word, and every one of its cases is a provider outcome, the deadline or
  close. BR-486 covers a different purpose: containment of an internal
  exception between the flight and the request path, joining BR-309 to
  BR-170. AGENTS.md §7 bumps a version when a rule changes; no BR-309
  sentence changes here. Rejected: BR-309 v3, which would grow an already
  long rule with a non-provider concern and re-version a rule that is not
  modified.
- **Waiters get an internal error, so BR-170 answers 500.** Chosen: settle
  the flight with an internal-error value and have each waiter's `resolve()`
  throw a fixed error that carries nothing of the original. This matches the
  BR-163 AC-15 precedent (a logger throwing on `session_opened` gives 500).
  Rejected: (1) rejecting the shared `flight.settled` promise, because a
  shared rejected promise is one more place for an unhandled rejection;
  (2) answering the waiters with the validated document and swallowing the
  logger failure, because the proxy calls its raw logger everywhere and a
  local `safeEmit` would make this event the only one whose failure is
  silent; a project-wide logger policy is a separate decision.
- **Cache: keep the validated entry.** Chosen: the entry stored before the
  exception stays. It passed BR-308 validation, and `store()` may already
  have overwritten a stale entry for the URL and evicted another URL's entry,
  so a removal could not restore the prior state; it would only add a refetch.
  Cost: the `client_metadata_fetched` event of that fetch is lost. Rejected:
  removing the entry (a partial rollback, more code, no gain in
  consistency).
- **No provider classification.** The exception is not a port outcome, so
  it gets no stale fallback, no 503 or 400 page and no refusal event;
  the 500 and its `request_refused` event are the only trace.
- **The fetch signal is not aborted on the failure branch.** The port has
  already finished; aborting would be a no-op and would blur AC-08's evidence
  that the deadline timer never fired.
- **Race tests at proxy level.** AC-06–AC-08 use the proxy harness with
  `FakeMetadata`, because only a fake port can deliver an outcome after its
  signal is aborted, and the HTTP seam accepts only the real port. The 500
  conversion itself is covered at the HTTP level by AC-01–AC-05 and AC-09.

## Open questions

## Stress-test

Spec review 1 (190-spec-review-1-claude), finding 1: the order of the
production failure was wrong — retained: Context now states that the
unhandled rejection ends the process first (no handler, no flag, Node 26),
the 503 after the deadline happening only under the test runner; an
unauthenticated authorize request triggers it; the ticket stays not
security-sensitive because a requester cannot make the logger fail.

Spec review 1 (190-spec-review-1-claude), finding 2: the late-completion
wording left out the window between the abort and the settlement — retained:
BR-486 and the Handoffs say "after the deadline fires or `close()` runs
(signal aborted)".

Spec review 1 (190-spec-review-1-claude), finding 3: AC-06 and AC-07 pass on
the base, so test-first was dishonest — retained: they are listed as
regression guards that pass on the base; AC-08 is the failing one.

Spec review 1 (190-spec-review-1-claude), finding 4: AC-06's second request
for A had an undefined outcome — retained: it is left waiting on its held
fetch, then `cancelFetches()` ends it and the test asserts the 503 page.

Spec review 1 (190-spec-review-1-claude), finding 5: AC-08 mixed the harness
clock with fake timers and asserted no timer — retained: "fake timers
advance 5,000 ms" and "no pending fake timer remains (`vi.getTimerCount()`
is 0)"; vitest 5.0.5 is pinned in `package.json` and the repo already uses
`vi.getTimerCount()`.

Spec review 1 (190-spec-review-1-claude), finding 6: open-ended call-site
scope and an untestable "process still running" clause — retained: Scope
states `authorizeCimd` does not change; AC-09 drops the clause.
