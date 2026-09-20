---
name: azmuth-hld-coordinate
description: Hand off Azmuth HLD work between sessions and integrate reviewed candidates.
---

# azmuth-hld-coordinate

Multi-model coordination, handoffs and integration. This skill absorbed the former
`azmuth-hld-handoff` and `azmuth-hld-integration` skills.

## Read first

- `docs/09-engineering/COORDINATION.md`, `docs/09-engineering/REVIEW_POLICY.md`
- `PROJECT_STATE.yaml`, `coordination/ASSIGNMENTS.json`
- `docs/10-project/templates/HANDOFF.md`

## Do

- Write a handoff that captures the exact worktree, base and candidate SHAs, dirty work, reviewed scope,
  unresolved findings, what was tested and what was not, and the exact next action.
- Verify the saved state against Git rather than against chat memory.
- Make the handoff self-sufficient: a fresh session with no conversation history must be able to start
  from it. Point at the packets and ADRs instead of restating them.
- Transfer ownership explicitly. A stale heartbeat means unknown liveness, not permission to take over.
- Only the designated integrator updates shared state, milestones and assignments, and it updates them
  together.
- At integration: verify ownership and the exact candidate, inspect intervening commits, resolve conflicts
  on a dedicated branch, run the combined checks, and obtain review of the resulting revision.
- Keep unowned preview processes untouched.

## Do not

- Never share a writable checkout between simultaneous coding agents.
- Never force-push, blind-reset or overwrite another agent's dirty work.
- Never call isolated tests passing evidence that an integration works.

## Done means

Ownership is unambiguous, the receiving session can resume without asking questions, and integrated
state matches what was actually verified.
