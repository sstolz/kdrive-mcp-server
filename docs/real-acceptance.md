# Protected real-acceptance qualification — phase 1

F-057 v1 / #87 delivers qualification only. It does not complete real acceptance,
close #75 or #87, activate a release or measure #77 product traffic. The product's
5,000 ms deadline is unchanged. Normal PR CI rehearses the entire procedure with
synthetic credentials and services; successful rehearsal and code review precede
any owner-run Real dispatch. Never put private setup values in this public tree,
workflow inputs, repository variables, issue comments, screenshots or artifacts.

## One-time owner setup (in this order)

1. Explicitly create the `real-acceptance` environment in the canonical repository.
   Set **Selected branches and tags**, with exactly one **branch** policy `main`
   (main-only, no wildcard/tag policy); disable required reviewers/per-run approval.
   Do this **before storing any secret**. Do not rely on implicit creation.
2. Dispatch `.github/workflows/real-acceptance.yml` on main with the sole mode
   `qualification`, still secret-free. Inspect the sanitized environment policy
   outcome from `make real-acceptance-admit`. The environment and deployment-branch
   endpoints must both be readable with the job token. Failure stops here; never
   add a broader fallback credential. A missing A setup subsequently refuses and
   is expected; this is not successful qualification.
3. Prepare a dedicated synthetic account A, with only disposable test drives
   accessible, including intentionally received test drives. Issue a token with
   product-wide **drive** scope only; do not add identity/OpenID scopes. Scope
   alone does not constrain drives. Privately record expiry, revocation and
   rotation instructions. Never refresh the token in CI. Replace it in this
   environment and update the private expiry record when needed.
4. Provision an A-owned, dedicated, fixed prefix root and a disposable journal
   anchor file directly inside it, with known initial content/name/live timestamp.
   The prefix has no other live items. Anchor history and scoped trash are excluded
   from the known initial state; ordinary data never belongs here. Obtain the
   exact account/user and complete drive set privately. Store only the following
   environment secrets (all values below are placeholders):

| Environment secret      | Private format                                                                                                                                                                     |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ACCEPTANCE_A_TOKEN`    | `<A_TOKEN>`                                                                                                                                                                        |
| `ACCEPTANCE_A_IDENTITY` | JSON object with exactly `account: "<ACCOUNT>"`, `user: "<USER>"`                                                                                                                  |
| `ACCEPTANCE_A_DRIVES`   | JSON array of positive numeric test-drive selectors, `<DRIVE_ALLOWLIST>`                                                                                                           |
| `ACCEPTANCE_PROBE`      | JSON object with exactly `drive`, `prefix`, `anchor` (positive numeric references), `anchorName`, `initial` (known text, at most 4096 characters), `modified` (whole Unix seconds) |
| `ACCEPTANCE_B_TOKEN`    | Optional `<B_TOKEN>`                                                                                                                                                               |
| `ACCEPTANCE_B_IDENTITY` | Optional exact identity object, same shape as A                                                                                                                                    |
| `ACCEPTANCE_B_DRIVES`   | Optional exact reachable-drive array, same shape as A                                                                                                                              |

5. B may be provisioned later, with its own dedicated synthetic identity and
   test-drive-only reachability. B absence yields exactly `pending setup` on all
   B-dependent items and makes zero B-share/received-discovery calls. B presence
   yields exactly `deferred in v1`, with only its independent identity/drive
   boundary checked; no B-dependent probe or mutation is enabled. A always
   enumerates its complete reachable drives, including received test drives.

## Run and boundary

Dispatch on current canonical main, mode `qualification`. The launcher verifies
canonical repository/event/ref, a clean selected SHA equal to freshly fetched
canonical main, and exact readable environment policy before materializing any
private file. Install/build run first without account secrets (`npm ci
--ignore-scripts` through Docker-only Make preparation). Runtime uses the prepared
local image without pulls, dependency installs or shared runtime caches. The
private mount is read-only and outside checkout/build contexts; the owner-only
intent/ACK journal is private ephemeral state. Host finalization removes secret
files while execution remains available. A lost runner cannot claim cleanup. Before any provider work, runtime writes a
sanitized unsuccessful checkpoint with unresolved cleanup; final verified output
replaces it only after local finalization. A cancelled/lost runtime therefore
cannot leave behind a successful cleanup claim.

The fixed `GET /2/drive/init?with=drives` probes account/user fields without extra
scope and an explicit terminal-page/completeness predicate. Every page contributes
to exact drive-set equality; duplicates, extra/missing drives, truncated pages or
unqualified completeness block dependent access. Unavailable identity reports
`not qualified`; available identity must match. When identity is not qualified,
both prefix-root and anchor provider owner fields must match the protected A
user before any write, including teardown; missing/mismatched owner gives
read-only probes only. Setup assertions never substitute for enumeration.

Only fixed public-code route candidates/predicates are executed. Unsupported
provider response shapes and explicit unsupported routes remain `not qualified`,
never guessed success. Anchor upload/exact content read-back and restoration are
separate from disposable-child version, timestamp and share probes. Child
item-to-trash disposal uses the observed route; newly qualified deletion/purge
is never required to restore the anchor. Retained history/scoped trash is explicit.
No whole-drive purge, fixture baseline, product/client or cold/warm run occurs.

`make real-acceptance MODE=qualification` is the actual prepared-image launcher;
`make real-acceptance-evidence` is the isolated built-ins-only publisher.
The workflow serializes `real-acceptance-fixtures` with cancel-in-progress false.
A replaced pending execution is cancelled/blocked, never success.

## Binding bounds

The serial operator owns one ledger across A, B and storage hops. It starts with
60 seconds quiet and waits at least 1,200 ms after each attempt terminates, with
at most 50 attempts in any rolling 60 seconds. Each attempt reserves 6,200 ms
(1,200 spacing plus 5,000 deadline), including redirects and pre-send failures.
Unknown/unbounded routes are refused. Whole multi-attempt actions include bounded
reconciliation and cleanup in their reservation before dispatch.

| Allocation                     | Attempts | Elapsed limit                    |
| ------------------------------ | -------- | -------------------------------- |
| Boundary/probes/reconciliation | 128      | 900,000 ms including quiet start |
| Cleanup/final verification     | 48       | 600,000 ms                       |
| Whole operator                 | 176      | 1,500,000 ms                     |

Preparation has 10 minutes, runtime finalization 5 minutes, overhead 5 minutes;
runtime job has 45 minutes and isolated evidence 5 minutes. Unused cleanup reserve
does not enlarge probes. A 429 stops qualification without retry; cleanup first
spends 60 quiet seconds from its reserve. A cleanup 429 is definite non-execution.
No provider ceiling is sought; the cap does not demonstrate achieved throughput.

## Failure, uncertainty and recovery

The probe first creates a disposable child and qualifies its timestamp setter.
Only a qualified setter permits writing the run marker to the anchor. A
residual live probe or unexpected anchor blocks later mutation. Every write has
a flushed private intent before dispatch and an ACK only after
its definite result and exact read-back. Lost creates are searched read-only by
verified parent plus the intent's run-unique name; no uncertain write is replayed.
Other uncertain writes are reconciled only at their exact target. Contradictions,
unresolved state or insufficient bounds stop dependent mutations. Always-run
cleanup uses only proven targets and reserved bounds. Unsupported removal falls
back to verified child trashing and reports retained history/trash. Proven child
trash disposal permits a later run within the retained-trash bound; unknown
disposal never does. Before writing, v1 requires one explicitly complete scoped
trash page containing at most 8 retained children. Each must have an exact
prefix parent, matching `created_by`, a run-unique qualification name and
`status === "trashed"`, confirmed by an exact-reference read. A ninth retained
child or an incomplete page refuses all new writes. When purge is not qualified,
the owner must manually purge only the verified disposable qualification children
in the provider interface before restarting, bringing retained trash back to at
most 8. Do not purge the anchor or unrelated items. This manual action is outside
the probe; v1 does not page the trash listing.

A later invocation first reads the fixed prefix, scoped trash and known anchor
state. Residual live data, ambiguous ownership, unresolved trash or changed anchor
state refuses mutations, without automatic repair. Do not restart an unresolved
execution to retry its writes. Preserve the private state with the operator if
execution is lost; obtain a separately reviewed read-only reconciliation and
recovery procedure. This v1 does not implement that future recovery operator.
Provider runner-loss consequences remain unresolved until explicitly reconciled.

The first unexpected 401 on boundary or expected access stops with:

```text
ACCEPTANCE_TOKEN_INVALID_OR_ACCESS_LOST: token invalid or access lost; verify test-drive access or replace the affected account token in the protected real-acceptance environment and update its expiry setup record
```

Exploratory candidate-route 401 responses are `not qualified` and do not stop
known-target teardown. Deliberate denial assertions are exempt. No raw provider error is printed.

## Public evidence and interpretation

Only `real-acceptance-summary-<run_id>-<run_attempt>-<SHA>/summary.json` is uploaded,
retained 30 days. The strict 64 KiB v1 schema contains version/mode, date, SHA,
run/attempt, enum policy/failure/cleanup/local-state and fixed result keys, bounded
per-route counts/distributions, maximum rolling request count and separate pacing
waits. It rejects extra keys and free-form public strings. Metrics use terminal
attempt duration after pacing, nearest-rank p50/p95/p99, arithmetic mean/min/max,
six fixed buckets and maximum-rank `lowSample` flags; timeout samples are censored.
No-sample distributions say `not measured`. No latency pass threshold exists.

The separate publisher has no account secrets or environment and no dependency
install. Actions metadata must independently establish canonical repo, workflow,
event/main, current run/attempt/job and head SHA; ancestry must prove the SHA
reachable from current main. API artifact creation time must belong to exactly
one complete runtime-job window across attempts and that attempt must be current.
Missing, ambiguous or unreadable provenance fails publication. Artifact JSON/name
alone never attests provenance. Downloaded artifacts are never executed.

Fixed rendering writes the workflow summary and comments only on open #87. Closed
#87 gets summary only; unreadable ticket/publish failures fail evidence completion.
The record identifier is exactly
`87-qualification-<run_id>.<run_attempt>-real-acceptance-workflow`.
Valid partial evidence can accompany a failed runtime; publication never changes
that failure into success or retries provider writes. Qualified A-only assertions
and cleanup are required for runtime success; `not qualified`, `pending setup`
and `deferred in v1` remain explicit limitations. Curate reusable measured facts
in a separately reviewed dated `docs/observations/kdrive-api.md` update linked to
that evidence; no per-run output is committed. BRs/capabilities remain pending
until acceptance on the actual main SHA is recorded in #87.

## Observed response limits in phase 1

The recorded init response contains `data.drives[].id` and `role`, but no
`data.account.id`, `data.user.id`, `has_more` or `cursor`. The current boundary
therefore refuses writes without terminal inventory proof; protected setup
cannot replace that proof. Item ownership uses observed `created_by`, normalized
with `String()` and compared exactly to the protected A user identifier. Disposal
uses observed `status === "trashed"` and the former `parent_id`.

The candidate link response's `data.enabled` and version-list entries' `id`
have not been observed on those routes either. Their production checks remain
fail-closed. Unit state-machine tests inject abstract qualification decisions for
these unavailable contracts; the doubles do not manufacture those response
fields. Launcher rehearsals exercise both the recorded-init refusal with the
production checks and downstream supported/unsupported scenarios with explicit
synthetic protocol decisions. Those decisions are no provider qualification or
Real evidence. Timestamp setter read-back uses observed item `last_modified_at`;
whether the candidate route can set it remains to be qualified.
