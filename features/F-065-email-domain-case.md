---
id: F-065
title: Allowlisted e-mail domains match case-insensitively
ticket: "#192"
status: done
version: 1
---

# F-065 — Allowlisted e-mail domains match case-insensitively

This version was accepted on main `2158478` on 2026-12-09
([#192 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/192#issuecomment-7557419023)).

Author: Claude Opus 5.5 (effort unknown), spec phase, 2026-12-09.
Base: branch `feat/192-email-domain-case` (main `5fad575`).
IDs: F-065; BR-134 v2 and BR-100 v3 (version bumps); BR-023 v5, BR-138 v2,
BR-300 v1, BR-301 v1 and BR-487 v1 cited, unchanged; AC-01–AC-10. No new BR:
the match key is part of the BR-134 email match, and BR-100 v3 cites it. No
ADR: a comparison function, cheap to reverse. Next free IDs given on the base:
F-065, BR-489 (none allocated here).
Security-sensitive: yes (it changes which identities the e-mail allowlist
authorizes; see the #192 start comment).

## Context

In `proxy` mode the owner lists accounts in `OAUTH_ALLOWED_EMAILS`. Facts
checked in the code on the base:

- **Entry parsing** (`src/config-values.ts`). `email()` (lines 89–104)
  splits the entry on `@` and requires exactly two parts (no `@` in the
  local part, exactly one `@`), a nonempty local part of at most 64 UTF-8
  bytes whose dot-separated atoms each match
  `^[A-Za-z0-9!#$%&'+/=?^_\`{|}~-]+$` (ASCII only; no quoted local part,
  no empty atom), and a host of at most 253 bytes. `domain()` (lines 78–88)
  requires at least two labels, each `^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$`
  (ASCII LDH only: a U-label such as `exämple` is refused with
  `INVALID_VALUE`; an A-label `xn--…` is accepted as plain ASCII, with no
  IDN validation), and returns `value.toLowerCase()`. The stored entry is
  `${local}@${lowercased domain}`: the local part is kept exactly, the domain
  is lowercased; since the domain is ASCII LDH, `toLowerCase()` acts there as
  an ASCII `A`–`Z` → `a`–`z` mapping. The list is split on `,` and each
  entry trimmed (`trimAsciiListEntry`, line 71); the entry byte bound is 254
  (`EMAIL_ENTRY_MAX_BYTES`, `src/auth/proxy/token-budget.ts:6`, BR-023 v5).
- **Comparison sites** (every one found by `grep` for `oauthAllowedEmails`,
  `allowedEmails`, `emails.has`, `includes(identity.email` and `.email` in
  `src/`):
  1. `authorized()` in `src/auth/proxy/proxy.ts:1508–1515`, byte-exact
     `config.oauthAllowedEmails.includes(identity.email)` plus
     `identity.emailVerified === true`. Called at the callback
     (`proxy.ts:1598`, BR-134, `identity_refused`) and at refresh
     (`proxy.ts:1882`, BR-301, family revoked).
  2. `createAccessTokenValidator()` in `src/auth/access-token.ts:221` and
     `257–260`, byte-exact `new Set(options.allowedEmails).has(payload.email)`
     plus `payload.email_verified === true` (BR-100). Its only construction is
     `proxy.ts:523–533`, with `allowedEmails: config.oauthAllowedEmails`.
  - The delegate modes run no comparison: `src/http/handler.ts:191` refuses
    any `oauthMode` other than `proxy` at HTTP startup
    (`OAUTH_MODE_UNSUPPORTED`), and the validator has no other caller. The
    stdio transport has no authorization. `src/auth/proxy/store.ts`
    (lines 491, 544, 862–868) only stores and loads the e-mail.
- **Stored and emitted values.** The ID token's `email` is taken as is
  (`proxy.ts:1504`), stored as is in the family (BR-300, `proxy.ts:678–697`,
  `store.ts:868`), and copied as is into the access token's `email` claim
  when `jsonStringBytes(email)` ≤ `EMAIL_ALLOWANCE` = 256 (BR-138 v2,
  `proxy.ts:1745–1755`).

Consequence (the #192 observation): the entry `User@Example.COM` is stored as
`User@example.com`; a provider claim `User@Example.COM` is refused at the
callback (`identity_refused`, 302 `access_denied`) and would be refused at
the MCP endpoint (403 `identity`). The refusal fails closed; the workaround is
the subject allowlist. No test crosses the resolved configuration to the
proxy with a mixed-case domain.

Users affected: an owner whose provider reports an e-mail with uppercase
letters in the domain part.

## Scope

- One shared, pure match-key function, used by both comparison sites for the
  claim and for the entries (BR-134 v2, BR-100 v3).
- The callback and the refresh check (`authorized()`) and the bearer
  verifier (`createAccessTokenValidator()`) compare match keys.
- Tests: the function, the callback, the refresh, the verifier, and one
  end-to-end handoff through resolved configuration, callback, code, token,
  bearer admission and an MCP tool call.
- Records prepared as pending (AGENTS.md §6): `business-rules/README.md`
  (BR-100 v3 and BR-134 v2 rows, counts, next free F-066),
  `docs/spec-index.md`, `CHANGELOG.md` (Unreleased, Fixed, worded as a
  behaviour change: allowlisted e-mails now match when the provider's domain
  differs only in ASCII case) and the capability-map entry.
- Public docs that state the matching contract: `README.md` (the e-mail
  allowlist passage, "requires an exact address match") and
  `docs/deployment.md` ("E-mail entries require an exact address match"),
  rewritten to: the local part matches exactly, the domain matches
  ignoring ASCII case, a domain with any non-ASCII character never matches,
  and `email_verified` must be `true`.

### Out of scope

- Case-insensitive local parts (RFC 5321 §2.4: the local part is
  case-sensitive for the receiving host; the issue keeps it exact).
- IDN: no conversion between U-labels and A-labels, no Unicode case mapping
  or normalization (NFC/NFKC). A claim with a U-label domain never matches;
  an entry is always ASCII (BR-023 v5 unchanged).
- Trimming, quoted local parts, comments, `+` sub-addressing or any other
  e-mail canonicalization.
- Configuration parsing (BR-023 v5), the stored identity (BR-300), the token
  projection (BR-138 v2) and the token budget (BR-487 v1): unchanged.
- The subject allowlist.

## Business rules

- **BR-134 v2** — The proxy authorizes an identity by e-mail when `email` is a
  string, `email_verified` is the boolean `true`, and the match key of
  `email` is defined and equals the match key of an `oauthAllowedEmails`
  entry. **Match key** of a string `s`: undefined when `s` does not contain
  exactly one `@` (`s.indexOf("@") < 0` or `s.indexOf("@") !==
  s.lastIndexOf("@")`), or when the domain part (after the `@`) contains a
  code point above U+007F; otherwise the local part (before the `@`)
  unchanged, `@`, and the domain part with each `A`–`Z` (U+0041–U+005A)
  replaced by the letter 0x20 above it and every other character unchanged.
  `String.prototype.toLowerCase()`, `toLocaleLowerCase()` and any Unicode
  mapping are not used. The callback (`identity_refused`) and the refresh
  check of BR-301 apply this rule through the same function; the subject
  match, the refusal responses and the events are those of v1. The key is
  computed for comparison only: the stored identity and the emitted `email`
  claim are the provider's original string. Verified by: AC-01–AC-08, AC-10.
- **BR-100 v3** — The bearer verifier's e-mail match uses the BR-134 v2 match
  key: a token matches by e-mail when `email` is a string, `email_verified` is
  the boolean `true`, and the match key of `email` is defined and in the set
  of the entries' match keys, computed once when the validator is created
  with the same function; an entry whose key is undefined matches nothing.
  Check order, status 403 and reason `identity` are those of v2. Verified by:
  AC-02, AC-03, AC-06, AC-07, AC-09.

Cited, unchanged: BR-023 v5 (entries keep the local part, lowercase the
domain; ASCII only), BR-138 v2 (the emitted `email` is the stored string,
within 256 JSON bytes), BR-300 v1 (the stored identity), BR-301 v1 (refresh
re-checks "the F-010 rule used at the callback", hence BR-134 v2), BR-487 v1
(the email allowance in the token budget).

## Acceptance criteria

Shared definitions. "Entry list" is `OAUTH_ALLOWED_EMAILS` passed through
`configurationFor({ env })` (`tests/helpers/http.ts:80`), so every proxy-level
test uses the resolved configuration, not a hand-written list. Unless stated,
`OAUTH_ALLOWED_SUBJECTS` keeps the fixture's `user-1` and every ID token has
`sub` `other` (not allowlisted), so only the e-mail can authorize. A tool call
is the one used in `tests/http/token-budget.test.ts` (`useToken`:
initialize 200, `notifications/initialized` 202, `kdrive_info`
`{ file_id: 3 }` 200 with a non-error result). `\u212A` and `\u0130` are
JavaScript escapes for U+212A KELVIN SIGN (whose `toLowerCase()` is the
ASCII `k`) and U+0130; tests use those code points, never ASCII letters.

- **AC-01** (BR-134 v2, BR-023 v5) — Given the pure function, When it is
  applied, Then: `User@Example.COM` → `User@example.com`;
  `user@EXAMPLE.com` → `user@example.com`; `USER@example.com` →
  `USER@example.com` (local part kept); `user@xn--BCHER-KVA.example` →
  `user@xn--bcher-kva.example`; `user`, `""`, `a@b@example.com`,
  `"a@b"@example.com` → undefined; `user@\u212Adrive.test`,
  `user@EXÄMPLE.com`, `user@exämple.com` and `user@\u0130.test` (U+0130)
  → undefined; `üser@example.com` → `üser@example.com` (non-ASCII local
  part kept, it then matches no ASCII entry). And for every entry of a
  resolved list `User@Example.COM,a.b+c@SUB.Example.org,x@xn--BCHER-KVA.example`,
  the key equals the resolved entry (the function is idempotent on BR-023
  output). Verified by: `BR-134 v2 AC-01 match key lowercases only an ASCII
  domain and is undefined otherwise` in `tests/auth/email-match.test.ts`.
- **AC-02** (BR-134 v2, BR-100 v3) — the issue's acceptance. Given
  `httpFixture` (`tests/helpers/http.ts:145`) with `OAUTH_ALLOWED_EMAILS` =
  `User@Example.COM`, When `oauthLogin` runs with claims `sub` `other`,
  `email` `User@Example.COM`, `email_verified` `true`, and the access token
  is used for a tool call, Then a code is issued, the token response is 200,
  the decoded access token's `email` is exactly `User@Example.COM` and
  `email_verified` is `true`, and every MCP step succeeds. And Given the same
  configuration and the `harness` callback path, When the claim is
  `user@Example.COM` (local part in another case) with `email_verified`
  `true`, Then 302 with `error=access_denied`, no `code`, and an
  `identity_refused` event. Verified by: `BR-134 v2 BR-100 v3 AC-02 a
  mixed-case allowlisted email logs in and calls a tool; another local-part
  case is refused` in `tests/http/email-domain-case.test.ts`.
- **AC-03** (BR-134 v2, BR-100 v3, BR-138 v2) — handoff at the boundary.
  Given `httpFixture` with `OAUTH_ALLOWED_EMAILS` = `E254` (local part `a` ×
  64, `@`, domain `b` × 63 `.` `c` × 63 `.` `d` × 56 `.test`: 254 bytes, the
  BR-023 entry bound), When `oauthLogin` runs with `email` = `E254` with the
  domain in uppercase (`B` × 63 … `.TEST`) and `email_verified` `true`, the
  access token is used for a tool call, then a `refresh_token` grant
  rotates and the new access token is used for a tool call, Then both token
  responses are 200, both access tokens carry `email` byte-equal to the
  uppercase claim (`jsonStringBytes` = 256) and `email_verified` `true`, both
  are at most 4,096 bytes, and every MCP step succeeds. Verified by:
  `BR-134 v2 BR-100 v3 AC-03 an uppercase-domain claim at the entry bound
  passes callback, token, bearer admission and refresh` in
  `tests/http/email-domain-case.test.ts`.
- **AC-04** (BR-134 v2) — Given `harness` (`tests/helpers/proxy.ts:248`)
  with `emails` from a resolved `OAUTH_ALLOWED_EMAILS` = `user@example.com`,
  When the callback receives each claim with `email_verified` `true`, Then:
  `user@EXAMPLE.com` and `user@Example.Com` → a code; `User@example.com`,
  `user@example.com.`, `user@example.co`, ` user@example.com`, `user`,
  `user@@example.com`, `user@example.com@example.com` and the array
  `["user@EXAMPLE.com"]` (a non-string claim is never coerced) → 302
  `access_denied`, no code, `identity_refused`. And Given `harness` with the
  raw, unresolved entries `bad` and `x@\u212Adrive.test` (U+212A KELVIN SIGN;
  keys undefined), When the callback receives the claims `bad` and
  `x@\u212Adrive.test`, each with `email_verified` `true`, Then each → 302
  `access_denied`, no code (two undefined keys never match). And as
  a positive control, Given the raw entry `x@Kdrive.test` (ASCII `K`, key
  `x@kdrive.test`), When the claim is `x@kDRIVE.test` with `email_verified`
  `true`, Then a code is issued. Verified by: `BR-134 v2 AC-04
  domain case is ignored at the callback; local part, malformed and other
  addresses are refused` in `tests/auth/proxy-callback.test.ts`.
- **AC-05** (BR-134 v2) — fail closed on non-ASCII domains. Given `harness`
  with resolved entries `user@kdrive.test,user@example.com`, When the callback
  receives `user@\u212Adrive.test`, `user@\u212ADRIVE.test`,
  `user@exämple.com`, `user@EXÄMPLE.com` and, as a control,
  `user@KDRIVE.test` (ASCII), each with `email_verified` `true`, Then only
  the control yields a code; the four others give 302 `access_denied` and
  `identity_refused`. Verified by: `BR-134 v2 AC-05 a non-ASCII domain never
  matches, including one whose Unicode lowercase is ASCII` in
  `tests/auth/proxy-callback.test.ts`.
- **AC-06** (BR-134 v2, BR-100 v3) — `email_verified` still gates. Given
  `harness` with resolved entry `user@example.com`, When the callback
  receives `user@EXAMPLE.com` with `email_verified` `"true"`, `false`, or
  absent, Then each gives 302 `access_denied` and no code. And Given a
  validator created with `allowedEmails: ["user@example.com"]` and no
  matching subject, When tokens with `email` `user@EXAMPLE.com` and
  `email_verified` `true` / `"true"` / absent are validated, Then the first
  is accepted with identity (`iss`, `sub`) and the others are rejected with
  403 `identity`. Verified by: `BR-134 v2 AC-06 email_verified other than
  true is refused whatever the domain case` in
  `tests/auth/proxy-callback.test.ts` and `BR-100 v3 AC-06 the verifier
  matches the domain case-insensitively and still requires boolean
  email_verified` in `tests/auth/access-token.test.ts`.
- **AC-07** (BR-100 v3) — verifier keys. Given a validator created with
  `allowedEmails: ["User@EXAMPLE.com", "bad", "x@\u212Adrive.test"]` and no
  matching subject, When signed tokens with `email_verified` `true` and
  `email` `User@example.COM`, `user@example.com`, `bad`, `x@kdrive.test`,
  `x@\u212Adrive.test` and the non-string `email` `["User@example.COM"]` are
  validated, Then only
  `User@example.COM` is accepted; every other is 403 `identity`. Verified by:
  `BR-100 v3 AC-07 entries and claims are compared by match key; entries
  without a key match nothing` in `tests/auth/access-token.test.ts`.
- **AC-08** (BR-134 v2, BR-301 v1) — refresh path. Given `harness` with a
  store, resolved entry `user@example.com`, and a family created by a
  callback with `email` `user@EXAMPLE.com`, `email_verified` `true`, When the
  refresh token is redeemed, Then the grant is 200; and When the proxy is
  reopened on the same store with the entry `other@example.com` and the
  rotated refresh token is redeemed, Then 400 `invalid_grant` with one
  `refresh_family_revoked` event. Verified by: `BR-134 v2 AC-08 refresh
  re-authorizes a stored mixed-case domain by match key` in
  `tests/auth/proxy-refresh.test.ts`.
- **AC-09** (BR-100 v3) — one function. Given the source, When
  `src/auth/proxy/proxy.ts` and `src/auth/access-token.ts` are read, Then
  both import the match-key function from one module and neither contains
  another e-mail comparison (`includes(identity.email`,
  `emails.has(payload.email)` on raw strings). Verified by:
  `grep -rnE "includes\(identity\.email|emails\.has\(payload\.email" src/`
  returns nothing, and `grep -n "email-match" src/auth/access-token.ts
  src/auth/proxy/proxy.ts` finds exactly one import in each file; AC-02 and
  AC-03 exercise both sites through one configuration.
- **AC-10** (BR-134 v2, public docs) — Given the repository, When
  `grep -n "exact address match" README.md docs/deployment.md` runs, Then it
  returns nothing, and both files state the BR-134 v2 rule (exact local
  part, ASCII-case-insensitive domain, non-ASCII domain never matches,
  `email_verified` `true`). Verified by: that command and the PR review.

## Handoffs

**Configuration → callback / refresh → store → token → verifier.**

- **Producers:** `email()` (`src/config-values.ts:89`) produces the entries
  (ASCII, local exact, domain lowercased); the upstream ID token produces the
  claim, kept as the original string in the identity (`proxy.ts:1504`), the
  family (BR-300) and the access token (BR-138 v2).
- **Transformation:** none on the stored or emitted values. Each consumer
  derives the match key from the original string, with the one shared
  function, at comparison time.
- **Consumers:** `authorized()` (callback, refresh) and the verifier
  (bearer admission).
- **Joint invariant, in the consumers' terms:** for a string `email` with
  `email_verified` `true`, the callback authorizes it by e-mail iff the
  verifier admits a token carrying that same string by e-mail, under the
  same entry list. It holds because both apply the same pure function to the
  same original bytes and to the same entries (the entries' keys equal the
  entries, AC-01). An authorizing claim has a key equal to an entry, hence
  the same UTF-8 length as that entry (the mapping is one ASCII byte to one
  ASCII byte, the local part is unchanged) and the same JSON escapes (the
  domain is LDH, the local part is identical), so `jsonStringBytes(email)` =
  `jsonStringBytes(entry)` ≤ 256: the claim is always emitted (BR-138 v2) and
  BR-487's email allowance, computed on entries, still covers it. No size
  accounting changes.
- **When the invariant cannot hold:** a claim with no key, or with a key
  not in the list, is refused at the callback, is revoked at refresh, and is
  refused 403 at the verifier; nothing is authorized that the list does not
  contain under the key. A family authorized by subject keeps its original
  e-mail; whether it also matches by e-mail does not change any outcome.
- **AC through the real path:** AC-03 (boundary length, uppercase domain,
  code and refresh) and AC-02.

## Decisions

- **Domain-only ASCII folding, local part exact.** Chosen per the issue and
  RFC 5321 §2.4 (domains are case-insensitive, local parts may not be).
  Rejected: lowercasing the whole address (would authorize `User@…` for an
  entry `user@…`, a different mailbox for some providers).
- **Exactly one `@`, otherwise no key.** Entries never contain more than one
  `@` (`email()` refuses it, and atoms exclude `@`), so a claim with zero or
  several `@` can never equal an entry under any split. Refusing it
  explicitly avoids choosing between first and last `@`. Rejected: split at
  the last `@` (RFC quoted local parts), since entries cannot express them.
- **ASCII mapping, non-ASCII domain → no key.** `toLowerCase()` maps U+212A
  KELVIN SIGN to `k` and U+0130 to `i̇`; a provider-asserted Unicode domain
  could then match an ASCII entry it does not name. Refusing any non-ASCII
  domain is fail closed and costs nothing: entries are ASCII-only. Rejected:
  `toLowerCase()`; IDNA/UTS #46 mapping (a new dependency and a policy
  decision outside the issue).
- **Entries keyed through the same function.** The configuration already
  stores keys, but the verifier is a reusable module whose callers could pass
  raw entries; keying both sides with one function makes the invariant local.
- **The original claim is stored and emitted.** Rejected: emitting the key in
  the token (changes BR-138 v2's "copied from the ID token" and the claim a
  client may display, for no authorization gain).
- **New module `src/auth/email-match.ts`** exporting the function, imported by
  `src/auth/access-token.ts` and `src/auth/proxy/proxy.ts`. Rejected: putting
  it in `src/config-values.ts` (the auth modules would depend on
  configuration parsing).

- **Compatibility.** The authorized set widens only to claims that differ
  from an allowlist entry in the ASCII case of the domain; every claim that
  matched before still matches, and no claim with a different local part,
  a non-ASCII domain or `email_verified` other than `true` is admitted.
  Residual risk, accepted: a provider that lets two accounts hold verified
  addresses differing only in domain case (domains are case-insensitive in
  DNS, so both name the same mail domain). Rolling back to the exact match
  revokes such families at their next refresh (fail closed).

## Open questions

None.

## Stress-test

Review `192-spec-review-1-claude` (approve, three minor findings), all
retained:

1. AC-04 adds raw, unresolved entries `bad` and `x@Kdrive.test` at the
   callback, so two undefined match keys can never authorize.
2. AC-09 is verified by two named `grep` commands, re-runnable on `main`.
3. Scope lists the pending record updates.

Decision pass `192-spec-decision-1-fable` (changes: two major, two minor),
all retained:

1. AC-04 used an ASCII `K` where U+212A was meant, so its key was defined
   and the expected refusal contradicted BR-134 v2. It now writes
   `x@\u212Adrive.test` as AC-07 does, and adds an ASCII positive control.
2. The public docs (`README.md`, `docs/deployment.md`) that promise an
   exact match join the scope with the new wording; a Compatibility
   decision states the widening and its accepted residual risk; the
   changelog line is worded as a behaviour change.
3. AC-09's first `grep` gains `-r`, so it really scans `src/`.
4. AC-04 and AC-07 name a non-string claim (an array) that must be
   refused, pinning the string gate against coercion.

Review `192-spec-review-2-claude` (approve, one minor finding), retained:
the AC-04 positive control states `email_verified` `true`.

Decision pass `192-spec-decision-2-fable` (approve, two minor findings),
both retained: the array claim moved to the first AC-04 clause, whose
resolved entry `user@example.com` a coerced claim would match, so the
refusal really pins the string gate; AC-10 checks the public-doc rewrite
with a re-runnable command.
