---
id: F-060
title: Retry an idempotent read once at the per-request deadline
ticket: "#77"
status: frozen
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
attempts at entry into each read `hop()`. The supplied round-1 spec review is
addressed under Stress-test; no approval, freeze, implementation or passing
test is claimed by this draft.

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
| `routes.item`, `routes.children` | Live metadata / children page | Own request deadline after `hop()` entry, headers or a 2xx final response buffered body |
| `routes.init` | Drive/role lookup, including received reads | Own request deadline after `hop()` entry, headers or a 2xx final response buffered body |
| `routes.search`, `routes.recents`, `routes.myShared`, `routes.sharedWithMe` | Collection page | Own request deadline after `hop()` entry, headers or a 2xx final response buffered body |
| `routes.trash` | Trashed metadata used by policy | Own request deadline after `hop()` entry, headers or a 2xx final response buffered body |
| `routes.download`, allowed storage redirect hop | Descriptor probe or exact ranged content open | Before final download headers / body handoff |

There is no versions GET in the current route table; uploading a version is a
mutation and is excluded. No arbitrary GET or future route is implicitly
eligible. Startup preflight and `transport.record()` retain single-attempt
behavior: neither has the navigation invocation context required here.
Read-only policy checks before a mutation may qualify before commit; a
mutation execution never qualifies and committed gate work remains detached
from navigation cancellation as before.

For JSON GETs, the request's own timer can qualify at any point after
`hop()` entry, while awaiting headers or buffering an empty or partial body
of a 2xx final response. A non-2xx response (401/403/404/5xx, refused or
mapped) whose body stalls never qualifies for this deadline retry: its status
is already known, and retrying would re-send the bearer token and skip
`onRefused`.
`json()` buffers the entire body before returning an envelope; no body reader
is handed to an internal consumer, so those body stalls are replay-safe. For downloads, the original API request and its permitted storage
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
when the transport's own 5,000 ms timer wins after entry into an eligible
JSON GET's `hop()` (headers or a 2xx final response buffered body), or before final download
headers within the download boundary above. Waiting in the limiter alone, external cancellation, invocation
timeout, DNS/address refusal, TLS/network errors, status failures, download body/idle
timeouts, size/encoding/envelope failure and invalid redirects cannot create
it. A timer expiring during DNS/connect before headers can qualify once the
request has entered `hop()`. Track an explicit entered-`hop()` flag separately
from the timer cause: `Call` starts its timer before `limiter.acquire`, whose
queue rejection uses the same timeout cause; that cause alone is insufficient.
Cancellation/deadline liveness is rechecked before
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
2,000 ms**, measured after existing `before` authorization and immediately
before the restart, a live invocation, a free logical-start allowance and
available shared dependency/page budgets. Recheck after asynchronous work;
2,000 ms is an admission minimum, not a promise of completion. Waiting in the
transport queue consumes this time. The new attempt retains the fixed
5,000 ms transport timer, but invocation cancellation cuts it short: effective
available time is `min(5,000 ms, invocation remaining time)`. No invocation
extension or timer reset occurs. A full additional 5,000 ms requirement would
usually prevent any retry after the first timeout in a 10,000 ms invocation.

An explicit internal per-invocation parameter carries the invocation-owned
read context (absolute deadline and abort signal) from navigation through
composition to production JSON/open work. `bounded()` captures `inv` at entry
and passes that captured context through each start; the adapter never reads
the mutable `current` to discover its context; it is not configuration and changes no MCP schema or frozen public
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
The final client code follows the last start's failure, not an earlier
retry cause: 503/503/timeout yields `ACCESS_DENIED`, whereas
timeout/503/503 yields `READ_UNAVAILABLE`. Exhausted trusted HTTP statuses
still map to `READ_UNAVAILABLE`. These existing-case mappings do not change.
A newly admitted deadline retry that is cut off by the invocation budget
yields `REQUEST_TIMEOUT`: this deliberately changes the same read's former
prompt deadline outcome (`ACCESS_DENIED` through the `contentFailure` fallback)
to invocation timeout, consistently with the owner's bounded-retry decision.
Invocation timeout wins as `REQUEST_TIMEOUT`; cancellation/close retain existing mapping,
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
  download post-final-header deadlines or introducing a versions route.
- New configuration, telemetry schemas, real-run acceptance or release.

## Business rules

- **BR-088 v2** — The central read helper retries only a trusted normalized pre-body HTTP 429 or 500–599 failure, or a privately classified eligible GET deadline under F-060 (JSON headers or a 2xx final response buffered body after hop() entry; downloads before final headers, excluding intermediary-body draining). Each logical helper call has at most three starts total across all causes and at most one deadline-caused restart. A deadline restart is immediate; HTTP-status retries retain 100 ms after start 1 and 200 ms after start 2. Every start obeys the existing authorization hooks, retry opt-out, dependency/page caps and invocation limits; deadline restart admission additionally obeys BR-482 v1. The adapter has no retry loop. Eligibility is limited to the route/phase table in F-060; body readers, mutations, preflight and recording never gain deadline retries. A non-2xx response (401/403/404/5xx, refused or mapped) whose body stalls never receives this deadline classification: its status is already known, so this rule never re-sends the token or bypasses onRefused. Verified by: AC-01, AC-02, AC-04, AC-05.
- **BR-193 v2** — Each JSON request completes, body included, within 5,000 ms; each download open reaches final response headers, both permitted hops included, within 5,000 ms; each body read settles within 5,000 ms. Only expiry of the request's own transport timer after an eligible JSON GET enters hop() (headers or a 2xx final response buffered body), or while awaiting headers of an eligible entered download GET before final headers, receives the private deadline classification of F-060. An explicit entered-hop flag distinguishes eligible expiry from queue-only expiry with the same timeout cause; draining an intermediary response and post-final-download-header/body-reader timeouts never receive it. A completed intermediary 302 does not close eligibility while awaiting storage headers. An explicit internal per-invocation parameter carries the context captured at bounded() entry to JSON/open work; the adapter never reads mutable current for context. Invocation-associated JSON/open requests cancel queued admission and destroy owned sockets immediately on the originating invocation signal; calls without that context retain their existing deadlines. Every timeout still rejects with the fixed failure of BR-196 v2 and cleans up owned timers, sockets and limiter slots, except a successfully handed-off body reader retains its existing ownership until close/EOF/failure/idle expiry. A non-2xx response (401/403/404/5xx, refused or mapped) whose body stalls never receives this deadline classification: its status is already known, so this rule never re-sends the token or bypasses onRefused. Verified by: AC-01, AC-03, AC-06, AC-07.
- **BR-196 v2** — The adapter never retries. It preserves all HTTP-status, missing/envelope and fixed-error mapping provisions of BR-196's accepted v1 rule, except an eligible GET transport deadline (JSON headers or a 2xx final response buffered body after hop() entry; downloads before final headers, excluding intermediary-body draining) also carries private out-of-band retry classification under F-060. That classification is not HTTP-status branding, is never inferred from thrown properties, and leaves the adapter message exactly READ_UNAVAILABLE. On no retry or exhaustion, navigation maps that deadline failure to the existing ACCESS_DENIED; exhausted trusted HTTP-status failures remain READ_UNAVAILABLE. The final client code follows the last start's failure: 503/503/timeout yields ACCESS_DENIED and timeout/503/503 yields READ_UNAVAILABLE. Invocation timeout wins as REQUEST_TIMEOUT, including an admitted deadline retry cut off by the invocation budget; this deliberately replaces that read's former prompt deadline ACCESS_DENIED via contentFailure fallback, consistently with the owner's bounded-retry decision. Existing-case body errors, cancellation/close, shared-limit and preflight mapping remain unchanged. No rejection or diagnostic contains provider content, headers, URLs, identifiers, cursors, tokens or dependency-error payloads. Preflight, recording and mutation execution gain no deadline retries. A non-2xx response (401/403/404/5xx, refused or mapped) whose body stalls never receives this deadline classification: its status is already known, so this rule never re-sends the token or bypasses onRefused. Verified by: AC-08, AC-09, AC-10.
- **BR-482 v1** — A central deadline-caused read restart starts only when its originating invocation is live, authorization has completed successfully, at least 2,000 ms remain until its absolute monotonic deadline immediately before the start, and its logical-start and existing shared dependency/page budgets permit the start. The restart charges those existing budgets, retains the fixed 5,000 ms transport deadline and ends no later than invocation cancellation; it never extends or resets the 10,000 ms invocation budget. Its read context belongs to the originating invocation and cannot be borrowed from another invocation. A call without that context cannot start a deadline retry. Verified by: AC-04, AC-06, AC-07.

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
  when an eligible request stalls at 4,999 ms, then no restart occurs; for
  JSON repeat before headers and after 2xx final headers with zero or partial
  buffered body, and for downloads before final headers. When the 5,000 ms timer fires
  and a second start answers promptly within the invocation,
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
- **AC-03 (BR-193 v2)** — Given 2xx final JSON headers followed by zero or partial body
  then a stall after `hop()` entry, when the request's own 5,000 ms timer
  fires with admission conditions satisfied, then one central deadline retry
  occurs; a prompt successful second start returns the complete JSON result.
  Given a 403 final JSON response with a zero or partial stalled body, when
  the same timer fires, then no deadline retry occurs and the bearer token is
  not re-sent; the known status cannot be bypassed by retrying before
  `onRefused`. Repeat the no-deadline-retry assertion for 401, 404 and 5xx
  responses, whether refused or mapped, retaining existing cleanup/error
  behavior. Given a stalled 302 body, a
  download after final headers, a body reader before its first byte, and a
  reader after returning bytes, when their applicable deadline/idle timer
  fires, then no deadline retry or body replay occurs and existing
  cleanup/error behavior remains. Given a completed 302
  then storage headers stalling, when the open deadline fires, then one
  permitted restart begins again at the API route, revalidates the redirect
  and withholds the token from storage. Verify
  `TestBR193_v2_phase_and_stream_exclusions`.
- **AC-04 (BR-088 v2, BR-482 v1)** — Given 1,999 ms, exactly 2,000 ms and 2,001 ms
  remaining after `before` completes, when a deadline restart is considered,
  then it starts zero, one and one times respectively. Given authorization
  consumes an initially sufficient remainder to 1,999 ms or denies access, or
  the 512-call/five-list budget has been exhausted, then no protected retry
  starts; limits retain `LIMIT_EXCEEDED`, and denial retains its existing
  result. Verify `TestBR482_v1_remaining_budget_boundary` and
  `TestBR088_v2_retry_charges_shared_limits_and_authorizes`.
- **AC-05 (BR-088 v2)** — Given a completed preceding GET inside `describe`
  or a received port, when the later GET reaches an eligible request deadline,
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
- **AC-08 (BR-196 v2)** — Given the cases below, when actual tool/resource
  responses are serialized, then the code follows the last start's failure
  unless invocation timeout wins, with no partial batch/content or reusable
  continuation. Verify `TestBR196_v2_deadline_and_status_client_mapping`.

  | Case | Expected client result |
  | --- | --- |
  | Eligible request deadline, no retry allowance or less than 2,000 ms remaining | `ACCESS_DENIED` (baseline deadline mapping) |
  | Deadline/deadline, retry allowance exhausted before invocation expiry using scripted deadline failures only | `ACCESS_DENIED`; real fixed timers reach the invocation deadline and yield `REQUEST_TIMEOUT` (the admitted-then-cut-off case below) |
  | 503/503/timeout | `ACCESS_DENIED` (last start's deadline) |
  | timeout/503/503 | `READ_UNAVAILABLE` (last start's trusted status) |
  | Exhausted HTTP 503s | `READ_UNAVAILABLE` |
  | Download body-read failure | Existing content-body code |
  | Invocation timeout without a deadline retry | `REQUEST_TIMEOUT` (existing mapping) |
  | Deadline retry admitted with at least 2,000 ms, then cut off by invocation budget | `REQUEST_TIMEOUT` (deliberate consequence: formerly the first deadline returned `ACCESS_DENIED`) |
  | Successful retry | Normal complete result |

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
download body exclusions, mutation no-replay and observer timing on the base
SHA. Add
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
- Choose at least 2,000 ms remaining, above the supplied measurement's
  1,881 ms maximum (approximately 600 requests across five runs; #77 comment
  7442230244). This permits a measured-scale recovery opportunity without
  promising completion on the owner's workload. Reject the proposed 100 ms
  minimum: it is permissive relative to the measured latency and admits
  retries with little opportunity to finish. Reject any positive remainder
  for the same reason. Reject a full new 5,000 ms window: it normally disables
  recovery within the unchanged invocation budget.
- Choose JSON GET eligibility whenever its own timer fires after `hop()`
  entry, including 2xx final response buffered-body stalls: `json()` buffers the entire body
  before returning, so there is no internal body-reader handoff to prevent
  replay. Exclude stalled non-2xx bodies (401/403/404/5xx, refused or mapped):
  the known status must not trigger token re-sending or skip `onRefused`.
  Reject the former pre-header-only JSON restriction: it could miss
  the observed large children-page stall without a replay-safety benefit.
  Downloads retain the pre-final-header boundary and exclude draining a 302
  body; replaying a handed-off or partially consumed stream remains excluded.
- Preserve today's client codes for existing failure cases and follow the
  last start's failure for mixed causes. Deliberately return `REQUEST_TIMEOUT`
  if an admitted deadline retry reaches the invocation budget, where the read
  previously returned prompt `ACCESS_DENIED` via `contentFailure` fallback.
  This is the owner-decision-consistent cost of spending the remaining budget
  on recovery; reject preserving the first deadline's code after invocation
  timeout, because invocation timeout retains precedence. The 2,000 ms
  admission threshold limits low-opportunity retries but cannot guarantee
  success or prevent this explicit consequence.
- Retain the three-start status retry contract with one deadline restart
  inside it. Reject two starts total: it unnecessarily removes existing
  429/5xx recovery. Reject independent three-start and two-start loops: their
  multiplication amplifies load and obscures shared bounds.
- Keep retries in `bounded`, including its `before` hook, rather than the
  transport: central ownership preserves budgets and content authorization.
  Carry the context captured as `inv` at `bounded()` entry via an explicit
  internal per-invocation parameter without widening public policy ports.
  Track `hop()` entry explicitly so a queue-only timeout never qualifies.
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

- **77-spec-review-2-reviewer #1 — retained.** JSON GET eligibility now
  includes its own timer firing after `hop()` entry during headers or buffered
  body; downloads retain their pre-final-header boundary. Updated BR-193 v2,
  BR-088 v2, AC-01 and AC-03; JSON buffering makes replay safe.
- **77-spec-review-2-reviewer #2 — retained with the orchestrator's selected
  threshold.** Require at least 2,000 ms, above the measured 1,881 ms maximum;
  update BR-482 v1 and AC-04 boundaries. Reject 100 ms in Decisions. Scope,
  Decisions, BR-196 v2 and AC-08 explicitly state `REQUEST_TIMEOUT` when an
  admitted retry reaches the invocation budget, versus the former prompt
  `ACCESS_DENIED` deadline result; existing-case codes remain unchanged.
- **77-spec-review-2-reviewer #3 — retained.** Specify last-start failure
  mapping; AC-08 covers 503/503/timeout as `ACCESS_DENIED` and
  timeout/503/503 as `READ_UNAVAILABLE`.
- **77-spec-review-2-reviewer #4 — retained.** Require an explicit entered-hop
  flag independent of the timer cause and an explicit internal per-invocation
  parameter based on the `inv` captured at `bounded()` entry; never obtain
  adapter context by reading mutable `current`.
- **77-spec-review-2-reviewer #5 — retained.** Update the BR index allocation
  and add pending F-060 rows for BR-088 v2, BR-193 v2, BR-196 v2 and BR-482 v1
  in this spec PR. Drafts are amended in place without additional version bumps.

- **77-spec-review-3-reviewer #1 — retained.** AC-08 and the BR-088 v2
  timeout/timeout example now limit pre-invocation-expiry exhaustion to
  scripted deadline failures. With real fixed timers the second deadline
  cannot precede invocation expiry, so the admitted-then-cut-off case yields
  `REQUEST_TIMEOUT`.
- **77-spec-review-3-reviewer #2 — retained with the owner's status decision.**
  Only a 2xx final response buffered-body stall qualifies for a deadline
  retry; non-2xx bodies (401/403/404/5xx, refused or mapped) never qualify.
  Scope, Decisions, AC-01, AC-03 and the identical BR-088 v2, BR-193 v2 and
  BR-196 v2 mirrors state this boundary; AC-03 explicitly covers a stalled
  403 body to prevent token re-sending and bypass of `onRefused`.
