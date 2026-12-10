---
id: F-067
title: The public URL host is a DNS name or an IP literal
ticket: "#202"
status: done
version: 1
---

# F-067 — The public URL host is a DNS name or an IP literal

This version was accepted on main `f9f5497` on 2026-12-10
([#202 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/202#issuecomment-7587559486)).

Author: Claude Opus 5.5 (effort unknown), spec phase, 2026-12-10.
Base: branch `feat/202-public-url-host` (main `7161446`).
IDs: F-067; BR-024 v6 (version bump); BR-025 v2, BR-152 v2, BR-155 v1,
BR-156 v2, BR-158 v1 and BR-159 v1 cited, unchanged; AC-01–AC-05. No new
BR: the change tightens the public URL grammar that BR-024 already governs
(F-002 "HTTP/auth matrix and URLs (BR-024, BR-025)"). No ADR: one value
check, cheap to reverse. Next free IDs on the base: F-067, BR-489, ADR-013
(only F-067 is allocated here).

Security-sensitive: no. `MCP_PUBLIC_URL` is set by the operator; no remote
party can choose it (#202 start record).

## Context

The operator sets `MCP_PUBLIC_URL` (`publicUrl`). Every authenticated HTTP
deployment and every MCP client depends on it: it is the MCP endpoint, the
OAuth issuer, the token audience and the base of the protected-resource
metadata (PRM) URL that clients discover from the `WWW-Authenticate`
challenge (BR-158 v1, BR-159 v1).

Facts checked on the base:

- **Validation today.** `url()` (`src/config-values.ts:141–188`) refuses
  controls, surrounding spaces, `\`, a scheme other than `http(s)://`, an
  unparsable value, an empty hostname, credentials, `#` and `?`; it then
  returns the WHATWG serialization without terminal slashes. It does not
  look at the characters of the host. The other host checks of the
  configuration are stricter: `MCP_HTTP_HOST` is an IP literal or LDH labels
  (`domain()`, `config-values.ts:78–88`), and CIMD origins are lowercase LDH
  labels (`clientIdOrigin()`, BR-291, `config-values.ts:258–286`).
- **Challenge.** The handler parses the public URL (`src/http/handler.ts:178`),
  derives `prmUrl = url.origin + "/.well-known/oauth-protected-resource" +
  url.pathname` (`:240`) and interpolates it unescaped into
  `Bearer resource_metadata="<prmUrl>"` (`:322–325`).
- **The handler only sees validated values.** `createHttpHandler` refuses any
  configuration that `isResolvedConfiguration` does not recognize (BR-152 v2;
  `src/config.ts:47–53`, a registry of instances produced by the loader), so
  configuration validation is the only gate the public URL passes.

Measured on Node v26.13.0 in the dev container (`new URL("https://" + host +
"/mcp")`, 2026-12-10):

| Host as written                                                        | WHATWG `hostname`               | Result                          |
| ---------------------------------------------------------------------- | ------------------------------- | ------------------------------- |
| `mc"p.test`, `mc%22p.test`                                             | `mc"p.test`                     | kept (percent-encoding decoded) |
| `` mc`p.test ``, `mc{p}.test`, `mc%7Bp.test`                           | kept with `` ` ``, `{`, `}`     | kept                            |
| `mc$p`, `mc&p`, `mc'p`, `mc(p)`, `mc*p`, `mc+p`, `mc,p`, `mc;p`, `mc=p`, `mc!p`, `mc~p` (`.test`) | kept unchanged | kept                            |
| `mc\|p`, `mc^p`, `mc p`, `mc<p`, `mc>p`, `mc[p`, `mc%p`, `mc%25p`, `mc%20p`, `mc%00p`, `mc%5Cp` | —     | parse error (refused today)     |
| `mc\p.test`, `mc/p.test`                                               | `mc`                            | `\` refused by `url()`; `/` starts the path |
| `MC_P.TEST`, `kdrive_mcp`                                              | `mc_p.test`, `kdrive_mcp`       | kept, lowercased                |
| `bücher.test`                                                          | `xn--bcher-kva.test`            | punycode                        |
| `127.0.0.1`, `0x7f.1`                                                  | `127.0.0.1`                     | IPv4 canonical                  |
| `[2001:DB8::1]:8443`, `[::ffff:1.2.3.4]`                               | `[2001:db8::1]`, `[::ffff:102:304]` | bracketed, lowercase hex    |
| `mc%41p.test`, `mc%2Ep.test`                                           | `mcap.test`, `mc.p.test`        | decoded                         |
| path `/m"c p'\|x`                                                      | path `/m%22c%20p'\|x`           | `"` and space percent-encoded   |

For each public URL, the challenge value was built as the handler builds it
and checked against the RFC 9110 §5.6.4 `quoted-string` grammar:

- **Breaks:** a host holding `"`, written raw or as `%22`. The value ends
  early, so the header is a malformed challenge and a client cannot read the
  PRM URL. No other measured character breaks the syntax: `` ` ``, `{`, `}`,
  `,`, `;`, `'` and the other kept characters are legal inside a
  quoted-string, and `\` can never reach the host.
- **Well-formed but unusable:** every other kept character above. None of
  them is valid host-name syntax (RFC 952 and RFC 1123 letters, digits and
  `-`, plus `_` as tolerated in practice) or part of an IP literal. Public
  certificate authorities do not certify such a name and standard resolvers
  do not serve it, so the deployment does not work for ordinary clients (a
  hosts-file entry or a private CA could serve it, outside any supported
  setup).
- **Path:** the parser percent-encodes `"`, space and controls in the
  path, and `url()` refuses `\`; `'` and `|` stay and are legal inside a
  quoted-string.

Other places that carry the public URL or a value derived from it, checked
on the base:

| Location                                                                  | Encoding                                         | Breaks?                                  |
| ------------------------------------------------------------------------- | ------------------------------------------------ | ---------------------------------------- |
| `WWW-Authenticate` challenge (`handler.ts:322–325`)                       | raw inside `"…"`                                 | **yes, on `"`**                          |
| PRM document (`handler.ts:725–733`), AS metadata (`proxy.ts:766–772`), token `iss`/`aud` | `JSON.stringify`                   | no                                       |
| Consent page `action` and `resource` (`proxy.ts:1114`, `pages.ts:337–339`) | `escapeHtml`                                    | no                                       |
| Upstream `redirect_uri` (`proxy.ts:471`, `:1336`, `:1573`)                | `URLSearchParams` in a `Location` URL            | no                                       |
| `Host` and `Origin` admission forms (`src/http/checks.ts`, BR-156 v2)     | compared, never emitted                          | no                                       |
| State-file binding (BR-296)                                               | SQLite parameter                                 | no                                       |
| `Content-Security-Policy` of the pages (`pages.ts:71–80`)                 | constant, no URL                                 | n/a                                      |

`OAUTH_ISSUER` and `OAUTH_AUDIENCE` share `url()`. The issuer appears only in
JSON, in comparisons and in outgoing fetch URLs; the audience must equal the
canonical public URL (BR-024 matrix). Neither reaches a quoted-string.

Affected users: operators who configure an HTTP deployment. A host that
works today is a DNS name, an IPv4 address or a bracketed IPv6 address, all
of which stay accepted.

## Scope

- Startup refuses a public URL whose host, after WHATWG parsing, is neither
  a bracketed IPv6 literal nor made only of ASCII `a`–`z`, `0`–`9`, `-`, `_`
  and `.` (BR-024 v6). The refusal is `INVALID_VALUE` for `publicUrl`, a
  value error, so it comes before every cross-field check in every transport
  and mode (stdio, insecure HTTP, delegate, delegate-static, proxy).
- Accepted values keep today's canonical serialization (lowercase, IDN to
  punycode, canonical IPv4 and IPv6, default port removed, terminal slashes
  removed).
- Tests: the refused characters (AC-01, AC-02), the accepted forms
  (AC-03), the value-before-cross-field order (AC-04) and a well-formed
  challenge for the accepted extremes (AC-05). Tests first: AC-01, AC-02 and
  AC-04 fail on the base; AC-03 and AC-05 are characterization tests
  expected to pass on the base and keep passing.
- Records prepared as pending (AGENTS.md §6): BR-024 v6 file,
  `business-rules/README.md` (counts, F-067 section), `docs/spec-index.md`,
  `capability-map.md`, `CHANGELOG.md` (Unreleased, Fixed), the
  `MCP_PUBLIC_URL` row of `docs/deployment.md` and the public URL bullet of
  `docs/oauth-proxy.md`.

### Out of scope

- Escaping the challenge value (rejected, see Decisions). BR-158 v1 and
  BR-159 v1 challenge formats are unchanged.
- `OAUTH_ISSUER`, `OAUTH_AUDIENCE` and `OAUTH_ALLOWED_REDIRECT_URIS`: no
  measured location breaks with them; their grammar is unchanged. The new
  check applies to `publicUrl` only, even though `url()` is shared.
- DNS label structure (63-byte labels, 253-byte names, leading or trailing
  `-`, empty labels, a trailing `.`): harmless for every location above and
  possibly in use today; unchanged.
- A percent-encoded host that decodes to accepted characters (`mc%41p.test`
  → `mcap.test`): accepted and canonicalized, as today.
- The path of the public URL: the parser already encodes every path byte
  that would break the challenge; unchanged (`PUBLIC_URL_PATH_REQUIRED`,
  BR-152 v2, unchanged).
- `MCP_HTTP_HOST` and CIMD origin grammars (stricter, unchanged).

## Business rules

- **BR-024 v6** — v5 holds, and: the WHATWG `hostname` of `publicUrl` (after
  the parser has decoded percent-encoding, lowercased ASCII letters,
  converted an internationalized name to punycode and serialized an IP
  address) is either an IPv6 literal in brackets or a non-empty string of
  ASCII `a`–`z`, `0`–`9`, `-`, `_` and `.` only. Any other hostname refuses
  loading with `INVALID_VALUE` for `publicUrl`. This is a value check: it
  runs where the other `publicUrl` value checks run, before any cross-field
  check, in every transport and mode, so a refused host gives
  `INVALID_VALUE`, never `CONFLICTING_SETTINGS`. Accepted values keep their
  v5 canonical form. `OAUTH_ISSUER`, `OAUTH_AUDIENCE` and redirect URIs are
  not subject to this check. Verified by: AC-01, AC-02, AC-03, AC-04, AC-05.

Cited, unchanged: BR-025 v2 (insecure public URL: `http`, literal
`127.0.0.1`, configured port; its hosts all pass BR-024 v6), BR-152 v2
(handler accepts only resolved configurations), BR-155 v1 (PRM document),
BR-156 v2 (`Host` admission), BR-158 v1 and BR-159 v1 (challenge formats,
whose PRM URL is now guaranteed to fit a quoted-string).

## Acceptance criteria

Shared definitions. `http` and `proxy` are the synthetic contexts of
`tests/config.test.ts` (public URL `https://service.example/mcp`). "Loads"
means `loadConfiguration` resolves; "refuses X" means it rejects with
`ConfigurationError` code X and setting `publicUrl`. The HTTP fixture is
`httpFixture` of `tests/helpers/http.ts` with `env.MCP_PUBLIC_URL` set and
every request sent with the `Host` equal to the WHATWG `host` of that URL.

- **AC-01** (BR-024 v6) — Given `http` with `MCP_PUBLIC_URL` =
  `https://mc"p.test/mcp`, and separately `https://mc%22p.test/mcp`, When the
  configuration loads, Then it refuses `INVALID_VALUE`. Verified by:
  `BR-024 v6 AC-01 refuses a public URL host holding a double quote (%s)` in
  `tests/config.test.ts`. **Fails on the base** (both load).
- **AC-02** (BR-024 v6) — Given `http` with `MCP_PUBLIC_URL` =
  `https://mc<c>p.test/mcp` for each `<c>` in `` ` ``, `{`, `}`, `$`, `&`,
  `'`, `(`, `)`, `*`, `+`, `,`, `;`, `=`, `!`, `~`, and
  `https://mc%7Bp.test/mcp`, When the configuration loads, Then each refuses
  `INVALID_VALUE`. Verified by: `BR-024 v6 AC-02 refuses a public URL host
  holding %s` in `tests/config.test.ts`. **Fails on the base** (all load).
- **AC-03** (BR-024 v6) — Given `http` with each `MCP_PUBLIC_URL` below, When
  the configuration loads, Then it loads and `publicUrl` is exactly:
  `https://kdrive_mcp:3000/mcp` → itself; `https://MC_P.Example/mcp` →
  `https://mc_p.example/mcp`; `https://bücher.example/mcp` →
  `https://xn--bcher-kva.example/mcp`; `https://127.0.0.1:8443/mcp` →
  itself; `https://[2001:DB8::1]:8443/mcp` → `https://[2001:db8::1]:8443/mcp`;
  `https://mc%41p.example/mcp` → `https://mcap.example/mcp`;
  `https://service.example/m"c'|x` → `https://service.example/m%22c'|x`.
  And `KDRIVE_MCP_TRANSPORT=http`, `KDRIVE_MCP_INSECURE_NO_AUTH=1`,
  `MCP_PUBLIC_URL=http://127.0.0.1:3000/mcp` loads with that public URL.
  Verified by: `BR-024 v6 AC-03 accepts and canonicalizes the public URL
  %s` in `tests/config.test.ts`. Characterization: expected to pass on the
  base from the code and the measurement above, not run in the spec phase;
  run on the base first in the test phase.
- **AC-04** (BR-024 v6, BR-025 v2) — Given, through the `load` helper of
  `tests/config.test.ts` (base drive `7` and token `SYNTHETIC_TOKEN`
  included), (a) `KDRIVE_MCP_TRANSPORT=http`,
  `KDRIVE_MCP_INSECURE_NO_AUTH=1` and `MCP_PUBLIC_URL` =
  `http://mc"p.test:3000/mcp`, and (b) no transport (stdio) and
  `MCP_PUBLIC_URL` = `https://mc"p.test/mcp`, When the
  configuration loads, Then each refuses `INVALID_VALUE` (not
  `CONFLICTING_SETTINGS`). Verified by: `BR-024 v6 AC-04 a refused public URL
  host is a value error before cross-field checks (%s)` in
  `tests/config.test.ts`. **Fails on the base**: from the code order
  (`validateValues` normalizes values before `crossFields`), the base
  accepts the value and then refuses `CONFLICTING_SETTINGS` (insecure
  loopback rule; explicit HTTP setting in stdio); not run in the spec phase;
  run on the base first in the test phase.
- **AC-05** (BR-024 v6, BR-158 v1, BR-155 v1) — Given the HTTP fixture with
  `MCP_PUBLIC_URL` = each of `https://kdrive_mcp:3000/mcp`,
  `https://bücher.example/mcp`, `https://[2001:db8::1]:8443/mcp` and
  `https://service.example/m"c'|x`, When a POST on the MCP endpoint is sent
  without `Authorization`, Then the response is 401 and `WWW-Authenticate` is
  exactly `Bearer resource_metadata="<origin>/.well-known/oauth-protected-resource<path>"`
  (WHATWG `origin` and `pathname` of the canonical public URL), its
  `resource_metadata` value matches the RFC 9110 `quoted-string` grammar with
  no `"` and no `\` inside the quotes, and a GET of that PRM URL's path
  returns 200 with `resource` equal to the canonical public URL. Verified by:
  `BR-024 v6 BR-158 AC-05 the challenge is a well-formed quoted-string for
  public URL %s` in `tests/http/credentials.test.ts`. Characterization:
  expected to pass on the base from the code (`handler.ts:240`,
  `:322–325`) and the measurement above, not run in the spec phase; run on
  the base first in the test phase.

## Decisions

- **Refuse at startup; do not escape.** Chosen: BR-024 v6 refuses the host.
  The only breaking character is `"`, and a host holding it (or any other
  refused character) is not valid host-name syntax, which public CAs do not
  certify and standard resolvers do not serve, so the deployment does not
  work for ordinary clients whatever the header looks like; refusing at startup names the
  setting (`INVALID_VALUE publicUrl`) instead of leaving clients to fail at
  discovery. Once the host is restricted, every PRM URL fits a
  quoted-string: the host holds only `[a-z0-9._-]` or a bracketed hex IPv6,
  the port is digits, and the parser percent-encodes `"`, space and controls
  in the path while `url()` already refuses `\`, controls, `?` and `#`
  (measured above). Rejected: escape the value per RFC 9110 quoted-string
  (`\"`) — the header becomes well-formed, but a client unescapes it back to
  a URL with `"` in the host and still cannot fetch it; it fixes syntax, not
  discovery, and adds code to a hot path for a value that is fixed at
  startup. Rejected: both refusal and escaping — the escaping branch would
  be unreachable (the handler accepts only loader-produced configurations,
  BR-152 v2) and untestable through the public API.
- **Character class, not a full LDH grammar.** Chosen: ASCII letters,
  digits, `-`, `_`, `.` or a bracketed IPv6 literal, on the canonical
  hostname. `_` is kept because container and Compose service names (for
  example `kdrive_mcp`) use it and work today. Rejected: reuse `domain()`
  (LDH labels, `MCP_HTTP_HOST`) — it refuses `_`, edge hyphens and a
  trailing dot, which may be in use and do not break anything. Rejected:
  refuse only `"` — it fixes the measured break but keeps accepting hosts
  that do not work for ordinary clients, against the existing pattern of refusing unusable
  values at startup.
- **Check the canonical hostname, not the raw text.** The parser decodes
  `%22` to `"`, so a raw-text check would miss it; the canonical hostname is
  also what every location above emits. Consequence: a percent-encoded host
  that decodes to accepted characters stays accepted, as today.
- **`publicUrl` only.** The issue and the measurement concern the public URL;
  the issuer, audience and redirect URIs reach no quoted-string. Extending
  the check to them would refuse values for no observed failure.
- **No escaping test in the handler.** AC-05 pins, through the public API,
  that the accepted extremes (underscore with port, punycode, IPv6 with
  port, a path with `"`, `'` and `|`) give a well-formed challenge; that is
  the property the issue asks for.

## Open questions

## Stress-test

Spec review 1 (`202-spec-review-1-claude`): four minor findings, all
retained.

- **Minor — overstated "cannot occur in a DNS name".** Retained. DNS labels
  can carry any octet (RFC 2181), and a hosts-file entry or a private CA can
  serve such a name. Context, the first decision and the BR-024 v6 rationale
  now say: not valid host-name syntax (RFC 952/1123, plus `_` as tolerated
  in practice), which public CAs do not certify and standard resolvers do
  not serve. The CHANGELOG line follows. The rule is unchanged.
- **Minor — CHANGELOG lacked a behaviour-change note.** Retained. The entry
  stays under Fixed and adds "Behaviour change: …", as the F-065 entry does.
- **Minor — BR-024 v6 examples covered one side of the `%22` boundary
  only.** Retained. BR-024 adds `https://mc%41p.example/mcp` →
  `https://mcap.example/mcp` and `https://127.0.0.1:8443/mcp` → itself, and
  maps each F-067 example to its AC test; both cases were already in AC-03.
- **Minor — AC-04 context and base claims of AC-03 and AC-05.** Retained.
  AC-04 now names the `load` helper (base drive and token included); AC-03
  and AC-05 are marked, like AC-04, as derived from the code, not run in the
  spec phase, and run on the base first in the test phase.
- **Minor — rejected-option wording** (202-spec-review-2-claude). Retained:
  "hosts that cannot work" now reads "hosts that do not work for ordinary
  clients".
