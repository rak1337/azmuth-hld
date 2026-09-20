import type { SVGProps } from "react";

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
  "keyboard",
  "list",
] as const;

/** An icon name. */
export type IconName = (typeof ICON_NAMES)[number];

/** Path data per icon, in a 24x24 viewBox. */
const PATHS: Record<IconName, readonly string[]> = {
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
  cursor: ["M3 3l7.1 18 2.4-7.5L20 11.1z"],
  keyboard: ["M3 6h18a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z", "M7 10h.01", "M11 10h.01", "M15 10h.01", "M8 14h8"],
  list: ["M8 6h13", "M8 12h13", "M8 18h13", "M3 6h.01", "M3 12h.01", "M3 18h.01"],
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
export function Icon({ name, size = 16, strokeWidth = 1.5, label, ...rest }: IconProps) {
  const paths = PATHS[name];
  // A play triangle is filled and nudged 2px right: its visual centre is not its geometric centre.
  // A play triangle and a skip triangle are filled, because an outline triangle reads as a shape rather
  // than as a control; `stop` is filled for the same reason.
  const filled = name === "play" || name === "skipBack" || name === "skipForward" || name === "stop";
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill={filled ? "currentColor" : "none"}
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      role={label === undefined ? undefined : "img"}
      aria-label={label}
      aria-hidden={label === undefined ? true : undefined}
      focusable="false"
      style={filled ? { transform: "translateX(2px)" } : undefined}
      {...rest}
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}
