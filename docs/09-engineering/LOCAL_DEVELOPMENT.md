# Local development readiness

**Status:** living policy.

The repository is Git-initialized. Repository integrity check: `python3 scripts/check_repo.py` (Python 3 only, no dependencies).

Implementation resumed at BOOT-001 (branch `deepseek/boot-001`, worktree `.worktrees/boot-001`). That candidate pins Rust 1.94.0 with rustfmt and Clippy, Node 26.8.2 and pnpm 12.5.1, creates the Cargo and pnpm workspaces, commits lockfiles, defines lint/type/unit/browser checks and proposes API port 8080 and web port 5173 after checking ownership. `3080` belongs to the local DSH Web GUI and must not be reused. No candidate command is integrated into `main` yet.

Environment variables are documented with owning service, sensitivity and defaults when a task introduces them. No secrets in VITE_* variables. No external account, remote repository, license or deployment target has been selected.
