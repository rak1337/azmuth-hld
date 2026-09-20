# BOOT-001 pre-code review override (user-granted)

Status: RECORDED USER OVERRIDE. This is **not** a Codex review, contains **no** reviewer verdict, and
must never be cited as pre-code approval.

Date: 2026-09-20
Recorded by: DeepSeek integrator, session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`
Harness: DeepSeek Harness Web GUI; only `DEEPSEEK_API_KEY` is configured, so no Codex provider was
reachable from the implementing harness.

## Verbatim user direction

1. User message: **"begin implementation"**
2. In response to the direct question "How should it be satisfied?" the user selected:
   **"Explicit override for BOOT-001 only"**, presented as: *"You authorize starting without pre-code
   review; I record your override verbatim with exact scope and date. Contract-compliant only because
   you grant it — agents cannot self-authorize."*

## Exact scope of the override

- Task: BOOT-001 — Executable foundation, `docs/10-project/tasks/BOOT-001.md`.
- Base SHA: `add2cfd78c4abd39b5364ed39a5a8e53365e05a3`.
- Plan revision: `6c650f9b2505d9211855bff14061dfa34b1a832e`.
- Effect: BOOT-001 coding may begin without a recorded Codex pre-code review.
- Confirmed in the same interaction: scope = "BOOT-001 as written"; integrator = the DeepSeek session
  above; pnpm provisioning = `npm install -g pnpm@12.5.1`.

## Not covered by this override

- Codex post-code review, which `REVIEW_POLICY.md` still requires before integration and DONE.
- Integration into `main`, release or deployment.
- Any other backlog task (GRAPH-001, UI-001, KNOW-001, SIM-001).
- Any change to the approved scope, the dependency set, the base revision, or the deferred areas.
- Any claim that BOOT-001 is reviewed, approved or verified.

## Limitations and invalidation

- `REVIEW_POLICY.md` states that explicit user overrides must be recorded with exact scope and date,
  and that agents cannot create their own overrides. This record documents a user grant; the agent did
  not author the authorization.
- File and CI checks can validate the shape of this record; they cannot authenticate identity.
- This override is invalidated by: a scope or dependency-set change, a materially changed base, or the
  user withdrawing it.
- BOOT-001 remains subject to a distinct Codex post-code review of the exact candidate SHA before
  integration, and that review is currently unavailable in this harness.
