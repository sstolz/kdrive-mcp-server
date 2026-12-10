---
id: F-066
title: CIMD consent replacement and authorization snapshot match their rules
ticket: "#193"
status: done
version: 1
---

# F-066 — CIMD consent replacement and authorization snapshot match their rules

This version was accepted on main `2141d9e` on 2026-12-10
([#193 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/193#issuecomment-7582811740)).

Author: Claude Opus 5.5 (effort unknown), spec phase, 2026-12-10.
Base: branch `feat/193-cimd-consent-snapshot` (main `87db722`).
IDs: F-066; BR-409 v2 and BR-308 v2 (version bumps); BR-137 v3, BR-309 v2,
BR-310 v1 and BR-411 v1 cited, unchanged; AC-01–AC-07. No new BR: both
changes keep the purpose of their rule. No ADR: a comparison function and a
rule wording, cheap to reverse. Next free IDs given on the base: F-066,
BR-489, ADR-013 (none allocated here except F-066).

## Context

Two rules of the CIMD authorization flow differ from the code (#193, audit of
2026-12-07). Facts checked in the code on the base:

- **Pending request.** `PendingRequest` (`src/auth/proxy/proxy.ts:172–182`)
  holds `clientId`, `redirectUri`, `redirectOmittable`, `state`,
  `codeChallenge`, `resource` and, for a CIMD client only, `cimdGrants`.
  `admit()` (`proxy.ts:1046–1120`) builds it from the authorize query and
  the client resolved by that request: `redirectOmittable` is true when the
  client's kept redirect URI list has exactly one entry, byte-identical to
  the request's `redirect_uri` (`proxy.ts:1065–1067`); `cimdGrants` is the
  resolved client's kept grants (`proxy.ts:1071`).
- **Kept grants order.** `src/auth/proxy/client-metadata.ts:181–186` builds the kept grants
  in the fixed order `authorization_code`, `refresh_token`, filtered by the
  document's `grant_types`, not in document order. The "same order" clause of
  BR-409 therefore never distinguishes two requests in practice.
- **Propagation.** The consent's `request` object is copied by reference into
  the pending upstream flow (`flows.set`, `proxy.ts:1320–1321`), and the
  callback copies the flow's `request` into the code (`proxy.ts:1546`,
  `codes.set`, `proxy.ts:1611–1612`). None of these is stored in the state
  file (`src/auth/proxy/store.ts` has no field for them).
- **Consent replacement (BR-409 v1).** `replaceConsent()`
  (`proxy.ts:1143–1152`) deletes the oldest live consent with the same cookie
  hash for which `sameRequest()` (`proxy.ts:275–287`) is true. `sameRequest()`
  compares the six fields BR-409 v1 names **and** `redirectOmittable`.
  Scenario: the client's document goes, between the first authorize request
  and the language switch, from one kept redirect URI to two (the document is
  fetched again once its freshness ends, BR-309). Every BR-409 field is equal,
  `redirectOmittable` is not, so the earlier consent stays pending and a new
  one is added, whereas BR-409 and `docs/oauth-proxy.md` ("replaces its
  pending consent") say it is replaced.
- **Redemption.** `codeRedirectMatches()` (`proxy.ts:290–297`) accepts an
  omitted `redirect_uri` only when the code's `redirectOmittable` is true, and
  a present one only when byte-identical to the code's `redirectUri`
  (BR-137 v3). `redeemCode()` issues a refresh token when the code's
  `cimdGrants` (or a registered client's grants) contain `refresh_token`
  (`proxy.ts:1841–1842`).
- **Snapshot (BR-308 v1).** BR-308 v1 says the pending consent, the pending
  upstream flow and the code each carry "kept redirect URIs, kept grants,
  whether `refresh_token` is kept, name". The code carries the selected
  redirect URI, `redirectOmittable` and `cimdGrants` only: not the kept URI
  list, not a separate refresh flag, not the name. The name (`client.name`)
  is used once, on the consent page rendered by the authorize request
  (`proxy.ts:1103`); `proxy.ts` passes it nowhere else.
- **No re-resolution.** The only call to the metadata layer's `resolve()` is
  in `authorizeCimd()` (`proxy.ts:1016`). The consent handler, the callback
  and the token endpoint never call it nor read the cache: at the token
  endpoint a CIMD client is the synthetic `cimdClient()` (`proxy.ts:1713–1723`,
  BR-310: no redirect URIs, both grants, method `none`, no name), after the
  origin check `acceptable()` (BR-136 v2), which reads the configuration, not
  the document. So "never re-resolved" holds on the base.

No incorrect grant has been shown: refresh eligibility is derivable from the
carried grants, and the existing test `BR-308 the snapshot taken at
authorization decides the refresh token` pins one direction.

Users affected: a user of a CIMD client (claude.ai, ChatGPT, Codex) who
switches the consent page language after the client's document changed its
redirect URI list; and readers of BR-308, whose snapshot list overstates what
is kept.

## Scope

- `sameRequest()` compares exactly the six BR-409 fields; `redirectOmittable`
  is no longer compared (BR-409 v2). The replacing consent keeps the
  `redirectOmittable` that `admit()` derives for it, carried unchanged to the
  flow and the code and used by redemption.
- BR-308 is versioned to name exactly the properties carried today and to
  state how refresh eligibility is derived (BR-308 v2). No storage, field or
  code path is added for it.
- Tests: the BR-409 v2 equality case in both directions (one kept URI to two,
  two to one), the unchanged different-grants, different-challenge, different-redirect and
  different-client cases,
  the BR-308 v2 carried properties, redemption from the snapshot when the
  document later changes or its fetch fails, and refresh eligibility in both
  directions. Tests first: the AC-01 and AC-02 tests fail on the base (the
  switch adds a consent instead of replacing it) and pass after the change;
  the AC-03 to AC-07 tests are characterization tests of current behaviour
  that already pass on the base and keep passing.
- Records prepared as pending (AGENTS.md §6): BR-409 v2 and BR-308 v2 files,
  `business-rules/README.md` (rows, counts), `docs/spec-index.md`,
  `capability-map.md`, `CHANGELOG.md` (Unreleased, Fixed), and two sentences
  in `docs/oauth-proxy.md` (the language switch and the CIMD section).

### Out of scope

- Storing the kept redirect URI list, a refresh flag or the name in the
  pending consent, flow or code (rejected, see Decisions).
- The document validation, filtering and the client used at authorization
  (BR-308 v1 first sentences, unchanged), the cache (BR-309), the token
  endpoint client (BR-310), BR-137 v3 redemption checks and order.
- The residual risk accepted in BR-409 v1 (a cross-site link with the
  victim's exact request deletes the victim's pending consent): unchanged.
  BR-409 v2 widens the replaced set only to consents whose `redirectOmittable`
  differs, which requires the client's document to change in between.
- Registered (DCR) clients: their redirect URI list does not change after
  registration, so `redirectOmittable` is equal whenever `clientId` and
  `redirectUri` are; BR-409 v2 changes nothing for them.
- The BR-409 "same order" clause: kept as written (harmless; see Context).
- A switch after the document stops keeping the selected `redirect_uri`: it
  gets the 400 `document` page and replaces nothing, while the earlier
  consent stays pending and completes under its snapshot. Acceptable: this
  is BR-308 v2 (later outcomes do not depend on the cache).
- The replacing consent's flag being more permissive than the replaced one
  (true after false): acceptable, because the user approves the new page,
  the bound redirect URI is identical, and the flag equals what a fresh
  authorize request without `lang` would produce.

## Business rules

- **BR-409 v2** — v1 holds, except for what "equal" compares. A live pending
  consent is replaced when its cookie hash matches and its pending request is
  equal to the new one in exactly these fields and no other: `clientId`,
  `redirectUri`, `state`, `codeChallenge`, `resource` and `cimdGrants`
  (strings compare with `===`; `state` and `cimdGrants` are equal when both
  are absent, or both present with the same values, `cimdGrants` in the same
  order). Whether the bound redirect URI may be omitted at redemption
  (BR-137 v3, the `redirectOmittable` flag) is not compared. The new consent
  carries its own flag, derived by the authorize request that creates it from
  the client it resolved; the pending upstream flow and the code carry that
  flag unchanged, and code redemption decides an omitted `redirect_uri` from
  it alone. Verified by: AC-01, AC-02, AC-03.
- **BR-308 v2** — v1 holds, except for the snapshot sentence, which becomes:
  the pending consent, the pending upstream flow and the authorization code
  each carry, from the client resolved by the authorize request that created
  the consent, exactly (a) the selected redirect URI (the request's
  `redirect_uri`, which matched a kept redirect URI), (b) whether that URI is
  byte-identical to the client's only kept redirect URI (true only when
  exactly one URI is kept; the BR-137 v3 omission condition), and (c) the
  kept grant types. The kept redirect URI list is used only by that authorize
  request (redirect match and (b)); the name is used only on the consent page
  that request renders; neither is carried. At code redemption a refresh
  token is issued exactly when (c) contains `refresh_token`. The client is
  never resolved again later in the flow (consent submission, callback, code
  redemption): none of them fetches the document or reads the cache, and none
  of their outcomes depends on what the cache then holds or on whether a
  fetch would now succeed. Verified by: AC-04, AC-05, AC-06, AC-07.

Cited, unchanged: BR-137 v3 (redemption order and the omission condition,
here fed by (b)), BR-309 v2 (freshness and refetch), BR-310 v1 (the CIMD
client at the token endpoint), BR-411 v1 (repeated consent POST, untouched by
replacement).

## Acceptance criteria

Shared definitions. Tests use `harness` (`tests/helpers/proxy.ts`) with
`origins` = `https://client.example.com` and a `FakeMetadata` port serving a
`cimdDocument` (`tests/helpers/cimd.ts`) with `Cache-Control: no-store`
(fresh 60 s, BR-309), redirect allowlist `CLAUDE`, `LOOPBACK`, `LOCALHOST`.
"One kept URI" is `redirect_uris` = [`CLAUDE`]; "two kept URIs" is
[`CLAUDE`, `LOOPBACK`]. Every authorize request uses `redirect_uri` =
`CLAUDE`, except the AC-03 different-redirect case. "Switch" is the consent page's switcher link followed with the
page's binding cookie after 61 s. "Complete" means: approve the consent (302
upstream), run the callback, obtain a code. "Fetches" is the port's call
count for the document URL.

- **AC-01** (BR-409 v2, BR-137 v3) — Given a consent obtained with one kept
  URI, and the document then serving two kept URIs, When the switch is
  followed, Then the response is 200, fetches is 2, exactly one consent is
  pending, a POST of the earlier consent identifier gets the 400 `consent`
  page, and the new consent completes; its code redeemed without
  `redirect_uri` gets 400 `invalid_grant` (the code stays unconsumed), and
  then redeemed with `redirect_uri` = `CLAUDE` gets 200. Verified by:
  `BR-409 v2 AC-01 a switch after the kept redirect URIs grow replaces the
  consent and the new flag forbids omission` in
  `tests/auth/proxy-language.test.ts`.
- **AC-02** (BR-409 v2, BR-137 v3) — Given a consent obtained with two kept
  URIs, and the document then serving one kept URI, When the switch is
  followed, Then fetches is 2, exactly one consent is pending, the earlier
  identifier gets the 400 `consent` page, and the new consent's code
  redeemed without `redirect_uri` gets 200. Verified by: `BR-409 v2 AC-02 a
  switch after the kept redirect URIs shrink to the selected one replaces the
  consent and the new flag allows omission` in
  `tests/auth/proxy-language.test.ts`.
- **AC-03** (BR-409 v2) — Given the existing cases, When the switch is
  followed after the document drops `refresh_token` from `grant_types`, or a
  request with the cookie and `lang` carries another `code_challenge`, Then a
  consent is added, none is deleted, and the earlier consent still completes
  (302); and with an unchanged document the earlier consent is replaced.
  Verified by: the existing test `BR-409 AC-05 cimdGrants and codeChallenge
  are compared` renamed `BR-409 v2 AC-03 cimdGrants and codeChallenge are
  compared`, assertions unchanged, in `tests/auth/proxy-language.test.ts`;
  the other `BR-409 AC-05 …` tests stay unchanged. And given a consent
  obtained with two kept URIs, When a request with the cookie and `lang`
  carries the same `state` and `code_challenge` but (a) `redirect_uri` =
  `LOOPBACK`, or (b) the `client_id` of a second CIMD document (another
  `https://client.example.com` URL served by the port whose document keeps
  [`CLAUDE`]), Then in each case a
  consent is added, none is deleted, and the earlier consent still completes
  (302). Verified by: `BR-409 v2 AC-03 redirectUri is compared` and
  `BR-409 v2 AC-03 clientId is compared` in
  `tests/auth/proxy-language.test.ts`.
- **AC-04** (BR-308 v2) — Given an authorize request for a document with two
  kept URIs and `grant_types` [`authorization_code`, `refresh_token`], When
  the consent is completed, with `proxyStateSnapshot` taken at three moments
  (the consent is deleted when posted and the flow at the callback): its
  `consents` after the authorize request, its `flows` after the approval and
  its `codes` after the callback, Then the `request` of the pending consent,
  of the pending flow and of the code each have exactly the keys `clientId`, `redirectUri`, `redirectOmittable`, `state`,
  `codeChallenge`, `resource`, `cimdGrants` (`state` when sent), with
  `redirectUri` = `CLAUDE`, `redirectOmittable` = false and `cimdGrants` =
  [`authorization_code`, `refresh_token`]; no value of them equals the
  document's `client_name` or `LOOPBACK`. Verified by: `BR-308 v2 AC-04 the
  consent, flow and code carry exactly the selected URI, the omission flag and
  the kept grants` in `tests/auth/proxy-cimd.test.ts`.
- **AC-05** (BR-308 v2, BR-137 v3) — Given a consent obtained with one kept
  URI, and a second authorize request without `lang` (no replacement) after
  61 s that refetches a document with two kept URIs (fetches 2, pending
  consents 2), When the first consent is completed and its
  code redeemed without `redirect_uri`, Then 200 and fetches is still 2. And
  given the converse (two kept URIs, then one), When the code is redeemed
  without `redirect_uri`, Then 400 `invalid_grant`, and with `redirect_uri` =
  `CLAUDE` then 200; fetches stays 2. Verified by: `BR-308 v2 AC-05 the
  omission flag of the authorize-time resolution decides redemption after the
  document changes` in `tests/auth/proxy-cimd.test.ts`.
- **AC-06** (BR-308 v2) — Given a request authorized with a document keeping
  `refresh_token`, then replaced in the cache by one without it, When the
  code is redeemed, Then the response has a `refresh_token`; and given a
  request authorized with `grant_types` [`authorization_code`], then replaced
  in the cache by one with both grants, When the code is redeemed, Then 200
  with no `refresh_token` member and no refresh family is created. Verified
  by: the existing `BR-308 the snapshot taken at authorization decides the
  refresh token` (unchanged) and `BR-308 v2 AC-06 refresh eligibility comes
  from the carried grants in both directions` in
  `tests/auth/proxy-cimd.test.ts`.
- **AC-07** (BR-308 v2) — Given a consent obtained with fetches 1, When the
  port is switched to a failure (`status` 404, not transient) and the clock
  advanced 61 s (the cached document no longer fresh), and a second
  authorize request for the same client gets 400 (fetches 2; the
  non-transient failure deletes the cache entry,
  `src/auth/proxy/client-metadata.ts`), and the first consent is then
  approved, the callback run and the code redeemed with `redirect_uri` =
  `CLAUDE`, Then each step succeeds (302, 302 with a code, 200) and fetches
  stays 2. Verified by: `BR-308 v2 AC-07 consent, callback and redemption
  never resolve the client again` in `tests/auth/proxy-cimd.test.ts`.

## Decisions

- **BR-409: compare only the rule's fields.** Chosen per the issue: the
  switch is a re-render of the same request, and the omission flag is a
  property derived from the client's current document, not part of the
  request the user consents to. Replacing keeps the store free of a stale
  consent (F-031 D-3). Rejected: keep comparing `redirectOmittable` and
  version BR-409 to list it (a document change between page and switch would
  leave two pending consents, against the switch's purpose); copy the earlier
  consent's flag into the new consent (the new consent was resolved from the
  current document; mixing two resolutions breaks BR-308's single snapshot).
  Accepted consequences: the new consent's flag may be more permissive than
  the replaced one, which is acceptable because the user approves the new
  page, the bound redirect URI is identical and the flag equals what a fresh
  authorize request without `lang` would produce; and a switch after the
  document stops keeping the selected `redirect_uri` gets the 400 `document`
  page while the earlier consent stays pending and completes under its
  snapshot, which is acceptable because BR-308 v2 makes later outcomes
  independent of the cache.
- **BR-308: version the rule to name what is carried.** Orchestrator
  decision for #193. The carried properties already give every
  later decision BR-308 v1 needs: the redirect check at redemption uses the
  selected URI and the flag, refresh eligibility uses the grants. Rejected:
  store the full documented snapshot (kept URI list, refresh flag, name) in
  the consent, flow and code — more transient state per pending request
  (up to 10 URIs and a 200-character name, times the store bounds) for no
  observed incorrect grant and no reader of those values after authorize.
- **No re-resolution stays a rule, not only an implementation fact.** It is
  what makes the snapshot meaningful; AC-07 pins it with a failing port and
  an expired cache.
- **AC-03 renames an existing test.** The assertions are kept; the rename
  ties it to the rule version it now verifies. No test is removed.

## Open questions

## Stress-test

Spec review 1 (`193-spec-review-1-claude`, four minor findings):

- **Minor — AC-04 snapshot timing.** The consent is deleted when posted and
  the flow at the callback, so one final snapshot cannot show all three.
  Retained: AC-04 reads `consents` after authorize, `flows` after approval
  and `codes` after the callback.
- **Minor — AC-05 second request.** It did not say the second request must
  not replace the first. Retained: it is an authorize request without
  `lang`, and pending consents is 2.
- **Minor — tests first.** The spec did not say which tests fail before the
  change. Retained: AC-01 and AC-02 fail on the base; AC-03 to AC-07 are
  characterization tests that pass on the base (Scope, Tests).
- **Minor — unstated consequences.** Retained: Out of scope and Decisions
  now state that a switch after the document stops keeping the selected
  `redirect_uri` gets the 400 `document` page while the earlier consent
  stays pending under its snapshot, and that the replacing consent's flag
  can be more permissive, each with why it is acceptable. The
  `src/auth/proxy/client-metadata.ts` path is written in full.

Decision pass 1 (`193-spec-decision-1-fable`, three minor findings):

- **Minor — BR-309 version.** BR-309 was cited as v1 while its active
  version is v2. Retained: cited as `BR-309 v2` here, in
  `business-rules/README.md` and in `docs/spec-index.md`.
- **Minor — AC-03 field coverage.** No test failed an implementation that
  dropped the `redirectUri` or `clientId` comparison of BR-409 v2. Retained:
  AC-03 adds a different-redirect case (`LOOPBACK`) and a second-client
  case, each adding a consent, deleting none, with the earlier consent still
  completing. Both are characterization tests that pass on the base, whose
  equality already compares both fields.
- **Minor — AC-07 refetch.** The test did not show that the client is
  resolved again after the failure. Retained: after the switch to the
  failure and 61 s, a second authorize request gets 400 with fetches 2 (the
  non-transient failure deletes the cache entry); the first consent then
  completes and fetches stays 2.
- **Minor — AC-03 second document** (193-spec-review-3-claude). Retained:
  the second CIMD document keeps [`CLAUDE`], so the request with
  `redirect_uri` = `CLAUDE` is admitted.
