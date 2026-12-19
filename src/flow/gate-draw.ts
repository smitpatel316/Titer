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
