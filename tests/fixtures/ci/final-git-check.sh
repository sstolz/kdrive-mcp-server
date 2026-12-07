if ! test -d "$RUNNER_TEMP/git-meta"; then exit 0; fi
git_metadata_ok() {
  if test -L .git || ! test -d .git; then return 1; fi
  for name in commondir modules; do
    if test -e ".git/$name" || test -L ".git/$name"; then return 1; fi
  done
  for name in config config.worktree hooks info; do
    saved="$RUNNER_TEMP/git-meta/$name"
    if test -e "$saved" || test -L "$saved" || test -e ".git/$name" || test -L ".git/$name"; then
      diff -r --no-dereference "$saved" ".git/$name" > /dev/null 2>&1 || return 1
    fi
  done
}
status=0
if git_metadata_ok; then
  printf '%s\n' 'Git metadata is unchanged.' >&2
else
  status=1
  printf '%s\n' 'Git metadata differs from the saved copy.' >&2
fi
chmod u+w -- . 2>/dev/null || printf '%s\n' 'Checkout root chmod failed.' >&2
if ! test -e .git && ! test -L .git; then
  printf '%s\n' 'Git metadata is missing.' >&2
  exit 1
fi
destination=.git.quarantine
if mv -T -- .git "$destination" 2>/dev/null; then
  printf '%s\n' "Git metadata was moved to $destination" >&2
  exit "$status"
fi
fallback=$(mktemp -d "$RUNNER_TEMP/git-quarantine.XXXXXX" 2>/dev/null) &&
  destination="$fallback/.git" &&
  mv -T -- .git "$destination" 2>/dev/null && {
    printf '%s\n' "Git metadata was moved to $destination" >&2
    exit "$status"
  }
if ! test -L .git && test -d .git && chmod a-rwx -- .git 2>/dev/null; then
  printf '%s\n' 'Git metadata quarantine failed; metadata was confined.' >&2
  exit "$status"
fi
printf '%s\n' 'Git metadata quarantine and confinement failed.' >&2
exit 1
