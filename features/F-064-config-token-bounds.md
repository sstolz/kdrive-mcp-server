---
id: F-064
title: Issued access tokens always fit bearer admission
ticket: "#191"
status: done
version: 1
---

# F-064 — Issued access tokens always fit bearer admission

Author: Claude Opus 5.5 (effort unknown), spec phase, 2026-12-08.
Base: branch `feat/191-config-token-bounds` (main `a791e62`).
IDs: F-064; BR-487 v1 and BR-488 v1 (new); BR-133 v3, BR-138 v2 and BR-023
v5 (version bumps); BR-134, BR-158 v1, BR-296, BR-300, BR-301 and BR-305 cited,
unchanged;
AC-01–AC-12. No ADR: a startup check, an identity bound and a claim
projection, all cheap to reverse. Next free IDs checked on the base
(`business-rules/`, `docs/spec-index.md`): F-064, BR-487.

## Context

This version was accepted on main `80a5166` on 2026-12-09
([#191 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/191#issuecomment-7549089883)).

In `proxy` mode the server issues its own access tokens (BR-138, `issue()` in
`src/auth/proxy/proxy.ts`) and then admits them on the MCP endpoint (BR-158,
`authenticate()` in `src/http/handler.ts`). Admission refuses, before the
verifier, a bearer longer than `MAX_TOKEN_BYTES` = 4,096 bytes
(`src/http/limits.ts`) with 401 `invalid_token`. Nothing ties the producer to
that limit: the configuration admits `publicUrl`, `oauthAudience` and
`oauthIssuer` of 4,096 bytes each (`src/config-values.ts`, `stringBounds`),
and the upstream identity is only partly bounded. A configuration or an
identity can therefore yield a token endpoint 200 whose token the same server
answers with 401. Separately, `OAUTH_ALLOWED_SUBJECTS` entries of up to 1,024
bytes are accepted (`entryBounds`), while proxy mode accepts only an upstream
`sub` of at most 255 bytes (BR-133): such an entry can never match.

Facts checked in the code on the base (jose behaviour read in jose 6.2.17
`dist/webapi`; the pinned 6.2.12 was not inspected, AC-01–AC-03 measure the
real output):

- **Header.** `signAccessToken` (`src/auth/proxy/keys.ts`) sets
  `{"alg":"ES256","typ":"at+jwt","kid":<kid>}`. The `kid` is an RFC 7638
  SHA-256 thumbprint in base64url: always 43 characters. The header JSON is
  82 bytes, 110 in base64url.
- **Signature.** ES256 in JWS form is 64 bytes, 86 in base64url.
- **Compact token.** `base64url(header) "." base64url(payload) "."
  base64url(signature)`, unpadded. For a payload of `P` bytes the token has
  `198 + ceil(4P/3)` bytes, all ASCII. 4,096 is reached at `P` = 2,923;
  `P` = 2,924 gives 4,097.
- **Payload encoding.** jose encodes the claims with
  `TextEncoder.encode(JSON.stringify(claims))`. `JSON.stringify` emits
  non-ASCII characters as raw UTF-8 (not `\uXXXX`), escapes `"` and `\` as two
  bytes, control characters U+0000–U+001F as two (`\n` etc.) or six bytes
  (`\u0001`), and lone surrogates as six bytes (`\ud800`). Write
  `cs(v)` for `Buffer.byteLength(JSON.stringify(v))`: the bytes a string claim
  value occupies, quotes included. `cs(v) ≥ Buffer.byteLength(v) + 2` always;
  for a value of `n` UTF-8 bytes the worst case is `6n + 2` (control
  characters).
- **Claim order and fixed members.** `iss`, `sub`, `upstream_iss`, `aud`,
  `client_id`, `iat`, `exp`, `jti`, then optionally `email` and
  `email_verified`. `iat` and `exp` are integers of 10 digits for any clock
  between 2001-09-09 and 2286-11-20; `jti` is 16 random bytes in base64url
  (22 characters). With those, every byte of the payload outside the five
  string values `iss`, `sub`, `upstream_iss`, `aud`, `client_id` is fixed:
  116 bytes. The optional members add `9 + cs(email)` and
  `18 + cs(email_verified)` bytes.
- **`iss`, `aud`, `upstream_iss`** are the BR-296 binding strings
  (`stateBinding()`): `canonical(publicUrl)`, `oauthAudience ?? publicUrl`
  and `canonical(oauthIssuer)`. The configuration forces `oauthAudience` to
  equal `publicUrl`. These are WHATWG serializations: ASCII (non-ASCII is
  percent-encoded or Punycode), no control character, no `\`; a `"` can
  survive in a host (`new URL('https://a"b.example/x').href` keeps it), so
  `cs` can exceed length + 2. The configured byte bound (4,096) applies to
  the raw value before canonicalization; percent-encoding can triple
  non-ASCII bytes, so the canonical value may exceed 4,096 bytes.
- **`client_id`** is either a registered client ID (`random(32)`, 43
  base64url characters; the store accepts only `^[A-Za-z0-9_-]{43}$`), so
  `cs` = 45; or a CIMD URL (BR-305: at most 1,024 bytes, equal to its own
  WHATWG `href`, origin in `oauthAllowedClientIdOrigins`, whose host labels
  are lowercase LDH). Its path is percent-encoded and its host has no `"`, so
  `cs` ≤ 1,026. A CIMD client ID is refused at the token endpoint unless it is
  acceptable now (BR-305 requires a nonempty origin list), so with no origin
  configured every issued `client_id` has `cs` = 45.
- **`sub`** comes from the upstream ID token. BR-133 v2 bounds it to 255 UTF-8
  bytes but not its characters, so `cs(sub)` can reach 6 × 255 + 2 = 1,532.
- **`email`** (only when `oauthAllowedEmails` is nonempty and the ID token's
  `email` is a string) and **`email_verified`** (any JSON value the ID token
  carries, whenever defined) are unbounded except by the 65,536-byte upstream
  token response (`UPSTREAM_MAX_BYTES`). The identity stored with a code or a
  family keeps them as received (BR-300 stores `email_verified` as JSON
  text). Neither can authorize a value outside the allowlists: an email
  authorizes only when it equals an `oauthAllowedEmails` entry (at most 254
  ASCII bytes, no `"` or `\`, so `cs` ≤ 256) and `email_verified === true`,
  both at the callback (BR-134) and in the verifier
  (`src/auth/access-token.ts`).
- **Subjects outside proxy mode.** `oauthAllowedSubjects` also feeds the
  `delegate` and `delegate-static` verifiers (`createAccessTokenValidator`),
  which put no length bound on `sub`. The 1,024-byte entry bound is
  meaningful there.

Hence no static bound exists today: `email` and `email_verified` alone can
exceed 4,096 bytes, and a worst-case `sub` plus a worst-case email leave no
room even for empty URLs. The ticket must bound the identity part of the
token as well as the configuration part.

Affected: operators of `proxy` mode with long public or issuer URLs, a CIMD
origin, or an email allowlist; users whose upstream identity carries unusual
`sub`, `email` or `email_verified` values. Other modes issue no token and are
not affected, except that they keep their current subject bound.

Security classification (for the orchestrator): BR-133 v3 tightens the
acceptance of the upstream ID token (one more refusal, no loosening) and
BR-138 v2 removes claims that cannot authorize; no check is added to
`redeemCode()` or `redeemRefresh()`. See Open questions.

## Scope

- BR-487 v1 (new): the byte budget of an issued access token, computed by a
  pure function, and the startup refusal of a `proxy`-mode configuration
  that cannot fit it.
- BR-488 v1 (new): in `proxy` mode, the startup refusal of an
  `oauthAllowedSubjects` entry that BR-133 v3 can never accept.
- BR-133 v3: the upstream `sub` is accepted only when `cs(sub)` ≤ 257.
- BR-138 v2: `email` is emitted only when `cs(email)` ≤ 256, and
  `email_verified` only beside it and only when boolean.
- BR-023 v5: records BR-487 and BR-488 as configuration bounds.
- Code: a pure module (proposed `src/auth/proxy/token-budget.ts`) exporting
  the BR-487 function and constants, used by the configuration check
  (`validateAuthenticatedHttp` in `src/config-values.ts`) and by the tests;
  the BR-133 v3 check in `verifyIdToken`; the BR-138 v2 projection in
  `issue()`.
- Test-only seams: `browserLogin` (`tests/helpers/http.ts`) gains an optional
  upstream issuer, used for the fake discovery document
  (`upstreamMetadata({ issuer, ... })`) and the ID token `iss`;
  `FixtureOptions` gains an optional `clientMetadataSeam` passed to
  `HttpHandlerOptions`.
- Docs: `docs/oauth-proxy.md` states the budget, its inputs and the
  diagnostic; the subject bound in proxy mode. Records prepared as pending
  (AGENTS.md §6): BR-487, BR-488, the BR-133, BR-138 and BR-023 versions,
  capability-map, changelog (Fixed, plus a Changed line with an upgrade
  note, see Compatibility) and spec-index lines.
- The `email` allowance of BR-138 v2 is computed as the `oauthAllowedEmails`
  entry bound plus 2, from one exported constant shared by
  `src/config-values.ts` and the budget module, so raising the entry bound
  raises the allowance and the budget together.

### Out of scope

- The 4,096-byte admission limit (BR-158 v1) and every BR-138 claim other
  than `email` and `email_verified`: unchanged.
- Any check or refusal on the grant path (`redeemCode()`, `redeemRefresh()`):
  none is added. The BR-138 v2 projection there is a pure transformation of
  the claims that never refuses and changes no state.
- `delegate` and `delegate-static` modes: no budget, subject entries keep the
  1,024-byte bound.
- Families and codes stored before this version: not rewritten, not purged
  (see Decisions, residual risk).
- `iat` values of 11 digits or more (after 2286-11-20).
- The verifier's handling of `email` (unchanged).

## Business rules

- **BR-487 v1** — In `proxy` mode, with `cs(v)` the UTF-8 byte length of
  `JSON.stringify(v)`, configuration loading computes
  `Pmax = 116 + cs(issuer) + cs(audience) + cs(upstreamIssuer) + C + 257 + E`,
  where `issuer`, `audience` and `upstreamIssuer` are the BR-296 binding
  strings of the effective configuration, `C` is 1,026 when
  `oauthAllowedClientIdOrigins` is nonempty and 45 otherwise, and `E` is 288
  when `oauthAllowedEmails` is nonempty and 0 otherwise; and
  `Tmax = 198 + ceil(4 × Pmax / 3)`. When `Tmax` > 4,096 (equivalently
  `Pmax` > 2,923) loading fails with `LIMIT_EXCEEDED`, naming `oauthIssuer`
  when `cs(upstreamIssuer)` > `cs(issuer)` + `cs(audience)` and `publicUrl`
  otherwise; the process writes `Configuration error [LIMIT_EXCEEDED]
  (<setting>).` to stderr and exits 1. The check runs at the end of
  `validateAuthenticatedHttp`, after BR-488 and before `requireCredentials`. Invariant:
  under an accepted configuration, every access token the proxy issues
  (authorization code or refresh) for an identity accepted under BR-133 v3,
  with `exp` < 10^10, is at most 4,096 bytes, so BR-158 never refuses it for
  its length. The one accepted exception is the residual risk in Decisions
  (families stored before BR-133 v3). Verified by: AC-01–AC-06, AC-11,
  AC-12.
- **BR-488 v1** — In `proxy` mode, configuration loading fails with
  `LIMIT_EXCEEDED` naming `oauthAllowedSubjects` when an
  `oauthAllowedSubjects` entry has `cs(entry)` > 257, the bound of BR-133 v3.
  The check runs at the end of `validateAuthenticatedHttp`, after the
  existing `proxy`-mode checks, before BR-487 and before `requireCredentials`. In `delegate` and `delegate-static` modes the
  BR-023 entry bound of 1,024 bytes applies alone. Verified by: AC-07, AC-08.
- **BR-133 v3** — v2 holds, except that the upstream `sub` must also satisfy
  `cs(sub)` ≤ 257 (a nonempty string of at most 255 UTF-8 bytes in which
  every JSON escape counts against the same allowance). A `sub` that fails it
  is rejected like every other ID-token failure: a client redirect with
  `error=server_error` and no code. Verified by: AC-01, AC-02, AC-09.
- **BR-138 v2** — v1 holds, except for the optional members. `email` is
  present only when the email allowlist is nonempty, the identity's email is
  a string and `cs(email)` ≤ 256. `email_verified` is present only when
  `email` is present and the identity's `email_verified` is `true` or
  `false`, and then equals it. The projection applies to every issuance,
  from a code or a refresh, including families stored before v2; the stored
  identity is not changed. Verified by: AC-01, AC-02, AC-10, AC-12.

BR-134 and BR-301 (authorization on the stored identity), BR-158 v1
(4,096-byte admission), BR-296 (binding strings), BR-300 (stored identity)
and BR-305 (CIMD client ID syntax) apply unchanged. BR-023 v5 adds
the bounds of BR-487 and BR-488 to the configuration bounds.

Derivation of the constants (all checked in the code, see Context): 198 =
110 (header) + 86 (signature) + 2 (dots); 116 = fixed payload bytes with
10-digit `iat`/`exp` and a 22-character `jti`; 257 = the `sub` allowance;
1,026 / 45 = the largest `cs(client_id)` with / without CIMD; 288 =
`,"email":` (9) + 256 + `,"email_verified":` (18) + `false` (5).

Budget room for the three binding strings, `cs(issuer) + cs(audience) +
cs(upstreamIssuer)` ≤ 2,923 − 116 − 257 − C − E:

| CIMD origins | Email allowlist | Room (bytes) | Longest equal URLs (bytes each) |
| --- | --- | --- | --- |
| empty | empty | 2,505 | 833 |
| empty | nonempty | 2,217 | 737 |
| nonempty | empty | 1,524 | 506 |
| nonempty | nonempty | 1,236 | 410 |

## Acceptance criteria

Shared definitions. "Boundary sub" `SUB257`: the characters `"`, `\` and
`é` followed by `x` × 249, so `Buffer.byteLength` is 253 and `cs` is 257
(each escape costs one byte of the allowance). "Boundary email" `EMAIL256`:
`"é` followed by `x` × 238 and `@example.com`, 253 UTF-8 bytes and `cs` 256
(not an allowlisted address). Short values: sub `user-1`, email `user@example.com`.
Each token assertion decodes the payload with `Buffer.from(part,
"base64url")` and checks `Buffer.byteLength(token)`. A tool call is
`kdrive_info` `{ file_id: 3 }` on the navigation fixture, answered 200 with a
result that is not an error.

- **AC-01** (BR-487 v1, BR-158 v1, BR-133 v3, BR-138 v2) — Given
  `httpFixture` in proxy mode with `MCP_PUBLIC_URL` = `https://mcp.test/mcp`,
  `OAUTH_ALLOWED_SUBJECTS` = `SUB257`, `OAUTH_ALLOWED_EMAILS` =
  `someone@example.com`, no CIMD origin, and `OAUTH_ISSUER` =
  `https://idp.test/` + `a` × 2,154 (2,171 bytes, so `Pmax` = 2,923), When
  `oauthLogin` runs with the upstream issuer set to that value and ID-token
  claims `sub` `SUB257`, `email` `EMAIL256`, `email_verified` `false`, the
  token is used to `open` an MCP session and call the tool, and then a
  `refresh_token` grant rotates the refresh token and the new access token
  opens a session and calls the tool, Then both token responses are 200,
  both access tokens are exactly 4,096 bytes and carry `email` and
  `email_verified: false`, the refresh response carries a new refresh token,
  every initialize is 200, each `notifications/initialized` 202 and each
  tool call 200 without error. And When, under the same configuration, a
  second `oauthLogin` runs with `sub` `SUB257`, an `email` with `cs` = 257
  and `email_verified` the string `"false"`, followed by the same MCP steps
  and a refresh, Then both access tokens carry neither `email` nor
  `email_verified`, are at most 4,096 bytes, and every MCP step succeeds.
  Verified by: `BR-487 AC-01 a boundary token
  from a code and from a rotated refresh opens MCP and calls a tool` in
  `tests/http/token-budget.test.ts`.
- **AC-02** (BR-487 v1, BR-158 v1, BR-305) — Given the `listening()`
  composition (`tests/helpers/http.ts`) with `clientMetadataSeam`
  (`scriptedResolver`, `allowEveryAddress`, the CIMD test CA) and a
  `startDocumentServer` document server (`tests/helpers/cimd.ts`), proxy
  mode with `MCP_PUBLIC_URL` = `https://mcp.test/mcp`,
  `OAUTH_ALLOWED_CLIENT_ID_ORIGINS` = the document server origin,
  `OAUTH_ALLOWED_SUBJECTS` = `SUB257`, no email allowlist, and
  `OAUTH_ISSUER` = `https://idp.test/` + `a` × 1,461 (1,478 bytes, so
  `Pmax` = 2,923), When a CIMD client whose ID is a 1,024-byte URL on that
  origin authorizes, consents and logs in with `sub` `SUB257` and an ID-token
  `email` `user@example.com`, redeems the code, refreshes once, and each
  access token opens a session and calls the tool, all over sockets
  (`exchange`), Then both access tokens are exactly 4,096 bytes, carry the
  1,024-byte `client_id` and no `email` or `email_verified`, and every MCP
  step succeeds as in AC-01. Verified by: `BR-487 AC-02 a CIMD boundary
  token over sockets opens MCP and calls a tool` in
  `tests/http/token-budget.test.ts`.
- **AC-03** (BR-487 v1, BR-158 v1) — Given the default `httpFixture`
  (short URLs, sub `user-1`) with `OAUTH_ALLOWED_EMAILS` =
  `user@example.com`, When `oauthLogin` runs with `email`
  `user@example.com` and `email_verified` `true`, then a refresh, each token
  opening a session and calling the tool, Then each token is at most 4,096
  bytes and equals `198 + ceil(4P/3)` bytes where `P` is its decoded payload
  length, the payload holds `email` and `email_verified: true`, and every
  MCP step succeeds. Verified by: `BR-487 AC-03 short values issue a token
  of the predicted length that opens MCP`.
- **AC-04** (BR-487 v1, refusal) — Given the configuration of AC-01 with one
  more `a` in `OAUTH_ISSUER`, and separately that of AC-02 with one more
  `a`, When `loadConfiguration` runs, Then each rejects with a
  `ConfigurationError` `{ code: "LIMIT_EXCEEDED", setting: "oauthIssuer" }`;
  and When `main` starts with the first of them, Then it writes
  `Configuration error [LIMIT_EXCEEDED] (oauthIssuer).` to stderr, exits 1
  and opens no listener. Verified by: `BR-487 AC-04 one byte over the budget
  refuses startup` in `tests/config.test.ts` (the `main` part with the
  existing `tests/helpers/main.ts` harness).
- **AC-05** (BR-487 v1, setting named) — Given proxy mode with no CIMD
  origin, no email allowlist, `OAUTH_ISSUER` = `https://idp.test` and
  `MCP_PUBLIC_URL` = `https://mcp.test/` + `a` × 1,224 (1,241 bytes), When
  loading runs, Then it succeeds; When `MCP_PUBLIC_URL` has one more `a`,
  Then it fails with `LIMIT_EXCEEDED` naming `publicUrl`. Verified by:
  `BR-487 AC-05 the refusal names publicUrl when the public URL dominates`
  in `tests/config.test.ts`.
- **AC-06** (BR-487 v1, canonical and escaped values) — Given proxy mode as
  in AC-05 with `MCP_PUBLIC_URL` = `https://mcp.test/mcp`, When
  `OAUTH_ISSUER` is `https://idp.test/` followed by n `é` characters, whose
  raw length is within 4,096 bytes but whose percent-encoded canonical form
  counts 6 bytes each (`Pmax` = 481 + 6n), Then with n = 408 (`Pmax` 2,929,
  the smallest count over 2,923) loading fails with `LIMIT_EXCEEDED` naming
  `oauthIssuer`, and with n = 407 (`Pmax` 2,923) it succeeds; the test
  derives n from the BR-487 function and asserts these values. The binding
  strings the check measures are the result of `stateBinding()` itself
  (see Handoffs). And When the public URL's host contains
  a `"` (`https://mc"p.test/mcp`), Then `cs` counts it as two bytes: the pure
  function's `Pmax` equals the payload length of a token signed by
  `signAccessToken` with those binding strings and the worst-case values.
  Verified by: `BR-487 AC-06 the budget measures canonical and escaped
  binding strings` in `tests/config.test.ts`.
- **AC-07** (BR-488 v1) — Given proxy mode with otherwise valid settings,
  When `OAUTH_ALLOWED_SUBJECTS` is each of: `x` × 255; `x` × 256; `"` + `x` ×
  254; `"` + `x` × 253; `é` × 127 + `x`, Then loading succeeds, fails with
  `LIMIT_EXCEEDED` naming `oauthAllowedSubjects`, fails likewise, succeeds,
  succeeds. And When the over-long subject is combined with an over-budget
  issuer, Then the subject failure is reported. Verified by: `BR-488 AC-07
  proxy-mode subject entries are bounded by the sub allowance`.
- **AC-08** (BR-488 v1, BR-023 v5) — Given `delegate` mode, When
  `OAUTH_ALLOWED_SUBJECTS` is `x` × 1,024 and `MCP_PUBLIC_URL` and
  `OAUTH_ISSUER` are 2,000-byte URLs, Then loading succeeds (no budget, the
  1,024-byte entry bound alone); `x` × 1,025 still fails with
  `LIMIT_EXCEEDED` naming `oauthAllowedSubjects`. Verified by: `BR-488 AC-08
  delegate modes keep the 1,024-byte subject bound and no token budget`.
- **AC-09** (BR-133 v3) — Given the proxy harness (`tests/helpers/proxy.ts`
  `harness`), When the callback receives an ID token whose `sub` is each of:
  `"` + `x` × 254 (255 bytes, `cs` 258); `\u0001` + `x` × 250 (251 bytes,
  `cs` 258); a lone surrogate `\ud800` + `x` × 250 (253 bytes, `cs` 258);
  `SUB257`, Then the first three give a 302 with `error=server_error` and no
  code is created, and `SUB257` gives a code. Verified by: `BR-133 v3 AC-09
  the sub allowance counts JSON escapes` in
  `tests/auth/proxy-id-token.test.ts`.
- **AC-10** (BR-138 v2) — Given the proxy harness with a nonempty email
  allowlist and the subject allowlisted, When codes are redeemed for ID
  tokens carrying, in turn, `email` `EMAIL256` with `email_verified` `true`;
  an `email` of `cs` 257 with `email_verified` `true`; `email`
  `user@example.com` with `email_verified` `"true"` (a string); and the
  family of the second case is then refreshed, Then the first token has
  both claims, the second has neither, the third has `email` and no
  `email_verified`, and the refreshed token has neither (the stored family
  identity still holds the email, BR-300 unchanged). With an empty email
  allowlist no token has either claim (BR-138 v1 test unchanged). Verified
  by: `BR-138 v2 AC-10 optional email claims are emitted only within their
  allowance` in `tests/auth/proxy-token.test.ts`.
- **AC-11** (BR-487 v1, pure function) — Given the BR-487 module, When it is
  called for the four CIMD × email combinations with the test URLs, Then it
  returns the rooms of the table above, `Tmax(2,923)` = 4,096 and
  `Tmax(2,924)` = 4,097; and a token signed by `signAccessToken` with a
  43-character `kid` and a payload of 2,923 bytes is 4,096 bytes long.
  Verified by: `BR-487 AC-11 the budget function matches the compact
  serialization` in `tests/auth/token-budget.test.ts`.

- **AC-12** (BR-487 v1, BR-138 v2, BR-134, BR-301) — Given `httpFixture`
  in proxy mode with short URLs, no subject allowlist and
  `OAUTH_ALLOWED_EMAILS` holding one 254-byte address accepted by the BR-023
  entry rules (64-byte local part, 189-byte domain), When `oauthLogin` runs
  with that `email` and `email_verified` `true`, the token opens a session
  and calls the tool, then a refresh rotates the family and the new token
  does the same, Then both access tokens carry that `email` and
  `email_verified: true`, and every MCP step succeeds (authorization by
  email alone survives the projection). Verified by: `BR-487 AC-12 an
  email-only allowlist at the entry bound keeps its claims and opens MCP`
  in `tests/http/token-budget.test.ts`.

Test-first: AC-04–AC-10 fail on the base (the configurations load, the
subjects are accepted, the `sub` values are accepted, the email claims are
copied), and so does the second login of AC-01 (on the base its token
exceeds 4,096 bytes and admission answers 401). The first login of AC-01,
AC-02, AC-03 and AC-12 are handoff guards that already pass on the base;
they pin the joint invariant against later drift.
AC-11 fails until the module exists.

## Handoffs

**Configuration → issued token (`stateBinding` → `issue()`).**

- **Producer:** configuration loading (`url()`, `validateIssuerAudience`)
  and `stateBinding()`, which fix `issuer`, `audience`, `upstreamIssuer`.
- **Transformation:** each becomes a JSON string member of the payload.
- **Consumer:** the BR-487 check, which must measure the same strings.
  It measures the `{ issuer, audience, upstreamIssuer }` object returned by
  `stateBinding()` itself, with `canonical()`, moved with an unchanged body
  to a module that both `src/auth/proxy/proxy.ts` and the configuration
  check import. That module declares its own input type, `{ publicUrl,
  oauthIssuer, oauthAudience? }` (structurally a subset of
  `EffectiveProxyConfig`), so it imports nothing from the proxy; the check
  passes `values.publicUrl`, `values.oauthIssuer` and `values.oauthAudience`
  after `validateIssuerAudience`. No second derivation exists, so the two
  cannot diverge. AC-06 compares the
  budget with a real signature.

**Email authorization → projection → verifier.**

- **Producer:** the callback and the refresh grant authorize on the stored,
  unprojected identity (BR-134, BR-301, unchanged).
- **Transformation:** `issue()` keeps `email` only when `cs(email)` ≤ the
  entry bound + 2 (256), and `email_verified` only when boolean (BR-138 v2).
- **Consumer:** the verifier (`src/auth/access-token.ts`) authorizes by
  email only when `email` is in the allowlist and `email_verified === true`.
- **Joint invariant:** every email that can authorize (an allowlist entry,
  at most the entry bound, no `"` or `\`) has `cs` ≤ the allowance, so the
  projection never removes a claim the verifier needs; the shared constant
  keeps this true if the entry bound changes. AC-12 pins it at the bound.

**Identity → issued token (callback → code or family → `issue()`).**

- **Producer:** `verifyIdToken` (BR-133 v3) bounds `sub`; the identity is
  stored with the code and, after redemption, the family (BR-300,
  unchanged).
- **Transformation:** `issue()` projects the optional members (BR-138 v2),
  then `signAccessToken` serializes header and payload with
  `JSON.stringify` → UTF-8 → base64url, and appends the ES256 signature.
- **Consumer:** `authenticate()` in `src/http/handler.ts`, which refuses
  `Buffer.byteLength(token) > MAX_TOKEN_BYTES` (4,096) before the verifier.
- **Joint invariant, in the consumer's terms:** for an accepted
  configuration and any identity the callback accepts, the compact token is
  at most 4,096 ASCII bytes. The per-claim allowances (`sub` 257, `email`
  256, `email_verified` 5, `client_id` 1,026 or 45) are what BR-487 reserves.
- **When it cannot hold:** the configuration is refused at startup, before
  any listener, state file or key use (BR-487, BR-488); an identity whose
  `sub` exceeds its allowance is refused at the callback, before a code
  exists, through the existing BR-133 path; oversize optional claims are
  omitted. No refusal happens at the token endpoint, so no code is consumed
  and no family is created or rotated for a token that is then refused.
- **Boundary value through the real consumer:** AC-01 and AC-02 send
  4,096-byte tokens from the real token endpoint, after a code and after a
  rotation, through real admission, the verifier, initialize and a tool call.

## Decisions

- **Startup refusal with a static worst case, not lower bounds.** Chosen:
  keep the 4,096-byte admission and the per-setting bounds, and refuse the
  combination that cannot fit (BR-487). Rejected: lowering `publicUrl` and
  `oauthIssuer` to a fixed bound (about 410 bytes each would be needed for the
  worst combination), because it would refuse configurations that fit when
  CIMD or emails are off, and it would still not cover percent-encoding
  growth of the canonical form.
- **Budget inputs are the mode switches, not observed values.** `C` and `E`
  depend only on whether the CIMD origin list and the email allowlist are
  empty, which the configuration fixes; the identity and client allowances
  are constants. This keeps the check pure and static.
- **Diagnostic.** `LIMIT_EXCEEDED`, the existing code for a byte bound; no new
  error code. The setting named is the larger URL contribution, so the
  operator is pointed at the value to shorten; `publicUrl` counts twice
  (`iss` and `aud`).
- **Subject entries: refuse in proxy mode, keep 1,024 elsewhere.** Chosen:
  BR-488 at startup in `proxy` mode only. Rejected: lowering the global entry
  bound to 255 bytes, because the delegate verifiers accept longer `sub`
  values and existing delegate configurations would break.
- **`sub` allowance by JSON size, not by character class.** Chosen: `cs(sub)`
  ≤ 257, which accepts every `sub` of 255 bytes without JSON escapes (all
  realistic subjects) and charges each escape against the same allowance.
  OIDC Core allows 255 ASCII characters, including `"` and `\`, so v3 does
  refuse some conforming subjects: those whose escapes push `cs` over 257. Rejected: reserving the
  6 × 255 + 2 worst case (leaves no room with emails or CIMD); rejecting all
  escaped characters (a larger change in accepted identities).
- **Email claims projected, not refused.** See the owner decision below.
- **Residual risk accepted.** A family stored before BR-133 v3 whose `sub`
  has `cs` > 257 (it needs JSON-escaped characters in the upstream `sub`) can
  still yield, on refresh under a configuration near the boundary, a token
  over 4,096 bytes, answered 401 as today. Rewriting or purging stored
  families would need a data-deletion authorization and a grant-path check
  would add a refusal on the grant path. The risk is accepted because no
  such subject is known from real providers and because it needs both a
  stored `sub` with `cs` > 257 and a configuration within `cs(sub)` − 257
  bytes of the boundary. Families whose stored email or
  `email_verified` exceeds the allowance are covered by the projection.
- **`iat` digits.** The 116-byte constant assumes 10-digit `iat` and `exp`;
  that holds until 2286-11-20 and for every test clock in the repository.

- **Compatibility.** Deployments that start today may stop starting, and
  the changelog records this under Changed with an upgrade note, mirrored
  in `docs/oauth-proxy.md`; the SemVer class is left to the release go.
  The breaks: a proxy configuration over the worst-case room is refused
  even if its real tokens fit today (for example three 850-byte URLs); a
  subject entry of 256 to 1,024 bytes, or with `cs` > 257, now refuses
  startup in proxy mode; a user whose `sub` has `cs` > 257 fails every
  later login with `server_error` and cannot be allowlisted (BR-488);
  adding the first CIMD origin or email entry to a configuration near the
  limit fails naming `publicUrl` or `oauthIssuer`, not the setting that
  changed, which the upgrade note explains.
- **Identity values over their allowance (owner decision, 2026-12-08,
  OQ-1 resolved as option (a)).** The callback refuses a `sub` with `cs` > 257
  (BR-133 v3); `issue()` omits `email` when `cs` > 256 and `email_verified`
  when it is not a boolean (BR-138 v2). Rejected: (b) refusing the whole
  login when the email is too long, because a subject-authorized user would
  lose access over a claim that authorizes nothing; (c) a size check in
  `redeemCode()` and `redeemRefresh()`, because it adds a grant-path refusal
  where a static bound suffices.
- **Security classification.** BR-133 v3 tightens the acceptance of the
  upstream ID token, so the ticket is security-sensitive: one strongest-tier
  decision pass on the spec and one on the code (#191 comment).

## Open questions

None.

## Stress-test

Review `191-spec-review-1-claude` (approve, five minor findings), all
retained:

1. The OIDC Core claim was wrong: a 255-character ASCII `sub` with `"` or
   `\` conforms. Decisions now say v3 refuses such conforming subjects and
   justify the residual risk by its two preconditions.
2. AC-06 counts: `Pmax` = 481 + 6n; n = 408 (2,929) fails and n = 407
   (2,923) succeeds, with the public URL stated.
3. The budget check measures the result of `stateBinding()` itself, moved
   to a shared module (Handoffs, AC-06; wording settled after
   `191-spec-review-2-claude`); the shared module declares its own input
   type, so it has no import cycle with the proxy
   (`191-spec-review-3-claude`, minor, retained).

4. Position named: end of `validateAuthenticatedHttp`, before
   `requireCredentials` (BR-487, BR-488).
5. AC-02 states `MCP_PUBLIC_URL`; AC-02, AC-05 and AC-06 name their test
   files.

Decision pass `191-spec-decision-1-fable` (approve, four minor findings),
all retained:

1. The invariant is now conditioned on identities accepted under BR-133 v3
   and on `exp` < 10^10, and cites the residual risk (BR-487, F-064).
2. The email handoff is named (Handoffs), BR-134 and BR-301 are cited as
   unchanged, AC-12 pins an email-only allowlist at the 254-byte entry
   bound, and the 256 allowance derives from the shared entry-bound
   constant.
3. AC-01 gains a second login with an oversized email and a string
   `email_verified`, which fails on the base and passes after the change.
4. A Compatibility decision lists the upgrade breaks; the changelog gets a
   Changed line with an upgrade note, mirrored in `docs/oauth-proxy.md`.

Out-of-scope remark of the decision pass (a `"` in the `publicUrl` host may
malform `WWW-Authenticate`) was confirmed by the orchestrator in the
code and filed as #202.

Confirmation `191-spec-review-4-claude` (changes, two minor editorial
findings), both retained: the decision-pass block now follows the review-1
list; BR-134 and BR-301 join the IDs line and the unchanged-BR paragraph;
AC-12 moved after AC-11. The fixes only reorder and list text; the
orchestrator froze the spec on them (#191 freeze comment).
