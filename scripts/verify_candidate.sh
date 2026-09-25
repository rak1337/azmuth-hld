#!/usr/bin/env bash
# Verify one committed candidate in a uniquely named scratch worktree.
#
#   scripts/verify_candidate.sh <git-ref> [--e2e]
#
# Never removes an existing worktree. A failed run leaves its checkout and log for inspection.
# The optional browser suite starts the real API and web server on 8080/5173 only if both are free.
set -uo pipefail

if [ "$#" -lt 1 ] || [ "$#" -gt 2 ] || { [ "$#" -eq 2 ] && [ "$2" != "--e2e" ]; }; then
  printf 'usage: %s <git-ref> [--e2e]\n' "$0" >&2
  exit 2
fi
REF="$1"
WANT_E2E="${2:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
FAILED=0
E2E_SKIPPED=0
pass() { printf '  PASS  %s\n' "$1"; }
fail() { printf '  FAIL  %s\n' "$1"; FAILED=1; }

# mktemp owns the unique path. Git accepts an existing empty directory for worktree add.
mkdir -p "$ROOT/.worktrees"
WT="$(mktemp -d "$ROOT/.worktrees/verify-candidate.XXXXXXXX")" || exit 2
printf 'verifying %s\n' "$REF"
if ! git -C "$ROOT" worktree add -q --detach "$WT" "$REF"; then
  rmdir "$WT"
  printf 'cannot create worktree for %s\n' "$REF" >&2
  exit 2
fi
printf '  sha   %s\n' "$(git -C "$WT" rev-parse --short HEAD)"
cd "$WT" || exit 2
LOG="$WT/.verify-candidate.log"
: >"$LOG"

run() { # name, command
  local name="$1"; shift
  printf "\n=== %s ===\n" "$name" >>"$LOG"
  if "$@" >>"$LOG" 2>&1; then
    pass "$name"
  else
    fail "$name"
    tail -12 "$LOG" | sed 's/^/        /'
  fi
}

run "cargo fmt --check"     cargo fmt --all -- --check
run "cargo clippy"          cargo clippy --workspace --all-targets -- -D warnings
run "cargo test"            cargo test --workspace
run "pnpm install"          pnpm install --frozen-lockfile
run "pnpm typecheck"        pnpm typecheck
run "pnpm lint"             pnpm lint
run "pnpm test"             pnpm test
run "pnpm contracts:check"  pnpm contracts:check
run "pnpm build"            pnpm build
run "check_repo"            python3 scripts/check_repo.py
run "check_knowledge"       python3 scripts/check_knowledge.py

if [ "$WANT_E2E" = "--e2e" ]; then
  if lsof -nP -iTCP:5173 -sTCP:LISTEN >/dev/null 2>&1 || lsof -nP -iTCP:8080 -sTCP:LISTEN >/dev/null 2>&1; then
    printf '  SKIP  pnpm e2e (5173 or 8080 is in use; no preview was stopped)\n'
    E2E_SKIPPED=1
  else
    run "pnpm e2e" pnpm e2e
  fi
fi

printf '\n'
if [ "$FAILED" -eq 0 ]; then
  if [ "$E2E_SKIPPED" -eq 1 ]; then
    printf 'ALL EXECUTED GATES PASS at %s; e2e NOT RUN\n' "$REF"
  else
    printf 'ALL REQUESTED GATES PASS at %s\n' "$REF"
  fi
  if ! git -C "$ROOT" worktree remove --force "$WT"; then
    printf "could not remove script-owned scratch worktree: %s\n" "$WT" >&2
    exit 2
  fi
else
  printf 'GATES FAILED at %s\nScratch worktree and gate log retained: %s\n' "$REF" "$WT"
fi
exit "$FAILED"
