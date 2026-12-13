# Changelog

User-facing changes follow Keep a Changelog and Semantic Versioning.

## [Unreleased]

### Changed

- #238 / F-073 v1 (accepted 2026-12-13 on main `b543511`; [#238 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/238#issuecomment-7670971224)): `make image-smoke` now extracts known text from a fixed PDF through the production extraction path in the runtime image (check `runtime-pdf`), in place of the import-only check `runtime-import` (BR-173 v3).

- #220 / F-068 v1 (accepted 2026-12-12 on main `be241e3`; [#220 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/220#issuecomment-7650084503)): CI no longer treats `BACKLOG.md`, removed from the repository, as a records path; a pull request that lists it runs the heavy jobs (BR-226 v3).

- #191 / F-064 v1 (accepted 2026-12-09 on main `80a5166`; [#191 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/191#issuecomment-7549089883)): in `proxy` mode, startup now refuses with `LIMIT_EXCEEDED` a configuration whose worst-case access token exceeds 4,096 bytes (naming `publicUrl` or `oauthIssuer`) and an `OAUTH_ALLOWED_SUBJECTS` entry whose JSON size exceeds 257 bytes; the callback refuses an upstream `sub` whose JSON size exceeds 257 bytes. Upgrade note: a `proxy` deployment that started before may now refuse to start (long URLs combined with CIMD origins or an email allowlist, or subject entries whose JSON size exceeds 257 bytes, which covers every entry of 256 to 1,024 bytes and shorter entries whose JSON escapes push them past the allowance); a user whose `sub` exceeds the allowance can no longer log in through the proxy. See [docs/oauth-proxy.md](docs/oauth-proxy.md#access-token-size-budget-f-064).

- #79 / F-062 v1 (accepted 2026-12-07 on main `c3e7760`; [#79 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/79#issuecomment-7477178229)): pin checkout to the verified revision, keep PR text out of workflow configuration through stdin event transport, unconditionally quarantine or confine Git metadata before checkout cleanup, and correct optional-runner check-mode diagnostics.

- #78 / F-061 v1 (accepted 2026-12-07 on main `cda1b0e`; [#78 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/78#issuecomment-7466642504)): harden acceptance timing, recording name-leak checks, setup-failure reporting, isolated upload rehearsals and launcher metadata validation; bound timeout rehearsals and correct current evidence citations.

### Fixed

- #237 / F-072 v1 (accepted 2026-12-13 on main `1d80edc`; [#237 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/237#issuecomment-7667969719)): `make http-acceptance` now refuses an `HTTP_ACCEPTANCE_PORT` that is not a decimal from 1 to 65535 with no leading zero, with one fixed line before the build; before, a malformed value failed later in `docker compose run` (BR-171 v4).

- #236 / F-071 v1 (accepted 2026-12-13 on main `6575326`; [#236 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/236#issuecomment-7662830290)): `make image-smoke` now removes a container that fails to start; it creates each container and records its ID before starting it (BR-180 v3, BR-182 v2).

- #202 / F-067 v1 (accepted 2026-12-10 on main `f9f5497`; [#202 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/202#issuecomment-7587559486)): startup now refuses, with `INVALID_VALUE` for `publicUrl`, an `MCP_PUBLIC_URL` whose host holds a character outside host-name syntax and IP literals (for example `"`, `{` or `,`, also when percent-encoded); before, a `"` in the host produced a malformed `WWW-Authenticate` challenge that clients could not read. Behaviour change: a public URL whose host holds such a character, which loaded before, now stops startup; host names with letters, digits, `-`, `_` and `.`, internationalized names (converted to punycode), IPv4 and bracketed IPv6 addresses, and ports are accepted as before.

- #193 / F-066 v1 (accepted 2026-12-10 on main `2141d9e`; [#193 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/193#issuecomment-7582811740)): in `proxy` mode, following the consent page's language switcher now replaces the pending consent even when the CIMD client's metadata document changed its redirect URI list in between; before, the earlier consent stayed pending beside the new one. The new consent's own rule for omitting `redirect_uri` at the token endpoint applies. Consent, callback and code redemption keep using what the authorize request resolved; no document is fetched after it.

- #192 / F-065 v1 (accepted 2026-12-09 on main `2158478`; [#192 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/192#issuecomment-7557419023)): in `proxy` mode, an allowlisted e-mail now matches when the provider's address differs from the `OAUTH_ALLOWED_EMAILS` entry only in the ASCII case of its domain, at login, at refresh and at bearer admission; before, such a login was refused with `access_denied`. Behaviour change: the authorized set widens only to those addresses; the local part still matches exactly, a domain with any non-ASCII character never matches, and `email_verified` must still be `true`.

- #191 / F-064 v1 (accepted 2026-12-09 on main `80a5166`; [#191 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/191#issuecomment-7549089883)): in `proxy` mode, every access token the token endpoint issues under an accepted configuration now fits the 4,096-byte bearer admission limit, so a successful login or refresh is no longer followed by 401 `invalid_token`; `email` is emitted only when its JSON size is at most 256 bytes and `email_verified` only beside it and only when boolean.

- #190 / F-063 v1 (accepted 2026-12-08 on main `8eadbd8`; [#190 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/190#issuecomment-7500878174)): in `proxy` mode, an error while completing a CIMD document fetch (such as a failing logger) now answers every waiting authorize request with 500 `server_error`, frees the fetch slot and deadline timer at once, and no longer leaves an unhandled rejection that could end the process.

## [1.1.0] - 2026-12-06

### Added

- #75 / F-059 v1 (accepted 2026-12-05 on main `992e141`; [#75 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/75#issuecomment-7441136090)): automated same-response info observation
  through the compiled adapter with a placeholder-only local bridge, bounded
  post-grant role refresh and schema-v7 closed metadata outcomes. One protected actual-main
  run succeeded with clean cleanup and file, folder and received info all
  `qualified`; the retained info command is synthetic-only regression.

- #87: isolated share visibility and revocation diagnostic with bounded polling,
  sanitized measurements and verified disposable-folder cleanup; no acceptance claim.

- #87 / F-058 v5 (accepted 2026-12-05 on main `d6719b7`; [#87 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7438185898)): protected B-to-A user share, visibility,
  membership and invitation preconditions, journal-bound revocation and cleanup,
  direct-read visibility, bounded denial with token liveness, independent disposal,
  durable finalizer resumption and schema-v6 diagnostics with owner recovery;
  two actual-main dispatches qualified B with clean cleanup.

- #87 / F-057 v1 (superseded by F-057 v2 before acceptance): main-only protected A-only provider
  qualification, bounded direct-call metrics, private intent/ACK cleanup and
  isolated provenance-checked evidence; whole-procedure secret-free PR-CI rehearsal.

- #101 / F-056 v1 (accepted 2026-11-29 on main `66a8b26`; [#101 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/101#issuecomment-7250224505)): validate canonical CHANGELOG notes
  offline and automatically create or reconcile the GitHub Release after npm,
  GHCR and read-back succeed, with bounded uncertain-write reconciliation and
  owner-only Release recovery.

- #75 / F-050 v2 (accepted 2026-12-05 on main `992e141`; [#75 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/75#issuecomment-7441136090)): `kdrive_info` adds `size_bytes` and
  `modified_at`, always present and independently null when unknown. File
  sizes use validated byte counts; folders have null size. Modification times
  use validated whole Unix seconds rendered in UTC. Other item outputs retain
  their five fields. Its original manual procedure is superseded by the F-050 v2 automated
  F-059 procedure; the bounded command remains synthetic-only regression.

- #110 / F-048 (accepted 2026-11-21 on main `f4487a2`; [#110 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/110#issuecomment-7062590216)): redacted stderr
  startup warnings for deny patterns proved outside known applicable roots,
  with conservative wildcard and folder-sharing exceptions; startup eligibility
  and runtime filtering remain unchanged.

### Changed

- #117's secret-file BOM refusal is released in this minor version by owner decision; see its upgrade note below.
- #77 / F-060 v1 (accepted 2026-12-05 on main `bf9db8c`; [#77 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/77#issuecomment-7443437936)): retry one eligible read deadline within
  the existing three-start cap, after authorization and with at least 2,000 ms
  left in the original invocation budget. JSON requests and download opens
  retain their fixed 5,000 ms deadlines and follow invocation cancellation;
  streamed bodies, preflight, recording and mutations remain single-attempt.

- #87 / F-057 v3 (accepted 2026-12-03 on main `57b3736`; [#87 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7387867115)): public-share qualification and cleanup, confined timestamp
  version uploads, schema-v3 status evidence and D14 reservations.

- #87 / F-057 v2 (accepted 2026-12-03 on main `093bcb2`; [#87 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7376306129)): token-only protected qualification with
  owner-created marker discovery, first-create identity binding, bounded retained
  trash inspection, schema-v2 presence evidence and product request headers.

- #87 / BR-015 v8 (superseded by v9 of F-057 v2 before acceptance): workflow-wide qualification-secret and
  protected-environment policy. Qualification never activates later acceptance
  phases or closes #75/#87.

- #74 / F-055 v1 / BR-449–BR-451 v1 / BR-424 v2 (accepted 2026-11-28 on main `8161e4e`; [#74 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/74#issuecomment-7246640440)):
  uncharged body reads require an opaque validated body; all content consumers
  yield every 1,024 data reads without a fragment cap or additional operation
  charge. Non-resource-limit worker errors and unexpected exits before
  accepted `started` return `CONTENT_UNAVAILABLE`; post-start events and
  explicit heap-limit errors retain `LIMIT_EXCEEDED`.

- #139 / F-054 v2 (accepted 2026-11-26 on main `23174da`; [#139 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/139#issuecomment-7185165708)): stdio gate-error text is re-serialized
  from its validated object; attempts and optional status must be finite.

- #72 / F-052 v1 (accepted 2026-11-25 on main `019f0f5`; [#72 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/72#issuecomment-7147678234)): hidden qualification input refuses
  residual control characters, treats Ctrl-D as EOF and retains DEL editing;
  registration defaults apply only to absent members, with explicit nulls
  refused. Full-store refusals emit exactly one store/count capacity event.

- #75 / BR-428 v2 (accepted 2026-12-05 on main `992e141`; [#75 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/75#issuecomment-7441136090)): info's trusted tool description documents
  its seven fields, byte units, UTC precision and null semantics.

- #117 / F-049 / BR-026 v3 / BR-027 v3 (accepted 2026-11-22 on main `e3c63b8`; [#117 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/117#issuecomment-7087203460)): selected token,
  upstream-secret and signing-key files refuse `EF BB BF` anywhere in raw bytes
  with `CREDENTIAL_BOM`, after guarded reads and raw limits and before trimming,
  decoding or key parsing. Inline credentials remain unchanged.
  Upgrade: a secret file containing a BOM, including a signing file that loads
  today, now stops startup. Re-save it as UTF-8 without a BOM, then restart;
  retain the same key and kid.

### Fixed

- #74 / F-055 v1 / BR-109 v2 (accepted 2026-11-28 on main `8161e4e`; [#74 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/74#issuecomment-7246640440)): recognized extraction
  `ACCESS_DENIED` failures skip redundant final authorization; other
  content-dependent outcomes retain fresh authorization and liveness precedence.

- #139 / F-054 v2 (accepted 2026-11-26 on main `23174da`; [#139 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/139#issuecomment-7185165708)): close failures select status 1 after
  committed mutation drain; stdio server close shares the existing shutdown
  bound. Permanent process stream owners contain late pipe errors, preserve
  protocol-write and unexpected stderr failure status through exit flushing,
  and keep stderr EPIPE diagnostic delivery best effort.

- #73 / F-053 v2 (accepted 2026-11-25 on main `4492616`; [#73 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/73#issuecomment-7155904032)): over HTTP, a session whose `initialize`
  fails after registration is closed (`initialize_failed`) and answered 500
  instead of holding a session slot for 30 minutes; a DELETE in flight settles
  503 when its session closes for another reason; ended identity and
  `/healthz` rate windows are pruned; an accept-time listener error such as
  `EMFILE` no longer ends the process and is logged once per minute as
  `listener_error`; a request with 101 to 2,000 header lines gets 431
  `invalid_request`, and Node refuses more than 2,000 with its own
  empty-body 431.
  A client disconnect now cancels its queued calls, writes included, that
  have not started (`ACCESS_DENIED`, no kDrive request, no audit record);
  this reverses the F-026 D-8 accepted residual risk for queued calls. A
  started call still runs to completion.

- #72 / F-052 v1 (accepted 2026-11-25 on main `019f0f5`; [#72 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/72#issuecomment-7147678234)): token admission refuses conflicting
  discovery endpoints before prompting or printing an authorization URL;
  irrelevant issuer uncertainty no longer blocks proxy selection. Hidden
  reads settle EOF and errors with fixed diagnostics and restore terminal
  state on every exit. Parser-accepted CIMD 101 responses settle immediately
  as terminal status failures and release fetch capacity.

- #77 / F-051 v1 (accepted 2026-11-24 on main `b249860`; [#77 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/77#issuecomment-7143986357)): mutation sockets retain payload-free
  error handling through TLS handoff and cleanup; close without a response
  releases the slot as unknown, and response statuses below 200 are unknown
  without replay. Observer counts and bounds describe request attempts,
  including pre-send failures, with unchanged timing and report keys.

## [1.0.1] - 2026-11-20

### Added

- #91 / F-024 v4 (accepted 2026-11-18): later stable and post-stable beta
  lifecycle gates, exact union-history SemVer ordering and a gated forward
  stable fix for deprecated defaults.

### Changed

- #111 and #112 are small features released in this patch version by owner decision.
- #111 / F-047 / BR-026 v2 (accepted 2026-11-19 on main `c58e7bb`; [#111 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/111#issuecomment-7021357708)): selected token, upstream-secret and signing-key files remove surrounding SPACE, TAB, CR and LF after raw-byte bounds; empty results fail, while interior validation, inline values and guarded reads remain unchanged.
  Upgrade: a secret-file value that intentionally starts or ends with SPACE, TAB,
  CR or LF loses it; use the inline environment value instead. Earlier versions remove only one trailing LF or CRLF from token and upstream-secret files, refuse other surrounding TAB, CR or LF and keep surrounding SPACE in the value, so a rollback needs files without padding.
- #112 / F-046 (accepted 2026-11-19 on main `e8ae20d`; [#112 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/112#issuecomment-7014711154)): the Compose example accepts subjects, e-mails or both identity allowlists; deployment guidance explains the combined requirement and prefers subjects because an e-mail address can be reassigned.
  Upgrade: `examples/compose.yaml` no longer refuses an unset `OAUTH_ALLOWED_EMAILS`; the
  server refuses at startup when both identity allowlists are empty.
- #91 / F-024 v4 (accepted 2026-11-18): npm and image read-back validate healthy
  candidates and stable defaults; the publishing guide specifies owner-only
  byte-preserving default restoration before digest-keyed orphan cleanup.

### Fixed

- #96 / F-045 (accepted 2026-11-19; [#96 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/96#issuecomment-7007926600)): audit and OAuth state file opens apply the explicit Linux close-on-exec flag only on Linux, preserving all other flags and modes.
- #88 / F-044 (accepted 2026-11-19; [#88 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/88#issuecomment-7005778721)): unresolved root path components report `ROOT_NOT_RESOLVED (roots)` while upstream resolution failures retain `PREFLIGHT_FAILED (preflight)`.
  Upgrade: a root path with a missing, duplicate or non-folder component now
  reports `ROOT_NOT_RESOLVED (roots)` instead of `PREFLIGHT_FAILED (preflight)`;
  update scripts matching the old code.

## [1.0.0] - 2026-11-17

### Added

- #89 / F-024 v3 (implementation accepted 2026-11-17): first stable release
  through the gated workflow with npm and GHCR `latest`; later releases
  belong to #91.

### Changed

- The runtime is unchanged since `0.6.0-beta.2` apart from the reported
  version; the package description no longer says the interface may change.

## [0.6.0-beta.2] - 2026-11-15

### Added

- #12 / F-027 v2 (accepted 2026-11-14): `make install-check` packs the package,
  installs the packed tarball from the npm registry into a new prefix and fails
  on any `zod` below 4.6.6, any former image-library package or any symbolic
  link; the CI `audit` job runs it as its fourth step.
- #3 / F-028 v2 (accepted 2026-11-14): Client ID Metadata Documents in the OAuth
  proxy. `OAUTH_ALLOWED_CLIENT_ID_ORIGINS` (empty by default, `proxy` mode
  only) advertises CIMD and accepts `https` client IDs under the listed
  origins; the proxy fetches each metadata document over one pinned HTTPS
  request (c-ares resolution, address policy, no proxy, no redirect, 5,120
  bytes, 5,000 ms, four concurrent fetches, bounded cache), shows the client
  host on the consent page and logs `client_metadata_refused` and
  `client_metadata_fetched`. The OAuth proxy notes give the origin discovery
  procedure.

### Changed

- #4 / F-034 v2 (accepted 2026-11-15): `kdrive_read` with `format:"pdf"` extracts
  text from files written by common generators: cross-reference and object
  streams (PDF 1.5+), incremental updates, linearized files, FlateDecode with
  PNG predictors, ASCII85Decode and ASCIIHexDecode, metadata, annotations and
  structure (left out), inherited page attributes, content arrays, graphics
  around text, text inside Form XObjects (OCR text layers, overlays, imposed
  pages, LaTeX figures, browser transparency groups), inline images of known
  length, and Type 1, TrueType, Type0 and Type3 fonts whose shown codes map
  through an encoding, a Type 1 built-in encoding (pdfLaTeX Computer Modern) or
  `ToUnicode`. Font programs and Type3 glyph procedures never reach PDF.js.
  Encrypted files, fonts whose text depends on their program, inline images of
  unknown length and other filters on text streams still return
  `UNSUPPORTED_FORMAT`; `kdrive_download` returns their bytes. A cross-reference
  stream no longer refuses as `CONTENT_UNAVAILABLE`. The npm package and the
  runtime image ship the Apache-2.0 licence text as `LICENSES/Apache-2.0.txt`
  (BR-173 v2, BR-392 v2).
- #3 / F-028 v2 (accepted 2026-11-14): the OAuth state file is at format
  version 2 while it holds a CIMD refresh family (ADR-011); earlier releases
  refuse such a file with `OAUTH_STATE_VERSION`. Removing the origins and
  starting this release once returns it to version 1.
- #25 / F-029 v2 (accepted 2026-11-14): the owner-run `make http-acceptance`
  can keep the OAuth proxy state across restarts in an optional private
  directory outside the checkout, `HTTP_ACCEPTANCE_STATE_DIR`, mounted
  read-write at `/run/oauth-state` for that run only; a caller-set
  `OAUTH_STATE_FILE` is refused. Without the directory the run is unchanged.
- #23 / F-030 v1 (accepted 2026-11-14): the OAuth proxy consent and error pages
  have a designed look in light and dark themes (product name, unofficial
  notice, a short explanation, primary Approve and secondary Deny buttons, a
  link to the source code), with one inline stylesheet allowed by its SHA-256
  hash in the `Content-Security-Policy`; no script and no external resource.
- #31 / F-031 v1 (accepted 2026-11-14): the OAuth proxy consent and error pages
  are available in English and French. The language comes from the `lang`
  query parameter (`en` or `fr`), else the browser's `Accept-Language`, else
  English; the consent page has a switcher ("English", "Français") that keeps
  the request and replaces its pending consent. No cookie or stored
  preference is added.

### Fixed

- #16 / F-026 v1 (accepted 2026-11-13): parallel tool calls of one session
  wait in a bounded queue (up to 4 calls, at most 12 seconds each) instead of
  failing at once with `SERVER_BUSY`; `SERVER_BUSY` is now documented as
  retryable, and stdio writes queued responses in order instead of closing
  the session.
- #12 / F-027 v2 (accepted 2026-11-14): an install of the packed tarball or of
  the published package no longer resolves Zod 3 (`zod` 3.25.76,
  GHSA-mrhx-c7xc-m3w5): the image route calls `pngjs` 7.0.0 and `jpeg-js` 0.4.4
  directly with a local nearest-neighbour resize instead of Jimp, with
  byte-identical PNG output, and `tsconfig.json` no longer sets `skipLibCheck`.
- #33 / F-032 v1 (accepted 2026-11-14): in `proxy` mode a double click on the
  consent page's Approve or Deny button no longer ends on the "already used"
  error page; a repeat of the consent form from the same browser within
  10 seconds gets the same redirect as the first POST, without JavaScript or a
  CSP change. The upstream flow stays one-use.
- #26 / F-033 v1 (accepted 2026-11-14): in `proxy` mode the consent page shows a
  client name holding bidirectional control characters or line or paragraph
  separators as an unnamed client, so the name can no longer reorder the consent
  line; a CIMD client with a stale but usable cached document is no longer
  refused while four document fetches are pending; document responses with a
  header block (interim blocks included) over 8,192 bytes are refused, whatever
  their status; and `192.31.196.0/24`, `192.52.193.0/24`, `192.175.48.0/24` and
  `2620:4f:8000::/48` are no longer fetched from.

- #46 / F-035 v1 (accepted 2026-11-15): in `proxy` mode a
  token request that fails a code's client, redirect URI, PKCE or resource
  binding no longer consumes the code or revokes its refresh family; callbacks
  that arrive together on a cold or rotated upstream key set share one key
  fetch instead of failing and check ID-token expiry after verification;
  upstream requests abort when refused early without waiting for cancellation;
  and the OAuth routes' rate limits apply per client (the
  socket address, or the `X-Forwarded-For` client behind a proxy listed in the
  new `MCP_HTTP_TRUSTED_PROXIES` setting; IPv6 per `/64`) under a global
  ceiling. Clients behind one shared hosted egress still share the limit of
  60 token requests per minute; one residential IPv6 subscriber can supply
  enough `/64` peers to exhaust a global ceiling. The Compose example passes
  the optional
  `MCP_HTTP_TRUSTED_PROXIES`, empty by default, so existing deployments start
  unchanged. Guidance recommends exact proxy addresses or a dedicated
  proxy-only network, with every hop appending the observed upstream address.
  Token redemption accepts omitted `redirect_uri` only for an exact single
  registered authorization URI; a supplied value must match exactly. The
  Compose header distinguishes required values from optional empty defaults.
- #49 / F-036 v1 (accepted 2026-11-15): restore `token_refused` for
  refused authorization-code redemptions, with only `handler`, OAuth `error`
  and `status`. Validation order, responses and state handling stay unchanged,
  including family revocation on a matching replay; no `reason` field is added.

- #47 lot A / F-037 v1 (accepted 2026-11-15): the first
  valid upstream 429 ends a mutation as `failed` / `RATE_LIMITED`, without
  an automatic retry using stale authorization. A new client invocation
  performs fresh admission and authorization with its own audit records;
  uncertain writes are never automatically replayed.

- #47 lot B / F-038 v1 (accepted 2026-11-15): separate body reads
  and EOF probes from the unchanged 512 upstream-operation budget, retaining
  byte caps and deadlines so valid fragmented content can complete; treat
  case-sensitive `W/` validators exactly as absent validators in both
  descriptor and range responses, preserving existing strong derivation.
  Files with weak validators, previously readable, are now refused
  (`VERSION_UNAVAILABLE` at describe; `CONTENT_UNAVAILABLE` at open after a
  strong descriptor).

- #47 lot C / F-039 v1 (accepted 2026-11-15): bound file and stderr
  audit appends to 5,000 ms including queue wait, reject stream errors without
  waiting for a callback, refuse later writes until restart, and bound audit
  shutdown drain/release. Intent failure prevents dispatch; outcome failure
  preserves the upstream result with `audit:"outcome_unrecorded"` and the
  existing fixed diagnostic, now offered once on any first failure latch.
  Share the 1,000 ms stdio shutdown allowance with non-committed appends
  and route dedicated stdio exit through the shared production helper,
  racing stdout/stderr flush callbacks against a ref'd 250 ms timer capped
  by any remaining stdio budget; owned/library closure never terminates its
  host. Output still queued after 250 ms on a stalled pipe may be lost
  (earlier with a shorter remaining stdio budget). Synchronous fd 2 blockage and libuv file
  operations stuck during OS teardown remain unbounded and documented; a
  bounded Linux unread-pipe child test covers the runtime behavior.

- #47 lot D / F-040 v1 (accepted 2026-11-15): limit concurrent
  `kdrive_read` extractions to two process-wide, admitted before source buffering, with at most
  four waiters, served by oldest eligible identity, with one active permit
  and one live waiter per identity. Queue/identity refusal uses `SERVER_BUSY` without automatic
  retry; queued waits count against the existing invocation deadline and
  obey cancel/close. Failed/overdue termination releases the invocation slot
  within its deadline; a detached watcher retains the permit/identity until
  worker exit (BR-118 v3). Final authorization is
  preserved. Detached identities refuse immediately with `SERVER_BUSY`; fixed
  payload-free detach/release diagnostics use a process-owned stderr sink in
  stdio and HTTP, retained after session close, to signal capacity loss/recovery.
  When all permits are detached, every new extraction caller refuses immediately.
  Permanently stuck workers reduce capacity until restart. README/tool/compatibility guidance
  explains transient `SERVER_BUSY` without promising retry success.
  This bounds concurrent pipelines, not total memory.
- #47 lot E / F-041 v1 (accepted 2026-11-15):
  refuse trash, rename and move on source folders containing a
  configured root, using fresh same-drive ID ancestry and failing closed
  when it cannot be proved. Preserve `ACCESS_DENIED` and the existing denied
  audit event, allow overlapping configuration, and leave move destination
  handling and copy/upload/create contracts unchanged. R-17-2's known-ancestor
  bypass is addressed; visibility refusals and the external-mutation
  check-then-act window remain.

- #42 / F-042 v1 (accepted 2026-11-15):
  publish purpose, result and continuation descriptions for every MCP tool,
  and units, defaults, bounds and cross-field guidance for every parameter.
  Preserve existing unofficial/untrusted-content notices and mutation
  cautions; fixed trusted text only, with no validation or behavior change.

- #67 / F-043 v1 (accepted 2026-11-15): implement
  release-aware validation of the queue-fix changelog entry under BR-387 v2,
  retaining the README and compatibility documentation requirements.

## [0.6.0-beta.1] - 2026-11-13

### Added

- #2 / F-024 v2 (accepted 2026-11-13): gated beta publication. The npm package
  is renamed `@sstolz/kdrive-mcp-server` (command unchanged; `make pack`
  writes `artifacts/sstolz-kdrive-mcp-server-<version>.tgz`), and a
  dispatch-only `release.yml` with `make release-*` targets checks the tagged
  `main` commit, its CI, the registries and the protected `release`
  environment before an owner-approved image push and npm `beta` publish with
  provenance, then reads both back. Nothing is published by this change.
- #1 / F-023 v1 (accepted 2026-11-12): every CI job runs on GitHub-hosted
  `ubuntu-24.04`, and a `privacy-scan` job (`make privacy-scan`, needed by
  `ci-result`) scans the tracked tree, the pushed or PR commits and the PR
  title and body against deny patterns from the `PRIVACY_DENY_PATTERNS`
  secret, failing closed and printing only locations and pattern numbers.
  `runner-acceptance.yml` never runs in this repository.
- #114 / F-022 v2 (accepted 2026-11-12): Quality Gate failure summary. When
  the Sonar scanner exits nonzero, the `sonar` and `sonar-pr` logs show the
  gate status, up to 20 failed conditions and up to 20 current open issues of
  the project, read with the existing analysis token (a fixed degraded line
  when the token lacks Browse permission); server text is escaped and
  redacted, and the exit code is unchanged. `docs/development.md` documents
  the line formats and the token upgrade path.
- #105 / F-021 v1 (accepted 2026-11-11): container health check. The HTTP
  runtime answers `GET /healthz` with `{"status":"ok"}` in authenticated and
  insecure modes, without authentication, also for a loopback `Host`, within
  two windows of 120 requests per minute; `node /app/dist/healthcheck.js`
  probes it, and the runtime image has a `HEALTHCHECK` (every 10 s, 10 s
  timeout, 30 s start period, 3 retries). `docs/deployment.md` gains a Health
  check section.
- #104 / F-020 v1 (accepted 2026-11-11): `make audit` runs
  `npm audit --audit-level=high` inside `dev`, and a CI `audit` job, needed by
  `ci-result`, fails on any high or critical finding. `make check` does not run
  it (network advisory service).
- #103 / F-019 v1 (accepted 2026-11-11): persistent OAuth
  proxy state. The optional `OAUTH_STATE_FILE` (`--oauth-state-file`, YAML
  `oauthStateFile`; `proxy` mode over HTTP only) keeps registered clients and
  refresh families in a private SQLite file across restarts, so a client
  refreshes without registering or logging in again; consents, upstream flows
  and authorization codes stay in memory. The file must be a `0600` regular
  file in a private directory on a local file system, holds one exclusive lock
  and no upstream token or plain secret, and is a credential store. Five fixed
  startup refusals (`OAUTH_STATE_UNAVAILABLE`, `_LOCKED`, `_CORRUPT`, `_VERSION`,
  `_MISMATCH`), the events `store_loaded` and `store_write_failed` (a failed
  write latches the store with 503 until restart) and a family identity re-check
  at refresh. See `docs/oauth-proxy.md`. The owner-run real-client restart check
  has not been run.
- #19 / F-018 (accepted 2026-11-10; D-18-11 triggered: kDrive renamed a folder-named file and normalized an NFD name, so F-018 v2 is required before release): `kdrive_upload` in `write` and `share`
  modes. UTF-8 `text` or canonical `base64`, at most 524,288 decoded bytes,
  through the F-016 audit gate; `overwrite:false` sends `conflict=error`
  (observed kDrive refusal of an existing same-name file, not a guarantee),
  `overwrite:true` requires `file_id`, checked by the policy as the file
  called `name` in `parent_id`, and sends `conflict=version`. A response that
  does not report that file in that folder is `uncertain`; nothing is
  replayed. New owner-run `make kdrive-upload-acceptance`. BR-279–BR-289 and
  BR-035 v2, BR-060 v6, BR-190 v3, BR-266 v2, BR-274 v2 are active.
- #18 / F-017 (accepted 2026-11-10): controlled tree mutations. In `write` and
  `share` modes, `kdrive_create_folder`, `kdrive_rename`, `kdrive_move`,
  `kdrive_trash` and `kdrive_restore` run through the F-016 audit gate with
  production mutators (`src/kdrive/mutators.ts`) and a mutation port that sends
  one request per attempt on a new TLS connection (`NotSent` only before the
  handshake). Restore uses trash metadata plus the live former parent and
  returns an item only to that parent; configured roots cannot be trashed,
  renamed or moved; no permanent deletion. New owner-run
  `make kdrive-write-acceptance`. BR-260–BR-278 and BR-039 v2, BR-060 v5,
  BR-190 v2 and BR-200 v2 are active.
- #17 / F-016 (accepted 2026-11-10): mutation audit gate. `src/audit/sink.ts` writes JSONL
  `intent`, `outcome` and `denied` records to stderr or a private `0600`
  append-only file (`KDRIVE_MCP_AUDIT_LOG`, opened in `write`/`share` modes
  only, `fdatasync` per record); `src/mutation-gate.ts` admits, authorizes
  through the policy facade, records the intent, retries 429 only and returns
  `uncertain` for timeouts, lost responses and 5xx. The navigation controller
  gains `mutate`, and shutdown waits for in-flight writes to record their
  outcome. No write tool yet. BR-234–BR-259 and BR-069/BR-070 v2 are active.
- #70 / F-014 v7 (accepted 2026-11-09): production kDrive read adapter. `src/kdrive/` serves the
  policy, received-share, content and preflight ports over `node:https` with a
  fixed origin, per-connection public-address checks, one bounded storage
  redirect, deadlines, body bounds and bounded concurrency (ADR-006). The CLI
  now runs production preflight and serves stdio or HTTP (BR-016/071/123/175
  v2); the token stays in the adapter and the extraction worker starts with an
  empty environment. New owner-run `make kdrive-record` and
  `make kdrive-acceptance`. BR-190–BR-217 and BR-016/028/071/123/175 v2 are active.
- #13 / F-013 (accepted 2026-11-05): multi-architecture container image. A production
  `Dockerfile` (native build stages, digest-pinned Node 26.13.0, non-root
  `runtime`, dev-only `smoke`), `make image`, `make image-smoke` and the opt-in
  `make image-binfmt`, a per-architecture CI job `image`, and generic
  `examples/compose.yaml`, `examples/config.yaml` and `docs/deployment.md`. No
  image is published; the runtime still reports that it is not implemented.
- Pending #12 / F-012: authenticated Streamable HTTP in proxy mode. A
  `node:http` server in `src/http/` mounts the OAuth proxy handlers and the
  SDK transport behind exact routes, protected-resource metadata, Host and
  Origin checks, bearer verification of every MCP request, per-identity and
  per-route rate limits, bounded bodies, per-identity JSON-only sessions and an
  ordered shutdown, plus a loopback-only unauthenticated mode. A dev-only
  `make http-acceptance` composition serves a synthetic drive for the owner-run
  real-client check. BR-152–BR-171 (v1), BR-025 v2 and BR-059 v2 remain pending
  acceptance; no real client connection or production kDrive adapter is
  established, and the CLI is unchanged.

- Accepted #50 / F-011 v3 on main bc09d56: pre-merge quality gates. The lint gate adds
  `eslint-plugin-sonarjs` 4.2.2 (`recommended`) and typescript-eslint
  `strictTypeChecked`, with named and justified suppressions only and a bounded
  tests allowlist. The Sonar host comes from `SONAR_HOST_URL` or an external
  `SONAR_HOST_URL_FILE` and is never printed or tracked in active code. A new
  `make sonar-pr` target and `sonar-pr` CI job give same-repository pull
  requests a blocking Quality Gate on the dedicated `kdrive-mcp-server-pr`
  project; forks fail closed. Snapshot preparation runs read-only and secrets
  reach only analysis code that matches the pristine archive. Git metadata is
  read-only in the containers, and the Sonar jobs move `.git` aside when it
  changed, so the checkout post step never runs tampered Git configuration.
  Inline ESLint configuration comments stop the lint run. BR-144–BR-151
  (BR-144/150 v2, BR-151 v3), BR-010/012/014 v2 and BR-015 v3 are active; the
  owner configured `kdrive-pr-gate` and set `SONAR_ENABLED=true`
  (acceptance (private archive)).

- Accepted #21 / F-010 on main 3fc14c3bbbd57b3c52ca4b74c07a512720f0d627: a transport-independent bounded OAuth proxy
  in `src/auth/proxy/` (RFC 8414 metadata with RFC 9207, dynamic registration
  limited to the redirect allowlist, consent on every authorization,
  browser-bound one-use state, strict upstream ID-token verification, one-use
  60-second codes, one-hour ES256 access tokens, rotating refresh tokens with
  family revocation, bounded in-memory state). The access-token validator
  gains the BR-100 v2 upstream-issuer option, and HTTP redirect URIs may use
  `localhost` (F-002 v3 / BR-024 v2). BR-124–BR-143, BR-100 v2 and BR-024 v2
  are active; no HTTP listener is added (P-12) and no MCP client connection is
  tested (#12/#13).

- #14 / F-009 (accepted 2026-11-03): `kdrive_read` for strict encoded text,
  selected text from a conservative bounded PDF profile and complete resized
  PNG/JPEG-derived MCP images, with version-bound code-point continuation and
  owned workers. BR-109–123 / BR-060 v4 active (injected scope); no OCR, provider
  qualification, production entrypoint or release is established.

- Accepted #11 / F-008 on main2cec566ab8e2f030dbbbf47f04bf541e5eb48dc4, with owner-run AC-20 on main 7b046a0446930ab6a935510314c6c1b975d13550:
  production access-token validator in `src/auth/` (pinned `jose` 6.2.12
  runtime dependency), provider verdict and per-client mode decisions, the
  owner-run `make oidc-qualify` command with redacted reports, and the dated
  [MCP client compatibility matrix](docs/mcp-client-compatibility.md).
  Infomaniak and Gitea are both `proxy-only`, so every client resolves to
  `proxy` and P-21 is promoted to 0.2. BR-094–BR-108 are active. No HTTP/OAuth
  runtime is added and client connections remain `not tested`.

- Accepted #10 / F-007 injected scope on main4f84e4bb5343274d779ff43061effb60aa3cb64b: policy-protected raw byte downloads, strong
  normalized version binding, complete binary resources and shared bounded read
  retries. BR-082–093 v1 / BR-060 v3 are accepted for injected scope; no production provider,
  credential binding, extraction, release or publication is added.

- Accepted #9 / F-006 injected scope on main30e059ef8ef3540c4aa4bb6a0de0bf209c963b12: four additional guarded collection tools,
  common opaque session continuation, ordered roots, cross-call deduplication,
  five-list-call proof/data budget and fixed scalar redaction. BR-072–BR-081 v1
  and BR-060/065 v2 are accepted for that injected scope; no production provider or release is added.

- Accepted #8 / F-005 injected scope on main209a68de956b328e04e2d98d6745128a587184bd: real injected SDK stdio navigation with four
  read tools, guarded metadata/list projection and anchor-based path resolution,
  cumulative safe registration, unofficial/untrusted-data notices and finite
  sanitized input/output/session ownership. Terminal-only lists refuse
  continuation until #9. The production CLI keeps exact existing diagnostics;
  no real provider adapter, production access, HTTP/resources or release is added.
  BR-059–BR-071 v1 are accepted for that injected scope; #6/#7 production ACs remain blocked.

- #7 / F-004 v1 (accepted 2026-11-09): separate injected received-share authorization,
  opt-in discovery and positive root/child proofs, recipient-path effects,
  list-only reads cached for less than 60 seconds, fresh doubly gated mutation
  capability checks and unconditional re-sharing refusal. Synthetic policy
  tests add no production adapter, MCP registration or real write; production
  AC-14/AC-15 passed through F-014 AC-25 on main `2a9c1e3`. BR-047–BR-058 are active.

- #6 / F-003 v2 (accepted 2026-11-09): abstract injected configured-tree policy,
  strict runtime evidence and operation validation, fresh checks, bounded
  descendant proofs, deny matching and immediate guarded dispatch. Synthetic
  AC-01–AC-18 implementation adds no production adapter or MCP registration;
  AC-19/AC-20 passed through F-014 AC-23/AC-24 on main `2a9c1e3`; BR-029–BR-046
  are active. No release is established.

- Accepted documentation preparation for #5: English read API evidence dossier, bounded GET-only
  probe plan and explicitly invented synthetic examples. Historical observations,
  public-source claims and unmeasured cases remain distinct. The original bounded
  init attempt returned HTTP 401 and retained no body or inventory. A separately
  approved receipt-preserving retry returned HTTP 200 with three bounded ID/role
  projections; see the sanitized retry evidence (private archive).
  Authentication provisioning was fulfilled at that checkpoint; remaining fixture
  measurements were then unavailable. Documentation acceptance on main
  `62683840cbdcd8f57786200deea18bfc8c533f63` is recorded in
  the documentation acceptance report (private archive).
  No working adapter is established.
- Navigable [business-rule index](business-rules/README.md) covering all 28
  allocated IDs, canonical/historical sources, accepted statuses and preserved
  successor chains (#35).
- Migrate all 28 allocated rules to YAML metadata, an initial BR version 1,
  Rule/Rationale, concrete Given / When / Then Examples, Verification and History
  (#35). Extract four never-active historical definitions verbatim into canonical
  records, preserve existing meanings/chains and disclose missing test mappings.
  Align prospective feature/rule templates and navigation with the user-updated
  AGENTS skeleton and same-purpose BR-version policy; no contract change or
  release is established.
- Complete 122 previously missing active-rule verification entries with 121
  automated boundary cases and one actual GNU Make 3.81 help test, preserving
  existing product behavior, rules and tests (#35). Historical never-active
  allocations retain their original verification targets.
- Accepted #4 / F-002 v2: bounded CLI/environment/explicit-YAML
  configuration, drive/root selection, read/write/share settings, credential
  references and redacted diagnostics, with an injected startup-preflight
  boundary. Local CLI preparation selects stdio/HTTP and exits with an explicit
  runtime-unavailable diagnostic. No real resolver, MCP/HTTP server or OAuth
  implementation is established. Acceptance on main
  `88bf8caa7412988e11099a4a01f9e600aa38eeee` is recorded in
  the final acceptance report (private archive).
- Accepted foundation for #3 / F-001 v4: diagnostic TypeScript package, isolated
  injected drive client, Docker/Make quality workflow, five mandatory CI jobs,
  V8/LCOV coverage and conditional guarded remote Sonar analysis. Acceptance on
  main `f2d38b32dbbd78059da6754bb11d9b8e561fd645` is recorded in
  the acceptance report (private archive). No release or working MCP
  server is established by this foundation.
- Accepted #2 documentation baseline: delivery policy, specification templates
  and planning records, preserving the French historical sources. Acceptance of
  all 19 reviewed file blobs on main
  `40a80e31c88d3bdf4a52e4437ae4f3f538a732c4` is recorded in
  issue #2 (archive issue 2). This accepted
  documentation baseline establishes no working server capability or release;
  remaining repository-enforcement work stays separate in #1.

### Changed

- #2: the README starts with a beta notice (the interface may change before
  1.0) and the unofficial, non-affiliated notice; the npm description says the
  same. `docs/publishing.md` records the chosen package and image names, the
  `0.6.0-beta.N` versions and the release gate.
- #105 / F-021 v1 (accepted 2026-11-11): behind Traefik, routing to the
  container now waits until Docker reports it `healthy` (up to one 10 s
  interval after each start). Deployments whose effective port differs from
  `MCP_HTTP_PORT`, whose MCP endpoint is `/healthz` or whose `MCP_HTTP_HOST`
  is not reachable at `127.0.0.1` override `healthcheck.test` or use
  `--no-healthcheck` (see `docs/deployment.md`).
- #103 / F-019 v1 (accepted 2026-11-11): every OAuth proxy refresh token,
  with or without `OAUTH_STATE_FILE`, is `<family id>.<secret>` (66 characters) and only its secret is
  hashed; a token in the former format is refused with `invalid_grant`, which a
  restart without the file already caused. A stored redirect URI is usable only
  while it is still in `OAUTH_ALLOWED_REDIRECT_URIS` (BR-128 v2). BR-023 v2,
  BR-024 v3, BR-124 v2, BR-128 v2, BR-139 v2, BR-140 v2, BR-142 v2, BR-143 v2,
  BR-152 v2 and BR-169 v2 are active. `docs/oauth-proxy.md`, `docs/deployment.md` and the examples
  describe the setting.
- Accepted #101 / F-013 v3: `docs/deployment.md` states that the
  runtime image serves kDrive and adds a personal server step-by-step guide and
  a Troubleshooting section; `examples/compose.yaml` sets
  `KDRIVE_MCP_MODE: read`, `stop_grace_period: 75s` and commented write-mode
  audit settings (BR-187 v2).
- #91 / F-018 v2 (accepted 2026-11-11): `kdrive_upload`, `kdrive_create_folder`
  and `kdrive_rename` refuse names that are not in Unicode NFC
  (`INVALID_ARGUMENTS`, no request), and their descriptions say so. The
  owner-run upload acceptance checks the refusal, an NFC upload stored
  unchanged, and observes a compatibility ligature and the folder-name rename.
  BR-260 v2, BR-263 v2, BR-279 v2, BR-283 v2, BR-287 v2 and BR-288 v2 are
  active.
- #72 / F-015 v2 (accepted 2026-11-06): CI runs on an isolated self-hosted runner, one Lima VM
  per job restored from a golden disk, with host-enforced egress and JIT
  registration (`ops/runner/`, `docs/self-hosted-runner.md`, ADR-007).
  `ci.yml` adds the `changes`, `fork-refusal` and `ci-result` jobs, skips the
  heavy jobs on records-only PRs and cancels superseded PR runs; a dispatched
  `runner-acceptance.yml` probes the isolation. BR-218–BR-233, BR-015 v5,
  BR-149 v2, BR-178 v2 and BR-183 v2 are active, with BR-231 at v2.
- #63 / F-012 v2 (accepted 2026-11-05): `make http-acceptance` reads the upstream client
  secret and signing key from `HTTP_ACCEPTANCE_SECRETS_DIR`, a directory outside
  the checkout validated by `scripts/http-acceptance-entry.sh` and mounted
  read-only at `/run/secrets` for that run only; it refuses while a `secrets`
  path exists in the checkout, and `make sonar`, `sonar-pr` and `quality` refuse
  one too. BR-171 v2 and BR-189 were accepted on main `7b8b52d`.
- F-003 v2 / BR-042 v2 preserve external-drive refusal in the configured-tree
  route while frozen F-004 v1 defines the separate received-share route. Preserve
  F-003 v1 verbatim and its accepted abstract stage at main
  `f31ee2f0e772c87d4ebfbe6a7aa77bc925d5b330`; #6 production AC-19/AC-20 and
  all full-acceptance markers remain pending. No version/release change.

- Record bounded #5 read evidence for owned pagination/metadata, known ranges,
  opaque nonstandard header equality and invalid-limit handling, preserving
  stopped attempts and explicit unknowns; synchronize workflow/learnings and
  public operational records without product or version changes. See the
  sanitized measurements (private archive).

- Pending #38 acceptance: require structured per-ticket token-usage snapshots
  and measured closure reporting, separating missing, shared and unattributable
  usage without double-counting cached input; classify issues with one English
  type label and one or two area labels. This documents the workflow only;
  it introduces no tracker, gate, product behavior or release.
- Accepted documentation preparation for #5: ignore the exact owner-designated credential path
  `/.config/kdrive-token`, synchronize public #35 post-acceptance records and
  the separately authorized local branch-cleanup records, and correct stale
  current-policy/#2 changelog status. Credential contents,
  historical planning snapshots, product behavior and version metadata are
  unchanged; no release is authorized.
- Accepted correction for #28 / F-001 v4: use the official scanner's Project token
  authentication and built-in Quality Gate waiting, with explicit external
  local-file loading, credential-redacted diagnostics and retained exact-main,
  fresh-coverage and timeout guards. Remove custom metadata/gate probes and
  legacy compatibility environment prerequisites; no GitHub secret transfer,
  CI activation, privacy verification or release is established by this entry.
  The merged wrapper completed actual-main live analysis and its built-in
  Quality Gate; F-001/BR/capability completion markers are synchronized in #4.

### Fixed

- #104 / F-020 v1 (accepted 2026-11-11): the dependency audit is clean.
  `package.json` overrides make Jimp use the root Zod 4 instead of a nested
  Zod 3.25.76 (high
  [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5))
  and pin `minimatch` 11.0.8 (moderate tooling advisory); `tsconfig.json` sets
  `skipLibCheck` (ADR-009). An install of the packed tarball does not get the
  overrides (see `SECURITY.md`).
- Accepted #100 / F-018 v3: `kdrive_create_folder` and
  `kdrive_rename` refuse a `name` holding an unpaired surrogate
  (`INVALID_ARGUMENTS`, no gate run, record or request), through the name
  validator they now share with `kdrive_upload`, whose behaviour is
  unchanged (BR-260 v3).
- Accepted #100 / F-018 v3: the adapter User-Agent and the MCP
  server info version come from `PACKAGE_VERSION` instead of a hard-coded
  `0.1.0` (F-014 BR-190 fixed request headers, D-18-15). No observable change
  while the package version is `0.1.0`.
- Accepted #50 (F-011 v3, BR-151 v3): the Sonar CI jobs save and
  compare `.git/config.worktree`, which the pinned `actions/checkout` writes on
  the runner, instead of refusing it; `commondir` and `modules` stay refused.
- Accepted #50: clear the 17 minor Reliability findings that failed
  `kdrive-pr-gate` on the P2 baseline of `main` `42cbaeb`, then the 6 more
  found by the re-run on `87bbc31` (`replaceAll`,
  `String.fromCodePoint`, `codePointAt`, `Number.parseInt`, `new Array`, and
  string patterns instead of single-character regexes);
  behaviour is unchanged.
- Pending #7 acceptance: reject complete received-root snapshots containing
  inconsistent same-drive path identities before cache/use, and synchronously
  recheck snapshot age after awaited evaluation immediately before protected
  execution or discovery/collection output. Add independent queued-microtask
  expiry tests and preserve permitted unique/overlapping-anchor controls.

- Pending #7 acceptance: normalize received capabilities to known primitive
  predicates without invoking nested accessors/toJSON methods; reject owner-root
  substitution in every relative chain; reconcile compatible overlapping shared
  anchors while preserving stronger proofs and strict configured-tree ancestry.
  Add tests for each independent PR #43 review finding; no production capability
  or release is established.

- Accepted #33: explicit CLI argument cursor advancement removes the remaining
  S2310 finding without changing inline/separate value consumption, transport
  progression or frozen configuration diagnostics.
- Accepted #31: behavior-preserving configuration refactoring addresses the exact
  official scanner violations and regex-review findings from #4's earlier failed
  actual-main Quality Gate. F-002 v2, diagnostics, validation order and all
  existing gates remain unchanged. Both corrections and #4 passed final
  acceptance on main `88bf8caa7412988e11099a4a01f9e600aa38eeee`, including the
  official Quality Gate; see the evidence (private archive).

### Removed

- This repository's #1: the public-export tooling (`scripts/public-export.ts`, its tests and the
  `public-export` and `public-commit` Make targets), used once to publish this
  repository from the archive.

[Unreleased]: https://github.com/sstolz/kdrive-mcp-server/compare/v1.1.0...HEAD
[1.1.0]: https://github.com/sstolz/kdrive-mcp-server/compare/v1.0.1...v1.1.0
[1.0.1]: https://github.com/sstolz/kdrive-mcp-server/compare/v1.0.0...v1.0.1
[1.0.0]: https://github.com/sstolz/kdrive-mcp-server/compare/v0.6.0-beta.2...v1.0.0
[0.6.0-beta.2]: https://github.com/sstolz/kdrive-mcp-server/compare/v0.6.0-beta.1...v0.6.0-beta.2
[0.6.0-beta.1]: https://github.com/sstolz/kdrive-mcp-server/releases/tag/v0.6.0-beta.1
