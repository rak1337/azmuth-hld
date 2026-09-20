---
name: azmuth-hld-plan
description: Prepare a bounded Azmuth HLD task packet or architecture decision before any code.
---

# azmuth-hld-plan

Use before implementation. A packet is written and reviewed before the work it describes is started.

## Read first

- `AGENTS.md`, `PROJECT_STATE.yaml`, `docs/README.md`
- `docs/10-project/ROADMAP.md`, `MILESTONES.md` and the current milestone
- The accepted ADRs that govern the area
- `docs/10-project/templates/TASK.md` or `templates/ADR.md`

## Do

- Trace the request to the blueprint and to the ADRs it rests on, and name the authority explicitly.
- State scope, non-goals, dependencies, reserved paths, contract ownership, acceptance criteria and the
  evidence each criterion needs.
- Write acceptance criteria as outcome assertions with a measurement. "Explicit empty states" is not an
  outcome, and a packet that only asserts wording can be satisfied by an unusable product.
- Record the base SHA and the plan revision: a plan is bound to a base.
- Resolve unknowns in the plan. Never promote a proposal into accepted architecture by silence.
- Prepare the pre-code review packet where the task requires one.

## Do not

- Do not start implementation from an unreviewed plan.
- Do not widen a task to absorb a discovered problem; propose a new packet instead.
- Do not treat a chat summary as a persisted approval.

## Done means

A reviewer can tell what will change, what will not, how it will be proven, and against which base.
