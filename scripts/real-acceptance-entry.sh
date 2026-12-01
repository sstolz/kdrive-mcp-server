#!/bin/sh
# BR-462/470: one launcher used by protected CI and the external double.
set +x
set -eu
fail() { printf '%s\n' 'real-acceptance: refused or incomplete' >&2; exit 1; }
mode=${1-}
docker=${2-}
case "$mode" in admit|qualification|finalize|publish) ;; *) fail ;; esac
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
prepare_evidence() {
  case "${GITHUB_RUN_ID-}:${GITHUB_RUN_ATTEMPT-}:${GITHUB_SHA-}" in *[!0-9a-f:]*|'') fail ;; esac
  RA_EVIDENCE_DIR=$checkout/artifacts/real-acceptance-summary-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}-${GITHUB_SHA}
  export RA_EVIDENCE_DIR
  test ! -L "$checkout/artifacts" && test ! -L "$RA_EVIDENCE_DIR" && test ! -L "$RA_EVIDENCE_DIR/summary.json" || fail
  mkdir -p "$RA_EVIDENCE_DIR"
}
if test "$mode" = admit; then prepare_evidence; run_boundary; exit; fi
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
if test "$mode" = finalize; then
  test ! -L "$root" || fail
  if test -d "$root"; then
    # Only this invocation's fixed private files; never broad provider cleanup.
    rm -f "$root/a-token" "$root/a-identity" "$root/a-drives" "$root/probe" "$root/b-token" "$root/b-identity" "$root/b-drives"
    rmdir "$root" || fail
  fi
  exit
fi
prepare_evidence
run_boundary || fail
umask 077
test ! -e "$root" && test ! -L "$root" || fail
mkdir "$root"
cleanup() {
  rm -f "$root/a-token" "$root/a-identity" "$root/a-drives" "$root/probe" "$root/b-token" "$root/b-identity" "$root/b-drives"
  rmdir "$root" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 1' HUP INT TERM
printf '%s' "${ACCEPTANCE_A_TOKEN-}" > "$root/a-token"
printf '%s' "${ACCEPTANCE_A_IDENTITY-}" > "$root/a-identity"
printf '%s' "${ACCEPTANCE_A_DRIVES-}" > "$root/a-drives"
printf '%s' "${ACCEPTANCE_PROBE-}" > "$root/probe"
printf '%s' "${ACCEPTANCE_B_TOKEN-}" > "$root/b-token"
printf '%s' "${ACCEPTANCE_B_IDENTITY-}" > "$root/b-identity"
printf '%s' "${ACCEPTANCE_B_DRIVES-}" > "$root/b-drives"
unset ACCEPTANCE_A_TOKEN ACCEPTANCE_A_IDENTITY ACCEPTANCE_A_DRIVES ACCEPTANCE_PROBE ACCEPTANCE_B_TOKEN ACCEPTANCE_B_IDENTITY ACCEPTANCE_B_DRIVES
case "${GITHUB_RUN_ID-}:${GITHUB_RUN_ATTEMPT-}:${GITHUB_SHA-}" in *[!0-9a-f:]*|'') fail ;; esac
RA_SECRET_DIR=$root
RA_EVIDENCE_DIR=$checkout/artifacts/real-acceptance-summary-${GITHUB_RUN_ID}-${GITHUB_RUN_ATTEMPT}-${GITHUB_SHA}
export RA_SECRET_DIR RA_EVIDENCE_DIR
mkdir -p "$RA_EVIDENCE_DIR"
"$docker" compose -f compose.real-acceptance.yaml run --rm -T \
  -e GITHUB_TOKEN -e GITHUB_REPOSITORY -e GITHUB_EVENT_NAME -e GITHUB_REF \
  -e GITHUB_SHA -e GITHUB_RUN_ID -e GITHUB_RUN_ATTEMPT -e MODE=qualification \
  qualification node scripts/real-acceptance/entry.ts run || fail
