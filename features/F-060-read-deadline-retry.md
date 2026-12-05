---
id: F-060
title: Retry an idempotent read once at the per-request deadline
ticket: "#77"
status: draft
version: 1
---

## Context

On 2026-11-16, two owner runs each lost one kDrive read to the 5,000 ms
per-request deadline: a children page at 5,011 ms during a 1,001-child traversal,
and `/2/drive/init` at 5,014 ms during a paginated received listing. Navigation
and content users can therefore lose an otherwise useful invocation to one
slow read. These observations do not establish which response phase stalled.

Owner decision `77-decision-1-owner` (2026-11-24, #77) selects option (c): retain
the 5,000 ms deadline and retry an idempotent read once within the invocation
budget, after measurement. The supplied #77 evidence
`77-measurement-1-orchestrator` reports five protected real runs, approximately
600 requests, zero timeouts and a maximum of 1,881 ms. It does not cover large
traversals or the owner network. These are supplied evidence summaries, not
measurements performed by this author; no comment URL is invented.

This is full-path work, not security-sensitive: retries affect only reads,
with no credential, authorization or write change. Drafted against the supplied main base
`6639c25528bfdc314860c5d2837d54d030cd912f`. The existing central helper in
`src/navigation.ts` retries trusted 429/5xx failures up to three logical starts
with 100/200 ms waits. `src/read-retry.ts` uses a private WeakMap, never arbitrary
error properties. BR-090 owns redaction, not retry eligibility. BR-193 owns
transport timeouts, BR-196 the adapter/error mapping, and BR-216 v3 counts
attempts at entry into each read `hop()`. No independent review, freeze,
implementation or passing test is claimed by this draft.

## Scope

### Eligible reads and boundaries

The existing central `bounded()` helper remains the sole retry owner. The
adapter never retries internally. A logical read is one call through that
helper, not an entire tool invocation and not necessarily one HTTP request:
for example, `describe` includes item metadata and a one-byte download probe,
and a received read can include init. Repeating such a logical read repeats
its earlier successful GETs too. Counts include those requests.

Only production GETs reached by an admitted tool/resource read qualify:

| Route factory / transport | Read | Deadline retry boundary |
| --- | --- | --- |
| `routes.item`, `routes.children` | Live metadata / children page | Before response headers |
| `routes.init` | Drive/role lookup, including received reads | Before response headers |
| `routes.search`, `routes.recents`, `routes.myShared`, `routes.sharedWithMe` | Collection page | Before response headers |
| `routes.trash` | Trashed metadata used by policy | Before response headers |
| `routes.download`, allowed storage redirect hop | Descriptor probe or exact ranged content open | Before final download headers / body handoff |

There is no versions GET in the current route table; uploading a version is a
mutation and is excluded. No arbitrary GET or future route is implicitly
eligible. Startup preflight and `transport.record()` retain single-attempt
behavior: neither has the navigation invocation context required here.
Read-only policy checks before a mutation may qualify before commit; a
mutation execution never qualifies and committed gate work remains detached
from navigation cancellation as before.

For JSON, receipt of response headers closes deadline retry eligibility even
if no body bytes have arrived; a stalled or partially buffered JSON body is
not retried. For downloads, the original API request and its permitted storage
hop share one 5,000 ms open deadline. A completed 302 intermediary is not the
final headers: a timeout while awaiting the storage response can retry the
whole logical open, with fresh redirect validation and no token sent to
storage. A timeout draining the 302 body is not eligible. Once final headers
are received or a body reader is handed off, no deadline retry occurs, even
before the first body byte. No `BodyReader.read`, idle timeout, partial stream
or range continuation is replayed. Existing BR-082 authorization before each
content attempt, BR-084 range/version checks and final publication checks
remain mandatory.

### Trigger, composition and budget

A private, unforgeable out-of-band deadline classification is created only
when the transport's own 5,000 ms timer wins while awaiting headers of an
eligible GET. Waiting in the limiter alone, external cancellation, invocation
timeout, DNS/address refusal, TLS/network errors, status failures, body/idle
timeouts, size/encoding/envelope failure and invalid redirects cannot create
it. A timer expiring during DNS/connect before headers can qualify once the
request has entered `hop()`. Cancellation/deadline liveness is rechecked before
any restart. Thrown getters, messages, names or `code` fields never establish
eligibility. A late response cannot change a settled attempt.

Each logical read has at most three starts in total, shared across 429/5xx
and deadline causes, and at most one restart caused by a deadline. This adds
no fourth attempt. The deadline restart is immediate, without backoff;
429/5xx restarts retain the existing 100 ms after start 1 and 200 ms after
start 2 waits, abortable through `retryWait`. Thus timeout → 503 → success and
503 → timeout → success are permitted; timeout → timeout stops after two
starts, and 503 → 503 → timeout stops after three. A later status retry may
use the remaining third start after a deadline restart; there is no separate
transport retry loop. Existing `retry=false` callers remain non-retrying.

`Invocation.deadline` is an absolute `performance.now()` deadline, set to
admission time + 10,000 ms in `src/navigation.ts`; its controller owns timeout,
cancellation and close. A deadline restart requires remaining time **at least
100 ms**, measured after existing `before` authorization and immediately
before the restart, a live invocation, a free logical-start allowance and
available shared dependency/page budgets. Recheck after asynchronous work;
100 ms is an admission minimum, not a promise of completion. Waiting in the
transport queue consumes this time. The new attempt retains the fixed
5,000 ms transport timer, but invocation cancellation cuts it short: effective
available time is `min(5,000 ms, invocation remaining time)`. No invocation
extension or timer reset occurs. A full additional 5,000 ms requirement would
usually prevent any retry after the first timeout in a 10,000 ms invocation.

An internal invocation-owned read context carries the absolute deadline and
abort signal from navigation through composition to production JSON/open
work; it is not configuration and changes no MCP schema or frozen public
policy-port arguments. It must remain associated with the originating call,
never a mutable process-global current signal that a late continuation could
borrow from a later invocation. JSON work in that context aborts sockets and
queued admission on cancellation, just as content opens already do. Context
ends with the invocation. Preflight/recorder calls without context keep their
existing transport deadlines and never gain a retry. Each central start
charges the existing 512-operation and, where applicable, five-list limits;
there is no uncounted retry. Redirects and adapter-internal GETs continue to
follow their existing accounting, rather than inventing new dependency calls.

### Errors and observation

The new deadline classification is distinct from status-branded `ReadFailure`;
it must not make `brandedRead` classify timeout as HTTP status failure. When
retry is unavailable or exhausted, preserve the current unbranded adapter
`Error("READ_UNAVAILABLE")` mapping: navigation policy/content port failures
map to `ACCESS_DENIED`, not a newly introduced client `READ_UNAVAILABLE`.
Exhausted trusted HTTP statuses still map to `READ_UNAVAILABLE`. Invocation
timeout wins as `REQUEST_TIMEOUT`; cancellation/close retain existing mapping,
shared-limit exhaustion remains `LIMIT_EXCEEDED`, and failed pagination
publishes no partial batch or reusable continuation (BR-081). Existing content
body failures retain their current content error codes.

BR-216 v3 and BR-217 v2 remain unchanged: observe each entered `hop()` once
before DNS/connect, including every restarted hop and redirect, with only
method/template. Queue-only expiry has zero hop observations. Observer
exceptions cannot alter results. Timeout reporting still reaches the existing
rate-limited unavailable event even if a later retry succeeds; no new event,
report key, counter dimension, payload or numerical report bound is added.

### Out of scope

- Code or tests in this authoring phase; push, forge access, Docker and secrets.
- Raising deadlines, retrying writes, changing mutation BR-267/268/269 or
  terminal no-replay BR-248 v2, or reconciling uncertain writes.
- Retrying startup/recording, streamed bodies, arbitrary network failures,
  post-header JSON deadlines or introducing a versions route.
- New configuration, telemetry schemas, real-run acceptance or release.

## Business rules

- **BR-088 v2** — The central helper permits only trusted 429/5xx failures or
  an eligible pre-header transport deadline to cause retries, with at most
  three logical starts total and one deadline-caused restart, inside existing
  authorization and shared limits. Verified by: AC-01, AC-02, AC-04, AC-05.
- **BR-193 v2** — The 5,000 ms JSON/open/body deadlines retain their phase
  boundaries; only eligible pre-header GET expiry receives the private
  deadline classification, and invocation-associated JSON/open work destroys
  sockets and cancels queued admission on its invocation abort. Verified by:
  AC-01, AC-03, AC-06, AC-07.
- **BR-196 v2** — The adapter never retries; deadline classification is
  private and distinct from HTTP-status branding, preserving existing final
  client error mapping and fixed payload-free errors. Verified by: AC-08,
  AC-09, AC-10.
- **BR-482 v1** — A deadline restart starts only with at least 100 ms of the
  originating invocation remaining after authorization and with live signal
  and shared budgets; it cannot extend that invocation. Verified by: AC-04,
  AC-06, AC-07.

Unchanged regression contracts: BR-081 v1, BR-082 v1, BR-084 v1, BR-090 v1,
BR-195 v1, BR-216 v3, BR-217 v2 and the mutation no-replay rules. They receive
no version bump because their purpose and behavior are preserved.

## Acceptance criteria

All names below are implementation targets, not execution evidence. Use
Vitest fake monotonic time/timers and scripted injected lookup/connect/HTTP
responses, with no real network. Exercise the real transport and production
adapter through navigation in integration cases, not only a mocked retry
predicate. Isolated scripted sockets may replace Node I/O; no real kDrive or
loopback listener is required. Assert exact starts, output, close/release and
pending timers, not vacuous inequalities. Clear fixture timers in teardown.

Target files: `tests/read-deadline-retry.test.ts` (central helper and integrated
navigation), `tests/kdrive/adapter-deadline.test.ts` (phase/cleanup),
`tests/kdrive/adapter-errors.test.ts` (mapping), and
`tests/kdrive/adapter-origin.test.ts` (observation). Preserve existing
`tests/download-retry.test.ts` and mutation-port regression coverage.

- **AC-01 (BR-088 v2, BR-193 v2)** — Given each eligible route in the table,
  including children and received init through production adapter navigation,
  when headers stall at 4,999 ms, then no restart occurs; when the 5,000 ms
  timer fires and a second start answers promptly within the invocation,
  then exactly two logical starts occur and the ordinary successful output
  is returned, with the original socket destroyed and slot released before
  restart. Verify `TestBR088_v2_deadline_route_matrix` and
  `TestBR193_v2_header_deadline_boundary`.
- **AC-02 (BR-088 v2)** — Given the sequences timeout/success,
  timeout/timeout, timeout/503/success, 503/timeout/success,
  503/503/timeout and 503/503/success, when the helper runs with ample
  synthetic time where needed, then starts number 2, 2, 3, 3, 3 and 3
  respectively; no fourth start occurs, the timeout restart has no wait,
  and status waits follow the start-index 100/200 ms schedule. Verify
  `TestBR088_v2_mixed_causes_share_three_starts`; keep the existing status-only
  retry matrix as characterization coverage.
- **AC-03 (BR-193 v2)** — Given JSON headers followed by zero or partial body
  then a stall, a stalled 302 body, a download after final headers, a body
  reader before its first byte, and a reader after returning bytes, when their
  applicable deadline/idle timer fires, then no deadline retry or body replay
  occurs and existing cleanup/error behavior remains. Given a completed 302
  then storage headers stalling, when the open deadline fires, then one
  permitted restart begins again at the API route, revalidates the redirect
  and withholds the token from storage. Verify
  `TestBR193_v2_phase_and_stream_exclusions`.
- **AC-04 (BR-088 v2, BR-482 v1)** — Given 99 ms, exactly 100 ms and 101 ms
  remaining after `before` completes, when a deadline restart is considered,
  then it starts zero, one and one times respectively. Given authorization
  consumes an initially sufficient remainder to 99 ms or denies access, or
  the 512-call/five-list budget has been exhausted, then no protected retry
  starts; limits retain `LIMIT_EXCEEDED`, and denial retains its existing
  result. Verify `TestBR482_v1_remaining_budget_boundary` and
  `TestBR088_v2_retry_charges_shared_limits_and_authorizes`.
- **AC-05 (BR-088 v2)** — Given a completed preceding GET inside `describe`
  or a received port, when the later GET reaches an eligible header deadline,
  then replay is one central logical start, its preceding GETs are counted
  again, all content authorization hooks run again, and no nested transport
  retry occurs. A `retry=false` call has one start. Verify
  `TestBR088_v2_compound_reads_and_opt_out`.
- **AC-06 (BR-193 v2, BR-482 v1)** — Given the first GET times out at
  invocation time 5,000 ms and the retry stalls, when invocation time reaches
  10,000 ms, then `REQUEST_TIMEOUT` settles the invocation, cancels the queued
  or active retry, destroys its sockets, releases its slot and clears its
  transport timers; no third start or partial output appears. Repeat with
  cancellation and close immediately before restart and during it, preserving
  their existing codes. Verify `TestBR482_v1_invocation_abort_caps_retry` and
  `TestBR193_v2_abort_releases_active_and_queued_json`.
- **AC-07 (BR-193 v2, BR-482 v1)** — Given invocation A ends while an
  injected dependency ignores cancellation, when invocation B starts and A's
  delayed continuation resolves, then A starts no retry or protected request
  using B's context and cannot abort B; B retains its own original deadline.
  Verify `TestBR482_v1_context_is_owned_by_originating_invocation`.
- **AC-08 (BR-196 v2)** — Given exhausted header deadlines or insufficient
  remaining time, exhausted HTTP 503s, body-read failure and invocation
  timeout, when actual tool/resource responses are serialized, then they
  retain respectively the baseline deadline `ACCESS_DENIED`, HTTP
  `READ_UNAVAILABLE`, existing content-body code and `REQUEST_TIMEOUT`, with
  no partial batch/content or reusable continuation. A successful retry
  returns the normal complete result. Verify
  `TestBR196_v2_deadline_and_status_client_mapping`.
- **AC-09 (BR-196 v2)** — Given forged errors with throwing getters for
  message/name/code/status and a copied deadline-looking object, ordinary
  network/TLS errors, queue-only deadline expiry, invalid envelope/redirect
  and externally aborted signals, when presented to retry classification,
  then no deadline restart occurs, no getter runs and no canary enters
  output/diagnostics. Verify `TestBR196_v2_trusted_deadline_only`; retain
  `TestBR090_content_error_redaction`.
- **AC-10 (BR-196 v2)** — Given startup preflight, `record()`, and mutations
  with deadline/unknown outcomes, when they execute, then each retains its
  existing attempt and settlement behavior and gains zero deadline retries.
  Verify `TestBR196_v2_non_invocation_and_mutation_exclusions`, plus existing
  `TestBR267_*`, `TestBR268_*`, `TestBR269_*` and terminal-429 no-replay tests.
- **AC-11 (unchanged BR-216 v3, BR-217 v2)** — Given a timed-out GET followed
  by success, a retried download with redirects, a queue-only expiry and a
  throwing observer, when requests run, then method/template counts equal
  the exact entered hops (2 for a one-hop timeout then success, 4 for two
  API/storage sequences); queue-only expiry counts zero. Timeout
  reporting uses only the existing rate-limited fixed class even on eventual
  success, and observer exceptions change neither starts nor result. Verify
  `TestBR216_v3_deadline_retry_attempts` and
  `TestBR217_v2_recovered_timeout_keeps_rate_limited_event`.

Before implementation, characterize unchanged 429/5xx schedules, error mapping,
body exclusions, mutation no-replay and observer timing on the base SHA. Add
new behavior tests and record their actual failing results before code. The
orchestrator runs Docker/Make checks and CI, then repeats the scoped tests
with verbose output on the actual merged main SHA and records AC results and
that SHA in #77. IDs must be checked again against main before freeze and PR.
Unit/integration acceptance on main suffices: the transport timer, remaining
budget and races are local behavior, and a real API deadline cannot be induced
reliably or safely by this acceptance procedure. Real-run success without a
timeout would not test recovery. The supplied measurement supports the choice,
not a claim that retry recovery or the owner's workload is qualified. No new
real run is required for F-060.

## Decisions

- Retain 5,000 ms per request and 10,000 ms per invocation, following the owner
  decision. Reject raising either deadline: it changes latency/budget contracts
  and is not authorized by option (c).
- Choose at least 100 ms remaining rather than a full new 5,000 ms window;
  the latter normally disables recovery. Reject retry with any positive
  remainder: it starts work with effectively no opportunity to finish. The
  100 ms value is a conservative admission policy, not a measured latency
  guarantee; the 1,881 ms measurement maximum proves no minimum retry window.
- Choose pre-header expiry, including waiting for the storage hop's final
  headers, rather than JSON body-completion retry or stream restart. This is
  conservative even for buffered JSON and cannot repair every observed
  timeout because the owner evidence lacks phase information. Reject replay
  merely because no byte reached the MCP client: internal consumers may
  already have a body reader or partially consumed a representation.
- Retain the three-start status retry contract with one deadline restart
  inside it. Reject two starts total: it unnecessarily removes existing
  429/5xx recovery. Reject independent three-start and two-start loops: their
  multiplication amplifies load and obscures shared bounds.
- Keep retries in `bounded`, including its `before` hook, rather than the
  transport: central ownership preserves budgets and content authorization.
  Carry invocation context internally without widening public policy ports.
  Reject a process-global signal and retry without context: stale work must
  not inherit a later call's authority or lifetime.
- Version BR-088, BR-193 and BR-196 because their purposes remain; add BR-482
  only for the new remaining-budget admission rule. Do not version BR-090,
  BR-216 or BR-217: existing redaction, attempt counting and event behavior
  already cover the new attempts. BR-248 v2 and BR-267–BR-269 remain unchanged.
- No ADR is needed: the bounded local retry policy is reversible. BR records
  are pending acceptance; their prior accepted history remains intact.

## Open questions

## Stress-test

No independent spec review has run in this authoring phase. The choices above
resolve the drafting questions; a fresh reviewer must test ambiguity, scope,
AC verification, invocation-context ownership and error mapping before freeze.
Record each actual finding and its retained/rejected disposition here in the
review-fix phase; no review verdict or evidence identifier is fabricated.
