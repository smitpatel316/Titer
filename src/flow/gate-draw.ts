// Drawing a gate on a flow graph (Smit hands-on QA Dec 18 2026): the
// rectangle he drew was an annotation shape — nothing gated, no prompt.
// These are the pure pieces behind the graph's gate tools, kept apart
// from the annotation drawings (src/views/graphs/drawings): a gate tool
// drag becomes a population predicate on the plotted parameter pair, and
// the population joins the sample's gating tree with its % shown.
//
// Also the default parameter picks: a new flow graph plots FSC-A × SSC-A
// when the sample has them (the FlowJo convention), not merely its first
// two parameters — a Fortessa file that lists Time first must not open
// as Time × FSC-A.
import type { FlowPopulationPredicate, FlowPopulationRef } from "./sample";

/** The gate shapes a user can draw on a 2-D flow graph. */
export type FlowGateTool = "rect" | "polygon" | "ellipse";

export const FLOW_GATE_TOOLS: { tool: FlowGateTool; label: string; tooltip: string }[] = [
  {
    tool: "rect",
    label: "Rectangle gate",
    tooltip: "Rectangle gate — drag on the plot to gate a population (not an annotation)",
  },
  {
    tool: "polygon",
    label: "Polygon gate",
    tooltip: "Polygon gate — click each vertex on the plot, close the shape to gate a population",
  },
  {
    tool: "ellipse",
    label: "Ellipse gate",
    tooltip: "Ellipse gate — drag on the plot to gate a population (not an annotation)",
  },
];

/** The Plotly drag mode that draws each gate tool's shape. */
export const gateDragMode = (tool: FlowGateTool): string =>
  ({ rect: "drawrect", polygon: "drawclosedpath", ellipse: "drawcircle" })[tool];

/** A shape as Plotly reports it once drawn, at values of the axes. A
 *  closed path carries its vertices in `path` ("M x,y L x,y … Z"). */
export interface DrawnGateShape {
  type?: string;
  x0?: number;
  y0?: number;
  x1?: number;
  y1?: number;
  path?: string;
}

const finite = (v: number | undefined): v is number => typeof v === "number" && Number.isFinite(v);

/** The predicate a drawn gate shape makes on the plotted pair; none when
 *  the shape is degenerate (a click, not a drag — no population from a
 *  zero-area gate). */
export function predicateFromDrawnShape(
  tool: FlowGateTool,
  shape: DrawnGateShape,
  xParam: string,
  yParam: string,
): FlowPopulationPredicate | undefined {
  if (tool === "polygon") {
    if (!shape.path) return undefined;
    const vertices: [number, number][] = [];
    for (const m of shape.path.matchAll(/([ML])\s*(-?[\d.eE+-]+)[,\s]+(-?[\d.eE+-]+)/g)) {
      const x = Number(m[2]);
      const y = Number(m[3]);
      if (Number.isFinite(x) && Number.isFinite(y)) vertices.push([x, y]);
    }
    // Plotly repeats the first vertex to close; the predicate's ring is open.
    if (
      vertices.length > 1 &&
      vertices[0][0] === vertices.at(-1)![0] &&
      vertices[0][1] === vertices.at(-1)![1]
    ) {
      vertices.pop();
    }
    // Distinct, non-collinear vertices only: a click-drag that traces
    // a line (or repeats one point) is a zero-area gate, like the
    // degenerate rect above — no population from it (sweep 142).
    // Distinctness/collinearity only validate: the stored ring is the
    // drawn one, repeated junctions included, or dedup would invent
    // edges the user never drew; and signed area must not be the
    // degeneracy test — a self-intersecting (bow-tie) gate has zero
    // signed area but nonempty lobes under even-odd membership
    // (CodeRabbit #425).
    const distinct = vertices.filter(
      (v, i) => vertices.findIndex((w) => w[0] === v[0] && w[1] === v[1]) === i,
    );
    if (distinct.length < 3) return undefined;
    const [ax, ay] = distinct[0];
    const [bx, by] = distinct[1];
    const collinear = distinct.every(
      ([x, y]) => (bx - ax) * (y - ay) - (by - ay) * (x - ax) === 0,
    );
    if (collinear) return undefined;
    return { kind: "polygon", xParam, yParam, vertices };
  }
  const { x0, y0, x1, y1 } = shape;
  if (!finite(x0) || !finite(y0) || !finite(x1) || !finite(y1)) return undefined;
  const xMin = Math.min(x0, x1);
  const xMax = Math.max(x0, x1);
  const yMin = Math.min(y0, y1);
  const yMax = Math.max(y0, y1);
  if (!(xMax > xMin) || !(yMax > yMin)) return undefined;
  if (tool === "rect") return { kind: "rect", xParam, yParam, xMin, xMax, yMin, yMax };
  return {
    kind: "ellipse",
    xParam,
    yParam,
    cx: (xMin + xMax) / 2,
    cy: (yMin + yMax) / 2,
    rx: (xMax - xMin) / 2,
    ry: (yMax - yMin) / 2,
  };
}

/** The parameters a flow graph plots before the user picks: FSC-A × SSC-A
 *  when present, else the first FSC…/SSC… pair, else the first two
 *  non-Time parameters (Time is an acquisition clock, never a scatter
 *  axis by default). */
export function defaultFlowParams(params: readonly string[]): { x?: string; y?: string } {
  const pick = (exact: string, prefix: string) =>
    params.find((p) => p === exact) ?? params.find((p) => p.toUpperCase().startsWith(prefix));
  const rest = params.filter((p) => p.toLowerCase() !== "time");
  const x = pick("FSC-A", "FSC") ?? rest[0] ?? params[0];
  // Time is never the default Y either (sweep 142): a Time+FSC file
  // has no scatter pair, so Y stays unpicked instead of Time.
  const y = pick("SSC-A", "SSC") ?? rest.find((p) => p !== x);
  return { x, y: y === x ? undefined : y };
}

/** The next free "Gate N" name/id for a gating tree. */
export function nextGateIdentity(populations: readonly FlowPopulationRef[]): { id: string; name: string } {
  let n = 1;
  while (
    populations.some((p) => p.name === `Gate ${n}` || p.id === `gate-${n}`)
  ) {
    n++;
  }
  return { id: `gate-${n}`, name: `Gate ${n}` };
}

/** Append a drawn gate as a population of the tree: under `parentId` when
 *  the graph plots a population, else under the root (created as
 *  "All events" when the tree is still empty, so % parent has a parent).
 *  Returns the new tree and the population created. */
export function appendGatePopulation(
  populations: readonly FlowPopulationRef[],
  predicate: FlowPopulationPredicate,
  parentId?: string,
): { populations: FlowPopulationRef[]; population: FlowPopulationRef } {
  const tree = [...populations];
  let parent = parentId ? tree.find((p) => p.id === parentId) : undefined;
  if (!parent) parent = tree.find((p) => p.parentId === null);
  if (!parent) {
    parent = { id: "all-events", name: "All events", parentId: null };
    // Skip every taken id, not just the first fallback (sweep 142):
    // a tree already holding both spellings as non-roots must not
    // gain a second population with a duplicate id.
    let suffix = 1;
    while (tree.some((p) => p.id === parent!.id)) {
      suffix++;
      parent = { ...parent, id: suffix === 2 ? "all-events-root" : `all-events-root-${suffix}` };
    }
    tree.push(parent);
  }
  const { id, name } = nextGateIdentity(tree);
  const population: FlowPopulationRef = { id, name, parentId: parent.id, predicate };
  tree.push(population);
  return { populations: tree, population };
}

/** A gate's on-plot label: its name and % of parent, one decimal. */
export const gateLabel = (name: string, pctParent: number): string =>
  `${name} · ${Number.isFinite(pctParent) ? pctParent.toFixed(1) : "0.0"}%`;

/** Shape-first entry (#423): rect/path shapes become predicates, any
 *  other shape (or a degenerate drag) makes no gate. Ellipse gates go
 *  through predicateFromDrawnShape with the tool in hand. */
export function gatePredicateFromShape(
  shape: DrawnGateShape,
  xParam: string,
  yParam: string,
): FlowPopulationPredicate | null {
  if (shape.type === "rect") return predicateFromDrawnShape("rect", shape, xParam, yParam) ?? null;
  if (shape.type === "path") return predicateFromDrawnShape("polygon", shape, xParam, yParam) ?? null;
  return null;
}

/** The next auto gate name ("Gate 1", "Gate 2", …), skipping taken names. */
export function nextGateName(populations: readonly { name: string }[]): string {
  return nextGateIdentity(populations as readonly FlowPopulationRef[]).name;
}

/** Drag-to-edit an existing gate on the plot (Smit hands-on QA Dec 20
 *  2026: drew Gate 1, no way to adjust the rectangle but numeric edit
 *  on the sample sheet). The pure geometry behind the drag: bounds,
 *  move, resize by edge/corner handle, polygon vertex drag. A drag
 *  that would collapse the gate (zero/negative extent, collinear
 *  polygon) is refused — the predicate stays as it was, like a
 *  degenerate draw makes no population. */
export type GateHandle = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";
export interface GateBounds { xMin: number; xMax: number; yMin: number; yMax: number }

/** The axis-aligned bounds of a 2-D gate on this pair; none for
 *  range/boolean/quadrant predicates or a gate on other parameters. */
export function gateBounds(
  predicate: FlowPopulationPredicate,
  xParam: string,
  yParam: string,
): GateBounds | undefined {
  switch (predicate.kind) {
    case "rect":
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return undefined;
      return { xMin: predicate.xMin, xMax: predicate.xMax, yMin: predicate.yMin, yMax: predicate.yMax };
    case "ellipse": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam) return undefined;
      // Bounds of the rotated ellipse: half-extents of its outline.
      const t = ((predicate.rotation ?? 0) * Math.PI) / 180;
      const hx = Math.hypot(predicate.rx * Math.cos(t), predicate.ry * Math.sin(t));
      const hy = Math.hypot(predicate.rx * Math.sin(t), predicate.ry * Math.cos(t));
      return { xMin: predicate.cx - hx, xMax: predicate.cx + hx, yMin: predicate.cy - hy, yMax: predicate.cy + hy };
    }
    case "polygon": {
      if (predicate.xParam !== xParam || predicate.yParam !== yParam || !predicate.vertices.length)
        return undefined;
      let xMin = Infinity, xMax = -Infinity, yMin = Infinity, yMax = -Infinity;
      for (const [x, y] of predicate.vertices) {
        xMin = Math.min(xMin, x); xMax = Math.max(xMax, x);
        yMin = Math.min(yMin, y); yMax = Math.max(yMax, y);
      }
      return { xMin, xMax, yMin, yMax };
    }
    default:
      return undefined;
  }
}

/** The handle points of a gate's bounds, in axis values: corners and
 *  edge midpoints (n = top edge, yMax side). */
export function gateHandlePoints(b: GateBounds): { handle: GateHandle; x: number; y: number }[] {
  const cx = (b.xMin + b.xMax) / 2;
  const cy = (b.yMin + b.yMax) / 2;
  return [
    { handle: "nw", x: b.xMin, y: b.yMax }, { handle: "n", x: cx, y: b.yMax },
    { handle: "ne", x: b.xMax, y: b.yMax }, { handle: "e", x: b.xMax, y: cy },
    { handle: "se", x: b.xMax, y: b.yMin }, { handle: "s", x: cx, y: b.yMin },
    { handle: "sw", x: b.xMin, y: b.yMin }, { handle: "w", x: b.xMin, y: cy },
  ];
}

/** Is (x, y) inside the gate? Rect/ellipse by their equations,
 *  polygon by even-odd ray cast (the membership rule stats uses). */
export function gateContains(predicate: FlowPopulationPredicate, x: number, y: number): boolean {
  switch (predicate.kind) {
    case "rect":
      return x >= predicate.xMin && x <= predicate.xMax && y >= predicate.yMin && y <= predicate.yMax;
    case "ellipse": {
      const t = -((predicate.rotation ?? 0) * Math.PI) / 180;
      const dx = x - predicate.cx;
      const dy = y - predicate.cy;
      const u = (dx * Math.cos(t) - dy * Math.sin(t)) / predicate.rx;
      const v = (dx * Math.sin(t) + dy * Math.cos(t)) / predicate.ry;
      return u * u + v * v <= 1;
    }
    case "polygon": {
      let inside = false;
      const vs = predicate.vertices;
      for (let i = 0, j = vs.length - 1; i < vs.length; j = i++) {
        const [xi, yi] = vs[i];
        const [xj, yj] = vs[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      return inside;
    }
    default:
      return false;
  }
}

/** The gate moved by (dx, dy) in axis values; none for a predicate
 *  with no 2-D geometry to move. */
export function movedGatePredicate(
  predicate: FlowPopulationPredicate,
  dx: number,
  dy: number,
): FlowPopulationPredicate | undefined {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return undefined;
  switch (predicate.kind) {
    case "rect":
      return { ...predicate, xMin: predicate.xMin + dx, xMax: predicate.xMax + dx, yMin: predicate.yMin + dy, yMax: predicate.yMax + dy };
    case "ellipse":
      return { ...predicate, cx: predicate.cx + dx, cy: predicate.cy + dy };
    case "polygon":
      return { ...predicate, vertices: predicate.vertices.map(([x, y]): [number, number] => [x + dx, y + dy]) };
    default:
      return undefined;
  }
}

/** The gate with its bounds replaced (a resize drag): rect takes the
 *  bounds, ellipse scales its radii by the bounds' growth (rotation
 *  kept), polygon vertices map affinely from old bounds to new.
 *  None when the new bounds collapse or the old ones are degenerate. */
export function gatePredicateWithBounds(
  predicate: FlowPopulationPredicate,
  from: GateBounds,
  to: GateBounds,
): FlowPopulationPredicate | undefined {
  const w0 = from.xMax - from.xMin, h0 = from.yMax - from.yMin;
  const w1 = to.xMax - to.xMin, h1 = to.yMax - to.yMin;
  if (!(w0 > 0) || !(h0 > 0) || !(w1 > 0) || !(h1 > 0)) return undefined;
  if (![to.xMin, to.xMax, to.yMin, to.yMax].every(Number.isFinite)) return undefined;
  switch (predicate.kind) {
    case "rect":
      return { ...predicate, xMin: to.xMin, xMax: to.xMax, yMin: to.yMin, yMax: to.yMax };
    case "ellipse":
      return {
        ...predicate,
        cx: (to.xMin + to.xMax) / 2,
        cy: (to.yMin + to.yMax) / 2,
        rx: predicate.rx * (w1 / w0),
        ry: predicate.ry * (h1 / h0),
      };
    case "polygon":
      return {
        ...predicate,
        vertices: predicate.vertices.map(([x, y]): [number, number] => [
          to.xMin + ((x - from.xMin) / w0) * w1,
          to.yMin + ((y - from.yMin) / h0) * h1,
        ]),
      };
    default:
      return undefined;
  }
}

/** The gate resized by dragging `handle` to (x, y): the opposite
 *  edge/corner stays put. None when the drag crosses it (collapse). */
export function resizedGatePredicate(
  predicate: FlowPopulationPredicate,
  xParam: string,
  yParam: string,
  handle: GateHandle,
  x: number,
  y: number,
): FlowPopulationPredicate | undefined {
  const from = gateBounds(predicate, xParam, yParam);
  if (!from || !Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  const to = { ...from };
  if (handle.includes("e")) to.xMax = x;
  if (handle.includes("w")) to.xMin = x;
  if (handle.includes("n")) to.yMax = y;
  if (handle.includes("s")) to.yMin = y;
  return gatePredicateWithBounds(predicate, from, to);
}

/** A polygon gate with vertex `index` dragged to (x, y); none when
 *  that collapses the ring (fewer than 3 distinct, or collinear) —
 *  the same refusal a degenerate draw gets. */
export function gatePredicateWithVertex(
  predicate: FlowPopulationPredicate,
  index: number,
  x: number,
  y: number,
): FlowPopulationPredicate | undefined {
  if (predicate.kind !== "polygon" || !Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  if (index < 0 || index >= predicate.vertices.length) return undefined;
  const vertices = predicate.vertices.map((v, i): [number, number] => (i === index ? [x, y] : v));
  const distinct = vertices.filter((v, i) => vertices.findIndex((w) => w[0] === v[0] && w[1] === v[1]) === i);
  if (distinct.length < 3) return undefined;
  const [ax, ay] = distinct[0];
  const [bx, by] = distinct[1];
  if (distinct.every(([vx, vy]) => (bx - ax) * (vy - ay) - (by - ay) * (vx - ax) === 0)) return undefined;
  return { ...predicate, vertices };
}
