# UI-006 handoff — craft parity: iconography, export, share, component presentation

**Candidate:** `b4f321683c16618ca27f3d8fb195937ba2457779` (`b4f3216`) on `deepseek/ui-006`, worktree
`.worktrees/ui-006`, based on `main` at `e2c0974`.
**Status:** implemented and verified locally at the candidate SHA; **unreviewed, not integrated.**
**Packet:** [../tasks/UI-006.md](../tasks/UI-006.md) — the Evidence section there is the full record.

## What this task is

The user put the workbench beside three open-source drawing tools and rated it below a tenth of them. The
gap is craft and table stakes, not simulation: this project simulates and they do not. UI-004 closed the
palette, layout and interior half of it. UI-006 closes the half the packet scoped to it — **a glyph per kind
and a hue per family, PNG/SVG/JSON/Mermaid export, a share link, and a component-level presentation mode** —
and then does the craft pass the user asked for, measuring each claim in a browser.

## What is here

- **Iconography.** Thirty-four kinds, thirty-four different glyphs. `external` and `external_system` — the
  0.1.0 and 0.2.0 names for the same concept — were both drawn as a globe, so the palette held two entries a
  reader could not tell apart; `external` now carries `outbound` and `external_system` carries `plug`.
  `list` no longer shares `queue`'s path. Stroke matches the adjacent text weight (`2` beside every semibold
  heading and card label, `1.5` elsewhere), `currentColor` only, per-path fill so `present` can be a filled
  triangle in an outlined frame. Provider is a neutral text label — no vendor asset is used, requested or
  implied. `graph/iconography.test.ts` asserts the assignment is injective, that all eight family hues exist
  in both themes and are ≥25° apart or near-neutral, and that no `<svg>` outside four named data drawings
  bypasses the one icon set.
- **Export**, four formats behind one call (`export/produce.ts`), each exercised by unit tests *and* by a
  browser journey that reads the file back off disk and opens it. The JSON is a **projection**, not a
  serialisation: it writes only keys the contract declares, so no layout position can reach a file.
- **Share links**, `#d=<base64url deflate-raw>` — a fragment, so it is never sent to a server, with an
  uncompressed fallback the reader also accepts. A link opened in a fresh profile loads the same document,
  after the authoritative validator accepted it.
- **Component presentation**, on `p`. One component at a time, everything else dimmed, a card that states
  what it declares, what it connects to and what the run reports about it. The dimming is applied to the
  elements React Flow has already rendered, never through the node list, for the reason UI-003 recorded as a
  HIGH.
- **The craft pass.** Twelve measured improvements, listed with before/after in the packet's Evidence.

## Where to look first

| If you want to know… | Read |
| --- | --- |
| What was built and how each piece was verified | [../tasks/UI-006.md](../tasks/UI-006.md), "What was built, and where" and "The four exports" |
| Whether the acceptance criteria are met | the criteria table in the packet; 4 met, 2 explicitly not this task's (template picker, inline design checks — UI-005 owns both), 1 met |
| What the craft pass changed | "Fine-tuning: before and after, each measured" — twelve rows, each with the number that found it |
| The design-standard verdict | "The design-standard verification" — two HIGH closed, no HIGH open, `Approve`, with the 10%-speed replay as the one `Not verified` |
| The performance readings | "Frame rate and smoothness" — a table per playback speed, layout shift, and long tasks in both serve modes |
| The screenshots | `docs/10-project/evidence/ui-006/` — eighteen captures, all opened before the record was written |

## Two things a reviewer should check before trusting this

1. **The ports.** The packet named 5193/5194; the concurrent UI-005 session was already holding both with its
   own worktree's servers, so `playwright.ui006.config.ts` runs on **5195 (web) and 5196 (API)**. If UI-005
   has finished, either port pair works — the config's `webServer` entries use `reuseExistingServer`, so a
   reviewer who wants 5193/5194 should change both the config and the `baseURL` together.
2. **The `?d=` fragment key.** `#d=` is this task's share key. UI-005 owns the command palette and the `?`
   shortcut sheet; nothing there claims `#d=`, but if a routing change ever adds fragment state, the two must
   be reconciled. The key is one constant: `SHARE_HASH_KEY` in `apps/web/src/export/share.ts`.

## Known limits, stated rather than hidden

- **The canvas fits the example at 0.70 zoom.** Five tiers of 200px cards need 1208px; the canvas is 895px
  wide with both rails open. Card labels render at 9.1px and interior figures at 7px. The fit is width-bound,
  so raising the card height did not change it, and fixing it means changing the fit policy UI-004 set and
  UI-005 owns (minimap, snap, multi-select) — a smaller rail, or a default that pans. Reported as a MEDIUM,
  not fixed here. The presentation card is this task's answer to it, and it is legible by construction.
- **A label longer than about 350 characters cannot be drawn.** The SVG export refuses it by name
  (`LabelTooLongError`) rather than truncating it. The contract allows 256 bytes, so no document inside the
  contract's own limits can hit the refusal.
- **The 10%-speed DevTools replay was not run.** The Animations panel is not reachable from a scripted
  session, as UI-003 and UI-004 both recorded. Every duration this task adds is a token, and the
  reduced-motion journey asserts they collapse to `0s`.
- **The frame rate was measured on the 8-node example only.** The template picker is UI-005's, so a 25-node
  architecture cannot be loaded from this surface yet.
- **Long tasks are zero against the production build and 52–70ms per state change against the dev server**,
  on controls this task did not touch. Both readings are in the packet; the bound is gated, not the mode.

## Unresolved, and who owns it

| Item | Owner |
| --- | --- |
| The template picker (packet scope item 1, criteria 1 and 2) | UI-005 |
| Inline design checks (packet scope item 6, criterion 6) | UI-005 |
| Canvas table stakes: minimap, snap, multi-select, right-click menus (packet scope item 5) | UI-005 |
| The fit policy that puts the example at 0.70 zoom | a follow-up task; recorded in the packet's verification table |
| Review and integration at the candidate SHA | the integrator, after review |
