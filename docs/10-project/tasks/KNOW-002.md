# KNOW-002 — Reference architecture library

**Status:** INTEGRATED historical implementation on main; original review/authorization context is historical. No retroactive approval of original candidates; current-stack R01–R09 review applies only to 4f3c148. Not whole-product DONE.

Current reconciliation2026-10-09: [status evidence audit](../reviews/2026-10-09-status-reconciliation.md).
**Historical packet status:** candidate complete 2026-09-20 at `4446cf2`; **unreviewed, not integrated, not DONE.** The
dependency GRAPH-003 landed on `main` at `8e0cbaf`, so this packet is no longer blocked. See Evidence.
**Owner:** DeepSeek integrator session-aa07373d-fb85-413b-b445-5ce57a3b4930
**Branch:** `deepseek/know-002` **Worktree:** `.worktrees/know-002`

## Why this exists

The user wants to build and visualise real systems — a video platform, a streaming service, a cloud
provider, a code host, an LLM chat product. Today the only bundled example is an eight-node web service.
Loadable, sourced reference architectures turn an empty canvas into a starting point.

## Goal

A library of reference architectures a user can load, inspect, simulate and modify, each honest about
what it is.

## Scope

### In scope

Six examples, each a real contract document validated by the authoritative validator before it is
offered, and each with sourced rationale:

1. Video platform (YouTube-like): upload, transcoding pipeline, CDN delivery, recommendations.
2. Streaming service (Netflix-like): catalogue, playback licensing, per-title encoding, regional CDN.
3. Cloud control plane (AWS-like): API front door, identity, service control planes, regional data plane.
4. Code hosting (GitHub-like): git storage, CI runners, event fan-out, search indexing.
5. LLM chat product (ChatGPT-like): gateway, session store, inference fleet, vector retrieval.
6. LLM API product (Claude-like): key management, rate limiting, batch and streaming inference, usage
   accounting.

Each carries: the graph, a per-component rationale table citing primary engineering sources where they
exist, and a clear statement of what is simplified. Where a design decision is a common practice rather
than a published fact, it says so.

### Non-goals

Claiming any example is how that company actually builds its system. These are informed references, not
leaked blueprints, and every one must say so on its face. No proprietary detail, no invented internal
metrics.

## Acceptance criteria

1. Every example validates with `outcome: valid` against the running validator, and the report is recorded.
2. Every example loads in the workbench and lays out legibly.
3. Each cites its sources, and any figure quoted is attributed with its date and scope.
4. Each states its simplifications.
5. `python3 scripts/check_knowledge.py` still passes, and the structure gate passes.

## Dependencies

GRAPH-003 for the vocabulary: these systems cannot be drawn with seven kinds.

## Authorization and review gates

Authorized by the user's direction. No integration or DONE without review at the recorded SHA.

## Evidence

Recorded 2026-09-20 by DeepSeek integrator session `session-aa07373d-fb85-413b-b445-5ce57a3b4930`.
Everything below was produced by commands run in this worktree in this session. The response bodies are
pasted verbatim.

### Candidate

- **Base SHA:** `8e0cbaf` (`main`, which carries the 34-kind / 15-relationship contract 0.2.0 via the
  GRAPH-003 merge `d8ac2bb`). `deepseek/know-002` was fast-forwarded from `51e55c2` to `8e0cbaf` at the
  start of this work: `git merge --ff-only main` → `Updating 51e55c2..8e0cbaf`.
- **Candidate SHA:** `4446cf2f348d0f95bf028cf702800b45199eba6f` (`4446cf2`). The Evidence and the
  handoff are a documentation-only commit on top of it.
- **Branch:** `deepseek/know-002`. `git status --short` was empty immediately before the final
  validation run.

| SHA | What |
|---|---|
| `533d2c0` | video platform: 25-node, 44-edge document + rationale + index row |
| `f18dcef` | streaming service: 25-node, 49-edge document + rationale + index row |
| `c0ca264` | cloud control plane: 25-node, 44-edge document + rationale + index row |
| `e25e5d0` | code hosting: 24-node, 44-edge document + rationale + index row |
| `cb32eeb` | LLM chat product: 25-node, 43-edge document + rationale + index row |
| `e13e3fa` | LLM API product: 25-node, 45-edge document + rationale + index row |
| `4446cf2` | code hosting: webhook delivery modelled as `serverless_function` |
| (docs-only, this commit) | this Evidence section and the KNOW-002 handoff |

Deliverables: `content/architectures/{video-platform,streaming-service,cloud-control-plane,code-hosting,llm-chat-product,llm-api-product}.json`,
`docs/03-knowledge/architectures/{same six names}.md`, and the KNOW-002 table in
`docs/03-knowledge/README.md`.

### Deliverable shape

```
video-platform.json        nodes= 25 edges= 44 kinds=18 relationships=12
streaming-service.json     nodes= 25 edges= 49 kinds=19 relationships=12
cloud-control-plane.json   nodes= 25 edges= 44 kinds=16 relationships=11
code-hosting.json          nodes= 24 edges= 44 kinds=16 relationships=12
llm-chat-product.json      nodes= 25 edges= 43 kinds=17 relationships=11
llm-api-product.json       nodes= 25 edges= 45 kinds=15 relationships=10
TOTAL                      nodes=149 edges=269
distinct node kinds used:    31 of 34
distinct relationships used: 15 of 15
```

Unused kinds: `external` and `load_balancer` (the retained 0.1.0 names, deliberately not used by new
documents), `virtual_machine` and `serverless_function` at the time of the first six commits — the
seventh commit moves webhook delivery to `serverless_function`, leaving `virtual_machine` as the only
non-legacy kind none of the six subjects needed. No document is larger than 25 nodes.

### Validation: the authoritative boundary

Started from this worktree exactly as the packet directs:

```
AZMUTH_HLD_API_ADDR=127.0.0.1:18082 cargo run -p azmuth-hld-api
curl -sS http://127.0.0.1:18082/health
{"status":"ok","service":"azmuth-hld-api","version":"0.0.0"}
```

Each document was then posted to the authoritative validator. Final run after the last content change:

```
for f in video-platform streaming-service cloud-control-plane code-hosting llm-chat-product llm-api-product; do
  curl -sS -m 20 -w '\nHTTP %{http_code}' -H 'Content-Type: application/json' \
    --data-binary @content/architectures/$f.json http://127.0.0.1:18082/graphs/validate
done
```

```
=== video-platform ===
{"report_version":"0.1.0","contract_version_seen":"0.2.0","outcome":"valid","errors":[]}
HTTP 200
=== streaming-service ===
{"report_version":"0.1.0","contract_version_seen":"0.2.0","outcome":"valid","errors":[]}
HTTP 200
=== cloud-control-plane ===
{"report_version":"0.1.0","contract_version_seen":"0.2.0","outcome":"valid","errors":[]}
HTTP 200
=== code-hosting ===
{"report_version":"0.1.0","contract_version_seen":"0.2.0","outcome":"valid","errors":[]}
HTTP 200
=== llm-chat-product ===
{"report_version":"0.1.0","contract_version_seen":"0.2.0","outcome":"valid","errors":[]}
HTTP 200
=== llm-api-product ===
{"report_version":"0.1.0","contract_version_seen":"0.2.0","outcome":"valid","errors":[]}
HTTP 200
```

Every document returned `outcome: valid` with an empty `errors` list. A local pre-check was run before
each validation to make iteration cheap; it reads the same committed matrix rather than re-deriving it,
and it is **not** the authority:

```
python3 <scratch>/precheck.py content/architectures/<name>.json
nodes=25 edges=44
PRECHECK OK: every triple is in the committed matrix and every config key is permitted
```

### Checks

```
python3 scripts/check_knowledge.py
PASS content/cache/redis.md
PASS content/database/postgresql.md
PASS content/queue/apache-kafka.md
UNKNOWN content/cache/redis.md: source record with no publication date stated by the page (x7)
UNKNOWN content/database/postgresql.md: source record with no publication date stated by the page (x10)
UNKNOWN content/queue/apache-kafka.md: source record with no publication date stated by the page
Knowledge check: 3 entry/entries pass, 0 warning(s), 0 failure(s).
Knowledge validation passed: entry schema, sections, applicability labels, source records and claim
linkage.
Not a substitute for review, and it does not fetch cited URLs.
```

```
python3 scripts/check_repo.py
Repository integrity passed: state references, links, skill adapters, assignments and doc structure.
Not a substitute for application checks or Codex review.
```

Both were run before each of the seven content commits and again before this one; the output above is
from the final run. `check_knowledge.py` still sees only the three KNOW-001 entries, because it globs
`content/**/*.md` and the architecture documents are `.json`; the rationale files live under `docs/`
and are covered by the structure rules in `check_repo.py` instead.

### Sources actually opened

Every URL below was opened with the fetch tool during this session and, separately, re-checked with
`curl -sS -o /dev/null -w '%{http_code}' -L` on 2026-09-20. All 31 returned **200**.

```
200  https://aomediacodec.github.io/av1-spec/
200  https://arxiv.org/abs/1603.09320
200  https://arxiv.org/abs/2005.11401
200  https://arxiv.org/abs/2203.02155
200  https://arxiv.org/abs/2309.06180
200  https://developers.cloudflare.com/waf/rate-limiting-rules/
200  https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/using-regions-availability-zones.html
200  https://docs.aws.amazon.com/IAM/latest/UserGuide/reference_policies_evaluation-logic.html
200  https://docs.aws.amazon.com/waf/latest/developerguide/what-is-aws-waf.html
200  https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/control-planes-and-data-planes.html
200  https://docs.aws.amazon.com/whitepapers/latest/aws-fault-isolation-boundaries/static-stability.html
200  https://docs.cloud.google.com/transcoder/docs/concepts/overview
200  https://docs.github.com/en/actions/concepts/runners/self-hosted-runners
200  https://docs.github.com/en/search-github/github-code-search/about-github-code-search
200  https://docs.github.com/en/webhooks/about-webhooks
200  https://docs.nvidia.com/deeplearning/triton-inference-server/user-guide/docs/index.html
200  https://git-scm.com/docs/gitrepository-layout
200  https://git-scm.com/docs/http-protocol
200  https://github.com/Netflix/vmaf
200  https://openconnect.netflix.com/en/
200  https://openconnect.netflix.com/en/appliances/
200  https://platform.claude.com/docs/en/build-with-claude/batch-processing
200  https://platform.claude.com/docs/en/build-with-claude/streaming
200  https://platform.claude.com/docs/en/build-with-claude/token-counting
200  https://platform.claude.com/docs/en/manage-claude/admin-api
200  https://platform.claude.com/docs/en/manage-claude/usage-cost-api
200  https://research.google/pubs/recommending-what-video-to-watch-next-a-multitask-ranking-system/
200  https://vitess.io/docs/24.0/overview/whatisvitess/
200  https://www.rfc-editor.org/rfc/rfc8216
200  https://www.usenix.org/conference/osdi16/technical-sessions/presentation/adya
200  https://www.w3.org/TR/encrypted-media/
```

Attempted and **not** cited, recorded so a reader can check the gap:

```
403  https://netflixtechblog.com/per-title-encode-optimization-7e99442b62a2
403  https://netflixtechblog.com/toward-a-practical-perceptual-video-quality-metric-653f208b9652
403  https://netflixtechblog.com/introducing-atlas-netflixs-primary-telemetry-platform-bd31f4d8ed9a
403  https://openai.com/index/scaling-kubernetes-to-7500-nodes/
403  https://openai.com/index/march-20-chatgpt-outage/
200  https://static.googleusercontent.com/media/research.google.com/en//pubs/archive/45530.pdf   (PDF: fetch tool cannot read it, so it is not cited)
```

Also reached but unusable: `https://docs.anthropic.com/en/api/rate-limits` redirects cross-origin to
`platform.claude.com/docs/en/api/rate-limits`, which was fetched (HTTP 200) but whose body was
truncated after its navigation, so it is not cited for any behaviour, and the rate-limiting mechanics
come from the Cloudflare page instead. `https://vitess.io/docs/overview/whatisvitess/` redirects to the `24.0`
URL that is cited. `docs.github.com/.../about-self-hosted-runners` redirects to the `concepts/runners`
URL that is cited, and that page's body was also truncated after its navigation, which is why its source
record in the code-hosting rationale is explicitly marked as a weaker source.

Three sources were opened but are weaker than the rest and say so in their own records: the Google
Research publication landing page for the video-ranking paper (title only), the GitHub self-hosted
runners page (section index only), and the W3C Encrypted Media Extensions page (a Working Draft whose
own text forbids citing it as more than a work in progress).

### Honesty position

- Every rationale states, in its first paragraph, that it is an **informed reference architecture, not
  a description of how the named company builds its systems**, and each repeats it in a closing
  section.
- **No numeric configuration value appears in any of the six documents.** The permitted numeric keys
  (`replicas`, `shards`, `partitions`, `ttl_seconds`, `node_count`, `memory_mb`, `dimensions`,
  `max_batch_size`, `tokens_per_second_limit`, `epochs`, `retention_days`) are all left unset, and each
  rationale says so and explains why: a number that is not published would be an invented figure. All
  configuration that *is* present is categorical (engine, role, eviction, ordering, algorithm,
  record_type, waf_mode, orchestrator, os_family, runtime, search_engine, storage_class, vector_metric,
  accelerator, identity_protocol, tls_termination, sticky_sessions) and is labelled as a declaration of
  intent.
- Every figure quoted anywhere is attributed to its source with that source's own date and scope:
  Slicer's OSDI '16 production figures; the Transcoder API's documented per-job limits; Netflix's own
  published Open Connect statements and appliance specifications; the documented code-search limits,
  batch limits, usage buckets, tokenizer change and rate-limit imprecision; the vLLM and InstructGPT
  figures; RFC 8216's and the AV1 specification's own dating.
- Where a choice is common practice rather than a published fact it is labelled as such: per-title
  encoding, the LLM chat product's moderation node (explicitly unsourced), the split between
  synchronous and batch inference pools, the webhook node's `serverless_function` kind, and the
  git packs-in-object-storage layout.
- Two vocabulary gaps found by drawing with the real contract are recorded as findings rather than
  worked around: a `waf` node has no relationship to the resource it protects in 0.2.0, and a
  `data_warehouse` node's engine palette has no columnar value. The client-to-CDN hop is inexpressible
  in every architecture that uses `cdn`, and each one says so.

### Acceptance criteria

| # | Criterion | Verdict |
|---|---|---|
| 1 | Every example validates with `outcome: valid` against the running validator, and the report is recorded | **met** — six of six, response bodies above |
| 2 | Every example loads in the workbench and lays out legibly | **not run** — wiring the library into the workbench is explicitly a follow-on task, not KNOW-002's; it is stated as such in `docs/03-knowledge/README.md` and in the handoff. No layout claim is made. See the note below |
| 3 | Each cites its sources, and any figure quoted is attributed with its date and scope | **met** — 31 verified source records across the six rationales; the figures are scoped in the table rows and in each `## Applicability` |
| 4 | Each states its simplifications | **met** — each rationale has a `## Simplifications` section with 9–10 numbered items |
| 5 | `python3 scripts/check_knowledge.py` still passes, and the structure gate passes | **met** — both outputs above, exit 0 for both |

On criterion 2: this session did not run the workbench, so no claim about layout is made. What can be
said without running it is that the documents are not merely semantically valid but also acceptable to
the committed JSON Schema, because every constraint the schema adds over the validator — identifier and
revision shape, label and reference length, node/edge maxima, declared numeric bounds and per-kind
configuration key sets — is enforced by `crates/domain/src/validate.rs` as well
(`validate_id`, `MAX_LABEL_BYTES`, `MAX_NODES`, `MAX_EDGES`, `MAX_REFERENCE_BYTES`,
`NodeConfiguration::validate`). That is reasoning from the code, not a check that was run, and it is
recorded as reasoning.

### Not done, and why

- No workbench wiring, no load menu, no catalogue endpoint, no layout verification: those are the
  follow-on task named above.
- No numeric configuration, by design rather than by omission.
- No independent review. Reviews remain deferred by the user, so this packet has no review verdict and
  is neither integrated nor DONE.
