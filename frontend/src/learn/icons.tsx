/**
 * The course's icon names over the shared icon set, so the course draws no glyph of its own. `Icon` sits
 * in buttons and chips; `IconPath` sits on the top of a stage block. Colour comes from `currentColor`.
 */

import type { NodeKind } from "@azmuth-hld/contracts";
import { Icon as SharedIcon, ICON_PATHS, type IconName as SharedIconName } from "@azmuth-hld/ui";

import { familyOf } from "../graph/families";

export type IconName =
  | "book"
  | "flask"
  | "folder"
  | "clock"
  | "gauge"
  | "wire"
  | "hourglass"
  | "cog"
  | "sum"
  | "check"
  | "x"
  | "replay"
  | "pause"
  | "play"
  | "bulb"
  | "info"
  | "warn"
  | "arrow-left"
  | "arrow-right"
  | "external"
  | "laptop"
  | "globe"
  | "split"
  | "server"
  | "database"
  | "layers"
  | "box"
  | "cpu";

/** The course's names for the shared set's glyphs. */
const SHARED: Readonly<Record<IconName, SharedIconName>> = {
  book: "book",
  flask: "flask",
  folder: "folder",
  clock: "clock",
  gauge: "gauge",
  wire: "wire",
  hourglass: "hourglass",
  cog: "cog",
  sum: "sum",
  check: "check",
  x: "close",
  replay: "replay",
  pause: "pause",
  play: "play",
  bulb: "bulb",
  info: "info",
  warn: "warn",
  "arrow-left": "arrowLeft",
  "arrow-right": "arrowRight",
  external: "outbound",
  laptop: "laptop",
  globe: "globe",
  split: "split",
  server: "server",
  database: "database",
  layers: "layers",
  box: "box",
  cpu: "cpu",
};

/** An icon for HTML, drawn by the shared set. */
export function Icon({ name, size = 14, strokeWidth = 2 }: { readonly name: IconName; readonly size?: number; readonly strokeWidth?: number }) {
  return <SharedIcon name={SHARED[name]} size={size} strokeWidth={strokeWidth} className="learn-icon" />;
}

/** The same glyph as paths inside another SVG, placed with its top-left at (x, y) and scaled to `size`. */
export function IconPath({ name, x, y, size, className }: { readonly name: IconName; readonly x: number; readonly y: number; readonly size: number; readonly className?: string }) {
  const scale = size / 24;
  return (
    <g transform={`translate(${String(x)} ${String(y)}) scale(${String(scale)})`} className={className}>
      {ICON_PATHS[SHARED[name]].map((d) => (
        <path key={d} d={d} vectorEffect="non-scaling-stroke" />
      ))}
    </g>
  );
}

/** The icon on a block's front, by what the part does. */
export function kindIcon(kind: NodeKind): IconName {
  if (kind === "cache") return "cpu";
  switch (familyOf(kind)) {
    case "clients":
      return "laptop";
    case "edge":
      return "globe";
    case "routing":
      return "split";
    case "compute":
      return "server";
    case "data":
      return "database";
    case "messaging":
      return "layers";
    default:
      return "box";
  }
}
