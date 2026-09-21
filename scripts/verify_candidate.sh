#!/usr/bin/env bash
# Verify one candidate ref against every gate this project claims.
#
#   scripts/verify_candidate.sh <git-ref> [--e2e]
#
# Runs in a scratch worktree so the reference checkout and the user's preview are never disturbed.
# Ports 5173 and 8080 are NOT touched; the browser gates are skipped unless --e2e is passed and the
# ports happen to be free, because the user's preview usually holds them.
#
# Prints one line per gate and exits non-zero on the first failure. This is a convenience wrapper, not
# a substitute for reading the output of a failing gate.
set -uo pipefail
REF="${1:?usage: verify_candidate.sh <git-ref> [--e2e]}"
WANT_E2E="${2:-}"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
WT="$ROOT/.worktrees/verify-candidate"
FAILED=0
pass() { printf '  PASS  %s\n' "$1"; }
fail() { printf '  FAIL  %s\n' "$1"; FAILED=1; }

echo "verifying $REF"
git -C "$ROOT" worktree remove --force "$WT" >/dev/null 2>&1 || true
git -C "$ROOT" worktree add -q --detach "$WT" "$REF" || { echo "cannot create worktree for $REF"; exit 2; }
echo "  sha   $(git -C "$WT" rev-parse --short HEAD)"
cd "$WT"

run() { # name, command
  local name="$1"; shift
  if "$@" >/tmp/vc.out 2>&1; then pass "$name"; else fail "$name"; tail -12 /tmp/vc.out | sed 's/^/        /'; fi
}

run "cargo fmt --check"   cargo fmt --all -- --check
run "cargo clippy"        cargo clippy --workspace --all-targets -- -D warnings
run "cargo test"          cargo test --workspace
run "pnpm install"        pnpm install --frozen-lockfile
run "pnpm typecheck"      pnpm typecheck
run "pnpm lint"           pnpm lint
run "pnpm test"           pnpm test
run "pnpm contracts:check" pnpm contracts:check
run "pnpm build"          pnpm build
run "check_repo"          python3 scripts/check_repo.py
run "check_knowledge"     python3 scripts/check_knowledge.py

if [ -f tests/e2e/smoke.spec.ts ] && [ "$WANT_E2E" = "--e2e" ]; then
  if lsof -nP -iTCP:5173 -sTCP:LISTEN >/dev/null 2>&1 || lsof -nP -iTCP:8080 -sTCP:LISTEN >/dev/null 2>&1; then
    printf '  SKIP  pnpm e2e (5173 or 8080 is in use by the preview; run it deliberately)\n'
  else
    run "pnpm e2e" pnpm e2e
  fi
fi

# The candidate's own Playwright config, if it shipped one, needs its own ports and is run by hand.
for cfg in playwright.ui005.config.ts playwright.ui006.config.ts playwright.ui007.config.ts; do
  [ -f "$cfg" ] && printf '  NOTE  %s present; run it deliberately with: pnpm exec playwright test --config %s\n' "$cfg" "$cfg"
done

echo
if [ "$FAILED" -eq 0 ]; then echo "ALL GATES PASS at $REF"; else echo "GATES FAILED at $REF"; fi
exit "$FAILED"
