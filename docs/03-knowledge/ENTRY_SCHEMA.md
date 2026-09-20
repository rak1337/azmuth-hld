# Knowledge entry schema

**Status:** living contract, version 1. Implements `docs/03-knowledge/CONTENT_POLICY.md`.

Every technology entry under `content/` is a single Markdown file that satisfies this schema, and
`scripts/check_knowledge.py` enforces every rule below by parsing the file as text with the Python 3
standard library. The schema is deliberately line-oriented: a rule you cannot check mechanically is a
rule that decays into a wish.

## File location and identity

```
content/<category>/<id>.md
```

- `<id>` is stable, kebab-case (`^[a-z0-9]+(-[a-z0-9]+)*$`), and **must equal the filename stem**. IDs
  are never reused and never renumbered; a superseded entry keeps its ID and changes `status`.
- `<category>` must equal the entry's `category` field and must be one of the allowed categories.
- Duplicate `id` across two files is a `FAIL`, even in different directories.

Allowed categories are the product's node kinds from `packages/contracts/src/system-graph.ts`
(`service`, `worker`, `database`, `cache`, `queue`, `load_balancer`, `external`) plus the three
non-node categories `pattern`, `practice` and `case_study`. Reusing the contract's vocabulary is what
lets the knowledge area attach to graph nodes instead of living beside the product.

## Header

The file opens with a level-1 heading `# <ID> — <Title>`, followed by `key: value` lines, all of them
before the first `## ` section. Every key below is required, and no value may be empty.

| Key | Rule |
| --- | --- |
| `id` | Stable ID, matches the filename stem. |
| `title` | Human title, at least 3 characters. |
| `category` | One of the allowed categories above. |
| `status` | `DRAFT`, `REVIEWED` or `SUPERSEDED`. This spike only produces `DRAFT`. |
| `schema_version` | `1`. A checker bump is required before this changes. |
| `source_verification` | `VERIFIED`, `PARTIAL` or `UNVERIFIED`. `VERIFIED` asserts that a human or agent opened every cited URL during the entry's own work. It is a claim about the work, and the checker can only check that the claim is one of the three words. |
| `example_topology_node` | The `id` of the node in the built-in example topology (`docs/10-project/tasks/UI-002.md`) that this entry informs — one of `cdn`, `lb`, `api`, `cache`, `primary`, `replica`, `queue`, `worker` — or `NOT_APPLICABLE` for entries that map to no node. |
| `summary` | What the entry is about, at least 40 characters. Not a substitute for the sections. |

## Required sections

All eight level-2 headings below must be present, spelled exactly, in this order, and each must carry
real content: at least 80 non-whitespace characters and at least two non-empty lines. An empty or
placeholder section is a `FAIL`, not a warning.

| Section | What it must answer |
| --- | --- |
| `## Explanation` | What the technology is and how it works, at the depth a systems engineer needs to reason about it in a topology. |
| `## Use cases` | The situations this entry's applicability actually covers. |
| `## Strengths` | Where it is genuinely strong, stated without marketing language. |
| `## Tradeoffs` | What you pay, and under which conditions the price changes. |
| `## Failure modes` | How it breaks, degrades or surprises. The most valuable section and the one most often left thin. |
| `## Applicability` | Period, scale and constraints, with the labelled lines below. |
| `## Alternatives` | What else would solve the same problem and when the alternative wins. |
| `## Sources` | Source records, one per claim cluster. |

### Applicability labels

`## Applicability` must contain these four labelled lines, each with a non-empty value. `UNKNOWN` is a
valid and honest value; a guess is not.

- `- period:` — when the described behaviour was true (versions, era, or a date range).
- `- scale:` — the scale at which the claims hold, with numbers where they are known.
- `- constraints:` — the operational, legal or architectural assumptions the claims depend on.
- `- version_scope:` — which releases the entry describes, or `UNKNOWN`.

### Claim markers

Any claim worth sourcing carries an inline marker of the form

```
[claim: kebab-case-slug]
```

placed in the sentence or list item that makes the claim. A source record's `claim_linkage` names the
markers it supports. The checker requires every linked marker to exist somewhere above `## Sources`;
that is what turns "claim linkage" from a word in the policy into something a machine can verify.

## Source records

`## Sources` holds one or more records. Each record starts with a level-3 heading `### <SOURCE-ID>`
where `SOURCE-ID` is `SRC-<n>` (unique inside the entry), followed by `key: value` lines:

| Key | Rule |
| --- | --- |
| `url` | Absolute `http(s)://` URL with a dotted host. Must be a page actually opened while writing the entry. |
| `title` | The page's real title. |
| `publisher` | The organisation that published it, or `UNKNOWN`. |
| `publication_date` | `YYYY-MM-DD`, or `UNKNOWN` when the page does not state one. **Never invent a date.** |
| `accessed_date` | `YYYY-MM-DD` — the day the URL was opened. |
| `claim_linkage` | Comma-separated claim-marker slugs that this source supports; must be non-empty and every slug must exist as a claim marker in the entry. |
| `freshness` | `CURRENT`, `AGING`, `STALE` or `UNKNOWN`, judged against the entry's `accessed_date`. |

A malformed record (missing key, bad URL, non-ISO date, unknown freshness) is a `FAIL`. A `STALE`
source is a `WARNING`: it may still be the best available evidence, but the entry must say so in
`## Applicability`.

## Optional: case studies

`## Case studies`, when present, holds one record per company deployment with the level-3 heading
`### <slug>` and these labelled lines, each non-empty:

- `- company_subsystem:`
- `- period:`
- `- scale:`
- `- constraints:`
- `- decision:`
- `- outcome:`

A case study is never timeless advice: `period`, `scale` and `constraints` are what make it usable.
Case studies are optional in version 1, so their absence is reported as `NOT_APPLICABLE`, not `FAIL`.

## Rule outcomes

The checker reports one of the policy's five outcomes per rule:

| Outcome | Meaning in this schema |
| --- | --- |
| `PASS` | The rule holds. |
| `WARNING` | The entry is publishable but something must be read before trust: a `STALE` source, or a claim with no source linkage at all. |
| `FAIL` | The schema is violated; the checker exits non-zero. |
| `NOT_APPLICABLE` | The rule does not apply to this entry — no case studies, or `example_topology_node: NOT_APPLICABLE`. |
| `UNKNOWN` | The truthful answer is not known — an unknown publication date is recorded and counted, never filled in. |

## Deliberate limits of version 1

The checker proves structure, not truth: it cannot verify that a URL is live, that a sentence is
accurate, or that a claim marker is attached to the sentence it belongs to. Those remain review work.
Network access is forbidden to the checker, which is why `source_verification` is a declared claim
rather than a checked fact. Exit code 1 means the schema is broken, not that the content is wrong.
