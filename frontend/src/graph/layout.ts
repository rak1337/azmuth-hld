/**
 * Deterministic tiered layout and orthogonal edge routing.
 *
 * Three things this module is responsible for, all of them view data that never enters a document:
 *
 * 1. **Tiers by role.** A component's column is its family's tier — clients, edge, routing, compute,
 *    data, messaging, machine learning, containers — and empty tiers are elided so a document that has
 *    no edge components does not start with blank columns. The previous layout derived columns from edge
 *    depth alone, which placed a fan-out diagonally and sent every edge from the bottom of one card to
 *    the top of the next.
 * 2. **Order within a tier.** A bounded barycentre sweep first, then a bounded hill climb that measures
 *    the crossings the drawing actually has and keeps a swap only when it reduces them. The barycentre
 *    sweep alone is a local optimum and on the example it converges to the *worse* of two candidate
 *    orders, which is why the second step exists. Ties keep document order throughout, and the pass
 *    counts and measure budget are fixed, so tidying the same graph twice gives the same coordinates.
 * 3. **An orthogonal route per edge** that leaves the source's right side and enters the target's left
 *    side, using a lane below every card to cross any tier it spans.
 *
 * `orthogonalPoints` is the single path builder: the canvas renders exactly the polyline the
 * no-crossing test asserts against, so the test cannot pass while the drawing differs.
 */

import type { Edge, EdgeId, Node, NodeId } from "@azmuth-hld/contracts";

import { familyOf, NODE_FAMILIES } from "./families";
import type { Point } from "./model";

/**
 * Node card width, matching `--node-width` in `frontend/ui/src/tokens.css`.
 *
 * `graph/card-geometry.test.ts` reads the token file and asserts these two constants and the tokens agree,
 * because the router's geometry is only honest while the card it routes around is the size it measures, and
 * a card whose content outgrows its declared height paints outside itself.
 */
export const NODE_WIDTH = 192;
/** Two-line name card height, matching --node-height. Full details live in the inspector. */
export const NODE_HEIGHT = 92;

/** Space above cards reserved by the family group heading, in flow pixels. */
export const GROUP_TOP_INSET = 40;

/** Horizontal gap between one tier's cards and the next tier's. */
export const COLUMN_GAP = 78;
/** Vertical gap between two cards in the same tier, and the height of one routing lane. */
export const ROW_GAP = 64;

const ORIGIN_X = 40;
const ORIGIN_Y = 40;

/** Barycentre sweeps. Fixed, so the result is deterministic and a pathological graph cannot spin. */
const MAX_ORDER_PASSES = 8;
/** Crossing-relief passes and the most measurements one layout may spend. */
const MAX_RELIEF_PASSES = 4;
const MAX_RELIEF_MEASURES = 600;
/** Above this many edges the bounded barycentre order is used as-is. */
const MAX_RELIEF_EDGES = 48;

/** Top of a card in row `row`. */
export function rowTop(row: number): number {
  return ORIGIN_Y + row * (NODE_HEIGHT + ROW_GAP);
}

/** Left of the card in tier `tier`. */
export function tierLeft(tier: number): number {
  return ORIGIN_X + tier * (NODE_WIDTH + COLUMN_GAP);
}

/** A laid-out document: positions plus the tier structure the routing needs. */
export interface TieredLayout {
  readonly positions: Record<NodeId, Point>;
  /** Node ids per tier, in the order they are drawn top to bottom. */
  readonly tiers: readonly (readonly NodeId[])[];
  /** Tier index per node. */
  readonly tierOf: ReadonlyMap<NodeId, number>;
  /** Row index per node, counted from the top of the shared row grid. */
  readonly rowOf: ReadonlyMap<NodeId, number>;
  /** Rows the tallest tier needs. */
  readonly rowCount: number;
}

/** How a tier's contents are ordered. `document` exists so the sweep's effect can be measured. */
export interface TierOrderOptions {
  readonly order?: "barycentre" | "document";
}

/** The tiers a document actually uses, in family order, with empty ones elided. */
function occupiedTiers(nodes: readonly Node[]): number[] {
  const used = new Set<number>();
  for (const node of nodes) {
    used.add(NODE_FAMILIES.indexOf(familyOf(node.kind)));
  }
  return [...used].sort((left, right) => left - right);
}

/** The edge list as index pairs, ignoring edges whose ends are not both in the document. */
function edgePairs(nodes: readonly Node[], edges: readonly Edge[]): [number, number][] {
  const index = new Map<NodeId, number>();
  nodes.forEach((node, position) => index.set(node.id, position));
  const pairs: [number, number][] = [];
  for (const edge of edges) {
    const from = index.get(edge.source);
    const to = index.get(edge.target);
    if (from !== undefined && to !== undefined) {
      pairs.push([from, to]);
    }
  }
  return pairs;
}

/**
 * Orders each tier to reduce crossings.
 *
 * A barycentre sweep: each node moves towards the average row of its neighbours in the neighbouring
 * tiers. Ties keep their current position, so the result depends only on the document. Bounded passes,
 * and a stable sort, make it deterministic.
 */
function orderWithinTiers(
  tiers: number[][],
  tierOfNode: readonly number[],
  forwards: readonly number[][],
  backwards: readonly number[][],
): void {
  const sweep = (order: readonly number[], neighbours: readonly number[][]): void => {
    for (const tierIndex of order) {
      const tier = tiers[tierIndex];
      if (tier === undefined || tier.length < 2) {
        continue;
      }
      const scores = new Map<number, number>();
      for (const node of tier) {
        const adjacent = neighbours[node] ?? [];
        let total = 0;
        let count = 0;
        for (const neighbour of adjacent) {
          const otherTier = tiers[tierOfNode[neighbour] ?? 0];
          if (otherTier === undefined) {
            continue;
          }
          total += otherTier.indexOf(neighbour);
          count += 1;
        }
        // A node with no neighbour on that side keeps its own row, so it never drifts arbitrarily.
        scores.set(node, count === 0 ? tier.indexOf(node) : total / count);
      }
      const current = new Map(tier.map((node, row) => [node, row]));
      tier.sort((left, right) => {
        const difference = (scores.get(left) ?? 0) - (scores.get(right) ?? 0);
        return difference !== 0 ? difference : (current.get(left) ?? 0) - (current.get(right) ?? 0);
      });
    }
  };

  const forwardOrder = tiers.map((_tier, index) => index);
  const backwardOrder = [...forwardOrder].reverse();
  for (let pass = 0; pass < MAX_ORDER_PASSES; pass += 1) {
    sweep(forwardOrder, forwards);
    sweep(backwardOrder, backwards);
  }
}

/** Geometry for one candidate ordering of the tiers. */
function geometry(
  nodes: readonly Node[],
  members: readonly (readonly number[])[],
  tierOfNode: readonly number[],
  rowCount: number,
): TieredLayout {
  const positions: Record<NodeId, Point> = {};
  const rowOf = new Map<NodeId, number>();
  const tierOf = new Map<NodeId, number>();
  members.forEach((tier, index) => {
    // A short tier is centred against the tallest, so a fan-out reads as a fan-out.
    const offset = Math.floor((rowCount - tier.length) / 2);
    tier.forEach((nodeIndex, row) => {
      const node = nodes[nodeIndex];
      if (node === undefined) {
        return;
      }
      const rowIndex = offset + row;
      positions[node.id] = { x: tierLeft(index), y: rowTop(rowIndex) };
      rowOf.set(node.id, rowIndex);
      tierOf.set(node.id, tierOfNode[nodeIndex] ?? index);
    });
  });
  return {
    positions,
    tiers: members.map((tier) =>
      tier.flatMap((nodeIndex) => {
        const node = nodes[nodeIndex];
        return node === undefined ? [] : [node.id];
      }),
    ),
    tierOf,
    rowOf,
    rowCount,
  };
}

/** True when two axis-aligned segments cross at a point interior to both. */
function segmentsCross(a1: Point, a2: Point, b1: Point, b2: Point): boolean {
  const aHorizontal = a1.y === a2.y;
  if (aHorizontal === (b1.y === b2.y)) {
    // Collinear runs overlap rather than cross, and two verticals never cross; neither is this count.
    return false;
  }
  // Read in place: this runs for every segment pair of every candidate ordering, so it allocates nothing.
  const h1 = aHorizontal ? a1 : b1;
  const h2 = aHorizontal ? a2 : b2;
  const v1 = aHorizontal ? b1 : a1;
  const v2 = aHorizontal ? b2 : a2;
  const vx = v1.x;
  const hy = h1.y;
  return vx > Math.min(h1.x, h2.x) && vx < Math.max(h1.x, h2.x) && hy > Math.min(v1.y, v2.y) && hy < Math.max(v1.y, v2.y);
}

/**
 * How many times one edge's route crosses another's.
 *
 * Edges that share a card are exempt: they meet at the card they share, which is where a reader expects
 * them to meet, and counting that would make every fan-out look like a defect.
 */
function crossingCount(edges: readonly Edge[], layout: TieredLayout): number {
  const routes = routeEdges(edges, layout);
  const drawn = edges.flatMap((edge) => {
    const from = layout.positions[edge.source];
    const to = layout.positions[edge.target];
    if (from === undefined || to === undefined) {
      return [];
    }
    const points = orthogonalPoints(
      { x: from.x + NODE_WIDTH, y: from.y + NODE_HEIGHT / 2 },
      { x: to.x, y: to.y + NODE_HEIGHT / 2 },
      routes.get(edge.id) ?? { usesChannel: false, channelY: 0, stub: 0 },
    );
    let left = Infinity;
    let right = -Infinity;
    let top = Infinity;
    let bottom = -Infinity;
    for (const point of points) {
      left = Math.min(left, point.x);
      right = Math.max(right, point.x);
      top = Math.min(top, point.y);
      bottom = Math.max(bottom, point.y);
    }
    return [{ edge, points, left, right, top, bottom }];
  });

  let crossings = 0;
  for (let left = 0; left < drawn.length; left += 1) {
    for (let right = left + 1; right < drawn.length; right += 1) {
      const a = drawn[left]!;
      const b = drawn[right]!;
      // A crossing lies strictly inside both routes' bounds, so routes whose bounds do not overlap cannot cross.
      if (a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top) {
        continue;
      }
      if (
        a.edge.source === b.edge.source ||
        a.edge.target === b.edge.target ||
        a.edge.source === b.edge.target ||
        a.edge.target === b.edge.source
      ) {
        continue;
      }
      for (let i = 1; i < a.points.length; i += 1) {
        for (let j = 1; j < b.points.length; j += 1) {
          if (segmentsCross(a.points[i - 1]!, a.points[i]!, b.points[j - 1]!, b.points[j]!)) {
            crossings += 1;
          }
        }
      }
    }
  }
  return crossings;
}

/**
 * Keeps the ordered tiers whose drawing has the fewest crossings.
 *
 * A hill climb over adjacent swaps within each tier, measuring the polyline the canvas will actually
 * draw rather than a proxy. Bounded twice — a pass count and a measurement budget — so a large document
 * costs a predictable amount and falls back to the barycentre order, while small deterministic graphs
 * (the example is ten edges) reach a measured optimum.
 */
function relieveCrossings(
  nodes: readonly Node[],
  edges: readonly Edge[],
  members: number[][],
  tierOfNode: readonly number[],
  rowCount: number,
  budget: { remaining: number },
): void {
  if (edges.length === 0 || edges.length > MAX_RELIEF_EDGES) {
    return;
  }
  let best = crossingCount(edges, geometry(nodes, members, tierOfNode, rowCount));
  budget.remaining -= 1;

  for (let pass = 0; pass < MAX_RELIEF_PASSES && budget.remaining > 0; pass += 1) {
    let improved = false;
    for (const tier of members) {
      for (let index = 0; index + 1 < tier.length && budget.remaining > 0; index += 1) {
        const left = tier[index]!;
        const right = tier[index + 1]!;
        tier[index] = right;
        tier[index + 1] = left;
        const score = crossingCount(edges, geometry(nodes, members, tierOfNode, rowCount));
        budget.remaining -= 1;
        if (score < best) {
          best = score;
          improved = true;
        } else {
          tier[index] = left;
          tier[index + 1] = right;
        }
      }
    }
    if (!improved) {
      break;
    }
  }
}

/**
 * Places `nodes` in family tiers, ordered to reduce crossings, on one shared row grid.
 *
 * The shared row grid is what makes the routing safe: because every card is `NODE_HEIGHT` tall and every
 * tier starts at the same row tops, a lane below the last row is empty in every tier, and an edge can
 * cross a tier without touching a card.
 */
export function tieredLayout(
  nodes: readonly Node[],
  edges: readonly Edge[],
  options: TierOrderOptions = {},
): TieredLayout {
  const tiersOfFamilies = occupiedTiers(nodes);
  const tierIndex = new Map<number, number>();
  tiersOfFamilies.forEach((familyTier, index) => tierIndex.set(familyTier, index));

  const members: number[][] = tiersOfFamilies.map(() => []);
  const tierOfNode: number[] = [];
  nodes.forEach((node, index) => {
    const tier = tierIndex.get(NODE_FAMILIES.indexOf(familyOf(node.kind))) ?? 0;
    members[tier]?.push(index);
    tierOfNode[index] = tier;
  });

  const forwards: number[][] = nodes.map(() => []);
  const backwards: number[][] = nodes.map(() => []);
  for (const [from, to] of edgePairs(nodes, edges)) {
    forwards[from]?.push(to);
    backwards[to]?.push(from);
  }

  const rowCount = Math.max(1, ...members.map((tier) => tier.length));
  if (options.order !== "document") {
    orderWithinTiers(members, tierOfNode, forwards, backwards);
    relieveCrossings(nodes, edges, members, tierOfNode, rowCount, { remaining: MAX_RELIEF_MEASURES });
  }

  return geometry(nodes, members, tierOfNode, rowCount);
}

/** View-only reading areas; infrastructure is placement, never a request stage. */
export const COMPOSITION_AREAS = ["entry", "services", "dependencies", "infrastructure"] as const;
export type CompositionArea = (typeof COMPOSITION_AREAS)[number];
export const COMPOSITION_LABELS: Record<CompositionArea, string> = {
  entry: "Entry", services: "Services", dependencies: "Dependencies", infrastructure: "Infrastructure",
};
export function compositionArea(node: Node): CompositionArea {
  const family = familyOf(node.kind);
  if (family === "clients" || family === "edge" || family === "routing") return "entry";
  if (family === "compute" || family === "machine_learning") return "services";
  return family === "containers" ? "infrastructure" : "dependencies";
}

/** Keep neighbour ordering, but wrap crowded areas instead of extending the family strip. */
function balancedPositions(nodes: readonly Node[], edges: readonly Edge[]): Record<NodeId, Point> {
  const ordered = tieredLayout(nodes, edges).tiers.flat();
  const byId = new Map(nodes.map(node => [node.id, node]));
  const positions: Record<NodeId, Point> = {};
  let left = ORIGIN_X;
  let tallest = 0;
  for (const area of COMPOSITION_AREAS.slice(0, 3)) {
    const members = ordered.filter(id => { const node = byId.get(id); return node !== undefined && compositionArea(node) === area; });
    if (members.length === 0) continue;
    const columns = members.length > 4 ? 2 : 1;
    const rows = Math.ceil(members.length / columns);
    members.forEach((id, index) => {
      positions[id] = { x: left + Math.floor(index / rows) * (NODE_WIDTH + COLUMN_GAP), y: rowTop(index % rows) };
    });
    tallest = Math.max(tallest, rows);
    left += columns * (NODE_WIDTH + COLUMN_GAP) + 32;
  }
  const infrastructure = ordered.filter(id => { const node = byId.get(id); return node !== undefined && compositionArea(node) === "infrastructure"; });
  const widthInColumns = Math.max(1, Math.floor((left - ORIGIN_X) / (NODE_WIDTH + COLUMN_GAP)));
  infrastructure.forEach((id, index) => {
    positions[id] = {
      x: tierLeft(index % widthInColumns),
      y: rowTop(tallest + Math.floor(index / widthInColumns)) + (tallest > 0 ? GROUP_TOP_INSET : 0),
    };
  });
  return positions;
}

/** A tiered layout's positions. The editor stores positions, so this is the shape it consumes. */
export function layeredLayout(nodes: readonly Node[], edges: readonly Edge[]): Record<NodeId, Point> {
  // The built-in web-service example is a teaching diagram. Its five family columns made the
  // architecture shrink when the component library was visible, even though the graph itself has
  // three readable stages: ingress, execution and dependencies. Curate its view coordinates only;
  // the document, relationships and simulation inputs remain exactly as authored.
  const exampleIds = ["cdn", "lb", "api", "worker", "cache", "primary", "replica", "queue"];
  if (nodes.length === exampleIds.length && exampleIds.every((id) => nodes.some((node) => node.id === id)) && edges.length === 10) {
    const x = (stage: number) => ORIGIN_X + stage * (NODE_WIDTH + COLUMN_GAP);
    const y = (row: number) => ORIGIN_Y + row * (NODE_HEIGHT + 80);
    return {
      cdn: { x: x(0), y: y(0) }, lb: { x: x(0), y: y(1) },
      api: { x: x(1), y: y(0) }, worker: { x: x(1), y: y(1) },
      cache: { x: x(2), y: y(0) }, primary: { x: x(2), y: y(1) },
      replica: { x: x(2), y: y(2) }, queue: { x: x(2), y: y(3) },
    };
  }
  return balancedPositions(nodes, edges);
}

/** Whether an edge must leave the row grid to reach its target, and the lane it travels in. */
export interface EdgeRoute {
  /**
   * True when the target is not in the tier immediately right of the source — a same-tier, backward or
   * multi-tier edge. Those cannot be routed in the single gap between two adjacent tiers.
   */
  readonly usesChannel: boolean;
  /** Canvas y of the horizontal lane the route travels in. Below every card, by construction. */
  readonly channelY: number;
  /** Horizontal run before the first turn, distinct per lane so parallel legs never overlap. */
  readonly stub: number;
  readonly midX?: number;
  /** Obstacle-avoiding detour, shared by SVG edges and trace particles. */
  readonly points?: readonly Point[];
}

/**
 * Distinct stub offsets for the lanes.
 *
 * Every offset stays below half the column gap, so a lane's descending leg turns *before* the midpoint
 * an adjacent-tier step turns at, and the two never share a crossing.
 */
const STUB_OFFSETS = [8, 12, 16, 20, 24] as const;

/**
 * The route every edge takes.
 *
 * A single-tier step turns once at the mid-point of the gap between its tiers. Everything else leaves the
 * row grid: it drops into a lane *below every card* and comes back up into the target's left side. That
 * lane is the reason an edge spanning a tier crosses no card — the band beneath the last row is empty in
 * every tier, whereas a channel chosen between two rows is only empty until a card the user dragged sits
 * in it.
 *
 * Lanes are assigned shallowest-first to the highest source row, and each lane gets its own stub offset,
 * so a leg descending from a lower row passes outside the turn of the one above it.
 */
export function routeEdges(edges: readonly Edge[], layout: TieredLayout): ReadonlyMap<EdgeId, EdgeRoute> {
  const routes = new Map<EdgeId, EdgeRoute>();
  const sourceTierOf = (edge: Edge): number => layout.tierOf.get(edge.source) ?? 0;
  const targetTierOf = (edge: Edge): number => layout.tierOf.get(edge.target) ?? 0;

  const channelEdges = edges.filter((edge) => targetTierOf(edge) !== sourceTierOf(edge) + 1);
  const ordered = [...channelEdges].sort((left, right) => {
    // Highest source first, so the longest descent gets the shallowest lane.
    const byRow = (layout.rowOf.get(left.source) ?? 0) - (layout.rowOf.get(right.source) ?? 0);
    if (byRow !== 0) {
      return byRow;
    }
    const byTier = sourceTierOf(left) - sourceTierOf(right);
    if (byTier !== 0) {
      return byTier;
    }
    const byTarget = targetTierOf(left) - targetTierOf(right);
    if (byTarget !== 0) {
      return byTarget;
    }
    return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
  });

  const lowestRow = Math.max(0, layout.rowCount - 1);
  const belowAllCards = rowTop(lowestRow) + NODE_HEIGHT;

  for (const edge of edges) {
    routes.set(edge.id, { usesChannel: false, channelY: 0, stub: 0 });
  }
  ordered.forEach((edge, lane) => {
    routes.set(edge.id, {
      usesChannel: true,
      channelY: belowAllCards + ROW_GAP / 2 + lane * ROW_GAP,
      stub: STUB_OFFSETS[lane % STUB_OFFSETS.length] ?? STUB_OFFSETS[0],
    });
  });
  return routes;
}

/** Drops a point that repeats its predecessor, so a path never carries a zero-length segment. */
function withoutRepeats(points: readonly Point[]): Point[] {
  const kept: Point[] = [];
  for (const point of points) {
    const last = kept[kept.length - 1];
    if (last === undefined || last.x !== point.x || last.y !== point.y) {
      kept.push(point);
    }
  }
  return kept;
}

/**
 * The orthogonal polyline between two handles.
 *
 * Without a channel: one turn at the mid-point of the gap, which is the classic step. With one: right,
 * down into the lane, across, then up and into the target's left side. Both leave the source's right side
 * and enter the target's left side, which is the invariant the canvas relies on.
 */
export function orthogonalPoints(source: Point, target: Point, route: EdgeRoute): readonly Point[] {
  if (route.points !== undefined) return route.points;
  if (!route.usesChannel) {
    const midX = route.midX ?? (source.x + target.x) / 2;
    return withoutRepeats([source, { x: midX, y: source.y }, { x: midX, y: target.y }, target]);
  }
  const laneSourceX = source.x + route.stub;
  const laneTargetX = target.x - route.stub;
  return withoutRepeats([
    source,
    { x: laneSourceX, y: source.y },
    { x: laneSourceX, y: route.channelY },
    { x: laneTargetX, y: route.channelY },
    { x: laneTargetX, y: target.y },
    target,
  ]);
}

/** The length of a polyline, in canvas units. */
export function routeLength(points: readonly Point[]): number {
  let total = 0;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]!;
    const to = points[index]!;
    total += Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
  }
  return total;
}

/**
 * The point a fraction of the way along a polyline, measured by length.
 *
 * Particle motion is a projection of the engine's own interval onto the route the request took, so the
 * position has to be a function of the route rather than of a straight line between its ends.
 */
export function pointAlongRoute(points: readonly Point[], fraction: number): Point {
  const clamped = Math.min(1, Math.max(0, fraction));
  const first = points[0] ?? { x: 0, y: 0 };
  const total = routeLength(points);
  if (total === 0) {
    return first;
  }
  let travelled = 0;
  const target = total * clamped;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1]!;
    const to = points[index]!;
    const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
    if (travelled + length >= target) {
      const into = length === 0 ? 0 : (target - travelled) / length;
      return { x: from.x + (to.x - from.x) * into, y: from.y + (to.y - from.y) * into };
    }
    travelled += length;
  }
  return points[points.length - 1] ?? first;
}

/** An SVG path for an orthogonal polyline. */
export function orthogonalPath(points: readonly Point[]): string {
  return points
    .map((point, index) => `${index === 0 ? "M" : "L"} ${String(point.x)} ${String(point.y)}`)
    .join(" ");
}

/**
 * Where a relationship label sits: beside the edge, on its longest segment.
 *
 * A label placed at the geometric midpoint of a stepped path can land in empty canvas next to nothing; a
 * label on the longest segment is attached to the line it names.
 */
export function routeLabelPoint(points: readonly Point[]): Point {
  let best: { readonly from: Point; readonly to: Point; readonly length: number } | null = null;
  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];
    if (from === undefined || to === undefined) {
      continue;
    }
    const length = Math.abs(to.x - from.x) + Math.abs(to.y - from.y);
    if (best === null || length > best.length) {
      best = { from, to, length };
    }
  }
  if (best === null) {
    return points[0] ?? { x: 0, y: 0 };
  }
  const mid = { x: (best.from.x + best.to.x) / 2, y: (best.from.y + best.to.y) / 2 };
  // A horizontal run carries its label above it; a vertical one carries it to the right.
  return Math.abs(best.to.x - best.from.x) >= Math.abs(best.to.y - best.from.y)
    ? { x: mid.x, y: mid.y - 9 }
    : { x: mid.x + 11, y: mid.y };
}
