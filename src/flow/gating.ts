// FlowJo track, seq 450 (F3): the gating engine (TS side) + gating-tree
// operations + Gating-ML 2.0 import/export.
//
// The TS engine is the reference implementation and the fallback outside
// the Tauri shell; the Rust engine (`src-tauri/src/flow_gating.rs`) is
// the vectorised production path over the event store. Both evaluate on
// the store's READABLE columns — compensated + transformed, the same
// values the plot shows (the binding rule in the v1-remainder contract)
// — so a gate drawn on a logicle axis selects exactly the events the
// plot shows inside it. Never JS per-event loops in production paths:
// the app calls the Rust command; this module's per-event
// `evaluatePredicate` exists for tests, the viewer overlay, and the
// MCP executor's small fixtures.
//
// Gating-ML 2.0 (ISAC standard, open): RectangleGate, PolygonGate,
// EllipsoidGate, QuadrantGate, BooleanGate and RangeGate are exported
// with their standard element names. Two Titer extensions, namespaced
// under `https://titer.example/flow` and documented here: gate elements
// carry a `titer:parentId` attribute (Gating-ML gates carry no
// hierarchy), and a trailing `<titer:tree>` block records predicate-less
// populations (e.g. the root) plus every population's display name. A
// file without the extension still imports — names fall back to gate
// ids, parents to null — but only a file we wrote round-trips exactly.

import type { FlowGatingRef, FlowPopulationPredicate, FlowPopulationRef, FlowSampleRef } from "./sample";
import { pointInPolygon } from "./stats";

/** One event against one predicate, on the readable columns. Boolean
 *  predicates are evaluated over populations, not single events — use
 *  `resolvePopulationIndices` (stats.ts) for those. */
export function evaluatePredicate(
  predicate: FlowPopulationPredicate,
  columns: readonly Float32Array[],
  paramNames: readonly string[],
  eventIndex: number,
): boolean {
  const columnOf = (name: string): Float32Array => {
    const at = paramNames.indexOf(name);
    if (at < 0) throw new Error(`Population gates on unknown parameter "${name}".`);
    return columns[at];
  };
  switch (predicate.kind) {
    case "range": {
      const v = columnOf(predicate.param)[eventIndex];
      if (!Number.isFinite(v)) return false;
      if (predicate.min !== undefined && v < predicate.min) return false;
      if (predicate.max !== undefined && v >= predicate.max) return false;
      return true;
    }
    case "rect": {
      const xv = columnOf(predicate.xParam)[eventIndex];
      const yv = columnOf(predicate.yParam)[eventIndex];
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) return false;
      return xv >= predicate.xMin && xv <= predicate.xMax && yv >= predicate.yMin && yv <= predicate.yMax;
    }
    case "polygon": {
      const xv = columnOf(predicate.xParam)[eventIndex];
      const yv = columnOf(predicate.yParam)[eventIndex];
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) return false;
      return pointInPolygon(xv, yv, predicate.vertices);
    }
    case "ellipse": {
      const xv = columnOf(predicate.xParam)[eventIndex];
      const yv = columnOf(predicate.yParam)[eventIndex];
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) return false;
      const theta = ((predicate.rotation ?? 0) * Math.PI) / 180;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const dx = xv - predicate.cx;
      const dy = yv - predicate.cy;
      const u = (dx * cos + dy * sin) / predicate.rx;
      const v = (-dx * sin + dy * cos) / predicate.ry;
      return u * u + v * v <= 1;
    }
    case "quadrant": {
      const xv = columnOf(predicate.xParam)[eventIndex];
      const yv = columnOf(predicate.yParam)[eventIndex];
      if (!Number.isFinite(xv) || !Number.isFinite(yv)) return false;
      const right = xv >= predicate.xThreshold;
      const top = yv >= predicate.yThreshold;
      return predicate.quadrant === "Q1"
        ? right && top
        : predicate.quadrant === "Q2"
          ? !right && top
          : predicate.quadrant === "Q3"
            ? !right && !top
            : right && !top;
    }
    case "boolean":
      throw new Error("A boolean predicate is evaluated over populations, not single events.");
  }
}

// ── Gating-tree operations ─────────────────────────────────────────────
// Pure functions over the population list: every edit returns a new list
// and validates before it edits, so a refused edit leaves the tree
// untouched. A population's descendants move with it on reparent; deleting
// a population deletes its subtree (the UI confirms first).

function assertUniqueIds(populations: readonly FlowPopulationRef[]): void {
  const ids = new Set<string>();
  for (const p of populations) {
    if (ids.has(p.id)) throw new Error(`Duplicate population id "${p.id}".`);
    ids.add(p.id);
  }
}

function descendantsOf(populations: readonly FlowPopulationRef[], id: string): Set<string> {
  const out = new Set<string>([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const p of populations) {
      if (p.parentId !== null && out.has(p.parentId) && !out.has(p.id)) {
        out.add(p.id);
        grew = true;
      }
    }
  }
  return out;
}

/** Append a population. Refuses a duplicate id, an unknown parent, or a
 *  boolean predicate naming an unknown population. */
export function createPopulation(
  populations: readonly FlowPopulationRef[],
  population: FlowPopulationRef,
): FlowPopulationRef[] {
  if (!population.id) throw new Error("A population needs an id.");
  if (!population.name) throw new Error("A population needs a name.");
  if (populations.some((p) => p.id === population.id)) {
    throw new Error(`Duplicate population id "${population.id}".`);
  }
  if (population.parentId !== null && !populations.some((p) => p.id === population.parentId)) {
    throw new Error(`Unknown parent population "${population.parentId}".`);
  }
  if (population.predicate?.kind === "boolean") {
    for (const refId of population.predicate.populationIds) {
      if (!populations.some((p) => p.id === refId)) {
        throw new Error(`Boolean gate references unknown population "${refId}".`);
      }
    }
  }
  return [...populations, { ...population, predicate: population.predicate ? { ...population.predicate } : undefined }];
}

/** Rename a population (its id never changes — gates reference ids). */
export function renamePopulation(
  populations: readonly FlowPopulationRef[],
  id: string,
  name: string,
): FlowPopulationRef[] {
  if (!name) throw new Error("A population name must not be empty.");
  if (!populations.some((p) => p.id === id)) throw new Error(`Unknown population "${id}".`);
  return populations.map((p) => (p.id === id ? { ...p, name } : p));
}

/** Move a population under a new parent (null = root). Refuses an unknown
 *  parent and a reparent into the population's own subtree (a cycle). */
export function reparentPopulation(
  populations: readonly FlowPopulationRef[],
  id: string,
  parentId: string | null,
): FlowPopulationRef[] {
  const pop = populations.find((p) => p.id === id);
  if (!pop) throw new Error(`Unknown population "${id}".`);
  if (parentId !== null && !populations.some((p) => p.id === parentId)) {
    throw new Error(`Unknown parent population "${parentId}".`);
  }
  if (parentId !== null && descendantsOf(populations, id).has(parentId)) {
    throw new Error(`Reparenting "${id}" under "${parentId}" would create a gating cycle.`);
  }
  return populations.map((p) => (p.id === id ? { ...p, parentId } : p));
}

/** Delete a population and its whole subtree. */
export function deletePopulation(populations: readonly FlowPopulationRef[], id: string): FlowPopulationRef[] {
  if (!populations.some((p) => p.id === id)) throw new Error(`Unknown population "${id}".`);
  const gone = descendantsOf(populations, id);
  return populations.filter((p) => !gone.has(p.id));
}

/** Replace a population's predicate (the gate-edit path: move/resize a
 *  gate's vertices or bounds and write the new geometry back). */
export function setPopulationPredicate(
  populations: readonly FlowPopulationRef[],
  id: string,
  predicate: FlowPopulationPredicate | undefined,
): FlowPopulationRef[] {
  if (!populations.some((p) => p.id === id)) throw new Error(`Unknown population "${id}".`);
  return populations.map((p) => {
    if (p.id !== id) return p;
    const { predicate: _, ...population } = p;
    return predicate ? { ...population, predicate } : population;
  });
}

/** Validate a whole tree: unique ids, known parents, no cycles, boolean
 *  references resolve, boolean arity. Throws on the first problem. */
export function validateGatingTree(populations: readonly FlowPopulationRef[]): void {
  assertUniqueIds(populations);
  const byId = new Map(populations.map((p) => [p.id, p]));
  for (const pop of populations) {
    if (pop.parentId !== null && !byId.has(pop.parentId)) {
      throw new Error(`Population "${pop.name}" has unknown parent "${pop.parentId}".`);
    }
    if (pop.predicate?.kind === "boolean") {
      const n = pop.predicate.populationIds.length;
      if (pop.predicate.op === "not" && n !== 1) {
        throw new Error(`Population "${pop.name}" uses NOT over ${n} populations — NOT takes exactly one.`);
      }
      if (pop.predicate.op !== "not" && n < 2) {
        throw new Error(`Population "${pop.name}" uses ${pop.predicate.op.toUpperCase()} over ${n} populations — AND / OR need at least two.`);
      }
      for (const refId of pop.predicate.populationIds) {
        if (!byId.has(refId)) throw new Error(`Population "${pop.name}" references unknown population "${refId}".`);
      }
    }
  }
  // Parent and boolean dependencies both participate in gate evaluation.
  const complete = new Set<string>();
  const visiting = new Set<string>();
  const visit = (pop: FlowPopulationRef) => {
    if (complete.has(pop.id)) return;
    if (visiting.has(pop.id)) throw new Error(`Gating cycle at population "${pop.name}".`);
    visiting.add(pop.id);
    if (pop.parentId !== null) visit(byId.get(pop.parentId)!);
    if (pop.predicate?.kind === "boolean") {
      pop.predicate.populationIds.forEach((id) => visit(byId.get(id)!));
    }
    visiting.delete(pop.id);
    complete.add(pop.id);
  };
  populations.forEach(visit);
}

// ── Gating-ML 2.0 ──────────────────────────────────────────────────────

const GATING_NS = "http://www.isac-net.org/std/Gating-ML/v2.0/gating";
const DATATYPE_NS = "http://www.isac-net.org/std/Gating-ML/v2.0/datatypes";
const TITER_NS = "https://titer.example/flow";

const xmlEscape = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xmlUnescape = (s: string): string =>
  s.replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");
const num = (v: number): string => {
  if (!Number.isFinite(v)) throw new Error("A gate coordinate must be a finite number.");
  return String(v);
};

function dimensionXml(name: string, min?: number, max?: number): string {
  const bounds =
    min !== undefined && max !== undefined
      ? ` gating:min="${num(min)}" gating:max="${num(max)}"`
      : min !== undefined
        ? ` gating:min="${num(min)}"`
        : max !== undefined
          ? ` gating:max="${num(max)}"`
          : "";
  return `<gating:dimension${bounds}><data-type:fcs-dimension data-type:name="${xmlEscape(name)}"/></gating:dimension>`;
}

function gateXml(pop: FlowPopulationRef): string {
  const parent = ` titer:parentId="${xmlEscape(pop.parentId ?? "")}"`;
  const pred = pop.predicate;
  if (!pred) return "";
  switch (pred.kind) {
    case "range":
      return `<gating:RangeGate gating:id="${xmlEscape(pop.id)}"${parent}>${dimensionXml(pred.param, pred.min, pred.max)}</gating:RangeGate>`;
    case "rect":
      return (
        `<gating:RectangleGate gating:id="${xmlEscape(pop.id)}"${parent}>` +
        `${dimensionXml(pred.xParam, pred.xMin, pred.xMax)}${dimensionXml(pred.yParam, pred.yMin, pred.yMax)}` +
        `</gating:RectangleGate>`
      );
    case "polygon": {
      const vertices = pred.vertices
        .map(
          ([x, y]) =>
            `<gating:vertex><gating:coordinate data-type:value="${num(x)}"/><gating:coordinate data-type:value="${num(y)}"/></gating:vertex>`,
        )
        .join("");
      return (
        `<gating:PolygonGate gating:id="${xmlEscape(pop.id)}"${parent}>` +
        `${dimensionXml(pred.xParam)}${dimensionXml(pred.yParam)}${vertices}</gating:PolygonGate>`
      );
    }
    case "ellipse": {
      // EllipsoidGate carries the mean + covariance matrix (Gating-ML
      // 2.0). The covariance is R·diag(rx², ry²)·Rᵀ for the rotation, so
      // the import recovers rx/ry/rotation by eigen-decomposition.
      const theta = ((pred.rotation ?? 0) * Math.PI) / 180;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const a = pred.rx * pred.rx;
      const b = pred.ry * pred.ry;
      const cxx = a * cos * cos + b * sin * sin;
      const cxy = (a - b) * cos * sin;
      const cyy = a * sin * sin + b * cos * cos;
      return (
        `<gating:EllipsoidGate gating:id="${xmlEscape(pop.id)}"${parent}>` +
        `${dimensionXml(pred.xParam)}${dimensionXml(pred.yParam)}` +
        `<gating:mean><gating:coordinate data-type:value="${num(pred.cx)}"/><gating:coordinate data-type:value="${num(pred.cy)}"/></gating:mean>` +
        `<gating:covariance-matrix><gating:row><gating:entry data-type:value="${num(cxx)}"/><gating:entry data-type:value="${num(cxy)}"/></gating:row>` +
        `<gating:row><gating:entry data-type:value="${num(cxy)}"/><gating:entry data-type:value="${num(cyy)}"/></gating:row></gating:covariance-matrix>` +
        `</gating:EllipsoidGate>`
      );
    }
    case "quadrant":
      return (
        `<gating:QuadrantGate gating:id="${xmlEscape(pop.id)}" gating:quadrant="${pred.quadrant}"${parent}>` +
        `${dimensionXml(pred.xParam)}${dimensionXml(pred.yParam)}` +
        `<gating:divider gating:value="${num(pred.xThreshold)}"><data-type:fcs-dimension data-type:name="${xmlEscape(pred.xParam)}"/></gating:divider>` +
        `<gating:divider gating:value="${num(pred.yThreshold)}"><data-type:fcs-dimension data-type:name="${xmlEscape(pred.yParam)}"/></gating:divider>` +
        `</gating:QuadrantGate>`
      );
    case "boolean": {
      const refs = pred.populationIds.map((id) => `<gating:gateReference gating:ref="${xmlEscape(id)}"/>`).join("");
      const inner =
        pred.op === "and" ? `<gating:and>${refs}</gating:and>` : pred.op === "or" ? `<gating:or>${refs}</gating:or>` : `<gating:not>${refs}</gating:not>`;
      return `<gating:BooleanGate gating:id="${xmlEscape(pop.id)}"${parent}>${inner}</gating:BooleanGate>`;
    }
  }
}

/** Export a sample's gating tree as Gating-ML 2.0 XML. The gate geometry
 *  is standard; the hierarchy + names ride the `titer:` extension (see
 *  the module header). */
export function exportGatingMl(sample: FlowSampleRef): string {
  const populations = sample.gating?.populations ?? [];
  const gates = populations.map(gateXml).filter((g) => g !== "").join("\n  ");
  const tree = populations
    .map(
      (p) =>
        `<titer:population titer:id="${xmlEscape(p.id)}" titer:name="${xmlEscape(p.name)}" titer:parentId="${xmlEscape(p.parentId ?? "")}"/>`,
    )
    .join("\n    ");
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<gating:Gating-ML xmlns:gating="${GATING_NS}" xmlns:data-type="${DATATYPE_NS}" xmlns:titer="${TITER_NS}">\n` +
    `  ${gates}\n` +
    `  <titer:tree>\n    ${tree}\n  </titer:tree>\n` +
    `</gating:Gating-ML>\n`
  );
}

// A minimal XML element tree, enough for the Gating-ML files we emit and
// read: elements, attributes, nested children. No DTD / entities /
// comments beyond `&amp; &lt; &gt; &quot;` — anything else is refused.
interface XmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: XmlElement[];
}

function parseXml(xml: string): XmlElement {
  const root: XmlElement = { tag: "", attrs: {}, children: [] };
  const stack: XmlElement[] = [root];
  const tokenRe = /<(\/?)([A-Za-z][\w:.-]*)([^>]*?)(\/?)>|([^<]+)/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRe.exec(xml)) !== null) {
    if (m[5] !== undefined) {
      const text = m[5].trim();
      if (text && !text.startsWith("?") && !text.startsWith("!")) {
        throw new Error(`Unexpected text in Gating-ML: ${JSON.stringify(text.slice(0, 40))}`);
      }
      continue;
    }
    const [, closing, tag, attrText, selfClosing] = m;
    if (tag.startsWith("?") || tag.startsWith("!")) continue;
    if (closing) {
      const top = stack.pop();
      if (!top || top.tag !== tag) throw new Error(`Mismatched closing tag </${tag}> in Gating-ML.`);
      continue;
    }
    const attrs: Record<string, string> = {};
    const attrRe = /([\w:.-]+)\s*=\s*"([^"]*)"/g;
    let a: RegExpExecArray | null;
    while ((a = attrRe.exec(attrText)) !== null) attrs[a[1]] = xmlUnescape(a[2]);
    const el: XmlElement = { tag, attrs, children: [] };
    stack[stack.length - 1].children.push(el);
    if (!selfClosing) stack.push(el);
  }
  if (stack.length !== 1) throw new Error("Unclosed element in Gating-ML.");
  const gating = root.children.find((c) => c.tag === "gating:Gating-ML");
  if (!gating) throw new Error("Not a Gating-ML document: no gating:Gating-ML root element.");
  return gating;
}

function attr(el: XmlElement, name: string): string | undefined {
  return el.attrs[name];
}

function childrenOf(el: XmlElement, tag: string): XmlElement[] {
  return el.children.filter((c) => c.tag === tag);
}

function dimensionName(dim: XmlElement): string {
  const fcs = childrenOf(dim, "data-type:fcs-dimension")[0];
  const name = fcs && attr(fcs, "data-type:name");
  if (!name) throw new Error("A Gating-ML dimension names no parameter.");
  return name;
}

/** Parse a Gating-ML number attribute: a missing or non-numeric value is
 *  refused, never half-read. The export side's `num()` throws on
 *  non-finite for the same reason — a NaN bound imports silently and
 *  then matches nothing, since NaN comparisons are always false. */
function finiteNumber(raw: string | undefined, what: string): number {
  const value = raw === undefined ? NaN : Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`${what} must be a finite number — a missing or non-numeric gate coordinate is refused, never half-read.`);
  }
  return value;
}

function gatePredicate(el: XmlElement): FlowPopulationPredicate {
  const dims = childrenOf(el, "gating:dimension");
  switch (el.tag) {
    case "gating:RangeGate": {
      const dim = dims[0];
      if (!dim) throw new Error("A RangeGate names no dimension.");
      const min = attr(dim, "gating:min");
      const max = attr(dim, "gating:max");
      return {
        kind: "range",
        param: dimensionName(dim),
        ...(min !== undefined ? { min: finiteNumber(min, "RangeGate gating:min") } : {}),
        ...(max !== undefined ? { max: finiteNumber(max, "RangeGate gating:max") } : {}),
      };
    }
    case "gating:RectangleGate": {
      if (dims.length < 2) throw new Error("A RectangleGate needs two dimensions.");
      const xMin = finiteNumber(attr(dims[0], "gating:min"), "RectangleGate x gating:min");
      const xMax = finiteNumber(attr(dims[0], "gating:max"), "RectangleGate x gating:max");
      const yMin = finiteNumber(attr(dims[1], "gating:min"), "RectangleGate y gating:min");
      const yMax = finiteNumber(attr(dims[1], "gating:max"), "RectangleGate y gating:max");
      return { kind: "rect", xParam: dimensionName(dims[0]), yParam: dimensionName(dims[1]), xMin, xMax, yMin, yMax };
    }
    case "gating:PolygonGate": {
      if (dims.length < 2) throw new Error("A PolygonGate needs two dimensions.");
      const vertices: [number, number][] = childrenOf(el, "gating:vertex").map((v) => {
        const coords = childrenOf(v, "gating:coordinate");
        if (coords.length < 2) throw new Error("A PolygonGate vertex needs two coordinates.");
        return [finiteNumber(attr(coords[0], "data-type:value"), "PolygonGate vertex x data-type:value"), finiteNumber(attr(coords[1], "data-type:value"), "PolygonGate vertex y data-type:value")] as [number, number];
      });
      if (vertices.length < 3) throw new Error("A PolygonGate needs at least 3 vertices.");
      return { kind: "polygon", xParam: dimensionName(dims[0]), yParam: dimensionName(dims[1]), vertices };
    }
    case "gating:EllipsoidGate": {
      if (dims.length < 2) throw new Error("An EllipsoidGate needs two dimensions.");
      const mean = childrenOf(el, "gating:mean")[0];
      const meanCoords = mean ? childrenOf(mean, "gating:coordinate") : [];
      if (meanCoords.length < 2) throw new Error("An EllipsoidGate needs a two-coordinate mean.");
      const rows = childrenOf(childrenOf(el, "gating:covariance-matrix")[0] ?? { tag: "", attrs: {}, children: [] }, "gating:row");
      if (rows.length < 2) throw new Error("An EllipsoidGate needs a 2x2 covariance matrix.");
      // A row with fewer than two entries would leave cxy / cyy NaN
      // (Number(undefined)) and silently import a degenerate ellipse —
      // the missing entry never passes through finiteNumber, so the
      // row arity is refused here instead.
      if (rows.some((r) => childrenOf(r, "gating:entry").length < 2)) {
        throw new Error("An EllipsoidGate covariance row needs two entries — every covariance entry must be a finite number.");
      }
      const entries = rows.map((r) => childrenOf(r, "gating:entry").map((e) => finiteNumber(attr(e, "data-type:value"), "EllipsoidGate covariance data-type:value")));
      const cxx = entries[0][0];
      const cxy = entries[0][1];
      const cyy = entries[1][1];
      // Eigen-decomposition of the 2x2 symmetric covariance: the
      // eigenvalues are rx² / ry², the eigenvector angle the rotation.
      const trace = cxx + cyy;
      const disc = Math.sqrt(Math.max(0, ((cxx - cyy) / 2) ** 2 + cxy * cxy));
      const l1 = trace / 2 + disc;
      const l2 = trace / 2 - disc;
      const theta = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      const rotation = (theta * 180) / Math.PI;
      const rx = Math.sqrt(Math.max(0, l1));
      const ry = Math.sqrt(Math.max(0, l2));
      return {
        kind: "ellipse",
        xParam: dimensionName(dims[0]),
        yParam: dimensionName(dims[1]),
        cx: finiteNumber(attr(meanCoords[0], "data-type:value"), "EllipsoidGate mean x data-type:value"),
        cy: finiteNumber(attr(meanCoords[1], "data-type:value"), "EllipsoidGate mean y data-type:value"),
        rx,
        ry,
        ...(Math.abs(rotation) > 1e-9 ? { rotation } : {}),
      };
    }
    case "gating:QuadrantGate": {
      if (dims.length < 2) throw new Error("A QuadrantGate needs two dimensions.");
      const quadrant = attr(el, "gating:quadrant");
      if (quadrant !== "Q1" && quadrant !== "Q2" && quadrant !== "Q3" && quadrant !== "Q4") {
        throw new Error("A QuadrantGate must name its quadrant (Q1–Q4).");
      }
      const dividers = childrenOf(el, "gating:divider");
      if (dividers.length < 2) throw new Error("A QuadrantGate needs two dividers.");
      return {
        kind: "quadrant",
        xParam: dimensionName(dims[0]),
        yParam: dimensionName(dims[1]),
        xThreshold: finiteNumber(attr(dividers[0], "gating:value"), "QuadrantGate x gating:value"),
        yThreshold: finiteNumber(attr(dividers[1], "gating:value"), "QuadrantGate y gating:value"),
        quadrant,
      };
    }
    case "gating:BooleanGate": {
      const opEl = el.children.find((c) => c.tag === "gating:and" || c.tag === "gating:or" || c.tag === "gating:not");
      if (!opEl) throw new Error("A BooleanGate needs an and / or / not operator.");
      const refs = childrenOf(opEl, "gating:gateReference").map((r) => {
        const ref = attr(r, "gating:ref");
        if (!ref) throw new Error("A BooleanGate reference names no gate.");
        return ref;
      });
      const op = opEl.tag === "gating:and" ? "and" : opEl.tag === "gating:or" ? "or" : "not";
      // Boolean arity is enforced here and in `validateGatingTree`
      // (the shared validator) — the other construction paths
      // (`readPredicate` in sample.ts, the MCP job-arg validation)
      // already refuse these, and the Gating-ML path was the outlier:
      // a `not` with no refs threw a raw TypeError out of
      // `resolvePopulationIndices` (`sets[0].has` on undefined), a
      // `not` with two refs silently ignored all but the first, and an
      // `and` / `or` with one ref degenerated to that one population.
      if (op === "not" && refs.length !== 1) {
        throw new Error(`A BooleanGate "not" takes exactly one gate reference (got ${refs.length}).`);
      }
      if (op !== "not" && refs.length < 2) {
        throw new Error(`A BooleanGate "${op}" needs at least two gate references (got ${refs.length}).`);
      }
      return { kind: "boolean", op, populationIds: refs };
    }
    default:
      throw new Error(`Unsupported Gating-ML gate "${el.tag.replace("gating:", "")}" — expected RectangleGate, PolygonGate, EllipsoidGate, QuadrantGate, BooleanGate or RangeGate.`);
  }
}

/** Import a Gating-ML 2.0 document into a gating tree. Gate ids become
 *  population ids; the `titer:tree` extension (when present) restores
 *  names and parents. An unknown gate element is refused, never
 *  half-read. */
export function importGatingMl(xml: string): FlowGatingRef {
  const root = parseXml(xml);
  const populations: FlowPopulationRef[] = [];
  for (const child of root.children) {
    if (child.tag === "titer:tree") continue;
    if (!child.tag.startsWith("gating:")) throw new Error(`Unknown Gating-ML element "${child.tag}".`);
    const id = attr(child, "gating:id");
    if (!id) throw new Error(`A Gating-ML gate names no id.`);
    const predicate = gatePredicate(child);
    const parentId = attr(child, "titer:parentId");
    populations.push({ id, name: id, parentId: parentId === undefined || parentId === "" ? null : parentId, predicate });
  }
  const tree = childrenOf(root, "titer:tree")[0];
  if (tree) {
    const byId = new Map(populations.map((p) => [p.id, p]));
    for (const entry of childrenOf(tree, "titer:population")) {
      const id = attr(entry, "titer:id");
      if (!id) continue;
      const name = attr(entry, "titer:name");
      const parentId = attr(entry, "titer:parentId");
      const existing = byId.get(id);
      if (existing) {
        if (name) existing.name = name;
        existing.parentId = parentId === undefined || parentId === "" ? null : parentId;
      } else {
        // A predicate-less population (e.g. the root): no gate element.
        populations.push({ id, name: name ?? id, parentId: parentId === undefined || parentId === "" ? null : parentId });
      }
    }
    // The tree block is the order of record: restore it.
    const order = childrenOf(tree, "titer:population")
      .map((e) => attr(e, "titer:id")!)
      .filter((id): id is string => typeof id === "string");
    populations.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  }
  validateGatingTree(populations);
  return { populations };
}

// ── Rust engine client ─────────────────────────────────────────────────
// The Tauri command `flow_evaluate_gates` (flow_gating.rs): vectorised
// evaluation over the Rust store's readable columns. The in-memory store
// (tests / web dev) has no Rust side — callers there use
// `resolvePopulationIndices` instead.

/** One population's Rust-side evaluation: its event count only — never
 *  event arrays. */
export interface FlowGateEvaluation {
  id: string;
  count: number;
  pctParent: number;
  pctTotal: number;
}

export async function evaluateGatesInRust(
  sampleId: string,
  populations: readonly FlowPopulationRef[],
): Promise<FlowGateEvaluation[]> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<FlowGateEvaluation[]>("flow_evaluate_gates", {
    sampleId,
    populations: populations.map((p) => ({
      id: p.id,
      name: p.name,
      parentId: p.parentId,
      predicate: p.predicate ?? null,
    })),
  });
}
