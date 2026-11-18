import { memo, type SVGProps } from "react";

/**
 * The single icon set for the workbench.
 *
 * One SVG per concept, stroked with `currentColor` so hover, selected and disabled states come from CSS
 * colour and opacity rather than from separate assets. Outline is the default variant and fill marks an
 * active state (only the play triangle uses fill).
 *
 * Stroke width matches the adjacent text weight: 1.5 beside regular text, 2 beside semibold text. A
 * `PlayIcon` on its own sits 2px right of geometric centre, because a triangle's visual centre is not
 * its geometric centre.
 */

/** Every icon the surface can draw. */
export const ICON_NAMES = [
  "service",
  "worker",
  "database",
  "cache",
  "queue",
  "load_balancer",
  "external",
  "plus",
  "undo",
  "redo",
  "save",
  "folder",
  "trash",
  "close",
  "chevronDown",
  "chevronRight",
  "skipBack",
  "skipForward",
  "seed",
  "loop",
  "stop",
  "warn",
  "play",
  "pause",
  "sun",
  "moon",
  "tidy",
  "grid",
  "link",
  "alert",
  "check",
  "info",
  "sliders",
  "cursor",
  "hand",
  "keyboard",
  "list",
  // UI-004 component vocabulary. One glyph per kind, so a WAF, a vector store and a training job are
  // not the same card with a different caption. Every one is a 24x24 outline on the same 1.5 stroke.
  "tag",
  "cloud",
  "shield",
  "split",
  "shuffle",
  "gateway",
  "proxy",
  "function",
  "cluster",
  "vm",
  "search",
  "bucket",
  "warehouse",
  "timeseries",
  "vector",
  "stream",
  "broadcast",
  "model",
  "embedding",
  "training",
  "browser",
  "mobile",
  "identity",
  "globe",
  "zone",
  "network",
  // UI-006. `outbound` and `plug` exist because UI-004 gave `external` and `external_system` the same
  // globe, so two of the thirty-four kinds were the same glyph with different captions. The rest are
  // the export, share and presentation controls.
  "outbound",
  "plug",
  "download",
  "image",
  "bezier",
  "code",
  "share",
  "copy",
  "present",
  // The course: its top bar, timing chips, callouts and the fronts of the stage's blocks.
  "book",
  "flask",
  "clock",
  "gauge",
  "wire",
  "hourglass",
  "cog",
  "sum",
  "replay",
  "bulb",
  "arrowLeft",
  "arrowRight",
  "laptop",
  "server",
  "layers",
  "box",
  "cpu",
] as const;

/** An icon name. */
export type IconName = (typeof ICON_NAMES)[number];

/**
 * Path data per icon, in a 24x24 viewBox.
 *
 * Exported because the export of a document draws the same glyphs the surface does: an SVG or PNG that
 * leaves the application with different pictures in it would be a second icon library in a file.
 */
export const ICON_PATHS: Record<IconName, readonly string[]> = {
  service: [
    "M4 4h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z",
    "M4 13h16a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1z",
    "M7 7.5h.01",
    "M7 16.5h.01",
  ],
  worker: [
    "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z",
    "M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2V21a2 2 0 1 1-4 0v-.1A1.7 1.7 0 0 0 7 19.4a1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 14.1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 7a1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 9 3V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0 1.2 2.9H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  ],
  database: [
    "M12 7c4.4 0 8-1.1 8-2.5S16.4 2 12 2 4 3.1 4 4.5 7.6 7 12 7z",
    "M4 4.5v15C4 20.9 7.6 22 12 22s8-1.1 8-2.5v-15",
    "M4 12c0 1.4 3.6 2.5 8 2.5s8-1.1 8-2.5",
  ],
  cache: ["M12 2 2 7l10 5 10-5-10-5z", "M2 17l10 5 10-5", "M2 12l10 5 10-5"],
  queue: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
  load_balancer: [
    "M16 3h5v5",
    "M4 20 21 3",
    "M21 16v5h-5",
    "M15 15l6 6",
    "M4 4l5 5",
  ],
  external: [
    "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z",
    "M2 12h20",
    "M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z",
  ],
  plus: ["M12 5v14", "M5 12h14"],
  undo: ["M9 14 4 9l5-5", "M4 9h11a5 5 0 0 1 0 10h-4"],
  redo: ["M15 14l5-5-5-5", "M20 9H9a5 5 0 0 0 0 10h4"],
  save: ["M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z", "M17 21v-8H7v8", "M7 3v5h8"],
  folder: ["M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"],
  trash: ["M3 6h18", "M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2", "M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"],
  close: ["M18 6 6 18", "M6 6l12 12"],
  chevronDown: ["M6 9l6 6 6-6"],
  chevronRight: ["M9 18l6-6-6-6"],
  skipBack: ["M19 5l-11 7 11 7z", "M6 5v14"],
  skipForward: ["M5 5l11 7-11 7z", "M18 5v14"],
  loop: ["M17 2l4 4-4 4", "M3 11V9a4 4 0 0 1 4-4h14", "M7 22l-4-4 4-4", "M21 13v2a4 4 0 0 1-4 4H3"],
  seed: ["M12 3v4", "M12 17v4", "M3 12h4", "M17 12h4", "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z"],
  stop: ["M5 5h14v14H5z"],
  warn: ["M12 3 2 20h20z", "M12 9v5", "M12 17h.01"],
  play: ["M8 5l11 7-11 7z"],
  pause: ["M9 4v16", "M15 4v16"],
  sun: [
    "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z",
    "M12 2v2",
    "M12 20v2",
    "M4.9 4.9l1.4 1.4",
    "M17.7 17.7l1.4 1.4",
    "M2 12h2",
    "M20 12h2",
    "M4.9 19.1l1.4-1.4",
    "M17.7 6.3l1.4-1.4",
  ],
  moon: ["M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"],
  tidy: [
    "M15 4V2",
    "M15 16v-2",
    "M8 9h2",
    "M20 9h2",
    "M17.8 11.8 19 13",
    "M15 9h.01",
    "M17.8 6.2 19 5",
    "M3 21l9-9",
    "M12.2 6.2 11 5",
  ],
  grid: ["M3 3h7v7H3z", "M14 3h7v7h-7z", "M14 14h7v7h-7z", "M3 14h7v7H3z"],
  link: [
    "M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7",
    "M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7",
  ],
  alert: ["M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z", "M12 9v4", "M12 17h.01"],
  check: ["M20 6 9 17l-5-5"],
  info: ["M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20z", "M12 16v-4", "M12 8h.01"],
  sliders: ["M4 21v-7", "M4 10V3", "M12 21v-9", "M12 8V3", "M20 21v-5", "M20 12V3", "M1 14h6", "M9 8h6", "M17 16h6"],
  hand: ["M8 12V6a2 2 0 0 1 4 0v6", "M12 12V4a2 2 0 0 1 4 0v8", "M16 12V7a2 2 0 0 1 4 0v9c0 4-2 6-6 6h-1c-2 0-3-1-4-2l-5-6a2 2 0 0 1 3-3l1 1", "M8 12v-1"],
  cursor: ["M3 3l7.1 18 2.4-7.5L20 11.1z"],
  keyboard: ["M3 6h18a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z", "M7 10h.01", "M11 10h.01", "M15 10h.01", "M8 14h8"],
  // `list` is a plain list of rows. It deliberately no longer shares `queue`'s path: the toolbar draws
  // it for "load the stored document" and `queue` is a component kind, so one picture for both made a
  // queue and a document the same glyph.
  list: ["M4 6h16", "M4 12h16", "M4 18h10"],
  // --- UI-004 kind glyphs ------------------------------------------------------------------------
  // `tag`: a name attached to a record, which is what DNS resolves.
  tag: ["M20.6 13.4 12 22l-9-9V3h10l7.6 7.6a2 2 0 0 1 0 2.8z", "M7.5 7.5h.01"],
  // `cloud`: a delivery edge with points of presence.
  cloud: ["M17.5 19a4.5 4.5 0 0 0 .5-9 6 6 0 0 0-11.6 1.6A3.7 3.7 0 0 0 7 19z"],
  // `shield`: a control that blocks or detects.
  shield: ["M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z", "M9 12l2 2 4-4"],
  // `split`: one stream into two, the layer-4 view.
  split: ["M4 12h6", "M10 12l6-6h4", "M10 12l6 6h4", "M14 4h6v4", "M14 20h6v-4"],
  // `shuffle`: two streams crossing, the layer-7 view.
  shuffle: ["M3 7h4l10 10h4", "M3 17h4l10-10h4", "M18 4l3 3-3 3", "M18 14l3 3-3 3"],
  // `gateway`: the one door into a system.
  gateway: ["M3 21V9l9-6 9 6v12", "M3 21h18", "M9 21v-7h6v7"],
  // `proxy`: forwarding in both directions.
  proxy: ["M4 8h13l-3-3", "M20 16H7l3 3", "M17 5l3 3", "M7 19l-3-3"],
  // `function`: invoked on demand.
  function: ["M15 4h-2a4 4 0 0 0-4 4v12", "M5 13h9", "M17 10l4 4-4 4"],
  // `cluster`: an orchestrator holding pods.
  cluster: ["M12 2l4 2.3v4.5L12 11 8 8.8V4.3z", "M6 12l4 2.3v4.5L6 21l-4-2.2v-4.5z", "M18 12l4 2.3v4.5L18 21l-4-2.2v-4.5z"],
  // `vm`: a machine inside a machine.
  vm: ["M3 4h18v12H3z", "M8 20h8", "M12 16v4", "M8 8h4v4H8z"],
  // `search`: an inverted index queried by term.
  search: ["M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16z", "M21 21l-4.3-4.3", "M8 11h6"],
  // `bucket`: flat object storage.
  bucket: ["M4 6c0-1.7 3.6-3 8-3s8 1.3 8 3v12c0 1.7-3.6 3-8 3s-8-1.3-8-3z", "M4 6c0 1.7 3.6 3 8 3s8-1.3 8-3", "M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"],
  // `warehouse`: a columnar analytical store.
  warehouse: ["M3 21V9l9-6 9 6v12z", "M3 21h18", "M8 21v-7h8v7", "M8 17h8"],
  // `timeseries`: a measured series over time.
  timeseries: ["M3 3v18h18", "M6 15l4-5 3 3 5-7"],
  // `vector`: points in a metric space.
  vector: ["M4 20 20 4", "M6 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z", "M18 21a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z", "M14 8a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z"],
  // `stream`: an append-only log.
  stream: ["M3 8c3 0 3 3 6 3s3-3 6-3 3 3 6 3", "M3 16c3 0 3 3 6 3s3-3 6-3 3 3 6 3"],
  // `broadcast`: one message to many subscribers.
  broadcast: ["M12 13a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "M7.8 7.8a6 6 0 0 0 0 8.4", "M16.2 16.2a6 6 0 0 0 0-8.4", "M4.9 4.9a10 10 0 0 0 0 14.2", "M19.1 19.1a10 10 0 0 0 0-14.2"],
  // `model`: a layered network answering inference.
  model: ["M9 4a3 3 0 1 0 0 6 3 3 0 0 0 0-6z", "M4 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z", "M20 20a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z", "M7.4 9.6 5.6 15.4", "M10.6 9.6l7.8 5.8", "M4 15V9h5"],
  // `embedding`: a dense vector of learned features.
  embedding: ["M6 6h.01", "M12 6h.01", "M18 6h.01", "M6 12h.01", "M12 12h.01", "M18 12h.01", "M6 18h.01", "M12 18h.01", "M18 18h.01"],
  // `training`: a job that iterates to fit parameters.
  training: ["M12 3v3", "M12 18v3", "M3 12h3", "M18 12h3", "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z", "M18.4 5.6l-2.1 2.1", "M7.7 16.3l-2.1 2.1", "M5.6 5.6l2.1 2.1", "M16.3 16.3l2.1 2.1"],
  // `browser`: a client that renders pages.
  browser: ["M3 4h18v16H3z", "M3 9h18", "M6 6.5h.01", "M9 6.5h.01"],
  // `mobile`: a client in a pocket.
  mobile: ["M7 2h10a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z", "M11 18h2"],
  // `identity`: the token an identity provider issues.
  identity: ["M12 3l7 3v5c0 4.4-3 8.2-7 10-4-1.8-7-5.6-7-10V6z", "M12 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "M9 16a3 3 0 0 1 6 0"],
  // `globe`: a geographic region.
  globe: ["M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z", "M2 12h20", "M12 2a15 15 0 0 1 0 20 15 15 0 0 1 0-20z"],
  // `zone`: an availability zone inside a region.
  zone: ["M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z", "M8 8h8v8H8z"],
  // `network`: a virtual network boundary.
  network: ["M12 5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "M5 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "M19 21a2 2 0 1 0 0-4 2 2 0 0 0 0 4z", "M12 5v6", "M5 17v-3h14v3"],
  // --- UI-006 glyphs ------------------------------------------------------------------------------
  // `outbound`: a request that leaves the modelled boundary. Distinct from `external_system`.
  outbound: ["M14 4h5a1 1 0 0 1 1 1v5", "M20.5 3.5 12 12", "M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"],
  // `plug`: an integration point on a system someone else runs, which is what `external_system` is.
  plug: ["M9 3v5", "M15 3v5", "M7 8h10v3a5 5 0 0 1-10 0z", "M12 16v5"],
  // `download`: the export actions.
  download: ["M12 3v12", "M7 11l5 5 5-5", "M4 20h16"],
  // `image`: a raster export.
  image: [
    "M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z",
    "M8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z",
    "M3 17l5-5 4 4 3-3 6 6",
  ],
  // `bezier`: a vector export, which is a curve rather than a raster.
  bezier: ["M5 19C5 9 9 5 19 5", "M3 19h4", "M17 5h4"],
  // `code`: interchange source, which is what Mermaid is.
  code: ["M9 18l-6-6 6-6", "M15 6l6 6-6 6"],
  // `share`: a link to this document carried by its address.
  share: [
    "M18 8a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    "M6 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    "M18 21a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
    "M8.2 11.2l7.6-4.4",
    "M8.2 12.8l7.6 4.4",
  ],
  // `copy`: the address is copied to the clipboard.
  copy: [
    "M9 9h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1V10a1 1 0 0 1 1-1z",
    "M15 6V5a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1",
  ],
  // `present`: one component at a time, which is a frame carrying a play triangle. The triangle is the
  // one path in this set drawn filled; the frame stays an outline.
  present: ["M3 4h18a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1z", "M10 8.5l6 4-6 4z"],
  book: ["M4 5.5C4 4.7 4.7 4 5.5 4H11v15H5.5c-.8 0-1.5.6-1.5 1.4V5.5Z", "M20 5.5c0-.8-.7-1.5-1.5-1.5H13v15h5.5c.8 0 1.5.6 1.5 1.4V5.5Z"],
  flask: ["M9 3h6", "M10 3v6l-5.2 9.1A2 2 0 0 0 6.5 21h11a2 2 0 0 0 1.7-2.9L14 9V3", "M7.5 15h9"],
  clock: ["M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Z", "M12 7v5l3 2"],
  gauge: ["M4.5 17a8 8 0 1 1 15 0", "M12 13l4-4", "M12 14a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"],
  wire: ["M3 12h4l2-5 3 10 3-8 2 3h4"],
  hourglass: ["M6 3h12", "M6 21h12", "M7 3c0 5 10 5 10 9s-10 4-10 9", "M17 3c0 5-10 5-10 9s10 4 10 9"],
  cog: ["M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z", "M12 2.5v3", "M12 18.5v3", "M2.5 12h3", "M18.5 12h3", "M5.3 5.3l2.1 2.1", "M16.6 16.6l2.1 2.1", "M5.3 18.7l2.1-2.1", "M16.6 7.4l2.1-2.1"],
  sum: ["M17 5H7l5 7-5 7h10"],
  replay: ["M4 12a8 8 0 1 0 2.3-5.6", "M4 4v4.5h4.5"],
  bulb: ["M9 18h6", "M10 21h4", "M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3Z"],
  arrowLeft: ["M19 12H5", "M11 6l-6 6 6 6"],
  arrowRight: ["M5 12h14", "M13 6l6 6-6 6"],
  laptop: ["M5 6.5C5 5.7 5.7 5 6.5 5h11c.8 0 1.5.7 1.5 1.5V15H5V6.5Z", "M2.5 18.5h19l-1.5-3.5H4l-1.5 3.5Z"],
  server: ["M4 5.5C4 4.7 4.7 4 5.5 4h13c.8 0 1.5.7 1.5 1.5v4c0 .8-.7 1.5-1.5 1.5h-13C4.7 11 4 10.3 4 9.5v-4Z", "M4 14.5c0-.8.7-1.5 1.5-1.5h13c.8 0 1.5.7 1.5 1.5v4c0 .8-.7 1.5-1.5 1.5h-13c-.8 0-1.5-.7-1.5-1.5v-4Z", "M7.5 7.5h.01", "M7.5 16.5h.01"],
  layers: ["M12 3 2.5 8 12 13l9.5-5L12 3Z", "M2.5 12.5 12 17.5l9.5-5", "M2.5 16.5 12 21.5l9.5-5"],
  box: ["M12 2.8 20.5 7.5v9L12 21.2 3.5 16.5v-9L12 2.8Z", "M3.5 7.5 12 12l8.5-4.5", "M12 12v9.2"],
  cpu: ["M7 7h10v10H7V7Z", "M10 10h4v4h-4v-4Z", "M9.5 3v4", "M14.5 3v4", "M9.5 17v4", "M14.5 17v4", "M3 9.5h4", "M3 14.5h4", "M17 9.5h4", "M17 14.5h4"],
};

/**
 * Paths drawn filled rather than stroked, by index.
 *
 * Outline is the default and fill marks a control's active affordance. `play`, `skipBack`,
 * `skipForward` and `stop` fill every path because a stroked triangle or square reads as a shape
 * rather than as a control; `present` fills only its triangle, because filling its frame as well would
 * produce a solid block.
 */
const FILLED_PATHS: Partial<Record<IconName, readonly number[]>> = {
  play: [0],
  skipBack: [0],
  skipForward: [0],
  stop: [0],
  present: [1],
};

/** Props for an icon. */
export interface IconProps extends Omit<SVGProps<SVGSVGElement>, "name"> {
  readonly name: IconName;
  /** Rendered size in pixels. Defaults to 16, matching 13px body text. */
  readonly size?: number;
  /** Stroke width. 1.5 beside regular text, 2 beside semibold text. */
  readonly strokeWidth?: number;
  /** Set when the icon is the only label; otherwise the icon is decorative and hidden from AT. */
  readonly label?: string;
}

/** Draws one icon from the workbench set. */
export const Icon = memo(function Icon({ name, size = 16, strokeWidth = 1.5, label, ...rest }: IconProps) {
  const paths = ICON_PATHS[name];
  // A play triangle is filled and nudged 2px right: its visual centre is not its geometric centre.
  // A play triangle and a skip triangle are filled, because an outline triangle reads as a shape rather
  // than as a control; `stop` is filled for the same reason.
  const filled = FILLED_PATHS[name] ?? [];
  const nudge = name === "play";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label === undefined ? undefined : "img"}
      aria-label={label}
      aria-hidden={label === undefined ? true : undefined}
      focusable="false"
      style={nudge ? { transform: "translateX(2px)" } : undefined}
      {...rest}
    >
      {paths.map((d, index) => (
        <path key={d} d={d} fill={filled.includes(index) ? "currentColor" : "none"} />
      ))}
    </svg>
  );
});
