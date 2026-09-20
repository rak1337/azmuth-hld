# Local development readiness

The repository is Git-initialized. Preparation requires Python 3 only and installs no dependencies. Run python3 scripts/check_preparation.py. No cargo or pnpm build/dev command exists yet. Reserved directories contain READMEs only.

After explicit resumption: review stack and bootstrap plan, pin a supported Rust toolchain (rustfmt and Clippy), compatible Node/pnpm versions and dependency versions; create real Cargo and pnpm workspaces, commit lockfiles, define scripts, configure lint/type/unit/browser checks and replace the preparation-only source guard. Choose API and web ports after inspecting ownership; do not assume a free or occupied port establishes preview ownership. Document environment variables with owning service, sensitivity and defaults. No secrets in VITE_* variables. No external account, remote repository, license or deployment target has been selected.
