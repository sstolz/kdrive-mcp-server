# Share visibility diagnostic

This measures B-to-A user sharing, propagation across three API views, and
revocation. It does not qualify or accept F-058 or change the acceptance flow.
Both protected account tokens are required. No invitation acceptance is attempted.
The diagnostic grants `write`, exactly as the qualification probe does, so that it
reproduces the share that run 47445093815 made.

Dispatch **Share visibility diagnostic** in Actions, on `main`, in the canonical
repository. The `real-acceptance` environment protects the two tokens. Its
concurrency group serializes the diagnostic with qualification. The workflow
builds first, then calls `make share-diagnostic`. Never dispatch while manually
using the acceptance fixtures. Each account needs its unique
`kdrive-mcp-acceptance-marker`, at the drive root or under `Private`; B's marker
must be empty and A must have no existing received item from B's drive.

The launcher uses the qualification Compose runtime with a read-only workspace,
read-only token files, private temporary state and a separate writable evidence
mount. It removes its private files on exit. Requests use the fixed API host,
public-address validation and the production TLS connector. No redirects or
arbitrary routes are followed. Writes are restricted to folders created by this
invocation; cleanup verifies exact folder and creator metadata before deletion.
An uncertain create is reconciled by its unique name, without replaying it.

The artifact is `share-diagnostic-<run_id>-<attempt>-<sha>`, containing
`summary.json`; the same JSON is printed and appended to the workflow step
summary. It contains:

- `schemaVersion`, `runId`, `attempt`, `sha`, `date`: public run metadata.
- `preconditions`: `not-run`, `met`, or `refused`. A refusal causes no writes.
- `failureReason`: `none`, or the constant name of the check that stopped the
  diagnostic (for example `marker ambiguous`); any other error is `other`.
- `stepStatusClasses`: HTTP status classes per fixed operation and account;
  `transport` denotes no usable response, `diagnostic: incomplete` a stopped flow.
- `shareResult`: per-user `success`, `failure`, `other`, `missing` or `not-run`.
  HTTP success alone does not establish visibility.
- `access`: B's first-tick access response classes, A's presence (`yes`, `no`,
  `unknown`) and an enum-like status or `other`.
- `views.V1/V2/V3`: unscoped received items, received items scoped to A's own
  drive, and A's direct read of B's item. Each has first-seen/first-absent
  seconds since the corresponding share/revoke response, or `never`, and the
  set of observed status classes. For listings, `matchedDriveRelation` is
  `owner-drive` for B's drive or `other` for an ID match in another drive.
  Only an ID-and-B-drive match counts as seen. Incomplete listings and server
  errors cannot prove absence. A direct 403/404 proves absence.
- `rateLimitCount`, `appearancePolls`, `revocationPolls`: counts. Polls start
  immediately, then wait five seconds, for at most 180 seconds per phase;
  requests and Retry-After waits can extend the last tick. Both phases stop
  after two consecutive ticks in the desired state. The first-access request
  happens only once, on the first appearance tick.
- `cleanup.result`: `clean` or `unresolved`, and `failingSteps`. Each cleanup
  step is best effort; unrelated cleanup continues after a failure.

Retry-After (seconds or HTTP date) is capped at 30 seconds; three consecutive
429 responses stop a read and polling proceeds to cleanup. Mutations are never
blindly retried. Requests have five-second deadlines, ordinary work stops at
650 seconds and cleanup at 800 seconds. A launcher watchdog stops the runtime
before 15 minutes. A forced stop can interrupt cleanup; an initial conservative
`interrupted` summary remains for recovery. A process killed before completing
cannot echo its final summary. If the launcher refuses before the runtime starts
(missing token, override file), no `summary.json` exists and the upload step
fails with "no files found"; the launcher's stderr line gives the cause.

If cleanup is `unresolved`, or the artifact is missing after cancellation, use
the test accounts' web UIs: find only `diag-<runid>-<attempt>` under B's marker
and `diag-<runid>-<attempt>-a` under A's marker. Revoke A's access on B's folder,
trash these disposable folders, then permanently delete these exact folders
from the respective trash. Verify that neither remains. Do not empty the whole
trash or remove the marker or unrelated data. Share no raw API responses or
private journal; record only the failing step and sanitized recovery outcome.
`never` is a measurement, not an acceptance failure or an inferred API rule.
