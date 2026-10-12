# Working on Azmuth

Read README.md and inspect Git status before changing files. Current user instructions define the task; do not resurrect historical task gates or create status paperwork.

- Rust domain validation and simulation semantics belong in `backend/domain/` and `backend/simulation/`; HTTP transport belongs in `backend/api/`.
- Browser state and rendering belong in `frontend/`; reusable UI belongs in `frontend/ui/`.
- Shared contracts and examples belong in `shared/`; browser tests and tooling stay in `frontend/`. Repository maintenance and agent skills belong in `tools/`.
- Generate transport types and validators from the Rust contract. Never hand-edit generated files.
- Keep layout out of graph documents. Show only simulation events the engine actually reports.
- Use the two skills under `tools/skills/` when relevant. No duplicate agent adapters are needed.
- Preserve unrelated user changes. Put scratch artifacts and additional worktrees outside the checkout.
- Run meaningful checks for the change; verify browser journeys after major UI changes. Report unrun checks honestly.
- Keep documentation in README.md. Put the problem, result and verification in commits/PRs rather than task, review and handoff files.
- Do not deploy or expose the local API without explicit authorization.
