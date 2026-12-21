// Drag-to-edit a flow gate on the plot (Smit hands-on QA Dec 20 2026:
// drew Gate 1, asked how to adjust the rectangle — there was no way
// but numeric edit on the sample sheet). With the pointer in hand
// (no gate tool, no drawing tool): a press on a gate's edge/corner
// handle resizes it, a press on a polygon vertex moves that vertex,
// a press inside moves the whole gate. Plotly redraws the shape live
// (relayout preview, like drawing-edit.tsx); release commits through
// the caller's setPopulationPredicate path — one Undo step per drag,
// stats recompute from the new predicate. A click picks the gate and
// shows its handles. Geometry is pure (src/flow/gate-draw.ts).
import * as React from "react";
import { HandleDot } from "../../ui/picked";
import { trackPointer } from "../../ui/pointer";
import type { FlowPopulationPredicate } from "../../flow/sample";
import {
  gateBounds,
  gateContains,
  gateDisplayValue,
  gateHandlePoints,
  gateLabelPoint,
  gateOverlayPoints,
  gatePredicateWithVertex,
  movedGatePredicateBy,
  resizedGatePredicate,
  type GateHandle,
} from "../../flow/gate-draw";
import { loadPlotly, pixelOf, plotPixel, valuesOf, type BreakMaps, type PlotElement } from "./plotly";

const DRAG = 3;
const GRAB = 9;

export interface EditableGate {
  id: string;
  predicate: FlowPopulationPredicate;
}

interface Props {
  el: PlotElement | null;
  gates: EditableGate[];
  xParam: string | undefined;
  yParam: string | undefined;
  /** Pointer in hand and no gate/drawing tool: only then gates drag. */
  enabled: boolean;
  commit: (id: string, predicate: FlowPopulationPredicate) => void;
  scale: number;
  breaks?: React.RefObject<BreakMaps>;
}

type Grab =
  | { kind: "move" }
  | { kind: "resize"; handle: GateHandle }
  | { kind: "vertex"; index: number };

/** The Plotly relayout update previewing `predicate` for gate `id`:
 *  its named shape (rect bounds, or ellipse/polygon path) and label. */
export function gatePreviewUpdate(
  layout: { shapes?: { name?: string }[]; annotations?: { name?: string }[] },
  id: string,
  predicate: FlowPopulationPredicate,
  xParam: string,
  yParam: string,
  breaks?: BreakMaps,
): Record<string, unknown> {
  const update: Record<string, unknown> = {};
  const bounds = gateBounds(predicate, xParam, yParam);
  if (!bounds) return update;
  // Preview coordinates are display coordinates (sweep 157 B4):
  // on a broken axis the drawn shape lives in the break's display
  // space, so raw data bounds relayouted it off-plot mid-drag.
  const dx = (v: number) => gateDisplayValue(v, breaks?.x);
  const dy = (v: number) => gateDisplayValue(v, breaks?.y);
  const si = layout.shapes?.findIndex((s) => s.name === `flow-gate:${id}`) ?? -1;
  if (si >= 0) {
    if (predicate.kind === "rect") {
      update[`shapes[${si}].x0`] = dx(bounds.xMin);
      update[`shapes[${si}].x1`] = dx(bounds.xMax);
      update[`shapes[${si}].y0`] = dy(bounds.yMin);
      update[`shapes[${si}].y1`] = dy(bounds.yMax);
    } else if (predicate.kind === "polygon") {
      update[`shapes[${si}].path`] =
        predicate.vertices.map(([x, y], i) => `${i === 0 ? "M" : "L"}${dx(x)},${dy(y)}`).join(" ") + " Z";
    } else if (predicate.kind === "ellipse") {
      const t = ((predicate.rotation ?? 0) * Math.PI) / 180;
      const pts: string[] = [];
      for (let k = 0; k <= 64; k++) {
        const a = (2 * Math.PI * k) / 64;
        const px = predicate.rx * Math.cos(a);
        const py = predicate.ry * Math.sin(a);
        pts.push(
          `${k === 0 ? "M" : "L"}${dx(predicate.cx + px * Math.cos(t) - py * Math.sin(t))},${dy(predicate.cy + px * Math.sin(t) + py * Math.cos(t))}`,
        );
      }
      update[`shapes[${si}].path`] = pts.join(" ") + " Z";
    }
  }
  const ai = layout.annotations?.findIndex((a) => a.name === `flow-gate-label:${id}`) ?? -1;
  const labelAt = gateLabelPoint(predicate, xParam, yParam);
  if (ai >= 0 && labelAt) {
    update[`annotations[${ai}].x`] = dx(labelAt.x);
    update[`annotations[${ai}].y`] = dy(labelAt.y);
  }
  return update;
}

export function useFlowGateEdit({ el, gates, xParam, yParam, enabled, commit, scale, breaks }: Props) {
  const [picked, setPicked] = React.useState<string | null>(null);
  const [draft, setDraft] = React.useState<{ id: string; predicate: FlowPopulationPredicate } | null>(null);

  const press = (e: React.MouseEvent): boolean => {
    if (!enabled || !el || !xParam || !yParam || !gates.length) return false;
    const start = plotPixel(el, e.clientX, e.clientY);
    if (!start) return false;
    const at = valuesOf(el, start, breaks?.current);
    // Topmost gate first (last drawn wins); handles/vertices before
    // the inside of any gate, so an edge press resizes even when
    // another gate covers it.
    let hit: { gate: EditableGate; grab: Grab } | undefined;
    for (const gate of [...gates].reverse()) {
      const bounds = gateBounds(gate.predicate, xParam, yParam);
      if (!bounds) continue;
      if (gate.predicate.kind === "polygon") {
        const vi = gate.predicate.vertices.findIndex(([x, y]) => {
          const p = pixelOf(el, x, y, breaks?.current);
          return Math.hypot(p.x - start.x, p.y - start.y) <= GRAB;
        });
        if (vi >= 0) { hit = { gate, grab: { kind: "vertex", index: vi } }; break; }
      }
      const handle = gateHandlePoints(bounds).find(({ x, y }) => {
        const p = pixelOf(el, x, y, breaks?.current);
        return Math.hypot(p.x - start.x, p.y - start.y) <= GRAB;
      });
      if (handle) { hit = { gate, grab: { kind: "resize", handle: handle.handle } }; break; }
    }
    if (!hit) {
      for (const gate of [...gates].reverse()) {
        // Sweep 157: a gate on other parameters has no shape here —
        // its coordinates must not catch a press on this pair.
        if (gateBounds(gate.predicate, xParam, yParam) && gateContains(gate.predicate, at.x, at.y)) { hit = { gate, grab: { kind: "move" } }; break; }
      }
    }
    if (!hit) {
      // An empty press unpicks (sweep 157 B9): handles do not linger.
      setPicked(null);
      return false;
    }
    const { gate, grab } = hit;
    const from = gate.predicate;
    let now = from;
    let dragging = false;
    let frame = 0;
    const onMove = (ev: PointerEvent) => {
      const p = plotPixel(el, ev.clientX, ev.clientY, false);
      if (!p) return;
      dragging ||= Math.hypot(p.x - start.x, p.y - start.y) > DRAG;
      if (!dragging) return;
      const v = valuesOf(el, p, breaks?.current);
      const next =
        grab.kind === "move"
          ? // Pixel-shift the anchors (sweep 157 B5): a data-space
            // delta collapses a gate's width on a log axis.
            movedGatePredicateBy(from, (x, y) => {
              const px = pixelOf(el, x, y, breaks?.current);
              return valuesOf(el, { x: px.x + (p.x - start.x), y: px.y + (p.y - start.y) }, breaks?.current);
            })
          : grab.kind === "resize"
            ? resizedGatePredicate(from, xParam, yParam, grab.handle, v.x, v.y)
            : gatePredicateWithVertex(from, grab.index, v.x, v.y);
      if (!next) return; // collapsed drag: keep the last valid shape
      now = next;
      setDraft({ id: gate.id, predicate: now });
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(
        () => void loadPlotly().then((P) => P.relayout(el, gatePreviewUpdate(el.layout, gate.id, now, xParam, yParam, breaks?.current))),
      );
    };
    trackPointer(onMove, (cancelled) => {
      cancelAnimationFrame(frame);
      setDraft(null);
      setPicked(gate.id);
      if (dragging && !cancelled && now !== from) commit(gate.id, now);
      else if (dragging) {
        // Cancelled (or refused): put the shape back where it was.
        void loadPlotly().then((P) => P.relayout(el, gatePreviewUpdate(el.layout, gate.id, from, xParam, yParam, breaks?.current)));
      }
    });
    return true;
  };

  const shown = draft ?? (picked ? gates.find((g) => g.id === picked) : undefined);
  let overlay: React.ReactNode = null;
  // No handles while gate dragging is disabled (sweep 157 B9), and
  // a polygon shows its bbox resize handles as well as its vertices
  // (B3) — the overlay set is the press set.
  if (enabled && el && shown && xParam && yParam) {
    const predicate = "predicate" in shown ? shown.predicate : undefined;
    const bounds = predicate && gateBounds(predicate, xParam, yParam);
    if (predicate && bounds) {
      const points = gateOverlayPoints(predicate, bounds);
      overlay = (
        <g className="text-accent" aria-hidden="true">
          {points.map((pt, i) => {
            const p = pixelOf(el, pt.x, pt.y, breaks?.current);
            return <HandleDot key={i} x={p.x} y={p.y} scale={scale} data-gate-handle={i} />;
          })}
        </g>
      );
    }
  }
  return { press, overlay, picked, clearPicked: () => setPicked(null) };
}
