# KNOW-002 handoff — reference architecture library

**Status:** candidate complete, unreviewed, not integrated. **Every handoff is immutable: never edit
this one, add a new one.**

- **Task ID:** KNOW-002
- **Owner:** DeepSeek integrator session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`
- **Timestamp:** 2026-09-20
- **Worktree:** `/Users/5thdimension/Documents/ChatGPT/azmuth-hld/.worktrees/know-002`
- **Branch:** `deepseek/know-002`
- **Base SHA:** `8e0cbaf` (`main`; the branch was fast-forwarded from `51e55c2` to `8e0cbaf` with
  `git merge --ff-only main` at the start of the work, which is how it picked up GRAPH-003's 0.2.0
  vocabulary)
- **Candidate SHA:** `4446cf2f348d0f95bf028cf702800b45199eba6f` (`4446cf2`); the Evidence and this
  handoff are a documentation-only commit on top
- **Dirty changes:** none. `git status --short` was empty immediately before the final validation run.
- **Preserved snapshot:** none taken; nothing was discarded.

## Commits

| SHA | What |
|---|---|
| `533d2c0` | video platform document + rationale + index row |
| `f18dcef` | streaming service document + rationale + index row |
| `c0ca264` | cloud control plane document + rationale + index row |
| `e25e5d0` | code hosting document + rationale + index row |
| `cb32eeb` | LLM chat product document + rationale + index row |
| `e13e3fa` | LLM API product document + rationale + index row |
| `4446cf2` | code hosting: webhook delivery modelled as `serverless_function` |
| (docs-only) | Evidence in `tasks/KNOW-002.md` and this handoff |

## Deliverables

- `content/architectures/video-platform.json` — 25 nodes, 44 edges
- `content/architectures/streaming-service.json` — 25 nodes, 49 edges
- `content/architectures/cloud-control-plane.json` — 25 nodes, 44 edges
- `content/architectures/code-hosting.json` — 24 nodes, 44 edges
- `content/architectures/llm-chat-product.json` — 25 nodes, 43 edges
- `content/architectures/llm-api-product.json` — 25 nodes, 45 edges
- `docs/03-knowledge/architectures/<same six names>.md` — one rationale per document
- `docs/03-knowledge/README.md` — the KNOW-002 index table

149 nodes and 269 edges in total, covering 31 of the 34 contract kinds and all 15 relationships.

## Accepted requirements and ADRs

- KNOW-002 packet; five acceptance criteria. Four met, one deliberately not run (below).
- The documents are written against **contract 0.2.0** as implemented by GRAPH-003 and described in
  `docs/01-architecture/SYSTEM_GRAPH.md` and ADR-0013. No contract change was made, needed or proposed:
  where a design wanted a triple the matrix forbids, the design changed, not the validator.
- ADR-0003 (domain contract ownership) and ADR-0008 (validation boundary) are respected: every document
  was judged by the authoritative Rust validator across `POST /graphs/validate`, not by a
  schema-shaped substitute.

## Authorization and review

- User authorization: the KNOW-002 packet, authorized 2026-09-20 and unblocked when GRAPH-003 landed.
- Post-code review: **not run.** Reviews remain deferred by the user. Not integrated, not DONE.
- Candidate is complete at `4446cf2`; everything below is for the receiving reviewer or integrator.

## Completed work

Six reference architectures, each a real contract document plus a sourced rationale, each validated by
the running validator (`outcome: valid`, empty error list, HTTP 200), each stating on its face that it
is an informed reference architecture and not a description of how any named company builds its system,
each with a per-component table (why / what / what it is not), each with a `## Simplifications` section
of 9–10 items, and each citing only URLs that were opened during this work.

## Unfinished acceptance criteria

**Criterion 2 — "Every example loads in the workbench and lays out legibly" — was not run.** Wiring the
library into the workbench (a load menu, a catalogue endpoint, layout verification) is explicitly a
follow-on task and was excluded from KNOW-002 by the packet's own scope note relayed to this session.
No layout claim is made anywhere. The rationale for it is in the Evidence section of the packet; the
short version is that this is the one criterion whose ownership sits with the workbench rebuild another
agent owns concurrently, and running the workbench was out of this session's path ownership.

The other four criteria are met, with the real command output recorded in the packet's Evidence.

## Checks

| Check | Command | Result |
|---|---|---|
| Knowledge schema | `python3 scripts/check_knowledge.py` | exit 0 — 3 entries pass, 0 warnings, 0 failures |
| Repository structure | `python3 scripts/check_repo.py` | exit 0 — state references, links, skill adapters, assignments and doc structure |
| Authoritative validation | `curl -H 'Content-Type: application/json' --data-binary @content/architectures/<name>.json http://127.0.0.1:18082/graphs/validate` | six of six `outcome: valid`, `errors: []`, HTTP 200 |
| Cited URL liveness | `curl -sS -o /dev/null -w '%{http_code}' -L <url>` | 31 of 31 cited URLs returned 200 |

Both checkers were run before each of the seven content commits and again before the Evidence commit.
The workbench (criterion 2) was not started. No lint, typecheck or test run was performed, because no
application code was changed: the diff is content JSON, Markdown and one Markdown index row.

## Known issues and decisions a reviewer should see

1. **Two vocabulary gaps are recorded as findings, not worked around.** (a) A `waf` node in 0.2.0 is a
   target of `observes` and nothing else — it cannot issue requests, serve requests, route traffic or be
   routed to — so the association between a firewall and the resource it protects cannot be drawn as an
   edge. The cloud-control-plane document carries the firewall with `waf_mode: block`, one telemetry
   edge, and prose that says the missing edge is a vocabulary limitation. (b) `data_warehouse` permits
   only `engine` and `replicas`, and the engine palette is PostgreSQL/MySQL/SQLite/other, so the LLM API
   product's billing warehouse declares `engine: other`, which is truthful and nearly uninformative.
   Both are candidates for a future contract task; neither was fixed here.
2. **The client-to-CDN hop is inexpressible in every architecture that uses `cdn`** (video platform,
   streaming service, code hosting). `cdn` is not `routable` and not a target of `calls`, so no client
   kind can point at it. Each affected rationale says so and carries the CDN's outbound edges instead.
3. **No numeric configuration value appears in any document.** This is deliberate. `replicas`,
   `shards`, `partitions`, `ttl_seconds`, `node_count`, `memory_mb`, `dimensions`, `max_batch_size`,
   `tokens_per_second_limit`, `epochs` and `retention_days` are all unset, and each rationale explains
   that a number which is not published would be an invented figure. A consequence worth knowing: the
   contract permits only numeric keys (or none) for `service`, `worker`, `event_stream`,
   `pub_sub_topic` and `time_series_store`, so most compute and messaging nodes carry `{}`.
4. **Five plausible first-party sources were blocked and are not cited.** The Netflix Tech Blog posts
   on Medium and the two OpenAI engineering posts returned HTTP 403, and the YouTube recommendations
   paper PDF could not be read by the fetch tool. Nothing is attributed to them, and the fact that they
   were attempted is recorded in the affected rationales and in the packet's Evidence.
5. **Three cited sources are weaker and say so in their own records:** the Google Research publication
   landing page for the video-ranking paper (title only), the GitHub self-hosted runners page (body
   truncated, section index only), and the W3C Encrypted Media Extensions page (a Working Draft whose
   own text forbids citing it as more than a work in progress).
6. **`check_knowledge.py` does not check these documents.** It globs `content/**/*.md`, so the
   `.json` architecture documents are outside it by construction, and the rationale files live under
   `docs/` where `check_repo.py`'s structure rules apply instead. The knowledge area's machine-checkable
   entry schema was therefore not extended to cover reference architectures; if the library is meant to
   grow, that is a decision for the receiving reviewer, not a silent omission.
7. **Shared source reuse.** `https://www.rfc-editor.org/rfc/rfc8216` and the Transcoder API overview are
   cited by two rationales each, and the vLLM paper by two. Each document's source list is
   self-contained, so a shared URL is repeated rather than cross-referenced.

## Reserved paths, dependencies and preview ownership

- Paths written: `content/architectures/**`, `docs/03-knowledge/architectures/**`,
  `docs/03-knowledge/README.md`, `docs/10-project/tasks/KNOW-002.md`,
  `docs/10-project/handoffs/KNOW-002-handoff.md`, `docs/10-project/handoffs/README.md`. Nothing else was
  touched.
- Paths deliberately not touched: `apps/web/**`, `packages/ui/**`, `crates/**`, `apps/api/**`,
  `packages/contracts/**`, `PROJECT_STATE.yaml`, `BACKLOG.md`, and the user's preview ports (5173, 8080,
  3080).
- A validator instance was started for this work at `127.0.0.1:18082` (`AZMUTH_HLD_API_ADDR`), which is
  not one of the user's preview ports. It is a managed background job in this session and should be
  stopped by whoever takes this over if it is still running.
- No dependency was added. No `CARGO_HOME` was set and nothing was cloned.

## Exact next action and receiving owner

1. **Reviewer:** re-run the two checkers and re-post the six documents to a validator. The Evidence
   section of `docs/10-project/tasks/KNOW-002.md` records the exact commands and the response bodies to
   compare against.
2. **Integrator:** if the review passes, integrate `4446cf2` onto `main` and record the task as DONE at
   the merged SHA. If it does not, the branch is linear and each architecture is its own commit, so any
   single document can be dropped or reworked without touching the others.
3. **Follow-on task (not KNOW-002):** wire `content/architectures/*.json` into the workbench — a load
   menu or catalogue endpoint, and layout verification, which is the unrun acceptance criterion 2.
   Whoever owns that task owns the layout question this handoff deliberately left open.
4. **Optional contract follow-on:** consider whether `waf` needs a relationship to the resource it
   protects, and whether `data_warehouse`'s engine palette needs a columnar value. Both are recorded in
   point 1 above with the documents that hit them.
