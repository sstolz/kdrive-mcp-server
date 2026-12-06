---
id: F-061
title: Acceptance and sanitizer tooling hardening
ticket: "#78"
status: done
version: 1
---

## Context

This version was accepted on main `cda1b0e` on 2026-12-07
([#78 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/78#issuecomment-7466642504)).

The owner and CI depend on acceptance tooling for bounded, sanitized evidence.
This hardening is security-sensitive: escaped names can bypass
the recording leak check, setup exceptions can contain secrets, and malformed
CI provenance reaches filesystem preparation. Product behaviour is unchanged.
The following observations come from the current worktree, without execution:

1. `scripts/kdrive-acceptance.ts`, `observe`, `timedLookup`, `timedConnect`:
   `last` captures an attempt and `resolved.push`/`shift` pairs lookup completion
   with the next connection. `src/kdrive/transport.ts:hop` can abandon a lookup
   at its deadline or reject its addresses before connecting. Its stale entry
   can therefore label another route's socket duration (BR-215 v2; observer
   semantics remain BR-216 v3).
2. `scripts/kdrive-sanitize.ts:leakCheck` checks names in serialized JSON and
   decoded bodies, but not `walkRecording` leaves. JSON escaping hides a literal
   quote or backslash in a name (BR-213 v3).
3. `scripts/kdrive-record.ts` still cites BR-211 v2 in timing/page comments and
   says 16 pages, although `MAX_FOLDER_PAGES` and its failure text already say
   32 (BR-211 v3). F-014 AC-11/AC-21 cite `TestBR201_*`/`TestBR211_*`, missing
   the renamed `TestBR201v3_*`/`TestBR211v3_*` cases in `adapter-pages.test.ts`
   and `recordings.test.ts`. The BR-217 timeout loop in
   `tests/kdrive/adapter-refusal.test.ts` already has a 15,000 ms real-time
   limit and a 20,000 ms test timeout; a fake-time cap and a settled assertion
   before `await pending` are still absent.
   `tests/kdrive/recordings.test.ts:TestBR203v3_a_recorded_received_descendant_anchors_on_its_share_root`
   loads the committed `tests/fixtures/kdrive/recorded-20261109095250.json`.
   That test asserts completeness, recipient path, anchor and relative parents,
   supporting a current replay reference in F-014 AC-13. It does not establish
   the share root's placement directly under the owner's root. Preserve run
   `20261109073932` for that placement claim in F-014's Normalized shapes
   explanation and BR-203's rationale, adding a note distinguishing the current
   replay from historical placement evidence. Keep F-014's Version 4
   introduction, “v4 changes” source and “v5 changes” replacement narrative:
   those describe the original measurement and its replacement.
4. `scripts/kdrive-write-acceptance.ts:session` dynamically imports modules,
   starts `main`, and connects the client; the outer `main` catch records only
   a failed “write acceptance run” step (BR-276 v1). Token/manifest reads occur
   before that catch and also need a fixed setup classification.
5. `scripts/kdrive-upload-acceptance.ts:uploadAcceptanceState` exposes
   module-global counters/maps/steps, with a module-load start time and no reset
   seam (BR-287 v2).
6. `tests/upload-acceptance-script.test.ts:writable` never renames; its only
   rehearsal asserts `stored name equals sent: yes` and `off-set children: 0`.
   F-018 v2's Acceptance sequence and D-18-11 require observing divergence,
   including the compatibility ligature and folder collision (BR-287 v2).
7. `scripts/real-acceptance-entry.sh:prepare_evidence` and the later qualification
   path validate joined metadata; `::`, hex-letter run IDs/attempts and short
   SHAs pass. `admit` can create `artifacts/real-acceptance-summary---` before
   `admission.ts` refuses. `scripts/share-diagnostic-entry.sh` already validates
   each variable separately. BR-460 governs admission, BR-469 v2 evidence
   provenance, and BR-470 v2 whole-launcher synthetic rehearsal.

## Scope

- Correlate acceptance timing by attempt across observer, lookup and socket,
  without altering the production dependency contract or leaking identifiers.
- Extend name detection to walked strings and UTF-8 decoded body leaves while
  retaining existing scans.
- Correct the scoped comments, test references and current evidence citations;
  bound the refusal test's fake clock and assert settlement before awaiting.
- Emit closed setup-failure codes from the write acceptance runner.
- Add an isolated upload rehearsal reset seam and a second synthetic rename run.
- Validate run metadata in `admit`, `qualification` and finalize's b-state
  branch before `prepare_evidence` constructs a run-derived path; preserve
  unconditional finalizer teardown and fixed private-file removal.

### Out of scope

Product transport, retry/deadline policy, upload reconciliation, release
automation, sanitizer exemptions/thresholds, provider writes, real-kDrive
acceptance, fixture regeneration, and changes to historical evidence.
No BR-211 page-limit change, BR-217 operator-event change, BR-203 ancestry
change, BR-469 publisher-policy change, or new production injection seam.
The `publish` launcher mode and publisher job are excluded from BR-460 v2:
that branch constructs no evidence path. Finalize's container kill/rm and fixed
private-file removal retain their existing policy regardless of run metadata.

## Business rules

Version deltas below retain all provisions of the preceding versions.
Unchanged rules are cited for corrections and regression coverage only.

- **BR-215 v3** (from v2) — Acceptance request-duration maxima attribute each
  socket's close-time minus its own attempt's monotonic start exclusively to
  that attempt's route template, independently of other attempts' lookup
  completion, refusal, cancellation or connection order. Verified by: AC-01.
- **BR-213 v4** (from v3) — The existing eligible-real-name refusal also searches
  the walked leaf strings before JSON escaping, including an additional UTF-8
  decoding of each base64 body, alongside existing serialized-output and latin1
  decoded-body scans. Verified by: AC-02.
- **BR-276 v2** (from v1) — Write-acceptance setup failures produce a failed run
  with exactly one fixed reason from `setup-input`, `setup-import`,
  `setup-start`, `setup-connect`, `setup-other`, without exception-derived text.
  Codes are selected only at the following stage boundaries (session stages
  apply to both phase 1 and phase 2):

  - `setup-input`: token-file read, manifest-file read or `parseManifest` failure
    after the existing folder-ID refusal has passed.
  - `setup-import`: rejection of any dynamic import in `session` (`main`,
    production dependencies or the SDK).
  - `setup-start`: the imported server `main(deps)` throws/rejects or returns
    no handle.
  - `setup-connect`: SDK `Client` construction, `LineTransport` construction
    or `client.connect` throws/rejects.
  - `setup-other`: pre-session run preparation (`randomBytes`, run-name helper
    initialization, `mkdtempSync`, base environment and fixture map creation),
    or session protocol preparation (`PassThrough`/`EventEmitter` creation and
    server dependency-object construction), throws outside the stages above.

  Setup ends when that session's `client.connect` succeeds. A phase-2 setup
  failure appends one failed run step with its code and retains all phase-1
  steps and counts. Session close failures and other non-setup outer failures
  keep the v1 failed run step with no `observed` code; per-step failures retain
  their v1 handling. The existing `KDRIVE_WRITE_FOLDER` refusal is unchanged.
  Verified by: AC-04.
- **BR-287 v3** (from v2) — An explicit in-process reset before an upload
  rehearsal restores all run accounting, steps, stop state and monotonic origin
  to fresh-run values independently of preceding rehearsals. Stored-name
  equality and off-set children remain observations under F-018 D-18-11,
  with unchanged caps and asserted-step semantics. Verified by: AC-05, AC-06.
- **BR-460 v2** (from v1) — The real-acceptance shell launcher admits run
  metadata only when run ID and attempt each match `^[0-9]+$` and SHA matches
  `^[0-9a-f]{40}$`. In `admit` and `qualification`, validation precedes
  `prepare_evidence`, every Docker call, directory creation and credential-file
  materialization. In finalize's b-state branch, validation precedes
  `prepare_evidence` and its evidence-dependent Docker call; invalid metadata
  sets failure status and skips that branch's evidence work without exiting
  before fixed private-file removal. Finalize's container kill/rm and fixed
  private-file removal remain unconditional with respect to metadata, including
  when b-state is absent. `publish` is excluded. Verified by: AC-07.
- **BR-483 v1** (new) — The BR-217 timeout rehearsal stops advancing fake time
  at 200,000 ms of `fakeElapsed`, counting only 5,000 ms advancements made
  while a fake timer is pending (`vi.getTimerCount() > 0`), and asserts
  settlement before awaiting its run result. Idle rounds only yield real ticks
  under the existing 15,000 ms real-time bound. The deliberately nonsettling
  case uses a self-rearming fake timer to reach the fake-time cap quickly.
  Verified by: AC-03.
- **BR-211 v3** (unchanged) — The recorder captures through the terminal page
  with a maximum of 32 children pages per folder. Verified by: AC-08.
- **BR-201 v3** (unchanged) — The recorded 1,001-child traversal completes in
  21 pages at 50 entries per page. Verified by: AC-08.
- **BR-203 v3** (unchanged) — The committed received-descendant replay anchors
  on its share root. Verified by: AC-08.

## Acceptance criteria

All named new tests below are planned, not execution evidence. They run through
the normal `tests/**/*.test.ts` discovery in `make check`, with synthetic
credentials, clocks, files and transports only; no real service or Docker daemon
is contacted by the rehearsals. Shell tests invoke the actual launcher with a
fake Docker executable.

- **AC-01 (BR-215 v3, BR-216 v3 unchanged)** — Given distinct templates and
  controlled monotonic times through an exported script-local
  `createAcceptanceTiming({ now })` factory returning the actual `observe`,
  `timedLookup` and `timedConnect` wrappers and timing state, with fresh per-run
  `total`/`counts` and the request-budget guard (`total > MAX_REQUESTS`) owned by
  the factory, When the production adapter uses those wrappers, Then the matrix
  covers a lookup completing after
  deadline, an address-refused resolution, a rejected lookup, a lookup refused
  by the script's request budget, and valid attempts connecting and closing in
  differing orders (including overlapping same-host lookups). Each connected
  attempt contributes only its own duration to its own template's maximum;
  abandoned, rejected, address-refused and budget-refused attempts contribute
  no socket duration or stale attribution. Late completion cannot contaminate
  another attempt, and request-attempt counts remain unchanged. The ordinary
  runner uses one factory instance per run with `now: () => performance.now()`
  and that same guard, shared across all three composition sites (`session`,
  `paths` and `simulated`) in `scripts/kdrive-acceptance.ts`. Assert that all
  three sites share that instance's timing state, request counts and budget;
  the budget-refused row exercises the factory's actual guard,
  not a test copy. No production dependency contract changes. Verified by:
  `tests/kdrive/acceptance-timing.test.ts`,
  `TestBR215_v3_timing_is_correlated_per_attempt`.
- **AC-02 (BR-213 v4)** — Given eligible synthetic real names containing a quote,
  a backslash, each control character U+0000–U+001F, or a lone surrogate
  (for example `\uD800`), each padded to at least four UTF-8 bytes, When leak
  checking nested JSON leaves runs, Then each fails with the fixed `real name`
  category without the planted value in the error. For guarded writing, plant
  each name in a kept search exchange `query` array value (a `with` pair's
  value, which is not alias-mapped, rather than the alias-mapped `query` pair
  or any JSON `name` field). Collect each planted name from an input JSON
  `name` field so it belongs to the real-name set; `writeSanitized` must refuse
  before its write callback is called. Given a non-ASCII name such as `caf\u00e9` in a base64
  UTF-8 body, Then the added UTF-8 decoded leaf also causes refusal before
  writing. Names below four bytes, kept path components and clean aliases keep
  existing eligibility/exemption behaviour; ordinary names, serialized-output
  matches and latin1 decoded-body matches still fail. Verified by:
  `tests/kdrive/sanitize.test.ts`,
  `TestBR213_v4_escaped_names_are_refused_before_write` and
  `TestBR213_v4_existing_name_boundaries_and_scans_are_preserved`.
- **AC-03 (BR-483 v1, BR-217 v2 unchanged)** — Given the stdio and HTTP
  preflight-timeout rows, When fake time is advanced, Then the loop continues
  only while unsettled, real elapsed time is below 15,000 ms and
  `fakeElapsed < 200_000`, advances by 5,000 ms and increments `fakeElapsed`
  only when a fake timer is pending (`vi.getTimerCount() > 0`), and asserts
  `state.settled` before `await pending`. Idle rounds only yield real ticks
  under the existing 15,000 ms real-time bound. A deliberately nonsettling
  synthetic run uses a self-rearming fake timer to reach the 200,000 ms cap
  quickly and fails that assertion rather than awaiting forever. Timer
  restoration uses `finally`. Both BR-217 timeout rows and the deliberately
  nonsettling case call the same test-local `advanceUntilSettled` loop helper.
  The pre-await `state.settled` assertion applies only to the timeout rows;
  the 401 rows retain their direct await and configuration-error checks.
  Verified by:
  `tests/kdrive/adapter-refusal.test.ts`,
  `TestBR483_v1_timeout_harness_has_finite_fake_time_and_requires_settlement`
  and the existing BR-217 preflight rows (same configuration-error output).
- **AC-04 (BR-276 v2)** — Given synthetic failures at every stage enumerated
  in BR-276 v2, When the exported script-local `main(deps)` runs with injected
  environment, input readers, dynamic module loaders, run/protocol preparation
  factories, clock and output/exit sinks, creating fresh run state (`steps`,
  `counts`, `total`, `writes` and a start origin taken from the injected clock)
  on each invocation, Then one failed `write acceptance run` step has
  the stage's fixed code as `observed`, and the runner returns failure.
  The same default dependencies keep the existing entry-point guard, dist/SDK
  imports, paths, request limits, sanitized report and exit behaviour unchanged
  except for the specified setup classification. Include these explicit rows:

  - phase-1 start throw, rejected start and absent handle: `setup-start`;
  - phase-1 client construction, transport construction and connect failure:
    `setup-connect`;
  - phase-2 start throw/rejection/absent handle after recorded phase-1 steps:
    `setup-start`, keeping those steps and counts;
  - phase-2 connect failure after recorded phase-1 steps: `setup-connect`,
    keeping those steps and counts;
  - each input/import/other-setup operation: its code as defined in BR-276 v2;
  - session close failures in either phase and a non-setup outer throw: the v1
    failed run step without `observed`, preserving already recorded steps;
  - invalid `KDRIVE_WRITE_FOLDER`: the existing fixed refusal text, failure
    exit status and early return, without a setup code or setup work;
  - successful setup: no setup-failure code.

  Assert that two consecutive `main(deps)` invocations share no steps, counts,
  totals or writes, and that each elapsed time uses its own injected-clock
  start origin. Counts equal observed attempts, including zero when none
  occurred. Canary exception messages/stacks/causes reach neither output stream
  nor report;
  no error-message matching selects a code. Verified by:
  `tests/write-acceptance-script.test.ts`,
  `TestBR276_v2_setup_failures_have_closed_secret_free_reasons`.
- **AC-05 (BR-287 v3)** — Given a completed or stopped upload rehearsal with
  populated accounting, When the explicit test-only `reset({ now })` runs before
  another rehearsal, Then steps/maps are empty, total/writes/uploaded are zero, stopped
  is false, and elapsed time starts at the reset; the second run's twelve steps
  and counters contain only that run. Extend the script-local
  `uploadAcceptanceState()` snapshot with read-only `writes` and `stopped`
  fields for direct assertions before and after reset; these fields are not
  added to the sanitized report. The reset stores the injected monotonic `now`
  function and takes the new origin from it; upload run timing and
  `uploadAcceptanceState()` use that same clock. Omitted `now` defaults to
  `() => performance.now()`. Advance the controlled clock to check the reset
  origin without faking global `performance`. Verified by:
  `tests/upload-acceptance-script.test.ts`,
  `TestBR287_v3_reset_isolates_sequential_rehearsals`.
- **AC-06 (BR-287 v3)** — Given the existing
  no-rename double and a reset-isolated variant that stores U+FB01 under changed
  code points and renames a file colliding with a folder to another run-prefix
  child in the same parent, When the actual upload acceptance sequence runs,
  Then the baseline still reports equality `yes`/off-set `0`, the variant
  reports `9c result uncertain; stored name equals sent: no` and an exact
  positive off-set count matching its fixture, every asserted step passes, and
  both remain within 100 attempts, 300,000 ms and 1,048,576 uploaded bytes.
  Both summaries pass canary leak checks, including original and stored names.
  These observations exercise D-18-11's release-blocking evidence without
  making divergence an asserted-step failure or changing release machinery.
  Verified by: `tests/upload-acceptance-script.test.ts`,
  `TestBR287_v3_renamed_ligature_and_collision_are_observed_safely` and the
  existing baseline rehearsal.
- **AC-07 (BR-460 v2, BR-469 v2/BR-470 v2 unchanged)** — Given `admit`,
  `qualification` and finalize with b-state present, test unset/empty fields,
  `::`, letters in either numeric field, whitespace, separators, uppercase or
  nonhex SHA, and SHA lengths 39/41. Every negative metadata-matrix row mutates
  exactly one field of an otherwise passing baseline. When the actual shell
  entry runs, Then validation precedes `prepare_evidence`, and it
  refuses with its fixed message and creates no evidence directory, run-derived
  path (including summary `---`) or credential file. `admit` and `qualification`
  make no Docker call and create no private directory. Finalize still calls
  container kill/rm and removes its fixed private files, records failure, and
  skips only the b-state evidence work and its Docker call; cleanup assertions
  cover invalid metadata both with and without b-state. With no b-state,
  metadata is unused and finalize retains its existing cleanup/status behaviour.
  Given valid digits-only IDs and a 40-character lowercase hex SHA, Then the
  three flows use the exact expected evidence path where applicable and retain
  existing cleanup behaviour. `publish` has no BR-460 v2 refusal; its existing
  job and BR-469 provenance remain outside this change. The existing BR-462
  private-path refusal test supplies valid run metadata for all three refusal
  rows and adds a positive control with a valid private path that reaches the
  fake Docker, so metadata refusal cannot mask private-path coverage. The
  positive control runs from a temporary checkout copy (as the rehearsal test
  does), so the evidence directory created by `prepare_evidence` never lands in
  the working tree, and it asserts that the fake Docker was reached through a
  marker that the fake writes. Verified by:
  `tests/real-acceptance/rehearsal.test.ts`,
  `TestBR460_v2_launcher_metadata_matrix_precedes_side_effects`, and
  `tests/real-acceptance/entry.test.ts`,
  `BR-462 private path refusals precede credential reads and runtime dispatch`.
- **AC-08 (BR-211 v3, BR-201 v3, BR-203 v3 unchanged)** — Given the scoped
  sources and records, When a synthetic content check reads them, Then every
  versioned `BR-211 v<N>` reference in `scripts/kdrive-record.ts` says v3 and
  no recorder comment says `16 pages` or `at most 16 per folder` (the cap
  comment says 32). Unversioned BR-211 references may remain. F-014 AC-11 and
  AC-21 name the existing v3 pagination tests alongside still-applicable older
  tests. AC-13 cites `20261109095250` for the committed descendant replay,
  supported by `TestBR203v3_a_recorded_received_descendant_anchors_on_its_share_root`
  in `tests/kdrive/recordings.test.ts` (complete status, path, anchor and relative
  parents). F-014's Normalized shapes placement claim and BR-203 rationale keep
  `20261109073932` and add a note: the current replay uses `20261109095250`,
  which does not establish the directly-under-owner-root placement. The three
  historical references identified in Context remain unchanged. Record these
  corrections with a dated F-061 editorial note in F-014 and a History line in
  BR-203, without changing F-014's `done` v7 or BR-203's `active` v3: no rule
  changes. These are editorial corrections only; rule meanings and acceptance
  statuses remain unchanged.
  Verified by: `tests/kdrive/acceptance-records.test.ts`,
  `TestBR211_v3_TestBR201_v3_TestBR203_v3_current_references_match_sources`,
  plus the existing `TestBR201v3_*`, `TestBR211v3_*` cases and the received
  descendant replay test above.

## Decisions

- Choose script-local per-attempt correlation (for example async context),
  tested through the adapter/wrapper chain; reject FIFO pairing and host-only
  matching because abandoned or concurrent same-host lookups break them.
  Keep socket-close timing and existing report keys; add no production seam.
- Keep both existing name scans and add walked strings plus a UTF-8 decoded
  body leaf; this small additional decode covers non-ASCII UTF-8 names that
  latin1 misses. Reject replacing existing scans or changing eligibility.
- Choose stage-owned fixed setup codes in the existing sanitized failed-step
  structure; reject exception text, stacks and exception-message classification.
  Use exported script-local `main(deps)` with defaults and the unchanged
  entry-point guard, so tests exercise the real runner without dist imports or
  service calls. Keep non-setup outer and close failures uncoded as in v1:
  classifying them would expand setup into execution/teardown. Keep the existing
  folder-ID refusal unchanged because it is an explicit input policy response,
  not an exception-driven setup failure.
- Choose an explicit in-process reset used before each sequential rehearsal;
  reject module-cache tricks and a broad runner rewrite. Version BR-287 for
  isolation, preserving its observation contract and caps.
- Keep the existing real-time bound and add only the fake-time cap, settlement
  assertion and reliable timer restoration. BR-483 is new because BR-217 governs
  operator events, not test-harness termination.
- Version BR-460 for earlier, field-specific admission; reject relying solely
  on downstream admission after filesystem effects. Reuse the diagnostic
  launcher's grammar for the three evidence-building flows. Reject an early
  finalize exit on bad metadata because it would bypass fixed-file cleanup;
  preserve unconditional kill/rm. Exclude `publish`, which builds no evidence
  path, preserving its job and provenance policy.
- Correct current evidence and comments without versioning unchanged product
  rules or rewriting historical measurements. Use editorial notes/History
  without version bumps for F-014 and BR-203; retain historical placement
  evidence where the current replay does not substantiate the same claim.

## Open questions

## Stress-test

### Spec review 1 (78-spec-review-1-reviewer)

- **Finding 1 — retained (major).** Restrict BR-460 v2 and AC-07 to `admit`,
  `qualification` and finalize's b-state evidence branch; keep container
  kill/rm and fixed-file removal unconditional. Exclude `publish` because it
  builds no evidence path and its job is outside scope.
- **Finding 2 — retained (major).** Define every setup code by operation and
  session boundary; retain phase-1 evidence on phase-2 setup failure. Name the
  default-preserving `main(deps)` seam and keep uncoded v1 execution/close
  failures and the folder-ID refusal, avoiding an execution-policy expansion.
- **Finding 3 — retained (minor).** Name the script-local timing factory and
  clock; include rejected and budget-refused lookups because neither may leave
  attribution for another socket.
- **Finding 4 — retained (minor).** Cover all escaped controls and a lone
  surrogate, name a kept search `query` array value for guarded writing, and add
  a UTF-8 decoded body leaf because latin1 cannot detect non-ASCII UTF-8 names.
- **Finding 5 — retained (minor).** Expose read-only `writes`/`stopped` through
  the script-local snapshot, enabling direct reset assertions without changing
  report fields.
- **Finding 6 — retained (minor).** Require one shared loop helper for both
  timeout rows and the nonsettling case; restrict pre-await settlement checks
  to timeout rows because 401 rows do not advance fake time.
- **Finding 7 — retained (minor).** Specify editorial recording without version
  bumps and exact recorder-comment checks. Update only the supported AC-13
  replay citation; retain historical placement evidence with a clarifying note
  because the cited replay test does not prove that placement.
- **Finding 8 — retained (minor).** Remove drafting/phase/process notes from
  the contract (their home is the ticket) and fold the retained observation
  contract into BR-287 v3, avoiding a pseudo-rule and stale freeze-time prose.

### Spec review 2 (78-spec-review-2-reviewer)

- **Finding 1 — retained (major).** Require fresh write-run state and an
  injected-clock start origin on every `main(deps)` call, with an AC-04
  assertion that two consecutive invocations share no state. Preserve the
  default entry-point behaviour while isolating matrix rows.
- **Finding 2 — retained (minor).** Make the timing factory own per-run
  counters and the `total > MAX_REQUESTS` guard. The runner and AC-01's
  budget-refused row use that actual guard, preventing accumulated counts
  and testing the real refusal path.
- **Finding 3 — retained (minor).** Name `reset({ now })` as AC-05's clock
  seam, consistent with BR-287 v3: reset captures the injected origin and
  upload timing/snapshots use the same clock, defaulting to `performance.now`.
  This makes origin assertions explicit without global clock faking.

### Decision pass 1 (78-spec-decision-1-fable)

- **Finding 1 — retained (major).** Count `fakeElapsed` only when advancing
  a pending fake timer; idle rounds yield real ticks under the existing
  15,000 ms bound. Use a self-rearming fake timer in the nonsettling case to
  reach the cap quickly without imposing a fixed round limit on startup I/O.
- **Finding 2 — retained (major).** Keep metadata validation before
  `prepare_evidence`; require valid metadata and a fake-Docker positive control
  in the existing BR-462 private-path test, and mutate exactly one field per
  negative metadata row from an otherwise passing baseline. This preserves
  private-path coverage despite the launcher's fixed refusal message.
- **Finding 3 — retained (minor, non-blocking).** Require and assert one timing
  factory instance per ordinary run shared across all three composition sites,
  preserving the combined request budget and report totals.

Spec review 4 (78-spec-review-4-reviewer):

- **Minor — retained.** The BR-462 positive control runs from a temporary
  checkout copy and asserts a fake-Docker marker, so valid metadata cannot make
  `prepare_evidence` write into the repository working tree.

Decision pass 2 (78-spec-decision-2-fable): approve. Its two non-blocking
minors are carried into the implementation, without changing a rule: the
BR-462 negative rows run from the same temporary checkout copy as the positive
control; the timing factory's lookup wrapper carries the request-budget guard
for every composition site, asserted behaviourally.
