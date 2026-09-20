# Multi-model coordination

**Status:** living policy.

Use one task owner and one integrator per integration cycle. Models can change between sessions; ownership identifies session, harness, task, worktree and revision rather than just a model name.

The integrator serializes assignments in `coordination/ASSIGNMENTS.json`. It alone edits shared state, milestones and assignments during concurrent work. Task agents write separate task, review and handoff files, then request reconciliation. Git-tracked JSON is an audit record, not an atomic lock. Do not let independent agents race to claim work; the integrator must assign first. Dependency overlaps and shared contracts are resolved before coding.

After resumption and pre-review, create a separate branch/worktree per concurrent task, for example `git worktree add ../Azmuth HLD-task-001 -b codex/task-001 main`. Branch names may identify another harness when explicitly requested. Never share a writable checkout between simultaneous coding models. Keep shared-contract changes serialized, or define the contract first and depend on its accepted revision.

An assignment records task ID, owner/session, base SHA, branch, absolute worktree path, reserved paths/contracts, dependencies, started_at, heartbeat_at and status. Update at checkpoints. A stale heartbeat means unknown liveness, not permission to steal ownership. The integrator checks process/session and dirty state, saves a handoff, then explicitly transfers ownership. No blind resets, forced checkout or force-push.

Preview ownership belongs in ignored `.agent-runtime/previews.json`: worktree, code SHA, PID, command, port, URL, health endpoint/result, owner, last heartbeat and user reservation. Check process identity and health; an occupied port alone establishes neither. Unknown or user-reserved previews must not be stopped. No previews exist in preparation stage.

At integration: compare base/candidate/review, inspect changes, resolve conflicts in a dedicated integration branch, run combined tests, obtain re-review for changed code, update canonical state and release ownership. Preserve history and unfinished work.

First live exercise after implementation authorization: two isolated harness tasks, one interrupted and resumed by a different harness, plus an existing user preview. Verify exact-state handoff, noninterference and combined tests. This exercise has NOT run.
