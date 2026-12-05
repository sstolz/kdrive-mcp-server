# kDrive API observations

Durable knowledge about the kDrive API, measured while building this server.
Each entry gives its date, the method, the result and where its evidence is
kept. Measurements used dedicated test folders on one account and drive, or on
two accounts and their drives for share qualification; these are observations,
not provider guarantees.
Identifiers, names and raw responses stay out of this file.

Route placeholders: `{d}` is a drive ID, `{f}` a file or folder ID, `{p}` a
parent folder ID.

## Authentication and drive discovery

### Access tokens are opaque

- Date: 2026-11-03.
- Method: an owner-run OIDC qualification of the Infomaniak provider
  (`make oidc-qualify`), with the server's JWT validator.
- Result: the Infomaniak access token is opaque (the validator answers 401
  `malformed`); the ID token is a JWT. The provider is usable only behind the
  OAuth proxy of this server (`proxy-only`), never by direct token validation.
- Evidence: (private archive).

### kDrive token scope

- Date: 2026-11-17.
- Method: owner-run personal deployment of `1.0.0` with a claude.ai connector.
- Result: in **Tokens API → Créer un token**, the OAuth API application only
  offered OpenID scopes. **Application par défaut** offered **drive — Produits
  Drive**. A token without the `drive` scope received `403 all_scopes` from
  kDrive and startup failed with `[PREFLIGHT_FAILED]`. The OAuth application's
  client ID and secret are used only for login.
- Evidence: [issue #99](https://github.com/sstolz/kdrive-mcp-server/issues/99).

### Drive initialisation

- Date: 2026-11-02.
- Method: one bounded `GET /2/drive/init?with=drives` with an API token, after
  a first attempt with an expired token.
- Result: the expired token gave HTTP 401 with no usable body; the retry gave
  HTTP 200 with one projection per accessible drive (ID and role). A bare
  `GET /2/drive` was reported as 422 in the earlier historical notes.
- Evidence: (private archive); summary in `docs/kdrive-read-evidence.md`.

## Paths and configured roots

### Hidden personal-space segment and deny patterns

- Date: 2026-11-17.
- Method: owner-run personal deployment of `1.0.0` with a claude.ai connector;
  path-root, folder-ID root, listing and read checks.
- Result: the personal space sits under a `Private` folder in the API tree,
  hidden by the web UI. `123456:/Documents` did not resolve the intended root;
  `123456:/Private/Documents` did, as did a root by folder ID. Deny patterns
  used the same full paths: an absolute pattern written from the web UI path,
  such as `/Documents/Confidential/**`, was accepted but matched nothing in the
  personal space. Write the pattern from the full path, for example
  `/Private/Documents/Confidential/**`. The prefixed subfolder pattern hid the
  folder from listings and refused listing or reading inside it with
  `ACCESS_DENIED`. A filtered
  item looked the same to the client as a missing one. With the configured
  root, access to `/Private` and `/` was refused with `ACCESS_DENIED`; the
  drive listing showed only the configured root.
- Evidence: [issue #99](https://github.com/sstolz/kdrive-mcp-server/issues/99).

## Reads

### Children pagination

- Date: 2026-11-02.
- Method: listing `GET /3/drive/{d}/files/{f}/files` over a synthetic folder of
  1,001 children, two pages of `limit=1000`.
- Result: HTTP 200 pages of 1,000 + 1 items, no duplicate, exact union and a
  terminal page. `limit=5000` was refused earlier with 422
  `validation_rule_max`; an invalid limit returned 422 `validation_failed`
  without validation details.
- Evidence: (private archive).

### Downloads redirect to a storage host

- Date: 2026-11-02.
- Method: `GET /2/drive/{d}/files/{f}/download` with `Range` headers on a
  16-byte synthetic binary.
- Result: the API answers 302 to a storage host; the storage host answers 206
  with the exact bytes for `0-0`, `7-9` and `15-15` (matching
  `Content-Length`), and 416 with an empty `text/html` body for `16-16`. The
  storage hop is followed without the bearer token.
- Evidence: (private archive).

### ETag shape

- Date: 2026-11-02 and 2026-11-04.
- Method: repeated range downloads of an unchanged file; header capture on
  every write-probe response.
- Result: download responses carry a bounded opaque ETag that is stable for an
  unchanged file but does not follow the standard syntax. None of the 85
  write-probe responses carried an `ETag` header. Conditional requests are not
  qualified: `If-Match` is ignored on rename.
- Evidence: (private archive).

### Error codes and rate limits

- Date: 2026-10-31 to 2026-11-04.
- Method: about 30 historical GET samples, then the write probes, all bounded
  (at most about 100 requests per session).
- Result: unknown ID 404 `object_not_found`; inaccessible drive 401
  `not_authorized`; invalid parameter 422 `validation_failed` (historical
  samples, `docs/api-notes.md`). No rate-limit header and no 429 were seen in
  any session. No rate ceiling was sought.
- Evidence: historical notes in `docs/api-notes.md`; (private archive).

## Writes

### Write routes and their answers

- Date: 2026-11-04.
- Method: owner-authorized probes in one disposable folder (Stage A, 16
  requests; Stage B, 69 requests).
- Result: create folder (`POST /3/drive/{d}/files/{p}/directory`) and direct
  upload (`POST /3/drive/{d}/upload?directory_id&file_name&total_size&conflict`)
  are synchronous and return the file object. Rename
  (`POST /2/drive/{d}/files/{f}/rename`), move
  (`POST /3/drive/{d}/files/{f}/move/{p}`), trash
  (`DELETE /2/drive/{d}/files/{f}`) and restore
  (`POST /2/drive/{d}/trash/{f}/restore`) return a cancellable action
  (`cancel_id`, `valid_until`) whose effect is visible immediately.
- Evidence: (private archive); summary in `docs/kdrive-write-evidence.md`.

### Upload collisions

- Date: 2026-11-04.
- Method: uploads with `conflict=error` onto an existing name: one sequential,
  four concurrent pairs, four with a half-sent upload held while another
  completed.
- Result: 9/9 refused with 409 `file_already_exists_error`, the original
  unchanged; the name is (also) checked when the upload completes.
  `conflict=rename` creates `<base> (1)`; `conflict=version` keeps the same ID
  and replaces the content. Names are case-sensitive: case-only variants
  coexist. A size mismatch gives 400 `upload_failed_error`; a 0-byte upload is
  accepted. Atomicity under every interleaving is not proven.
- Evidence: (private archive).

### Rename and move collisions

- Date: 2026-11-04 and 2026-11-10.
- Method: write probes, then the owner-run write acceptance on main.
- Result: rename or move onto an existing sibling name gives 409
  `conflict_error`, nothing changed. Creating a folder under an existing name
  gives HTTP 400, not an automatically renamed folder.
- Evidence: (private archive) (steps 3 and 7).

### Upload names

- Date: 2026-11-10 and 2026-11-11.
- Method: owner-run upload acceptance on main (63 and 65 requests).
- Result: the upload response carries `parent_id`, equal to the destination;
  `Content-Type: application/octet-stream` is accepted. A file named like an
  existing folder is answered 200 but stored under another name in the same
  folder. A decomposed (NFD) name is stored under a different name, presumably
  its NFC form; NFC names, including the compatibility ligature U+FB01, are
  stored unchanged, so no NFKC rewriting is applied.
- Evidence: (private archive).

## Trash and restore

### Trash metadata

- Date: 2026-11-04 and 2026-11-10.
- Method: `GET /3/drive/{d}/trash/{f}` after trashing files and folders, then a
  restore after the former parent was renamed.
- Result: a trashed item has `status` `trashed`, `deleted_at`, `deleted_by`,
  `parent_id` (former parent) and `path` (former path); `parents` is empty for
  the trashed root. Children of a trashed folder have `status`
  `trash_inherited`. `path` is a deletion-time snapshot: it does not follow a
  later rename of the former parent.
- Evidence: (private archive) (step 6).

### Restore recreates a trashed parent

- Date: 2026-11-04.
- Method: restore of a child while its former parent was still trashed.
- Result: HTTP 200; the server created a new folder (new ID) at the former
  path and restored the child into it. Restoring the original folder then gave
  409 `conflict_error`. Restoring over a live same-name item also gives 409
  `conflict_error`, without overwrite. This server therefore restores only when
  the former parent is live.
- Evidence: (private archive).

## Real acceptance run (token A, phase 1)

### Field presence, identity binding and unqualified probes

- Date: 2026-12-03.
- Method: the protected real-acceptance workflow (run 47084847613, attempt 1)
  on main `093bcb2`, with token A only; sanitized summary of schema v2, no
  identifiers or values.
- Result: drive initialisation carried the drive list, a drive ID and a drive
  role; the account ID, the user ID, `has_more`, a cursor and unknown keys were
  absent. Folder children lists carried `has_more` and a cursor. Items carried
  ID, drive ID, parent ID, name, type, status, creator and last-modified time;
  trashed items carried status, parent ID and creator; a version carried its
  ID; a scoped trash list carried `has_more`. Identity was bound as
  `first-create-bound`: it came from the marker's creator and was confirmed by
  reading back the first confined create. Identity, inventory, versions, trash,
  version deletion and trash purge were qualified. Share was not qualified: the
  share create returned an error (`shareEnabled: no`). Timestamp was not
  qualified. Anchor was not run. The trash read returned 1 error in 7 calls and
  the probe still qualified. The 32 item reads had a p50 of 366 ms and a p95 of
  432 ms. Cleanup was clean.
- Evidence: [issue #87 sanitized summary](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7375158088); acceptance in
  [issue #87](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7376306129).

### Public share link and timestamp upload

- Date: 2026-12-03.
- Method: the protected real-acceptance workflow (run 47169323273, attempt 1)
  on main `57b3736`, with token A only; sanitized summary of schema v3, no
  identifiers, values or link URL.
- Result: on a disposable file with no share link, the link GET answered
  HTTP 404. A create with `right: public`, download allowed, edit refused and
  no expiry succeeded, and the read-back link carried `url`, `file_id`,
  `right`, `valid_until` and `access_blocked`. After the link DELETE, the link
  GET answered HTTP 404 again. A versioned upload (`conflict=version`) with the
  `last_modified_at` query parameter set the file's modification time, read
  back on both the child and the anchor. Every A-only probe, including share,
  timestamp and anchor, was qualified; no mutation failed (no mutation failure status). Route
  metrics recorded 2 share-GET errors, the two expected HTTP 404 absence
  probes, and 1 trash-read error in 7 calls. Cleanup was clean. The v2 facts (absent init user ID,
  `first-create-bound` identity, `has_more` on folder and scoped trash lists)
  held.
- Evidence: [issue #87 sanitized summary](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7387680233); acceptance in
  [issue #87](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7387867115).

## Cross-account sharing and disposal

### Sharing by user ID after drive membership ends

- Date: 2026-12-05.
- Method: two bounded share-diagnostic workflows. In the first, the
  recipient's drive membership at share time was not measured (it had just
  been re-added through an owner web-UI share); before the second, the owner
  observed in the web UI that the recipient was no longer among the drive's
  users. Both real runs on main `d6719b7` measured `aListed: not-listed`.
- Result: `POST /2/drive/{d}/files/{f}/access/users` with `user_ids` and
  `right: write` succeeded in both cases; the access listing showed the
  recipient with status `active`. The earlier e-mail invitation through
  `POST /2/drive/{d}/files/{f}/access/invitations` returned 422; its cause
  was not established.
- Evidence: [first diagnostic](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7435494810),
  [second diagnostic](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7435809574);
  earlier invitation result in [F-058 fact M5](../../features/F-058-b-setup-qualification.md#facts-and-their-standing)
  (`87-acceptance-3-orchestrator`, #87).

### External membership after the last share is cancelled

- Date: 2026-12-04 (recorded 2026-12-05).
- Method: owner observations in the web UI after cancelling shares and after
  removing access to the drive, followed by another share to the same recipient.
- Result: cancelling a folder share initially left the recipient listed as
  External with no active share; a later observation after all shares were
  cancelled found the recipient absent from the drive's users. Removing access
  to the drive also removed all shares and the user entry. Re-sharing needed
  no acceptance, including after the recipient disappeared from the users.
  The cause and delay of the later disappearance were not established.
- Evidence: [F-058 facts M7/M8](../../features/F-058-b-setup-qualification.md#facts-and-their-standing),
  including #87 `87-observation-owner-2`.

### Received-share listing and drive membership

- Date: 2026-12-05.
- Method: the two bounded share diagnostics polled received listings and an
  exact direct folder read for up to 180 seconds. Membership in the first was
  not measured (recipient just re-added by an owner UI share); in the second
  the owner observed it absent in the web UI. Both real runs on main
  `d6719b7` measured `aListed: not-listed` and `aListing: not-listed`.
- Result: unscoped `GET /3/drive/files/shared_with_me` listed the folder at
  about 1 second in the first diagnostic. In the second it never listed the
  folder within 180 seconds, although `GET /3/drive/{d}/files/{f}` on the
  owner's drive returned 200 at about 2 seconds. In both real runs the
  probe's listing read did not contain the folder (`aListing: not-listed`)
  while the direct read proved `visible-write`. The recipient's own-drive-scoped
  `/3/drive/{d}/files/shared_with_me` never listed it in either diagnostic.
  The case of a recipient measured as listed (`aListed: listed`) remains
  unmeasured. These samples establish no general listing-convergence guarantee.
- Evidence: [first diagnostic](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7435494810),
  [second diagnostic](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7435809574);
  product consequence [#168](https://github.com/sstolz/kdrive-mcp-server/issues/168).

### Direct-read denial after access deletion

- Date: 2026-12-05.
- Method: both protected real-acceptance runs on main `d6719b7` deleted the
  recipient's access, then probed its direct item read and token liveness.
- Result: both runs recorded 401 as the accepted probe denial class and
  qualified B with clean cleanup. Denial onset timing was not measured.
- Evidence: [first real run](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7438098081),
  [second real run and AC-12 verdict](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7438185898).

### Exact-item trash proof supports disposal on the second account

- Date: 2026-12-05.
- Method: the share diagnostics and both actual-main qualification runs used
  an exact per-item trash read, confined purge and exact-item 404 verification;
  a characterization reproduced the v4 control-listing validation failure.
- Result: exact-item disposal worked on the second account in both diagnostics
  and both real runs. The characterization reproduces every M9 counter
  through the v4 trash control-listing validation, a sufficient explanation;
  the real root cause is not confirmed because the real control data was not
  captured.
- Evidence: [first diagnostic](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7435494810),
  [second diagnostic](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7435809574),
  [PR #170 characterization](https://github.com/sstolz/kdrive-mcp-server/pull/170#issuecomment-7437305269),
  [first real run](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7438098081)
  and [second real run](https://github.com/sstolz/kdrive-mcp-server/issues/87#issuecomment-7438185898).

## Not measured

Maximum upload and download sizes, the cancel endpoint and `valid_until`
semantics, restore to an explicit destination, share-link options other than
a public link without expiry, locks, write rate limits, received-share ancestry, search completeness and cursor expiry remain
unmeasured.

## Info metadata units and received-role normalization

- Date: 2026-12-05.
- Method: one protected automated F-059 run on an actual main-branch commit
  against a real account, reusing existing file, folder and received-share
  samples. Parsed response envelopes were inspected through the compiled
  production adapter used by `kdrive_info`, without replacing its conversion.
- Result: the file's raw numeric `size` matched the known uploaded byte count.
  Its numeric `last_modified_at`, written with a known timestamp, read back
  identically and converted to the expected whole-second UTC value. This proves
  field identity and write/read symmetry; it alone does not establish the unit.
  Folder info size was null. A server-set folder `last_modified_at` fell inside
  the procedure's seconds wall-clock window, independently supporting numeric
  Unix seconds as the unit. The folder date's provenance was not established.
  A received share's raw scalars and info output agreed. After the share,
  account A's init listed account B's drive with role `external`, and received-role
  normalization succeeded. File, folder and received outcomes were all
  `qualified`; the run succeeded and cleanup was clean. These observations cover
  one run, not all accounts or folder-date semantics. Transport and header
  handling are not evidenced by the parsed-response inspection.
- Evidence: [#75 acceptance](https://github.com/sstolz/kdrive-mcp-server/issues/75#issuecomment-7441136090) (main `992e141`).
