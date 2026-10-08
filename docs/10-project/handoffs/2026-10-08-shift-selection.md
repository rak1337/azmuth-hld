# Deterministic Shift selection

**Status:** implemented candidate; persistent goal active, acceptance/review open.

- UI-050 / Codex desktop /2026-10-08; `/Users/5thdimension/Documents/ChatGPT/azmuth-hld`, codex/dusk-workspace; based8bc4c1; product candidate 2e853837d84d44d23cf1e19946db7444b47b446c. Product committed; metadata separate. No integration/approval.
- Prior goal turn was progress (menu keyboard implementation and reference/queue audit). Current scoped Design continuation retains ADR-0003/user workflow override. No skills/delegation/Rust/contracts/dependencies/deployment changes.
- Completed: Shift-click snapshots selection before React Flow processes pointer selection, then explicitly toggles the clicked card; internal selection callbacks cannot overwrite that gesture. Ordinary click and marquee retain their paths.
- Passed: pinned typecheck/lint/whitespace. Browser initially showed Shift-click replacing first selection and later refusing removal; both found and corrected. Final add selected Operator console+CLI; repeat Shift-click CLI left console only. Marquee group Right moved both40→56x; accelerated group Shift+Right moved both40→104x; one Undo restored both40x with original y40/196. Accelerated movement checked before final selection fix, which only affects pointer selection; final toggle behavior separately rechecked.
- Not run: broad suites, touch/screen-reader/motion/combined simulation regression or exact-candidate review. No visual acceptance/DONE claim. Narrow contextual controls remain next.
- Runtime Vite5196/API8096 reused without restart; user tab1 retained, no temporary tabs/viewport overrides. No unrelated changes overwritten. Next owner Codex: active goal continues into narrow controls/quick-add/wiring checks and combined acceptance/review. PENDING_WORK.md remains short acceptance queue.
