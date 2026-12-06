#!/bin/sh
# BR-462/470: one launcher used by protected CI and the external double.
set +x
set -eu
fail() { printf '%s\n' 'real-acceptance: refused or incomplete' >&2; exit 1; }
mode=${1-}
docker=${2-}
case "$mode" in admit|qualification|finalize|publish) ;; *) fail ;; esac
# Copies are deliberately unexported before the first Docker/Compose process.
unset account_a_token account_a_identity account_a_drives account_probe account_b_token account_b_identity account_b_drives
account_a_token=${ACCEPTANCE_A_TOKEN-}
account_b_token=${ACCEPTANCE_B_TOKEN-}
unset ACCEPTANCE_A_TOKEN ACCEPTANCE_B_EMAIL ACCEPTANCE_A_IDENTITY ACCEPTANCE_A_DRIVES ACCEPTANCE_PROBE ACCEPTANCE_B_TOKEN ACCEPTANCE_B_IDENTITY ACCEPTANCE_B_DRIVES
checkout=$(pwd -P)
for name in .env compose.override.yaml compose.override.yml docker-compose.override.yaml docker-compose.override.yml GNUmakefile; do
  test ! -e "$name" && test ! -L "$name" || fail
done
# A case-insensitive bind mount aliases makefile to the tracked Makefile.
# Reject an actual lowercase override without rejecting the canonical file.
for entry in ./*; do
  case "${entry#./}" in makefile) fail ;; esac
done
# Every composition receives public run metadata by name, never a secret argument.
run_boundary() {
  "$docker" compose -f compose.real-acceptance.yaml run --rm -T \
    -e GITHUB_TOKEN -e GITHUB_REPOSITORY -e GITHUB_EVENT_NAME -e GITHUB_REF \
    -e GITHUB_SHA -e GITHUB_RUN_ID -e GITHUB_RUN_ATTEMPT -e MODE=qualification \
    boundary node scripts/real-acceptance/entry.ts admit
}
# Bound each daemon-control client independently, even after a cancelled run.
bounded_compose() {
  # The admitted Ubuntu runner provides GNU timeout; kill the CLI process group.
  /usr/bin/timeout --signal=TERM --kill-after=5 25 \
    "$docker" compose -f compose.real-acceptance.yaml "$@"
}
# BR-460 v2: validate each field before constructing any run-derived path.
valid_metadata() {
  case "${GITHUB_RUN_ID-}" in ''|*[!0-9]*) return 1 ;; esac
  case "${GITHUB_RUN_ATTEMPT-}" in ''|*[!0-9]*) return 1 ;; esac
  case "${GITHUB_SHA-}" in ''|*[!0-9a-f]*) return 1 ;; esac
  test "${#GITHUB_SHA}" -eq 40
}
# Callers must run valid_metadata first (BR-460 v2); no fail here, so that
# finalize cleanup without b-state stays unconditional.
prepare_evidence() {
  RA_EVIDENCE_DIR=$checkout/artifacts/real-acceptance-summary-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}-${GITHUB_SHA}
  export RA_EVIDENCE_DIR
  test ! -L "$checkout/artifacts" && test ! -L "$RA_EVIDENCE_DIR" && test ! -L "$RA_EVIDENCE_DIR/summary.json" || fail
  mkdir -p "$RA_EVIDENCE_DIR"
}
if test "$mode" = admit; then valid_metadata || fail; prepare_evidence; run_boundary; exit; fi
if test "$mode" = publish; then
  "$docker" compose -f compose.yaml build dev > /dev/null 2>&1 || fail
  exec "$docker" compose -f compose.real-acceptance.yaml run --rm -T \
    -e GITHUB_TOKEN -e GITHUB_SHA -e GITHUB_RUN_ID -e GITHUB_RUN_ATTEMPT \
    -e GITHUB_STEP_SUMMARY boundary node scripts/real-acceptance/entry.ts publish
fi
# Metadata-only refusal before materialization or Docker runtime.
parent=${RUNNER_TEMP-}
case "$parent" in /*) ;; *) fail ;; esac
case "$parent" in *:*|*'
'*|*/../*|*/./*) fail ;; esac
test -d "$parent" && test ! -L "$parent" || fail
physical=$(CDPATH= cd -P "$parent" && pwd -P) || fail
test "$physical" = "$parent" || fail
case "$parent" in "$checkout"|"$checkout"/*|/) fail ;; esac
root=$parent/real-acceptance-private
recovery=$parent/real-acceptance-state
if test "$mode" = finalize; then
  # rm --stop also includes one-off containers left by compose run.
  finalizer_status=0
  bounded_compose kill -s SIGKILL qualification || true
  bounded_compose rm --force --stop qualification || finalizer_status=1
  test ! -L "$root" && test ! -L "$recovery" || fail
  if test -f "$recovery/b-state"; then
    if valid_metadata; then
      prepare_evidence
      RA_SECRET_DIR=$root
      RA_STATE_DIR=$recovery
      export RA_SECRET_DIR RA_STATE_DIR
      /usr/bin/timeout --signal=TERM --kill-after=5 200 "$docker" compose -f compose.real-acceptance.yaml run --rm -T \
        -e GITHUB_SHA -e GITHUB_RUN_ID -e GITHUB_RUN_ATTEMPT \
        qualification node scripts/real-acceptance/entry.ts finalize || finalizer_status=1
    else
      printf '%s\n' 'real-acceptance: refused or incomplete' >&2
      finalizer_status=1
    fi
  fi
  if test -d "$root"; then
    # Only this invocation's fixed private files; never broad provider cleanup.
    rm -f "$root/a-token" "$root/b-token"
    rmdir "$root" || fail
  fi
  if test -d "$recovery"; then
    rm -f "$recovery/b-state" "$recovery/b-state-next" "$recovery/b-finalizer-journal"
    rmdir "$recovery" || fail
  fi
  exit "$finalizer_status"
fi
valid_metadata || fail
prepare_evidence
run_boundary || fail
umask 077
test ! -e "$root" && test ! -L "$root" || fail
test ! -e "$recovery" && test ! -L "$recovery" || fail
mkdir "$root" "$recovery"
cleanup() {
  # B credentials and its durable journal survive a killed operator until finalization.
  if test ! -f "$recovery/b-state"; then
    rm -f "$root/a-token" "$root/b-token"
    rmdir "$root" 2>/dev/null || true
    rmdir "$recovery" 2>/dev/null || true
  fi
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
printf '%s' "$account_a_token" > "$root/a-token"
if test -n "$account_b_token"; then printf '%s' "$account_b_token" > "$root/b-token"; fi
unset account_a_token account_a_identity account_a_drives account_probe account_b_token account_b_identity account_b_drives
RA_SECRET_DIR=$root
RA_EVIDENCE_DIR=$checkout/artifacts/real-acceptance-summary-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}-${GITHUB_SHA}
RA_STATE_DIR=$recovery
export RA_SECRET_DIR RA_EVIDENCE_DIR RA_STATE_DIR
mkdir -p "$RA_EVIDENCE_DIR"
"$docker" compose -f compose.real-acceptance.yaml run --rm -T \
  -e GITHUB_TOKEN -e GITHUB_REPOSITORY -e GITHUB_EVENT_NAME -e GITHUB_REF \
  -e GITHUB_SHA -e GITHUB_RUN_ID -e GITHUB_RUN_ATTEMPT -e MODE=qualification \
  qualification node scripts/real-acceptance/entry.ts run || fail
