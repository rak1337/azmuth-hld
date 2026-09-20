# The workbench, redesigned: the request is the protagonist

**Status:** binding design direction for UI-005, authorized by the user on 2026-09-20.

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
