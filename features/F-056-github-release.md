---
id: F-056
title: Create the GitHub Release from the release workflow
ticket: "#101"
status: done
version: 1
---

## Context

Issue #101 reports that `v0.6.0-beta.1`, `v0.6.0-beta.2` and `v1.0.0`
initially had no GitHub Release. They were created manually on 2026-11-17
from their matching CHANGELOG sections, with stable marked Latest and betas
Pre-release. This history is an issue-supplied premise, not a live-forge
observation made during authoring. The repository contains those sections;
`docs/publishing.md` currently instructs manual creation after read-back.
Release owners and users browsing GitHub need the same result automatically.

This is a **full-path, security-sensitive** ticket: it introduces a token with
repository-content write permission and a public write after irreversible npm
publication. F-024 v4 remains the accepted registry lifecycle contract.
Source inspection establishes that the workflow currently has four jobs and
no Release creation step. Tags are a release-preparation prerequisite, checked
by `release-check`; the workflow does not currently create them. This feature
consumes that existing tag, without adding tag creation to the workflow.

## Scope

- Add an offline notes-validation step in `verify` and a final
  `publish-release` job after successful npm, GHCR and read-back jobs.
- Add `scripts/release-github.ts`, with `notes` and `publish` modes, using only
  Node built-ins, and independent Docker/Make targets `release-notes` and
  `release-github`. The same extraction implementation serves both modes.
- Define exact notes, stable/beta flags, existing-Release reconciliation,
  bounded handling of uncertain writes and owner-only partial-run recovery.
- Extend the existing JSON-form workflow policy and mutation tests in
  `tests/release-policy.test.ts` / `tests/helpers/release-policy.ts`;
  characterize retained release behavior before implementation changes.
- In implementation, update `docs/publishing.md`, prepare pending BR records,
  capability/index and Unreleased entries. Preserve historical evidence and
  all retained F-024 registry gates and recovery instructions.

### Out of scope

- Release preparation, version bumps, dispatches, approvals, live publication,
  backfilling historical Releases, tag creation/movement/deletion, assets,
  generated release notes, automatic editing/deleting of existing Releases,
  signing, registry rollback and new stored credentials.
- Changes to registry ordering, npm/GHCR permissions, publication argv,
  provenance, tarball or digest checks, retries, owner go or dry-run evidence.

## Business rules

BR-452–BR-459 v1 are new. The same-purpose changes to accepted F-024 rules
are explicit below; all other clauses remain in force. No accepted spec or BR
record is edited in this draft. Recheck sequential IDs on main before freeze
and before the implementation PR. No ADR is allocated.

### Changed rules

- **BR-354 v4** — The publishing guide retains BR-354 v3's complete naming,
  installation, precondition, registry lifecycle, evidence and recovery
  contract, replaces its manual GitHub Release instructions with this
  feature's automatic final job, and appends the Release-only recovery
  procedure below. The historical beta recovery bullets remain verbatim;
  the appendix explains the additional Release completion step. Verified by:
  AC-11–AC-12.
- **BR-355 v2** — The workflow retains every BR-355 v1 top-level, dispatch,
  input and concurrency clause and extends its exact job set to `verify`,
  `publish-image`, `publish-npm`, `read-back`, `publish-release`.
  Verified by: AC-01.
- **BR-356 v3** — All four existing jobs retain their BR-356 v2 guards,
  permissions, needs, environments, outputs, runners and timeouts;
  `publish-release` has the same repository/main/non-dry-run guard as
  `publish-npm`, `runs-on: ubuntu-24.04`, `timeout-minutes: 60`,
  `needs: [verify, publish-image, publish-npm, read-back]`, permissions exactly
  `{contents: write}`, no environment and no outputs. Verified by: AC-01.
- **BR-357 v3** — Existing BR-357 v2 steps retain their order, IDs and
  checkout contract, with exactly `make release-notes` inserted immediately
  after `verify`'s `make release-check`; `publish-release` has exactly the
  existing pinned checkout contract followed by `make release-github`.
  Every checkout still uses the dispatched `github.sha`, full history and
  `persist-credentials: false`; none executes `inputs.sha` code.
  Verified by: AC-01–AC-02.
- **BR-358 v3** — BR-358 v2's closed-set policy remains, with only these new
  step environments: `make release-notes` receives exactly
  `RELEASE_VERSION: ${{ inputs.version }}`; `make release-github` receives
  exactly `RELEASE_VERSION: ${{ inputs.version }}`,
  `RELEASE_SHA: ${{ inputs.sha }}`,
  `RELEASE_DRY_RUN: ${{ inputs.dry_run }}` and
  `GITHUB_TOKEN: ${{ github.token }}`. All other step key/environment sets,
  credential restrictions and literal Make commands stay unchanged.
  Verified by: AC-01–AC-02.

### New rules

- **BR-452 v1** — Automatic GitHub Release publication runs only after
  `verify`, `publish-image`, `publish-npm` and `read-back` have all succeeded
  in a non-dry-run release; a failed, cancelled or skipped dependency prevents
  the Release job from running. Verified by: AC-01–AC-02, AC-12.
- **BR-453 v1** — Release notes are exactly the canonical body extracted
  from the single dated CHANGELOG section for the requested version under
  the extraction contract below; missing, duplicate, malformed, empty or oversized
  sections fail rather than substituting Unreleased or generated notes.
  Verified by: AC-03–AC-04.
- **BR-454 v1** — A newly created Release is public, non-draft, named
  `v<version>` and attached to `v<version>`; stable uses `prerelease: false`
  and `make_latest: "true"`, while beta uses `prerelease: true` and
  `make_latest: "false"`, preserving GitHub Latest. A stable create is allowed
  only when the pre-create Latest snapshot is absent or names a supported
  stable tag of strictly lower SemVer precedence. Verified by: AC-05, AC-07–AC-08.
- **BR-455 v1** — Before a Release write, the local checkout and the
  existing local and remote release tag resolve to `RELEASE_SHA`; missing,
  unreadable or differing evidence stops publication without creating or
  moving any tag. Verified by: AC-05–AC-06.
- **BR-456 v1** — An existing Release for the same tag succeeds without a
  write only when its canonical notes, title, published/prerelease state and
  observable Latest state match the desired contract; any difference fails
  without editing the Release or tags. A matching draft found by the bounded
  release-list scan below blocks publication without a POST; an incomplete
  scan fails closed. An uncertain create is reconciled
  read-only, never blindly repeated. An absent stable Release with a Latest
  snapshot that fails BR-454's create condition causes zero POSTs and the
  Latest-state diagnostic. Verified by: AC-07–AC-09.
- **BR-457 v1** — Each new failure emits exactly its fixed diagnostic below
  and exits nonzero, without token, notes, response body or exception text in
  the diagnostic. Verified by: AC-04, AC-06, AC-08–AC-10.
- **BR-458 v1** — A partial run preserves completed publications and permits
  Release-only recovery only after exact-version/SHA publication and
  read-back evidence is established under the owner procedure below; recovery
  never republishes npm, rebuilds/pushes an image or bypasses F-024 gates.
  Verified by: AC-11–AC-12.
- **BR-459 v1** — The notes and Release entry points run through the two
  independent Docker/Make targets with closed environment lists and a
  production-endpoint guard, and are exercisable offline through fixtures
  and a bounded forge double. Verified by: AC-02–AC-03, AC-10, AC-12.

BR-375 v2 stays unchanged: its existing targets and forwarding lists are not
modified. BR-459 defines the two additional targets independently. In
implementation, preserve each changed BR's accepted text/evidence, add the
proposed version with source F-056 v1 and a History line
`v<N> — <implementation date> — F-056 v1 (#101) — <delta above>; pending acceptance`.
New BR records use pending acceptance, with concrete examples and named tests.
Accepted versions stay active until actual-main acceptance; synchronize final
markers in the next scoped PR before release. F-024 v4 remains historical
accepted evidence, with only the five explicit rule deltas above replacing
its closed workflow/guide clauses. BR-359–BR-374 and BR-378–BR-379 retain
their accepted versions, including F-024 v4's BR-363/372/373 v3.

## Contract details

### Notes and script boundary

`notes` reads `CHANGELOG.md` from the checkout and writes only its extracted
body to stdout. `publish` uses the same extractor internally; notes are never
interpolated into a shell command or read from a caller-selected notes file.
Both accept the existing supported version syntax: plain stable `X.Y.Z` or
`X.Y.Z-beta.N`, with canonical nonnegative decimal components and no leading
zeroes except `0`. No other prerelease or build metadata is accepted.

Decode UTF-8 strictly and normalize CRLF to LF. Track fence state across the
whole file, starting outside a fence, including before and after the selected
section. A target-heading candidate is any out-of-fence line starting with
`## [<version>]`. It is well-formed only when the whole line equals
`## [<version>] - YYYY-MM-DD`, with a valid calendar date; trailing spaces,
other separators and extra text are malformed. A target section ends before
the next line matching `^## ` (column zero, literal SPACE) or EOF.
An undated/invalid-date target heading is malformed. Count target-heading candidates
throughout the file, including after the selected section: more than one is
duplicate, even if one lacks a valid date. Heading-looking text inside a
backtick or tilde fence is body text, not a delimiter or duplicate. An opening
fence matches ````^ {0,3}(`{3,}|~{3,})(.*)$````; a backtick opener's suffix contains
no backticks. While inside a fence, only a line matching `^ {0,3}C{N,}[ \t]*$`
closes it, where C is its opening character and N its opening run length.
Other fence-looking lines are body text. Four or more leading spaces, or a
list marker before the fence, do not open or close a fence. An unclosed fence
anywhere in the file fails as malformed.

Remove single-line reference definitions outside fences matching
`^[ \t]{0,3}\[[^\]\r\n]+\]:[ \t]*\S.*$`. This includes version-comparison
references at EOF and other reference labels. Do not append definitions from
elsewhere, resolve reference links or strip inline Markdown links. Keep
subheadings, bullets, paragraphs, code and their order unchanged. Remove
leading/trailing blank lines (SPACE/TAB-only lines count as blank); a nonempty
body has exactly one terminal LF. Empty after removal is an error. This same
LF/outer-blank-line normalization defines comparison of an existing Release
body; internal whitespace, wording and links remain significant. A null body
does not match nonempty notes. This is a single-line reference-definition
contract; multiline reference-definition syntax is not introduced here.
The canonical body, including its terminal LF, is limited to 125,000 Unicode
code points. Check this offline in `notes`, hence during `verify`, and through
the shared extractor in `publish`; exceeding the bound fails with the fixed
notes-size diagnostic before any registry publication in the workflow.

`make release-notes` depends only on the container-config guard and runs
`$(COMPOSE) run --rm -T -e RELEASE_VERSION dev node scripts/release-github.ts notes`.
`make release-github` likewise runs `dev node scripts/release-github.ts publish`,
passing exactly, by name and in this order: `GITHUB_ACTIONS`, `GITHUB_SHA`,
`GITHUB_TOKEN`, `RELEASE_VERSION`, `RELEASE_SHA`, `RELEASE_DRY_RUN`,
`RELEASE_GITHUB_API_URL`. Neither target invokes setup, npm, an image target
or another release target. Add both to `.PHONY` and `make help`.
Use only Node built-ins; no installed dependencies or host runtime are needed.
Fixtures live under `tests/fixtures/release/github-release/`; tests use Vitest,
temporary checkouts and asynchronous child execution like the release tests.

`publish` validates version, full lowercase 40-hex SHA and literal boolean
before any file, Git or forge operation. The endpoint guard applies to every
mode, including `notes` and invalid modes: in Actions, an API endpoint override
is refused even when empty, before any other operation, exactly as in the
existing release scripts. Outside Actions, the override is solely a double
seam. A valid `dry_run=true` then exits 0 with
`release-github: skipped dry_run=true`, without reading credentials or making
any forge call. The workflow's dry run validates notes through `verify` but
never schedules `publish-release`.

### Token, tag and forge protocol

Only `publish-release` receives `contents: write`; top-level permissions stay
empty. Its only explicit token exposure is `GITHUB_TOKEN: ${{ github.token }}`
on `make release-github`, using the job-scoped, short-lived Actions token.
It needs repository Release writes, with no package, Actions or OIDC access.
Reject a PAT, an environment secret and write permission on existing jobs.
The existing exact-pair owner go and both protected publishing jobs authorize
this final automatic step; it adds no third environment approval.

For real publication, require a nonempty token; local HEAD must equal the
requested SHA, and in Actions `GITHUB_SHA` must equal it too. Peel the local
tag to a commit, then resolve the exact remote tag through the GitHub API,
following annotated tag objects to their commit (at most eight tag objects;
cycles, missing objects and non-commit targets fail). Lightweight and annotated
tags are supported. Recheck the remote tag immediately before POST and again
after every POST attempt, regardless of status, timeout or disconnect, before
confirmation/reconciliation GETs or success. A missing, unreadable or
different remote tag at either recheck uses the remote-tag diagnostic; after
a write, stop without repair or another POST. Never
call a Git ref create/update/delete endpoint or a Git push, and never supply
`target_commitish` as a fallback for an absent tag. Retain F-024's P-5 tag
protection prerequisite: Release creation is not permission to create a tag.
The API does not provide an atomic compare-and-create binding to a tag SHA;
external tag deletion/movement between checks must remain prevented by that
protection. A preflight check alone is not claimed to close that race.

Use the fixed repository already used by `scripts/release.ts` and its default
GitHub API, headers and 30-second per-request timeout; no redirects or automatic
write retries. Before the by-tag lookup, list repository releases through
`GET /repos/{owner}/{repo}/releases?per_page=100&page=N`, starting at page 1
and requesting pages sequentially, at most 10 pages. Each response must be
200 and a JSON array of at most 100 entries, each with a positive integer
`id`, string `tag_name` and boolean `draft`; no other list-entry fields are
required or validated. Stop immediately
with the fixed draft diagnostic if an entry has `draft=true` and exact
`tag_name` equal to `v<version>`; never POST in that invocation, even if a
published Release also matches. Otherwise stop at the first short page
(fewer than 100 entries, including zero). If page 10 is full without a
matching draft, fail with the fixed list-bound diagnostic instead of
requesting page 11 or inferring absence. Other list failures use the Release
lookup diagnostic. The forge double models drafts in this list, not in the
by-tag response, and records page requests and the absence of writes.

After a complete scan with no matching draft, GET the published Release by
exact tag and GET the Latest Release before any create; 404 means absent for
either lookup, other failures stop. A valid Release response has a positive
integer ID, string tag, string-or-null title and body, and boolean
draft/prerelease fields. By-tag responses require `draft=false`; a draft there
is malformed lookup evidence, not an existing-Release comparison case.
Latest snapshots compare ID and tag; absence is a distinct snapshot.
Malformed JSON/fields fail closed. A null title on the Release being compared
is a content conflict (`release-github: FAIL existing GitHub Release differs`),
not malformed lookup evidence. A null title on Latest is valid and does not
affect its ID/tag snapshot.

For an absent stable Release, permit POST only if the Latest snapshot is
absent or its tag is exactly `v<supported stable version>` of strictly lower
SemVer precedence than the candidate. A newer stable, equal version on another
Release ID, beta, unsupported or unparsable Latest tag fails with the existing
Latest-state diagnostic and zero POSTs. Existing matching Releases follow the
comparison path, without this create-only condition.
For an eligible absent Release, POST exactly `tag_name`, `name`, `body`, `draft: false`,
`prerelease` and `make_latest` as defined in BR-454, without assets, generated
notes or a target commit fallback. On 201, GET by tag and GET Latest again
before reporting success. Stable must be the Latest Release ID; beta must
not be Latest and the before/after Latest snapshot must be identical,
including absent-to-absent. For an existing Release, compare tag, title,
canonical body and prerelease (the by-tag object is published); require stable
to be current Latest, or beta to be outside Latest with the same snapshot
throughout verification. The exact Release/Latest GET sequences after the
completed list scan are:

- Existing: GET by tag, GET Latest (baseline), GET Latest again, then compare.
- Create: GET by tag (404), GET Latest (baseline), pre-POST tag recheck, POST,
  post-attempt tag recheck, GET by tag and, only if present, GET Latest, then
  compare; absence is unconfirmed.
- Reconcile (non-201 or malformed 201): the same pre-create baseline and
  post-attempt tag recheck, then exactly one GET by tag and, only if present,
  one GET Latest, then compare; absence is unconfirmed.

Both Latest reads on the existing path must succeed before content/Latest
comparison; beta requires identical snapshots and exclusion from Latest.
No PATCH repairs mismatches, including an old stable no longer Latest.
If Latest visibility lags after a correct stable create, confirmation fails
safely with `release-github: FAIL GitHub Latest state differs`; no write is
repeated in that invocation. Once Latest converges, a rerun verifies the
existing Release and returns `release-github: already matches`.

For any POST outcome other than a confirmed 201, including timeout, disconnect
or 422, perform exactly one read-only reconciliation (GET by tag then Latest
if present). A fully matching Release is success; absence is unconfirmed,
differences are a conflict and unreadable evidence is a lookup failure.
There is at most one POST per invocation and no create retry loop. A malformed
201 body is also reconciled by GET and follows the non-201 diagnostic rows,
including the existing-Release conflict diagnostic for differing content;
no success is inferred from POST alone.
On success print exactly `release-github: created` for a confirmed normal
create, or `release-github: already matches` for an existing/reconciled object.
Concurrent external edits can cause a safe failure; no automatic rollback
or transaction across registries and GitHub is claimed.

### Exact diagnostics

The following are complete lines, emitted once to stderr with a terminal LF.
Only these table rows exit 2: Endpoint override in Actions; Missing/unknown
mode or extra arguments; Missing/unsupported version; Missing/invalid SHA;
Missing/invalid dry_run. Every other table row exits 1, including a missing
or empty token. Stop at the first applicable failure: endpoint guard, mode,
version, SHA, boolean, dry-run skip, token, checkout, local tag, notes, remote
tag, release-list scan, Release lookup, Latest lookup, comparison/create,
confirmation. `notes` uses the endpoint guard, then mode/version/notes checks.
Upstream skipped jobs emit no new diagnostic; their existing failure remains
the reason no Release job ran. Existing F-024 diagnostics are unchanged.

| New failure | Exact diagnostic |
| --- | --- |
| Endpoint override in Actions | `release-github: FAIL endpoint override refused in CI` |
| Missing/unknown mode or extra arguments | `release-github: FAIL mode must be notes or publish` |
| Missing/unsupported version | `release-github: FAIL unsupported release version` |
| Missing/invalid SHA | `release-github: FAIL sha is not a full commit id` |
| Missing/invalid dry_run | `release-github: FAIL dry_run is not a boolean` |
| Missing/empty token on real publish | `release-github: FAIL GITHUB_TOKEN is required` |
| HEAD unavailable/different, or Actions SHA differs | `release-github: FAIL checkout does not match release SHA` |
| Local tag missing/unpeelable/different | `release-github: FAIL local release tag missing or on another commit` |
| CHANGELOG read/UTF-8 failure | `release-github: FAIL CHANGELOG unreadable` |
| No target section | `release-github: FAIL CHANGELOG version section missing` |
| Multiple target headings | `release-github: FAIL CHANGELOG version section duplicated` |
| Bad target heading/date or unclosed fence | `release-github: FAIL CHANGELOG version section malformed` |
| Empty extracted body | `release-github: FAIL CHANGELOG version section empty` |
| Canonical body exceeds 125,000 Unicode code points | `release-github: FAIL CHANGELOG version section too large` |
| Remote tag absent, wrong SHA or unreadable, including recheck | `release-github: FAIL remote release tag missing or on another commit` |
| Matching draft found in release list | `release-github: FAIL draft GitHub Release exists for tag` |
| Release-list page 10 full without a matching draft | `release-github: FAIL GitHub Release list bound exceeded` |
| Release-list non-200, transport or malformed response; by-tag GET non-200/non-404, transport or malformed response | `release-github: FAIL GitHub Release lookup failed` |
| Latest GET non-200/non-404, transport or malformed response | `release-github: FAIL GitHub Latest lookup failed` |
| Existing/reconciled tag, title, body or prerelease differs | `release-github: FAIL existing GitHub Release differs` |
| Stable create fails the pre-create Latest condition, stable is not Latest, beta is Latest, or beta snapshot changes | `release-github: FAIL GitHub Latest state differs` |
| POST not confirmed and reconciliation finds no Release | `release-github: FAIL GitHub Release creation unconfirmed` |
| Normal 201 followed by absent/different Release content | `release-github: FAIL GitHub Release confirmation differs` |
| Other internal/file/process failure not covered above | `release-github: FAIL internal error` |

Within notes failures, precedence is unreadable, duplicate, malformed, missing,
empty, too large. After every POST attempt, the remote-tag recheck precedes
confirmation/reconciliation lookups. After POST, lookup failures precede
content comparison, which precedes Latest-state comparison. Non-201 and
malformed-201 reconciliation conflicts use the existing
Release conflict diagnostic. No arbitrary HTTP status or response text is
included in these new diagnostics.

### Owner recovery procedure

The guide distinguishes registry publication from workflow completion: npm
and GHCR can be published while the workflow is failed and the Release is
absent. A Release error makes the workflow fail; it never retracts artifacts.

1. If either registry publication is missing or uncertain, create no Release.
   Follow F-024 v4's classification and owner-only recovery, preserving its
   npm no-republish rule, original artifacts, approvals and cleanup limits.
   A GitHub Release cannot compensate for an incomplete registry publication.
2. If both publish jobs succeeded but read-back failed, keep the Release
   absent. Retry only read-back under the existing procedure. Schedule or
   recover the Release only after read-back success; do not assume a skipped
   dependent job is individually rerunnable on GitHub.
3. If all prerequisite jobs succeeded and `publish-release` failed, the owner
   reruns only that failed job in the original run when available. It checks
   the original checkout/tag/notes and reconciles the existing Release. It
   never reruns publishers or preflight that requires npm absence. Main may
   have advanced; use the original run's SHA, not the new main HEAD.
   A post-create Latest-state failure can reflect delayed Latest visibility;
   once it converges, this read-only rerun returns `already matches`.
   If the Release is absent, a stable retry creates it only when Latest is
   absent or a supported stable tag of strictly lower precedence. A newer,
   equal-version on another ID, beta or unsupported Latest blocks the retry
   with the Latest-state diagnostic and zero POSTs; stop for owner diagnosis.
4. If that retry is unavailable, the Release job was never reached, or npm
   accepted despite a failed publish command, the owner first reconciles both
   artifacts read-only. Require the original exact-pair go/dry-run/approval
   evidence, original verified tarball hash and stable image digest, the
   unchanged original tag, and a checkout of that SHA. Unknown outcomes or
   missing evidence block recovery. Obtain an explicit owner go for this
   Release-only operation. Provision two credentials outside the repository:
   the existing authorized read credential for `make release-verify`, then a
   separate token limited to this repository with Contents write only, a
   short expiry and revocation after use for `make release-github`. This choice
   does not assume that fine-grained tokens support Packages; that fact is
   unverified. Supply them privately as `RELEASE_READ_TOKEN` and
   `RELEASE_CONTENTS_WRITE_TOKEN`, without printing or recording their values.
   Run the following
   guide block with the original
   `RELEASE_VERSION`, `RELEASE_SHA`, `RELEASE_TARBALL_SHA256`,
   `RELEASE_IMAGE_DIGEST` and `RELEASE_DRY_RUN=false` exported:

   ```sh
   unset RELEASE_GITHUB_API_URL RELEASE_NPM_REGISTRY_URL RELEASE_GHCR_URL
   GITHUB_TOKEN="$RELEASE_READ_TOKEN" make release-verify &&
     GITHUB_TOKEN="$RELEASE_CONTENTS_WRITE_TOKEN" make release-github
   ```

   Run the unmodified F-024 read-back with all its current default, provenance,
   tarball and platform checks. If later releases changed defaults such that
   it refuses, stop for owner diagnosis; add no historical-read-back bypass.
   No Release write follows failed verification. The same script performs
   Release comparison/create; this procedure adds no workflow dispatch input
   or automated approval flag. Agents do not perform these live operations.
5. If a Release already exists with different notes/flags, stop without a
   change. The owner diagnoses it and separately authorizes any manual repair;
   this feature never edits it automatically. Do not delete or republish npm,
   replace image tags or move the Git tag to fix a Release discrepancy.

The guide labels missing/uncertain recovery prerequisites exactly
as `release-github recovery blocked: publication evidence incomplete` and a
missing Release-only go as `release-github recovery blocked: owner go required`.
These are exact guide text for the recovery branches, not lines emitted by
product code or script approval modes; AC-11 verifies their presence in the
guide, while AC-12 verifies executable behavior.
Other failures retain their script/read-back diagnostics above. Record ordered,
sanitized recovery evidence in the release ticket. Recovery guide content is
checked under AC-11; executable branches and the block must first run end to
end against doubles under AC-12 in the feature PR.

## Acceptance criteria

All names below are **planned tests**, not passing-check claims. New unit and
integration cases live in `tests/release-github.test.ts` unless stated
otherwise; notes fixtures and all forge calls are offline. Retain F-024 v4's
existing registry tests as characterization controls, adapting only assertions
explicitly versioned here. The orchestrator runs tests/gate through Docker/Make.

- **AC-01** (BR-355 v2, BR-356 v3, BR-357 v3, BR-358 v3, BR-452 v1) —
  Given the JSON-form workflow and closed-set validator, When validating the
  real file and mutations, Then exactly the five jobs and steps above are
  accepted; removing any final dependency/guard, adding any status function or
  `continue-on-error`, omitting notes validation, giving an existing job
  `contents: write`, adding package/OIDC permission to the new job, persisting
  checkout credentials, executing `inputs.sha`, adding a token to notes or
  changing a closed environment set is rejected. Verified by planned
  `TestBR452_v1_workflow_order_and_permissions` and
  `TestBR355_v2_BR356_v3_BR357_v3_BR358_v3_closed_workflow` in
  `tests/release-policy.test.ts`.
- **AC-02** (BR-452 v1, BR-459 v1, BR-357 v3, BR-358 v3) — Given the real
  workflow and Make recipes, When inspecting workflow `needs`/`if` and running
  the Make/script dry-run paths against bounded doubles, Then static assertions
  require all four final-job dependencies, the non-dry-run guard and no status
  function; AC-01's mutations cover failed/cancelled/skipped-dependency
  scheduling guarantees without claiming to execute the Actions scheduler.
  Dry-run validates notes through `verify` and issues zero Release requests;
  the original registry jobs retain their ordering and exact environments.
  Calling `publish` with valid inputs and `dry_run=true` returns the exact
  skip line without a token, Git/file access or HTTP. Verified by planned
  `TestBR452_v1_workflow_order_and_permissions` (AC-01),
  `TestBR452_v1_dependency_outcomes_and_dry_run` and
  `TestBR459_v1_make_targets_and_closed_forwarding` (the first and last in
  `tests/release-policy.test.ts`).
- **AC-03** (BR-453 v1, BR-459 v1) — Given synthetic stable and beta
  CHANGELOGs with Unreleased, adjacent versions, Added/Changed/Fixed/Removed,
  EOF references, inline links, code fences, CRLF and LF variants, When the
  actual `notes` entry runs from fixture checkouts, Then its stdout equals
  the precise expected canonical bytes, excludes the selected heading,
  unrelated sections and reference definitions, preserves fenced examples
  and inline links, and makes zero forge calls. Test both final and middle
  sections, missing terminal newline and versions with a shared prefix.
  Include fences before the target section, three-space fence indentation,
  four-space/list-marker non-fences, longer closing runs and indented or
  tab-separated level-2 lookalikes to pin the file-wide delimiter contract.
  Verified by planned `TestBR453_v1_exact_changelog_notes`.
- **AC-04** (BR-453 v1, BR-457 v1) — Given missing/unreadable/invalid UTF-8
  CHANGELOGs, absent/duplicate/undated/invalid-date target headings, candidates
  with trailing spaces, other separators or extra text, an unclosed
  fence, and bodies empty or containing only blank/reference lines, When
  notes validation runs, Then it exits 1 with exactly the appropriate table
  line and no notes, token or exception output; duplicate wins over malformed,
  malformed over missing. Invalid version exits 2 before reading a file.
  In the workflow, notes failure prevents both publishers. Verified by planned
  `TestBR453_v1_invalid_notes_fail_closed` and
  `TestBR457_v1_notes_diagnostic_precedence`. Canonical bodies of 125,000
  Unicode code points pass; 125,001 fail with the exact notes-size diagnostic,
  including terminal LF and supplementary-character cases, before registry
  writes in `verify`. Verified by planned `TestBR453_v1_notes_size_bound`.
- **AC-05** (BR-454 v1, BR-455 v1) — Given successful prerequisite jobs,
  matching existing tag/SHA, valid notes and no Release, When stable `1.1.1`
  and beta `1.2.0-beta.1` publish against the forge double, Then each performs
  one POST with exactly the six specified fields and exact note bytes;
  neither sends `target_commitish` or a ref mutation. Stable succeeds with
  absent Latest and with a lower supported stable Latest, and becomes Latest;
  beta preserves a prior stable Latest, and separately preserves absent
  Latest. Confirm by GET before printing `release-github: created` and exit 0.
  A newer Latest, equal version on another ID, beta or unparsable/unsupported
  tag blocks stable creation with the Latest-state diagnostic and zero POSTs.
  Verified by planned `TestBR454_v1_stable_latest_and_beta_prerelease` and
  `TestBR454_v1_stable_create_latest_guard`.
- **AC-06** (BR-455 v1, BR-457 v1) — Given lightweight, annotated and nested
  annotated tags, When local HEAD, Actions SHA, local tag or remote peeled
  commit differs or is missing/unreadable, or tag peeling cycles/exceeds eight
  objects, Then the matching exact diagnostic occurs and zero POST/ref writes
  occur. Matching tags pass; deletion/movement detected on the immediate
  pre-POST recheck stops the write. Verified by planned
  `TestBR455_v1_existing_tag_and_sha_binding`. A tag deleted, moved or
  unreadable after any POST attempt (normal/malformed 201, committed timeout,
  disconnect or other status) fails the post-attempt recheck before any
  confirmation/reconciliation GET, with the remote-tag diagnostic, without
  success or a second write. Verified by planned
  `TestBR455_v1_post_create_remote_tag_recheck`.
- **AC-07** (BR-456 v1, BR-454 v1) — Given a Release with the same tag,
  exact title, matching canonical body, `draft=false` and correct prerelease/
  Latest state, When rerunning, Then exit 0 prints exactly
  `release-github: already matches` with no POST/PATCH/DELETE or registry
  write. Include CRLF/outer-blank-line-equivalent notes; internal whitespace
  stays significant. A beta verification preserves both present and absent
  Latest snapshots. Assert the exact existing-path GET sequence above.
  Verified by planned `TestBR456_v1_existing_release_matches`.
- **AC-08** (BR-454 v1, BR-456 v1, BR-457 v1) — Given one differing field at a time
  (tag, title including null, body text/internal whitespace/null, prerelease), When
  reconciling, Then exit 1 prints `release-github: FAIL existing GitHub Release differs`
  and performs no write. A stable no longer Latest, beta at Latest, or a
  changed beta Latest snapshot instead prints
  `release-github: FAIL GitHub Latest state differs`. Include multiple
  differences to prove content-before-Latest precedence. Verified by planned
  `TestBR456_v1_existing_release_conflicts`. With no Release, a newer stable
  Latest, an equal version on another ID, a beta or an unparsable/unsupported
  Latest tag also fails with the Latest-state diagnostic and zero POSTs,
  including an original-run retry after a newer release. Verified by planned
  `TestBR454_v1_stable_create_latest_guard`. Given a matching draft on page 1,
  a later page or page 10 of the forge double's release list, When scanning,
  Then the exact draft diagnostic exits 1 with zero POSTs, including when a
  published match also exists. Unrelated drafts do not block. Stop at the
  first short page without further requests; ten full pages without a match
  exit 1 with the exact list-bound diagnostic and no page 11 or POST. Model
  by-tag lookup as returning only published objects (404 for draft-only tags).
  Unrelated list entries, including drafts, with null or absent titles/bodies
  pass the minimal list schema; a null Latest title is valid lookup evidence.
  Verified by planned `TestBR456_v1_draft_release_scan_and_bound`.
- **AC-09** (BR-456 v1, BR-457 v1) — Given POST timeout/disconnect, 422,
  403/500, malformed 201, or normal 201 with absent/differing confirmation,
  When reconciliation runs, Then at most one POST is sent: matching read-back
  succeeds, absent/unreadable/differing read-back and Latest differences use
  exactly the specified diagnostics, and no uncertain write is repeated.
  Assert the exact create/reconcile GET sequences above and that malformed
  201 content conflicts use the non-201 existing-Release conflict diagnostic.
  Model both server-committed and uncommitted timeout outcomes and a racing
  creator with matching/conflicting notes. Verified by planned
  `TestBR456_v1_uncertain_create_read_only_reconciliation`. Include a correct
  stable create whose immediate Latest lookup still returns the prior state:
  fail safely with the Latest-state diagnostic, then rerun after convergence
  and return `already matches` without a second POST, verified by planned
  `TestBR456_v1_delayed_latest_safe_rerun`.
- **AC-10** (BR-457 v1, BR-459 v1) — Given each script diagnostic-table
  failure and combinations exercising its precedence, When the actual entry
  runs against controlled files/process/HTTP failures, Then exact stderr,
  terminal LF, exit status and absence of dependent writes match the table.
  Invalid inputs precede Git/HTTP; Actions override refusal includes empty
  overrides in `notes`, `publish` (including dry-run) and invalid modes,
  before mode/version parsing; a local override reaches only the double.
  Exercise malformed
  response fields, GET 401/403/500, timeouts, redirects and unexpected internal
  exceptions; all payloads and synthetic credential sentinels stay out of
  output. Verified by planned `TestBR457_v1_exact_diagnostics` and
  `TestBR459_v1_endpoint_and_token_isolation`.
- **AC-11** (BR-458 v1, BR-354 v4) — Given `docs/publishing.md`, When the
  guide-content tests inspect the recovery appendix, Then every numbered
  recovery branch above and both exact recovery-blocked strings appear with
  their corresponding evidence/go conditions. The guide retains F-024 retry/
  cleanup rules, requires successful read-back before a Release, retries only
  the failed final job when available, and requires the authorized original-SHA
  path otherwise, without redispatch or publisher reruns. Assert all three
  endpoint overrides (`RELEASE_GITHUB_API_URL`, `RELEASE_NPM_REGISTRY_URL`,
  `RELEASE_GHCR_URL`) are unset, existing read credential confined to `release-verify`, separate
  repository-limited Contents-write-only token confined to `release-github`
  with short expiry and revocation, and delayed-Latest/stale-stable retry
  guidance. These are content
  assertions; executable behavior is verified by AC-12. Verified by planned
  `TestBR458_v1_recovery_guide_content` and
  `TestBR354_v4_automatic_release_guide` (the latter in
  `tests/release-policy.test.ts`).
- **AC-12** (BR-452 v1, BR-458 v1, BR-459 v1, BR-354 v4) — Given the real
  script/Make entry points, the guide's executable block and bounded
  Git/GitHub/npm/GHCR doubles with fake npm/Docker, When the rehearsal drives
  dry-run, successful stable/beta publication, image-only failure, npm accepted
  despite command failure, failed read-back, failed final create and rerun
  after a committed-but-unacknowledged create, Then it executes the actual
  extraction and forge caller, asserts the ordered registry/read-back/Release
  trace, creates at most one Release and never replays a completed publisher.
  Extract and execute the guide block verbatim; failed `release-verify`
  prevents `release-github`. Start with stale `RELEASE_GITHUB_API_URL`,
  `RELEASE_NPM_REGISTRY_URL` and `RELEASE_GHCR_URL` values and assert all three
  are unset before either command; intercept the default endpoints
  through a harness-only transport double (PATH shim or Node preload as in
  the existing release tests), without live network access. The product script
  has no endpoint seam other than `RELEASE_GITHUB_API_URL`; add a negative
  assertion that no preload/shim control or extra endpoint variable is read
  or forwarded by product code/Make targets. Use distinct synthetic read/write
  credential sentinels: the read credential reaches only `release-verify`
  (including GHCR read-back), the Contents-write-only credential only
  `release-github`, and neither appears in output or recorded evidence.
  Include main advancing after publication,
  unavailable retry, missing original artifact evidence, changed defaults,
  existing matching/conflicting Releases. Preserve
  F-024's original digest, argv, approval and default-restoration assertions.
  Verified by planned `TestBR458_v1_release_lifecycle_rehearsal`.

Actual-main acceptance requires the orchestrator's Docker/Make gate and
mandatory CI on the merged SHA, checked against AC-01–AC-12 and recorded in
#101. No live Release is required to prove offline behavior, and acceptance
authorizes no real release. Per-release evidence must subsequently include
the final job and confirmed GitHub Release state before claiming complete
workflow success. Model/effort and exposed token counters belong in ticket
evidence at freeze/closure, with missing counters identified, not invented.

## Decisions

- **D-1 — Final isolated job after read-back.** Choose a new job with only
  `contents: write` and the existing ephemeral Actions token. Reject adding
  write permission to read-back or a publisher, a PAT and a second workflow:
  they broaden credential exposure or create another authorization path.
  Preserve the guide's stronger existing post-read-back timing rather than
  creating a Release as soon as npm returns success.
- **D-2 — Validate notes early, extract again at the same SHA.** Choose a
  built-in-only TypeScript script and an offline verify step, with the same
  extractor in publication. Reject inline workflow shell slicing, generated
  GitHub notes and fetching CHANGELOG from current main: they weaken fixture
  testing or detach public notes from the released commit. Fail empty or
  ambiguous sections before registry writes.
- **D-3 — Compare, never repair automatically.** Choose exact canonical
  notes and observable flags/Latest checks. Reject unconditional create,
  treating every existing tag as success and PATCH-on-rerun: these either
  break safe reruns or silently replace reviewed public content. An old
  stable whose Latest designation has since moved is a conflict, not authority
  to promote it again. Beta Latest preservation is a before/after snapshot,
  not a claim to reconstruct its historical creation state. Detect matching
  drafts through the bounded paginated release list and fail closed on an
  exhausted bound. Two premises reflect documented REST behavior, not
  live-forge observations from this authoring task: the by-tag endpoint returns
  only published releases, and the release list includes drafts for both the
  job token (`contents: write`) and the owner's Contents-write-only recovery
  token. If the first premise is wrong and by-tag returns a draft, malformed
  lookup evidence stops with zero POSTs. If the second is wrong and drafts
  are hidden, an unseen draft may remain orphaned while POST creates the
  correct published Release on the existing tag; no public content is
  overwritten. The orchestrator confirms these premises read-only at the
  first real automated release, recording any limits of the available
  evidence; that run uses the job token only, so the recovery-token part of
  the second premise stays unconfirmed until a real recovery run, where the
  same safe outcome applies. No live probe is required before freeze or implementation;
  offline acceptance creates no Release.
- **D-4 — One write, then read-only reconciliation.** Choose the existing
  HTTP-double style and bounded GET confirmation, including uncertain POST
  outcomes. Reject blind create retries, write rollback and rerunning the
  full workflow after npm accepted the version. Recovery uses original
  evidence and unchanged read-back, with a separately authorized owner path
  when a failed-job retry is unavailable.
- **D-5 — Retain the existing tag and registry lifecycle.** Choose local and
  remote peeled-SHA checks plus retained P-5 protection. Reject creating a tag
  through the Release API, supplying a missing-tag fallback, moving a tag or
  relaxing registry-absence preflight for a redispatch. The workflow currently
  checks a preparation-created tag; no new tag-creation responsibility is
  inferred from the issue's wording. External tag protection and actual forge
  flag behavior remain implementation qualification premises, not measured
  facts from this offline authoring task.
- **D-6 — Version only touched contracts.** Choose BR-354 v4, BR-355 v2 and
  BR-356/357/358 v3 for the guide/closed-workflow deltas, plus new BR-452–459
  for the Release contract and new targets. Reject silently rewriting F-024
  or altering its existing Make targets, registry rules and historical
  evidence. No unresolved product choice or new ADR is needed for this draft.

## Open questions

## Stress-test

All findings below were retained. Earlier fixes remain part of this draft;
decision-pass corrections do not freeze it or claim checks have run.

| Finding ID | Severity | Disposition | Reason / location fixed |
| --- | --- | --- | --- |
| 101-spec-review-1-opus-1 | major | retained | Drafts need list-based detection; BR-456, bounded scan and AC-08 define refusal and bounds. |
| 101-spec-review-1-opus-2 | minor | retained | Recovery strings are guide content; AC-11 checks content and AC-12 executes the procedure. |
| 101-spec-review-1-opus-3 | minor | retained | Exit codes must be deterministic; Exact diagnostics explicitly lists all five exit-2 rows. |
| 101-spec-review-1-opus-4 | minor | retained | Prevent stale-endpoint token exposure; recovery step 4 unsets the override and now separates read and repository-scoped write credentials. |
| 101-spec-review-1-opus-5 | minor | retained | Offline tests cannot run the Actions scheduler; AC-01/02 use static guards/needs assertions and mutations. |
| 101-spec-review-1-opus-6 | minor | retained | Delayed Latest visibility fails safely; confirmation contract, guide step 3 and AC-09 define a read-only rerun. |
| 101-spec-review-2-opus-1 | minor | retained | Draft visibility depends on credentials; D-3 states both token premises, with decision-pass timing and safe outcomes. |
| 101-spec-decision-1-fable-1 | major | retained | Prevent stale stable retries from regressing Latest; BR-454/456, pre-create guard, AC-05/08 and guide step 3 require absent or strictly older supported stable Latest. |
| 101-spec-decision-1-fable-2 | major (conditional, unverified) | retained | Avoid relying on unverified Packages-token feasibility; step 4 and AC-11/12 use separate existing read and repository-limited Contents-write-only credentials. |
| 101-spec-decision-1-fable-3 | minor | retained | No live qualification probe before implementation; D-3 gives documented premises, safe contrary outcomes and orchestrator read-only confirmation at first real automated release. |
| 101-spec-decision-1-fable-4 | minor | retained | Preserve all review decisions before freeze; this table records each of the 27 findings and its disposition. |
| 101-spec-decision-1-fable-5 | minor | retained | Make extraction deterministic; Notes and script boundary pins column-zero terminators, fence syntax/indentation and file-wide state, covered by AC-03/04. |
| 101-spec-decision-1-fable-6 | minor | retained | Reject oversized notes before registry writes; shared extraction enforces 125,000 Unicode code points during verify, with a fixed diagnostic and AC-04 boundary test. |
| 101-spec-decision-1-fable-7 | minor | retained | Remove mode/precedence ambiguity; the endpoint guard applies to every mode, with AC-10 cases. |
| 101-spec-decision-1-fable-8 | minor | retained | Detect tag movement after creation; post-201 remote-tag re-resolution precedes confirmation and uses the existing diagnostic, covered by AC-06. |
| 101-spec-decision-1-fable-9 | minor | retained | Keep default-endpoint interception in the harness; AC-12 names PATH/preload doubles and negatively asserts extra product seams. |
| 101-spec-review-3-opus-1 | minor | retained | D-3 limits first-release confirmation to the job token; recovery-token visibility remains unconfirmed until real recovery, with its safe outcome stated. |
| 101-spec-review-3-opus-2 | minor | retained | Removed the task-specific out-of-scope bullet; Scope retains permanent product boundaries. |
| 101-spec-decision-2-fable-1 | minor | retained | Recovery step 4 unsets GitHub/npm/GHCR endpoint overrides; AC-11 asserts the content and AC-12 rehearses all three stale values. |
| 101-spec-decision-2-fable-2 | minor | retained | Forge protocol defines minimal list fields and nullable by-tag/Latest titles; null compared titles conflict, covered by AC-08. |
| 101-spec-decision-2-fable-3 | minor | retained | Forge protocol and diagnostics require a tag recheck after every POST attempt and non-201 diagnostics for malformed 201; AC-06/09 cover both. |
| 101-spec-decision-2-fable-4 | minor | retained | Forge protocol pins existing/create/reconcile GET sequences and a second existing-path Latest read; AC-07/09 assert them. |
| 101-spec-decision-2-fable-5 | minor | retained | Notes contract defines target-heading candidates and exact whole-line validity; AC-04 adds near-miss fixtures. |
| 101-spec-decision-2-fable-6 | minor | retained | AC-12 drops denied recovery go; AC-11 retains guide-content coverage of owner-go conditions. |
| 101-spec-decision-2-fable-7 | minor | retained | BR-454 adds AC-07, BR-455 adds AC-05 and BR-457 drops AC-07, aligning both directions. |
| 101-spec-decision-2-fable-8 | minor | retained | Stress-test records both review-3 findings and all eight decision-2 findings; total corrected to 26. |
| 101-spec-review-4-opus-1 | minor | retained | Forge protocol create sequence reads Latest only when the post-attempt by-tag GET finds the Release; absence is unconfirmed, as on the reconcile path. |

### Acceptance — 2026-11-29

F-056 v1 is done. AC-01–AC-12 hold on actual main `66a8b26`;
CI on main succeeded ([#101 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/101#issuecomment-7250224505)).
BR-452–BR-459 v1, BR-354 v4, BR-355 v2 and BR-356/BR-357/BR-358 v3
are active; previous accepted versions remain superseded history.
Acceptance evidence remains in #101. No live publication is claimed.
