# The workbench, redesigned: the request is the protagonist

**Status:** historical UI-005 direction. UI-010's user-authorized diagram-first rebuild supersedes its permanent-shell guidance; the Trace, Pressure and Levers feature descriptions remain implementation history.

## What is actually wrong

The user's words: clunky, not smooth, the animation "sucks", *cannot see what happens to a request at
all*, "too over the top with too many things", users will not want to engage with it, cannot see what
happens during a bottleneck or what causes it or what helps, and "slowing down isn't working".

The diagnosis is not that the UI needs polish. It is organised around the wrong object. Today's surface
answers **"what is the topology"** and **"what are the aggregates"**, spread across five permanent
regions: palette rail, system tree, canvas, inspector, transport bar, timeline. A person using it has
two questions, and neither is answered anywhere on screen:

1. **What happened to this one request?**
2. **Why is it slow right now, and what would change that?**

Every panel added to answer those made the screen busier and the answer further away. The animation is
decorative because it shows *that* traffic exists, not *what it experienced*. Slowing down does not help
because nothing follows a request, so more time per frame reveals nothing new.

## The design: three lenses on one object

**The object is a request.** The graph is the stage, not the subject.

### Lens 1 — Trace

After a run, requests move through the topology while **everything except the path of the request you
selected fades to 4%**. Selecting is one click on a moving dot, or `T` to take the one nearest the
cursor, or `F` to follow the slowest, or `X` to follow the one that waited longest.

The centrepiece is not a timeline of all events. It is **the ribbon**: one request's life as a
horizontal chain, drawn to scale in time:

```
arrive cdn ──▷ lb ·queue 2ms─▷ api ·queue 14ms─▷ primary ·queue 90ms ·served 30ms ──▷ done  141 ms
        hollow = waiting        solid = served        a hollow segment grows as the queue grows
```

Hollow segments are time spent waiting for someone else; solid segments are time being served. Clicking
a segment moves the canvas to that station at that instant and lists **what it was queued behind**,
by request id. This is the answer to "what happened to this one request", and it is one row of the
screen, not a dashboard.

Slowing down finally means something: at 0.5× and below the view **auto-follows the selected request** and
dwells at each hop, and the ribbon fills in segment by segment as it goes. Speed range widens to
0.05×–8×. Playback follows *the request*, not the whole graph.

### Lens 2 — Pressure

Press `P`. The same canvas now answers "why is it slow", and the answer is physical rather than numeric:
each station shows **its waiting requests as a stack of chips that visibly grows**. A bottleneck looks
like a jam, and a station that is fine looks empty. You can see the jam move as you change load.

Above the canvas, **one sentence in the largest type on screen** names the single binding constraint:

> **api is waiting on primary** — 8 queued, 90 ms average wait; primary at 969 ‰ of capacity

Under it, three one-line pieces of evidence, never a table:

- `queue grew 2 → 8 between 400 ms and 900 ms`
- `adding one replica to primary would drain it to ≈492 ‰` — from the capacity route, labelled a projection
- **`adding api replicas does not help`** — api sits at 240 ‰, so the constraint is not there

That third line is the one nobody builds and the one the user asked for: *what does not help*. The
capacity analysis already derives it; nothing on screen says it today.

### Lens 3 — Levers

What-if by hand, not by form. Select a station and **drag its capacity on the card itself** — replicas,
or service time. The run re-simulates live and the previous run's chip stack stays behind as a **ghost**,
so you watch the jam drain against what it was. No form, no panel, no Run button.

### The chrome, cut down

| Today | After |
|---|---|
| Palette rail with 34 buttons | **Command palette** — `/` or space, searchable by kind name |
| Fixed inspector rail | **Selection overlay** anchored to the card |
| System tree rail | Search inside the command palette |
| Bottom transport bar | **One bar**: play, scrub, speed, and the lens switch |
| Timeline region | **The ribbon**, in Trace |
| Capacity/sweep panels | A control inside Levers |

Five permanent regions become **two**: the canvas, and one bar. Everything else appears when it is
relevant and leaves when it is not.

## Motion, done properly

- **One canvas, one rAF loop.** Positions come from an index built once per run — `(request, hop) →
  polyline, t_start, t_end` — so each particle is O(1) per frame. No React state per frame, no per-event
  DOM. The current HIGH-risk pattern (rebuilding the node list per frame) must not return.
- **Interruptible transitions only**, named properties, no keyframes.
- **Reduced motion** keeps the ribbon and the chip stacks: they are state, not decoration.
- Frame budget: 60 fps at 1× with the example's 1 851 events; 8× is a bonus, not the target.

## What this replaces

UI-004's palette, fixed inspector, tiered layout and interiors are the **content**; this design changes
how they are reached and what the screen is about. The tiered layout, the drift-gated kind lists, the
interiors (including the honest "not modelled" lists) and the capacity route all stay. What goes is the
permanent chrome around them.

## Acceptance in one line

A person who has never seen the tool can follow **one** request from arrival to completion, and can say
out loud **why** the system is slow and **what would not help**, without opening a panel.

## Craft parity: what comparable tools have that this one lacks

Recorded 2026-09-20 after the user compared the workbench unfavourably with three open-source tools. Read
from their own documentation, not from impressions:

- **`ozers/system-design-canvas`** (MIT): nine templates (microservices, monolith, event-driven,
  client-server, serverless, data pipeline, real-time analytics, serverless fullstack, Kubernetes); a
  searchable collapsible component library with drag *or* click; node and connection editors carrying
  tech-stack suggestions plus latency, format and throughput; **design checks that flag disconnected
  components, likely bottlenecks and missing tech stacks as you work**; dagre auto-layout; a **⌘K command
  menu** and a `?` shortcut sheet; **presentation mode that walks the diagram one component at a time,
  dims everything else and shows a story card per node**; export to PNG/SVG/JSON/Mermaid; share links
  compressed into the URL; import of its own JSON and of `docker-compose.yml`; snap to grid, minimap,
  multi-select, group/align, right-click menus; a warm OKLCH token set with light, dark and system
  themes; fully client-side.
- **`mingrammer/diagrams`** (MIT): architecture *as code* rendered through Graphviz, with **official
  provider icon sets** for AWS, Azure, GCP, Kubernetes, Alibaba, Oracle and more. Its diagrams are
  instantly legible because the icons are the ones people already recognise. It states plainly that it
  draws and does not control or simulate anything.
- **`mallahyari/system-design-visualizer`** (MIT): upload an architecture image and have a model infer a
  Mermaid diagram, then convert that into an interactive graph; click a component to see inferred
  technology and role. Its README sells a "premium UI: modern, dark-themed dashboard".

### What this means

They are drawing and exploring tools; **none of them simulate**, so the engine, the capacity analysis,
the traces and the validated contract remain the reason this project exists. But a user's first
impression is formed by the surface, and on that axis the workbench is behind a tool that does strictly
less. The gap is not taste, it is table stakes:

1. **Templates to start from.** Nine curated architectures in the competitors; this project has one
   example plus six JSON files that are not reachable from the surface. KNOW-002's six belong in a
   template picker.
2. **A command menu and a shortcut sheet.** The redesign already specifies the command palette; add `?`.
3. **Presentation mode.** Trace is the request-level version of it. The component-level walk is the
   same pattern and should exist too.
4. **Design checks while editing.** The authoritative validator already exists; surface it as inline
   linting — disconnected component, no ingress, saturated fan-out, missing technology — rather than as
   an error list after an action.
5. **Export and share.** PNG, SVG, JSON and Mermaid, plus a share link. A tool that cannot export is a
   toy.
6. **Iconography.** Recognisable glyphs per family and provider badges, which is most of why the
   comparison reads better. Do not ship vendor logos as if licensed; use per-family glyphs plus neutral
   provider labels.
7. **Canvas table stakes.** Minimap, snap to grid, multi-select with group/align, right-click menus,
   copy/paste, undo/redo.

Items 1, 3, 5 and 6 are the ones that change a first impression. They are scoped as **UI-006**.

## Visual correction, from looking at the reference UIs rather than their feature lists

Captured 2026-09-20 from `ozers/system-design-canvas` (`canvas-dark.png`, the closest comparable: React
Flow, dark, same genre), `mingrammer/diagrams` (the AWS example) and `mallahyari/system-design-visualizer`.
Copies for comparison are outside version control in `.agent-runtime/refs/`.

**What they actually look like.** Their nodes are **small** — roughly 60px tall: a coloured icon chip, the
name, and a one-line technology subtitle. Nothing else. Their edges are **thin, low-contrast, gently
curved or orthogonal**, and a relationship label appears as a **small pill, one per edge**, legible
because the graph is sparse. `mingrammer` carries **no edge labels at all** and reads instantly because the
icons are recognisable (nginx, Redis, Postgres, Kafka, Spark, Prometheus) and there is generous
whitespace. `system-design-canvas` groups related nodes in soft rounded containers, and its chrome is a
thin top bar, a collapsible searchable library, a floating `+ Add` toolbar and a minimap.

**What this workbench looks like.** Cards are **264px tall** and carry the family, the kind, the
configuration badges **and a full interior** — six or more labelled rows of live figures plus a
"not modelled" list. Every edge carries a relationship label. Eight cards and ten edges therefore fill
the canvas with text, and the relationship labels crowd into the one place the reader needs calm.

**The mistake was mine.** UI-004's brief asked for "a distinct interior per component family" and did not
say where it should live, so it went on the card. The reference tool answers that question: **detail lives
in a panel, not on the canvas.** Interiors are good; putting them on every card at all times is what makes
the surface unreadable.

### The correction

1. **Cards shrink to a name, a kind glyph, and at most one status cue.** Target roughly 96-120px tall
   including the family colour, not 264. The interior moves into the selection overlay, which already
   exists and already opens on click.
2. **One number maximum on a card, and only while a run is loaded** — a thin utilisation bar or a state
   dot. No tables on the canvas.
3. **Edges calm down.** Thinner and lower contrast at rest; a label only on the selected node's edges, or
   on hover. Never every label at once.
4. **Group by tier in soft rounded containers**, as the reference does, so the structure reads before the
   detail does.
5. **Whitespace over density.** Fewer elements on screen at once, larger gaps, smaller type with higher
   contrast.
6. **Smoothness.** At rest the canvas must be still: no per-frame React work, no layout shift, transitions
   only on interaction.
