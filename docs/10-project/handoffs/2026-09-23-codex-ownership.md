# Codex ownership and branch selection

**Status:** current ownership; reviewed UI-008 candidate selected for integration, 2026-09-23.

User instruction: “not gonna use deepseek anymore, its all on you”. Codex now owns implementation,
review and integration. This supersedes the receiving-owner instructions in the earlier UI-008 handoff,
without editing that historical record. No external deployment or provisioning is implied.

## Selected version

Use `codex/canvas-clarity`, reviewed code `8cc9ad13089e2969a1744412cce08820779e3a06`, based on main
`065d038720d2413e31c4273b64d9d48e317a2586`. Read the [scoped review](../reviews/2026-09-23-codex-canvas-review.md)
and [evidence](../evidence/ui-008-codex/README.md). The intermediate tip `1900247` adds metadata only.
Fast-forward integration introduces no conflict resolution or new product code; recheck main after it.

The competing `deepseek/ui-008` at `1caa8ad710e4f552098bffa1291f9e66c83a93a9` has another compact-card,
tier, routing and selected-detail implementation. It is not an additive dependency. Its three dirty
files change Canvas, layout spacing and CSS. Codex selects the already reviewed candidate, rather than
combining two competing renderers. The old branch and worktree remain untouched. Its uncommitted binary
patch is additionally saved under `.worktrees/codex-canvas/.agent-runtime/takeover-2026-09-23/`, SHA256
`a645baa37f40f924ec9054c7f61848ab779360da58bd8f4922b399a0cb5fa258`.

## Preserved work

Main has an untracked `apps/web/src/styles 2.css`. Several historical worktrees also have duplicate
untracked files; UI-004 has modified evidence images. Preserve them. In particular, do not run the old
`verify_candidate.sh` wrapper: it force-removes the existing `verify-candidate` worktree, which contains
untracked files. Use direct checks or a new isolated verification path instead.

## Verification and next action

The candidate has 379 unit tests and 11 targeted browser tests passing, plus the documented earlier
Rust/build/contract/repository checks. This is prior candidate evidence, not yet a claim about main.
The integrator will record main validation after fast-forward. Earlier stack findings R01–R09 remain
open; the next bounded engineering action is to audit those against current main, with UI interaction
quality remaining the product priority. No full-blueprint completion claim is made.

Preview: the task-owned UI remains on 5187 with its API on 8087, from `.worktrees/codex-canvas`.
Do not restart other previews or silently change their files. Shared state now names Codex; historical
assignment owners remain as audit records with released reservations.
