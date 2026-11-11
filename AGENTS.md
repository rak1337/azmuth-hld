# Working on Azmuth

Read README.md and inspect Git status before changing files. Current user instructions define the task; do not resurrect historical task gates or create status paperwork.

- Rust domain validation and simulation semantics belong in `backend/domain/` and `backend/simulation/`; HTTP transport belongs in `backend/api/`.
- Browser state and rendering belong in `frontend/`; reusable UI belongs in `frontend/ui/`.
- Shared contracts and examples belong in `shared/`; browser tests and tooling stay in `frontend/`. Repository maintenance belongs in `tools/`.
- Generate transport types and validators from the Rust contract. Never hand-edit generated files.
- Keep layout out of graph documents. Show only simulation events the engine actually reports.
- Preserve unrelated user changes. Put scratch artifacts and additional worktrees outside the checkout.
- Run meaningful checks for the change; verify browser journeys after major UI changes. Report unrun checks honestly.
- Keep documentation in README.md. Put the problem, result and verification in commits/PRs rather than task, review and handoff files.
- Do not deploy or expose the local API without explicit authorization.

## Skills

Selected with skill-hub from agent-skills on 2026-11-11. Re-run skill-hub when the work changes. Installed as symlinks into the local hub, so they are not part of the checkout.

| Skill | Why it is here |
| --- | --- |
| frontend-design | The workbench and home screen carry a deliberate visual direction that new surfaces must match. |
| web-design-guidelines | Dense canvas, drawer and form UI needs a repeatable accessibility and interaction review. |
| break-ui | Long component names and 25-node graphs are where this layout fails first. |
| mobile-native | The workbench ships a phone layout with fixed bars and a floating dock. |
| react-best-practices | Playback re-renders the React Flow canvas every frame, so render cost is user-visible. |
| composition-patterns | `App.tsx` and `Canvas.tsx` pass wide prop lists that keep growing. |
| code-simplification | Large files and layered stylesheets need behaviour-preserving reduction. |

Plugins to install: none.
Missing setup: none.
