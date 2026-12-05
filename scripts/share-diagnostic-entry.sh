#!/bin/sh
set +x
set -eu
fail() { printf '%s\n' 'share-diagnostic: refused or incomplete' >&2; exit 1; }
unset diagnostic_a diagnostic_b
diagnostic_a=${ACCEPTANCE_A_TOKEN-}
diagnostic_b=${ACCEPTANCE_B_TOKEN-}
unset ACCEPTANCE_A_TOKEN ACCEPTANCE_B_TOKEN ACCEPTANCE_B_EMAIL ACCEPTANCE_A_IDENTITY ACCEPTANCE_A_DRIVES ACCEPTANCE_PROBE ACCEPTANCE_B_IDENTITY ACCEPTANCE_B_DRIVES
test -n "$diagnostic_a" && test -n "$diagnostic_b" || fail
docker=${1-}
checkout=$(pwd -P)
for name in .env compose.override.yaml compose.override.yml docker-compose.override.yaml docker-compose.override.yml GNUmakefile; do
  test ! -e "$name" && test ! -L "$name" || fail
done
for entry in ./*; do case "${entry#./}" in makefile) fail ;; esac; done
case "${GITHUB_RUN_ID-}" in ''|*[!0-9]*) fail ;; esac
case "${GITHUB_RUN_ATTEMPT-}" in ''|*[!0-9]*) fail ;; esac
case "${GITHUB_SHA-}" in ''|*[!0-9a-f]*) fail ;; esac
test "${#GITHUB_SHA}" -eq 40 || fail
parent=${RUNNER_TEMP-}
case "$parent" in /*) ;; *) fail ;; esac
case "$parent" in *:*|*'
'*|*/../*|*/./*|/) fail ;; esac
test -d "$parent" && test ! -L "$parent" || fail
physical=$(CDPATH= cd -P "$parent" && pwd -P) || fail
test "$physical" = "$parent" || fail
case "$parent" in "$checkout"|"$checkout"/*) fail ;; esac
umask 077
root=$(mktemp -d "$parent/share-diagnostic.XXXXXXXX") || fail
container=share-diagnostic-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}
cleanup() {
  /usr/bin/timeout --signal=TERM --kill-after=5 20 "$docker" rm --force "$container" >/dev/null 2>&1 || true
  rm -f "$root/tokens/a-token" "$root/tokens/b-token" "$root/state/diagnostic-journal"
  rmdir "$root/tokens" "$root/state" "$root" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
mkdir "$root/tokens" "$root/state"
printf '%s' "$diagnostic_a" > "$root/tokens/a-token"
printf '%s' "$diagnostic_b" > "$root/tokens/b-token"
unset diagnostic_a diagnostic_b
RA_SECRET_DIR=$root/tokens
RA_STATE_DIR=$root/state
RA_EVIDENCE_DIR=$checkout/artifacts/share-diagnostic-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}-${GITHUB_SHA}
export RA_SECRET_DIR RA_STATE_DIR RA_EVIDENCE_DIR
test ! -L "$checkout/artifacts" && test ! -L "$RA_EVIDENCE_DIR" && test ! -L "$RA_EVIDENCE_DIR/summary.json" || fail
mkdir -p "$RA_EVIDENCE_DIR"
/usr/bin/timeout --signal=TERM --kill-after=5 850 "$docker" compose \
  -f compose.real-acceptance.yaml -f compose.share-diagnostic.yaml run --rm -T --name "$container" \
  -e GITHUB_RUN_ID -e GITHUB_RUN_ATTEMPT -e GITHUB_SHA -e GITHUB_STEP_SUMMARY \
  qualification node scripts/share-diagnostic/entry.ts
