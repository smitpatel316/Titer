// Drawing a gate on a flow plot (Smit QA Dec 18): a rectangle or
// polygon dragged on the plot with a gate tool in hand becomes a
// population predicate on the sample's gating tree — never a drawing
// annotation. The annotation tools keep their own shapes; this module
// is only the shape → predicate conversion, pure so node pins cover
// it without a browser.
import type { FlowPopulationPredicate } from "./sample";

/** The Plotly shape a gate-tool drag reports (drawrect / drawclosedpath). */
export interface DrawnGateShape {
  type?: string;
  x0?: number;
  y0?: number;
  x1?: number;
  y1?: number;
  path?: string;
}

const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/** One drawn shape as a gate predicate on the plot's parameter pair,
 *  or null when the drag was degenerate (a click, a line, a path with
 *  fewer than three vertices) — a degenerate drag makes no gate. */
export function gatePredicateFromShape(
  shape: DrawnGateShape,
  xParam: string,
  yParam: string,
): FlowPopulationPredicate | null {
  if (shape.type === "rect") {
    if (![shape.x0, shape.y0, shape.x1, shape.y1].every(finite)) return null;
    const xMin = Math.min(shape.x0!, shape.x1!);
    const xMax = Math.max(shape.x0!, shape.x1!);
    const yMin = Math.min(shape.y0!, shape.y1!);
    const yMax = Math.max(shape.y0!, shape.y1!);
    if (xMax <= xMin || yMax <= yMin) return null;
    return { kind: "rect", xParam, yParam, xMin, xMax, yMin, yMax };
  }
  if (shape.type === "path" && typeof shape.path === "string") {
    const vertices: [number, number][] = [];
    for (const m of shape.path.matchAll(/[ML]\s*(-?[\d.eE+-]+)[,\s]+(-?[\d.eE+-]+)/g)) {
      const x = Number(m[1]);
      const y = Number(m[2]);
      if (Number.isFinite(x) && Number.isFinite(y)) vertices.push([x, y]);
    }
    // Plotly closes the path by repeating the first vertex; a gate
    // polygon names each vertex once.
    if (
      vertices.length > 1 &&
      vertices[vertices.length - 1][0] === vertices[0][0] &&
      vertices[vertices.length - 1][1] === vertices[0][1]
    ) {
      vertices.pop();
    }
    if (vertices.length < 3) return null;
    return { kind: "polygon", xParam, yParam, vertices };
  }
  return null;
}

/** The next auto gate name ("Gate 1", "Gate 2", …), skipping names the
 *  tree already carries so a drawn gate never collides with a rename. */
export function nextGateName(populations: readonly { name: string }[]): string {
  const taken = new Set(populations.map((p) => p.name));
  let n = 1;
  while (taken.has(`Gate ${n}`)) n++;
  return `Gate ${n}`;
}
