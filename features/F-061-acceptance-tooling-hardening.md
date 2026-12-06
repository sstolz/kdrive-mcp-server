---
id: F-061
title: Acceptance and sanitizer tooling hardening
ticket: "#78"
status: draft
version: 1
---

## Context

The owner and CI depend on acceptance tooling for bounded, sanitized evidence.
This is a security-sensitive light-full-path ticket: escaped names can bypass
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
   F-014 AC-13, its current ancestry explanation,
   and BR-203's rationale still cite `20261109073932` as evidence. Update these
   current-evidence references. Keep F-014's Version 4 introduction, “v4
   changes” source and “v5 changes” replacement narrative: those describe the
   original measurement and its replacement, not the current replay fixture.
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

No issue item is wholly obsolete. Item 3's real-time loop bound and recorder's
32-page implementation are already resolved and excluded from implementation.
`business-rules/` currently ends at BR-482; BR-483 is the next available ID.
Re-check IDs on main before freeze and PR opening, outside this drafting phase.

## Scope

- Correlate acceptance timing by attempt across observer, lookup and socket,
  without altering the production dependency contract or leaking identifiers.
- Extend name detection to walked strings while retaining existing scans.
- Correct the scoped comments, test references and current evidence citations;
  bound the refusal test's fake clock and assert settlement before awaiting.
- Emit closed setup-failure codes from the write acceptance runner.
- Add an isolated upload rehearsal reset seam and a second synthetic rename run.
- Validate run metadata before launcher path construction or side effects.

### Out of scope

Product transport, retry/deadline policy, upload reconciliation, release
automation, sanitizer exemptions/thresholds, provider writes, real-kDrive
acceptance, fixture regeneration, and changes to historical evidence.
No BR-211 page-limit change, BR-217 operator-event change, BR-203 ancestry
change, BR-469 publisher-policy change, or new production injection seam.
This phase creates only this draft; BR records, code, tests, reviews, freeze,
Git operations and gate execution belong to later authorized phases.

## Business rules

Version deltas below retain all provisions of the preceding versions.
Unchanged rules are cited for corrections and regression coverage only.

- **BR-215 v3** (from v2) — Acceptance request-duration maxima attribute each
  socket's close-time minus its own attempt's monotonic start exclusively to
  that attempt's route template, independently of other attempts' lookup
  completion, refusal, cancellation or connection order. Verified by: AC-01.
- **BR-213 v4** (from v3) — The existing eligible-real-name refusal also searches
  the walked leaf strings before JSON escaping, in addition to the existing
  serialized-output and decoded-body scans. Verified by: AC-02.
- **BR-276 v2** (from v1) — Write-acceptance setup failures produce a failed run
  with exactly one fixed reason from `setup-input`, `setup-import`,
  `setup-start`, `setup-connect`, `setup-other`, without exception-derived text.
  Verified by: AC-04.
- **BR-287 v3** (from v2) — An explicit in-process reset before an upload
  rehearsal restores all run accounting, steps, stop state and monotonic origin
  to fresh-run values independently of preceding rehearsals. Verified by: AC-05.
- **BR-460 v2** (from v1) — The real-acceptance shell launcher admits run
  metadata only when run ID and attempt each match `^[0-9]+$` and SHA matches
  `^[0-9a-f]{40}$`, before constructing any run-derived path or invoking Docker,
  creating directories or materializing credential files. Verified by: AC-07.
- **BR-483 v1** (new) — The BR-217 timeout rehearsal stops advancing fake time
  at 200,000 ms and asserts settlement before awaiting its run result.
  Verified by: AC-03.
- **BR-211 v3** (unchanged) — The recorder captures through the terminal page
  with a maximum of 32 children pages per folder. Verified by: AC-08.
- **BR-201 v3** (unchanged) — The recorded 1,001-child traversal completes in
  21 pages at 50 entries per page. Verified by: AC-08.
- **BR-203 v3** (unchanged) — The committed received-descendant replay anchors
  on its share root. Verified by: AC-08.
- **BR-287 v2 retained in v3** (unchanged observation contract) — Upload
  acceptance records stored-name equality and off-set children as observations
  under F-018 D-18-11. Verified by: AC-06.

## Acceptance criteria

All named new tests below are planned, not execution evidence. They run through
the normal `tests/**/*.test.ts` discovery in `make check`, with synthetic
credentials, clocks, files and transports only; no real service or Docker daemon
is contacted by the rehearsals. Shell tests invoke the actual launcher with a
fake Docker executable. No gate is run during this drafting phase.

- **AC-01 (BR-215 v3, BR-216 v3 unchanged)** — Given distinct templates and
  controlled monotonic times, When one lookup completes after its deadline,
  another resolves to a refused address, and later valid attempts connect and
  close in differing orders, Then each connected attempt contributes only its
  own duration to its own template's maximum, the abandoned/refused attempts
  contribute no socket duration, late completion cannot contaminate the next
  attempt, and request-attempt counts remain unchanged. Verified by:
  `tests/kdrive/acceptance-timing.test.ts`,
  `TestBR215_v3_timing_is_correlated_per_attempt` (production adapter with the
  actual script wrappers, including overlapping same-host lookups).
- **AC-02 (BR-213 v4)** — Given eligible synthetic real names containing a quote
  or backslash in nested JSON leaves, When leak checking and guarded writing
  run, Then each fails with the fixed `real name` category and no write or
  planted value in the error; Given names below four bytes, kept path components
  or clean aliases, Then the existing eligibility/exemption behaviour remains;
  ordinary names and decoded-body matches still fail. Verified by:
  `tests/kdrive/sanitize.test.ts`,
  `TestBR213_v4_escaped_names_are_refused_before_write` and
  `TestBR213_v4_existing_name_boundaries_and_scans_are_preserved`.
- **AC-03 (BR-483 v1, BR-217 v2 unchanged)** — Given the stdio and HTTP
  preflight-timeout rows, When fake time is advanced, Then the loop continues
  only while unsettled, real elapsed time is below 15,000 ms and
  `fakeElapsed < 200_000`, increments by 5,000 ms per advancement, and asserts
  `state.settled` before `await pending`; a deliberately nonsettling synthetic
  run fails that assertion at the cap rather than awaiting forever. Timer
  restoration uses `finally`. Verified by:
  `tests/kdrive/adapter-refusal.test.ts`,
  `TestBR483_v1_timeout_harness_has_finite_fake_time_and_requires_settlement`
  and the existing BR-217 preflight rows (same configuration-error output).
- **AC-04 (BR-276 v2)** — Given synthetic failures at input loading, dynamic
  import, server startup (throw or absent handle), client construction/connect,
  and other setup preparation, When the actual runner handles each failure,
  Then it emits respectively `setup-input`, `setup-import`, `setup-start`,
  `setup-connect`, `setup-other` as the failed run step's `observed` value and
  returns failure;
  request counts equal observed attempts, including zero when none occurred.
  Exception messages/stacks/causes carrying canaries never reach either output
  stream or the report; no error-message matching selects a code. A successful
  synthetic setup has no failure code. Verified by:
  `tests/write-acceptance-script.test.ts`,
  `TestBR276_v2_setup_failures_have_closed_secret_free_reasons`.
- **AC-05 (BR-287 v3)** — Given a completed or stopped upload rehearsal with
  populated accounting, When the explicit test-only reset runs before another
  rehearsal, Then steps/maps are empty, total/writes/uploaded are zero, stopped
  is false, and elapsed time starts at the reset; the second run's twelve steps
  and counters contain only that run. Verified by:
  `tests/upload-acceptance-script.test.ts`,
  `TestBR287_v3_reset_isolates_sequential_rehearsals`.
- **AC-06 (BR-287 v3 retaining v2)** — Given the existing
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
- **AC-07 (BR-460 v2, BR-469 v2/BR-470 v2 unchanged)** — Given each launcher mode
  (`admit`, `qualification`, `finalize`, `publish`) with unset/empty metadata,
  `::`, letters in either numeric field, whitespace, separators, uppercase or
  nonhex SHA, or SHA lengths 39/41, When the actual shell entry runs, Then it
  refuses with its fixed message, no Docker call, no evidence/private directory
  creation and no credential-file write; in particular no summary `---` path
  appears. Given digits-only IDs and a 40-character lowercase hex SHA, Then
  metadata validation admits the existing double-backed mode flow with the
  exact expected evidence path where applicable. Verified by:
  `tests/real-acceptance/rehearsal.test.ts`,
  `TestBR460_v2_launcher_metadata_matrix_precedes_side_effects`.
- **AC-08 (BR-211 v3, BR-201 v3, BR-203 v3 unchanged)** — Given the scoped
  sources and records, When a synthetic content check reads them, Then all
  recorder rule comments cite v3 and its cap comment says 32; F-014 AC-11 and
  AC-21 name the existing v3 pagination tests alongside still-applicable older
  tests; AC-13, the current ancestry explanation and BR-203 rationale cite
  `20261109095250`, while the three historical references identified in Context
  retain `20261109073932`. Verified by:
  `tests/kdrive/acceptance-records.test.ts`,
  `TestBR211_v3_TestBR201_v3_TestBR203_v3_current_references_match_sources`,
  plus the existing `TestBR201v3_*`, `TestBR211v3_*` cases and
  `TestBR203v3_a_recorded_received_descendant_anchors_on_its_share_root`.

## Decisions

- Choose script-local per-attempt correlation (for example async context),
  tested through the adapter/wrapper chain; reject FIFO pairing and host-only
  matching because abandoned or concurrent same-host lookups break them.
  Keep socket-close timing and existing report keys; add no production seam.
- Keep both existing name scans and add walked strings; reject replacing the
  body/serialized scans or changing the minimum length/exemptions.
- Choose stage-owned fixed setup codes in the existing sanitized failed-step
  structure; reject exception text, stacks and exception-message classification.
- Choose an explicit in-process reset used before each sequential rehearsal;
  reject module-cache tricks and a broad runner rewrite. Version BR-287 for
  isolation, preserving its observation contract and caps.
- Keep the existing real-time bound and add only the fake-time cap, settlement
  assertion and reliable timer restoration. BR-483 is new because BR-217 governs
  operator events, not test-harness termination.
- Version BR-460 for earlier, field-specific admission; reject relying solely
  on downstream admission after filesystem effects. Reuse the diagnostic
  launcher's grammar without altering publisher provenance or cleanup policy.
- Correct current evidence and comments without versioning unchanged product
  rules or rewriting historical measurements. Review and strongest-tier
  security decision pass remain required before freeze; this file stays draft.

## Open questions

## Stress-test
