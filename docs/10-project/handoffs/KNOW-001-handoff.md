# KNOW-001 handoff — 2026-09-20

**Status:** record, immutable history. Never edit; add a new handoff.

## Identity

- Task: KNOW-001 — Knowledge spike (three deep technology entries), `docs/10-project/tasks/KNOW-001.md`.
- Owner: `deepseek-flash` on the DeepSeek Harness, delegated subagent session; parent session
  `session-aa07373d-fb85-413b-b445-5ce57a3b4930` (the DSH implementer/integrator session that also
  produced the SIM-001 handoff).
- Branch: `deepseek/know-001`. Worktree: `/Users/5thdimension/Documents/ChatGPT/azmuth-hld/.worktrees/know-001`.
- Base SHA: `ca705c18d9b036eaeb4193d00ddad099db16a096` (integrated `main`, verified with
  `git rev-parse ca705c1`).
- Candidate SHA: `41b97781494bc6cee94df75596f22adb19669054` — the commit that added the comparison, this
  handoff, the packet evidence and the two index lines. The record commit that fills in this line
  changes nothing else, so the candidate tree is the one to review.
- Working tree: clean after the record commit.
- Status: **implemented and verified locally; UNREVIEWED; not integrated. Not DONE.**

## Authorization

Delegating instruction from the human operator, 2026-09-20: implement the KNOW-001 knowledge spike,
autonomous execution, file policy `danger-full-access`, do not clone. No pre-code or post-code Codex
review exists and this handoff is not an approval. `docs/03-knowledge/CONTENT_POLICY.md` still says
"KNOW-001 is not authorized"; that line is now stale but was left untouched because the file is outside
this task's reserved paths.

## Completed work

Commit order (branch `deepseek/know-001`, base `ca705c1`):

| Commit | What |
| --- | --- |
| `ca0197d` | Task packet written and committed **before any research** |
| `88013ee` | Entry schema v1 (`docs/03-knowledge/ENTRY_SCHEMA.md`) + knowledge index README |
| `5f280c2` | PostgreSQL entry (`content/database/postgresql.md`) |
| `0d90adc` | Redis entry (`content/cache/redis.md`) |
| `708e2ca` | Correction: the two entries used `### Case studies`; the schema requires `## Case studies` |
| `11aa530` | Apache Kafka entry (`content/queue/apache-kafka.md`) |
| `facf19d` | `scripts/check_knowledge.py`, standard library only |
| `41b9778` | Comparison, packet `## Evidence`, this handoff, two index lines (the candidate) |

Deliverables:

- Schema v1 makes every `CONTENT_POLICY.md` field machine-checkable: stable ID, category (aligned with
  the contract's `NodeKind`), status, schema version, source-verification claim, example-topology node,
  summary, the eight required sections, four labelled applicability fields, source records (URL, title,
  publisher, publication date or `UNKNOWN`, accessed date, claim linkage, freshness), optional case
  studies with six labelled fields, and inline `[claim: slug]` markers that source records must link.
- Three deep entries, each with a verified case study: Notion 2021 (PostgreSQL sharding), Stack
  Overflow 2016 (Redis L1/L2 cache), Slack 2022 (Kafka at scale). Kafka was chosen over RabbitMQ; the
  justification is in the packet and the alternative is named in the Kafka entry.
- Validator reports the policy's five outcomes (`PASS`, `WARNING`, `FAIL`, `NOT_APPLICABLE`,
  `UNKNOWN`), exits non-zero on `FAIL`, and aggregates `UNKNOWN` date outcomes per entry.

## Checks (run by this session at the step-5 commit)

Passed:

- `python3 scripts/check_knowledge.py` — `3 entry/entries pass, 0 warning(s), 0 failure(s)`, exit 0;
  `UNKNOWN` reported for 10 PostgreSQL, 7 Redis and 1 Kafka source(s) with no stated publication date.
- Adversarial self-check of the validator (copies under `/tmp/kv/cases`, real entries untouched): a
  removed header field, a non-ISO `publication_date`, a scheme-less `url`, an emptied `## Tradeoffs`,
  and two files sharing `id: redis` were each rejected with exit 1 and the expected message. Without
  this the checker would prove nothing.
- `python3 scripts/check_repo.py` — passed after the two index lines below. Its **first** run on this
  branch failed: `Unindexed document: docs/10-project/tasks/KNOW-001.md`. That is recorded here rather
  than hidden; the failure was real and was fixed by adding the packet to
  `docs/10-project/tasks/README.md` and the handoff to `docs/10-project/handoffs/README.md`.
- `python3 -m py_compile scripts/check_knowledge.py`.

Not run: any application test, build, typecheck, lint or contract check (no application path is touched
by this task — non-goal), CI (no remote configured), independent review, and any check that fetches the
cited URLs (the validator deliberately has no network access).

## Source verification method (honesty record)

Every cited URL was opened during this session before being cited, by the author directly (PostgreSQL
and Redis candidate lists, plus the Kafka list, via `curl` with a browser user agent and a probe for the
exact phrases cited) and by three delegated read-only verification subagents for breadth. Quotes in the
entries were extracted from fetched page text; no date, statistic, benchmark or anecdote was invented,
and unknown publication dates were recorded as `UNKNOWN` (18 sources in total). Two sources are recorded
with a period-bound freshness of `AGING` per entry where the page describes an older architecture, and
each case study names its year, version and scale so it cannot be read as current sizing advice.

Known source-side caveats carried into the entries:

- PostgreSQL's official documentation pages state no publication date; the entries cite the 17.11
  versioned pages while `/docs/current/` served 18.6 on the access date.
- Redis's licence timeline is stated by the vendor and by the Valkey project; the entries date it
  (2024-03-20, 2025-05-01) and scope claims to the release the source names.
- `kafka.apache.org/documentation/` is now a JavaScript redirect stub; the entries cite the versioned
  `/43/` pages (Kafka 4.3, "Last modified May 22, 2026").
- Notion's post contains no benchmark numbers quoted here beyond its own architecture figures; Slack's
  numbers are the post's own and are labelled as such.

## Decisions and known limitations

- **Kafka over RabbitMQ**, justified in the packet: schema-axis contrast, the per-partition ordering
  caveat against the example's `ordering: fifo` field, and primary-source availability. RabbitMQ is
  named in the Kafka entry as the closer fit for a true work queue and as the obvious fourth entry.
- **Two lines outside the reserved paths were edited** and are disclosed: `docs/10-project/tasks/README.md`
  (the KNOW-001 row said "Not authorized; no packet exists") and `docs/10-project/handoffs/README.md`
  (new handoff row). Both are index-only edits and neither is in the do-not-touch set; without them
  `scripts/check_repo.py` cannot pass. An integrator that rejects out-of-reserved edits can drop those
  two lines and accept a `check_repo` failure instead.
- **`docs/10-project/BACKLOG.md` still lists KNOW-001 as NOT AUTHORIZED** and
  `docs/03-knowledge/CONTENT_POLICY.md` still says the area is not authorized. Both status lines are
  stale; both files are outside the reserved paths, so neither was edited.
- The validator proves structure, not truth. `source_verification: VERIFIED` is a declared claim; the
  checker can only confirm the word is one of three allowed values. Live-link checking is deliberately
  absent (no network in the checker).
- `CONTENT_POLICY.md`'s "start with three deep entries in M0.4" is satisfied at exactly three entries;
  the example topology's `load_balancer`, `service`, `worker` and `external` nodes have no entries.
- No knowledge UI was built — it would collide with the concurrent workbench rebuild — and no AI,
  embeddings, database or application network call was added. Recorded as a follow-on.
- The comparison document synthesises the entries and adds no new sources; its statistics
  (sources/claims/words, date coverage) were counted from the entry files at the candidate revision.

## Exact next action

1. An integrator should decide on the two index lines, update `BACKLOG.md` and
   `CONTENT_POLICY.md` status lines, and integrate `content/**`, `scripts/check_knowledge.py` and
   `docs/03-knowledge/**` at the candidate SHA.
2. Optional next entry: RabbitMQ (the alternative deliberately not written), then the remaining node
   kinds.
3. The knowledge UI stays deferred until the workbench rebuild settles.

Receiving owner: the next session or human continuing Azmuth HLD; read `AGENTS.md`,
`PROJECT_STATE.yaml`, the task packet and this handoff first.
