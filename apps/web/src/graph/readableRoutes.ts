import type { Edge, NodeId } from "@azmuth-hld/contracts";
import type { Point } from "./model";
import { NODE_HEIGHT, NODE_WIDTH, ROW_GAP, orthogonalPoints, routeLength, type EdgeRoute } from "./layout";

/** A route is tested against actual view positions, including manually moved cards. */
export function readableRoutes(edges: readonly Edge[], positions: Readonly<Record<NodeId, Point>>, geometry = { width: NODE_WIDTH, height: NODE_HEIGHT }, preference: "crossings" | "compact" = "crossings"): ReadonlyMap<string, EdgeRoute> {
  const { width, height } = geometry;
  const result = new Map<string, EdgeRoute>();
  const alternatives = new Map<string, EdgeRoute[]>();
  const boxes = Object.entries(positions);
  const lanes = new Map<number, number>();
  const pairs = new Map<string, number>();
  const bottom = Math.max(0, ...boxes.map(([, p]) => p.y + height));
  for (const edge of edges) {
    const a = positions[edge.source], b = positions[edge.target];
    if (a === undefined || b === undefined) continue;
    const source = { x: a.x + width, y: a.y + height / 2 };
    const target = { x: b.x, y: b.y + height / 2 };
    const pair = `${edge.source}→${edge.target}`;
    const parallel = pairs.get(pair) ?? 0;
    pairs.set(pair, parallel + 1);
    const stub = 16 + (parallel % 3) * 8;
    const clear = (points: readonly Point[]): boolean => {
      for (const [id, box] of boxes) {

        const padding = id === edge.source || id === edge.target ? 0 : 8;
        for (let i = 1; i < points.length; i++) {
          const p = points[i - 1]!, q = points[i]!;
          if (p.y === q.y && p.y > box.y - padding && p.y < box.y + height + padding &&
            Math.max(p.x, q.x) > box.x - padding && Math.min(p.x, q.x) < box.x + width + padding) return false;
          if (p.x === q.x && p.x > box.x - padding && p.x < box.x + width + padding &&
            Math.max(p.y, q.y) > box.y - padding && Math.min(p.y, q.y) < box.y + height + padding) return false;
        }
      }
      return true;
    };
    const direct: EdgeRoute = { usesChannel: false, channelY: 0, stub: 0, midX: (source.x + target.x) / 2 + parallel * 12 };
    const choices: EdgeRoute[] = [];
    if (target.x > source.x + 32 && parallel === 0 && clear(orthogonalPoints(source, target, direct))) choices.push(direct);
    // Between-row corridors are preferable to wrapping every long edge below the entire graph.
    const candidates = new Set<number>([a.y - ROW_GAP / 2, a.y + height + ROW_GAP / 2,
      b.y - ROW_GAP / 2, b.y + height + ROW_GAP / 2, bottom + ROW_GAP / 2]);
    let best: EdgeRoute | undefined = choices[0];
    let bestScore = best === undefined ? Infinity : routeLength(orthogonalPoints(source, target, best));
    for (const base of candidates) {
      const channelY = base + (lanes.get(base) ?? 0) * 10;
      // Distinct departures keep fan-out wires traceable instead of stacking their vertical trunks.
      // Every alternative still passes the same card-obstacle check.
      for (const departure of preference === "compact" ? [16, 24, 32, 40] : [stub]) {
        const route: EdgeRoute = { usesChannel: true, channelY, stub: departure };
        const points = orthogonalPoints(source, target, route);
        if (!clear(points)) continue;
        choices.push(route);
        const score = routeLength(points) + (lanes.get(base) ?? 0) * 24;
        if (score < bestScore) { best = route; bestScore = score; }
      }
    }
    const detour = best === undefined ? findDetour(source, target, boxes.map(([, p]) => p), width, height, clear) : undefined;
    const chosen = best ?? { usesChannel: true, channelY: bottom + ROW_GAP / 2 + result.size * 10, stub,
      ...(detour === undefined ? {} : { points: detour }) };
    result.set(edge.id, chosen);
    alternatives.set(edge.id, choices);
    for (const base of candidates) if (chosen.channelY === base + (lanes.get(base) ?? 0) * 10) {
      lanes.set(base, (lanes.get(base) ?? 0) + 1); break;
    }
  }
  // A bounded relief pass weighs crossings before distance, using the paths actually drawn.
  if (edges.length <= 100) {
    const line = (edge: Edge, route: EdgeRoute) => orthogonalPoints(
      { x: positions[edge.source]!.x + width, y: positions[edge.source]!.y + height / 2 },
      { x: positions[edge.target]!.x, y: positions[edge.target]!.y + height / 2 }, route);
    for (let pass = 0; pass < 2; pass++) for (const edge of edges) {
      const current = result.get(edge.id);
      if (current === undefined) continue;
      const score = (route: EdgeRoute) => {
        const points = line(edge, route);
        let crossings = 0, overlap = 0;
        for (const other of edges) {
          const otherRoute = result.get(other.id);
          if (otherRoute === undefined || other.id === edge.id) continue;
          const otherPoints = line(other, otherRoute);
          overlap += sharedCorridorLength(points, otherPoints, edge.source === other.source, edge.target === other.target);
          if (edge.source !== other.source && edge.source !== other.target &&
            edge.target !== other.source && edge.target !== other.target) crossings += crossingCount(points, otherPoints);
        }
        // Design balances distance against crossings instead of spending the whole canvas on detours.
        return crossings * (preference === "compact" ? 160 : 10000) + overlap * 2 + routeLength(points);
      };
      let best = current, bestScore = score(current);
      for (const route of alternatives.get(edge.id) ?? []) {
        const candidate = score(route);
        if (candidate < bestScore) { best = route; bestScore = candidate; }
      }
      result.set(edge.id, best);
    }
  }
  return result;
}

/** Coordinate-compressed visibility search, used only when the short corridors are blocked. */
function findDetour(source: Point, target: Point, boxes: readonly Point[], width: number, height: number,
  clear: (points: readonly Point[]) => boolean): readonly Point[] | undefined {
  const xs = [...new Set([source.x, target.x, ...boxes.flatMap(p => [p.x - 16, p.x + width + 16])])].sort((a, b) => a - b);
  const ys = [...new Set([source.y, target.y, ...boxes.flatMap(p => [p.y - 16, p.y + height + 16])])].sort((a, b) => a - b);
  const point = (id: number): Point => ({ x: xs[id % xs.length]!, y: ys[Math.floor(id / xs.length)]! });
  const start = ys.indexOf(source.y) * xs.length + xs.indexOf(source.x);
  const goal = ys.indexOf(target.y) * xs.length + xs.indexOf(target.x);
  const distance = new Map<number, number>([[start, 0]]), previous = new Map<number, number>();
  const pending = [{ id: start, score: 0 }];
  let remaining = 4096;
  while (pending.length > 0 && remaining-- > 0) {
    pending.sort((a, b) => b.score - a.score);
    const current = pending.pop()!;
    if (current.id === goal) {
      const path: Point[] = []; let at = goal;
      while (at !== start) { path.push(point(at)); at = previous.get(at)!; }
      path.push(source); path.reverse();
      return path.filter((p, i) => i === 0 || i === path.length - 1 ||
        !((path[i - 1]!.x === p.x && p.x === path[i + 1]!.x) || (path[i - 1]!.y === p.y && p.y === path[i + 1]!.y)));
    }
    const at = point(current.id), column = current.id % xs.length, row = Math.floor(current.id / xs.length);
    const neighbours = [column > 0 ? current.id - 1 : -1, column + 1 < xs.length ? current.id + 1 : -1,
      row > 0 ? current.id - xs.length : -1, row + 1 < ys.length ? current.id + xs.length : -1];
    for (const next of neighbours) {
      if (next < 0) continue;
      const to = point(next);
      // Preserve right-side departure and left-side arrival at the handles.
      if (current.id === start && (to.x <= source.x || to.y !== source.y)) continue;
      if (next === goal && (at.x >= target.x || at.y !== target.y)) continue;
      if (!clear([at, to])) continue;
      const candidate = distance.get(current.id)! + Math.abs(at.x - to.x) + Math.abs(at.y - to.y);
      if (candidate >= (distance.get(next) ?? Infinity)) continue;
      distance.set(next, candidate); previous.set(next, current.id);
      pending.push({ id: next, score: candidate + Math.abs(to.x - target.x) + Math.abs(to.y - target.y) });
    }
  }
  // Overlapping cards can enclose a handle. Arrange resolves that unsatisfiable placement.
  return undefined;
}

function crossingCount(a: readonly Point[], b: readonly Point[]): number {
  let count = 0;
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    const p = a[i - 1]!, q = a[i]!, r = b[j - 1]!, s = b[j]!;
    if ((p.y === q.y) === (r.y === s.y)) continue;
    const [h1, h2, v1, v2] = p.y === q.y ? [p, q, r, s] : [r, s, p, q];
    if (v1!.x > Math.min(h1!.x, h2!.x) && v1!.x < Math.max(h1!.x, h2!.x) &&
      h1!.y > Math.min(v1!.y, v2!.y) && h1!.y < Math.max(v1!.y, v2!.y)) count++;
  }
  return count;
}

/** Collinear corridors obscure distinct wires; shared departure/arrival at a port is intentional. */
function sharedCorridorLength(a: readonly Point[], b: readonly Point[], sameSource: boolean, sameTarget: boolean): number {
  let length = 0;
  for (let i = 1; i < a.length; i++) for (let j = 1; j < b.length; j++) {
    if ((sameSource && i === 1 && j === 1) || (sameTarget && i === a.length - 1 && j === b.length - 1)) continue;
    const p = a[i - 1]!, q = a[i]!, r = b[j - 1]!, s = b[j]!;
    if (p.y === q.y && r.y === s.y && p.y === r.y) {
      length += Math.max(0, Math.min(Math.max(p.x, q.x), Math.max(r.x, s.x)) - Math.max(Math.min(p.x, q.x), Math.min(r.x, s.x)));
    } else if (p.x === q.x && r.x === s.x && p.x === r.x) {
      length += Math.max(0, Math.min(Math.max(p.y, q.y), Math.max(r.y, s.y)) - Math.max(Math.min(p.y, q.y), Math.min(r.y, s.y)));
    }
  }
  return length;
}
