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
// Gating-ML 2.0 (ISAC standard, open): import reads the standard
// dialect and export writes it (seq 714 — see the Gating-ML section
// header for the exact coverage and the refusal rules), with one Titer
// extension namespaced under `https://titer.example/flow`: a trailing
// `<titer:tree>` block records predicate-less populations (e.g. the
// root) plus every population's display name and order. A file without
// the extension still imports — names fall back to gate ids, hierarchy
// to `gating:parent_id` — and the import returns the transform /
// compensation setup the gate coordinates assume.

import type {
  FlowCompensationRef,
  FlowGatingRef,
  FlowPopulationPredicate,
  FlowPopulationRef,
  FlowSampleRef,
  FlowTransformRef,
} from "./sample";
import { pointInPolygon } from "./stats";
import {
  FLOW_TRANSFORM_CONVENTION_CURRENT,
  FLOW_TRANSFORM_CONVENTION_LEGACY,
  applyTransformValue,
  invertTransformValue,
  resolveTransform,
  stampCurrentTransformConvention,
  transformFromRef,
} from "./transforms";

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
      // Low41: a .wsp-imported rectangle's maxima are exclusive.
      return (
        xv >= predicate.xMin &&
        (predicate.upperExclusive ? xv < predicate.xMax : xv <= predicate.xMax) &&
        yv >= predicate.yMin &&
        (predicate.upperExclusive ? yv < predicate.yMax : yv <= predicate.yMax)
      );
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
      // A repeated operand (sweep 129): the persistence reader drops
      // duplicate-operand booleans, so importing one would silently
      // widen the population to all parent events on reload.
      if (new Set(pop.predicate.populationIds).size !== n) {
        throw new Error(`Population "${pop.name}" repeats a boolean operand — each population may appear only once.`);
      }
      for (const refId of pop.predicate.populationIds) {
        if (!byId.has(refId)) throw new Error(`Population "${pop.name}" references unknown population "${refId}".`);
      }
    }
  }
  // Parent and boolean dependencies both participate in gate evaluation.
  // Sweep 134: the depth cap must measure the tree, not the traversal
  // order. Counting only the current recursion stack let a chain
  // thousands deep pass whenever populations were listed shallow-first
  // (each node completed before its child was visited, so the stack
  // never grew), while the same tree listed deep-first refused. Each
  // completed node therefore caches its true dependency depth (longest
  // parent/boolean chain below it), and a node whose true depth passes
  // the cap refuses in either order; the stack count stays as the
  // guard that stops the deep-first recursion itself.
  const complete = new Map<string, number>();
  const visiting = new Set<string>();
  const visit = (pop: FlowPopulationRef, stackDepth = 0): number => {
    const cached = complete.get(pop.id);
    if (cached !== undefined) return cached;
    // A crafted parent/boolean chain tens of thousands deep would
    // overflow the stack with a raw RangeError instead of a named
    // refusal (sweep 129); real gating trees are a few levels deep.
    if (stackDepth > 1000) throw new Error(`Gating tree nested deeper than 1000 levels at population "${pop.name}" — refused.`);
    if (visiting.has(pop.id)) throw new Error(`Gating cycle at population "${pop.name}".`);
    visiting.add(pop.id);
    let childDepth = -1;
    if (pop.parentId !== null) childDepth = Math.max(childDepth, visit(byId.get(pop.parentId)!, stackDepth + 1));
    if (pop.predicate?.kind === "boolean") {
      for (const id of pop.predicate.populationIds) {
        childDepth = Math.max(childDepth, visit(byId.get(id)!, stackDepth + 1));
      }
    }
    visiting.delete(pop.id);
    const depth = childDepth + 1;
    if (depth > 1000) throw new Error(`Gating tree nested deeper than 1000 levels at population "${pop.name}" — refused.`);
    complete.set(pop.id, depth);
    return depth;
  };
  populations.forEach((pop) => visit(pop));
}

// ── Gating-ML 2.0 ──────────────────────────────────────────────────────
//
// Import reads the standard dialect (seq 714), not only the files Titer
// writes: `data-type:custom_info` annotations, `transforms:transformation`
// definitions referenced per dimension, `transforms:spectrumMatrix`
// compensation, `gating:covarianceMatrix` + `gating:distanceSquare`,
// QuadrantGate divider values as element text with `gating:Quadrant`
// children, `gating:parent_id` hierarchy, one-dimensional RectangleGate
// range gates, open / hyper-rectangular RectangleGates, and BooleanGate
// operands with `gating:use-as-complement`. The pre-seq-714 Titer dialect
// (RangeGate, `gating:covariance-matrix`, `gating:quadrant` +
// `gating:value` attributes, `titer:parentId`) still imports.
//
// Evaluation semantics are never half-read. Titer predicates evaluate in
// ONE readable space per sample (compensated + per-parameter transformed),
// so the import returns the setup the gates assume — the per-parameter
// transforms and the compensation choice — alongside the populations, and
// a file whose gates cannot live in one readable space is refused with
// the reason: a parameter gated both compensated and uncompensated, or
// under two different transforms (or transformed in one gate and raw in
// another), a derived ratio dimension (`data-type:new-dimension` /
// `transforms:fratio`, which Titer has no derived-parameter column for),
// and a 3-D EllipsoidGate. Constructs the predicate model has no single
// shape for are expanded into equivalent populations instead: each
// `gating:Quadrant` child becomes a quadrant population, a complemented
// boolean operand becomes a synthetic NOT population, and an open or
// >2-dimensional RectangleGate becomes a boolean AND of range
// populations (exact, including the standard's half-open [min, max)
// bounds; a closed 2-D RectangleGate maps to the rect predicate, whose
// max is inclusive — the one boundary where the two models differ).
//
// Export writes the standard dialect — transformation definitions,
// a spectrumMatrix when compensation is applied, covarianceMatrix +
// distanceSquare, Quadrant children, parent_id — plus the `titer:tree`
// extension for display names, predicate-less populations and order, so
// a Titer file round-trips exactly and a standard reader sees standard
// gates with their transform / compensation references intact.

const GATING_NS = "http://www.isac-net.org/std/Gating-ML/v2.0/gating";
const TRANSFORMS_NS = "http://www.isac-net.org/std/Gating-ML/v2.0/transformations";
const DATATYPE_NS = "http://www.isac-net.org/std/Gating-ML/v2.0/datatypes";
const TITER_NS = "https://titer.example/flow";

/** The compensation a Gating-ML file's gates assume. `matrix` carries
 *  the spectrumMatrix as a Titer compensation record (fluorochromes are
 *  the detector parameter names the compensated columns land in — a
 *  dimension naming fluorochrome i gates on detector i's readable
 *  column); `fcs` means the FCS file's own spillover must be applied;
 *  `uncompensated` / `unspecified` mean the gates read raw columns.
 *  `fcs` may carry `uncompensatedParams`: scatter/Time parameters the
 *  file gates uncompensated alongside FCS-compensated gates (Low37).
 *  Scatter/Time are never compensated by convention, but a file's
 *  $SPILLOVER can still list one — the sample-binding step MUST check
 *  the actual spillover channels against this list before applying
 *  the setup, and refuse the mix on any overlap, because applying
 *  that spillover would move the uncompensated gate. */
export type GatingMlCompensation =
  | { kind: "unspecified" }
  | { kind: "uncompensated" }
  | { kind: "fcs"; uncompensatedParams?: string[] }
  | { kind: "matrix"; compensation: FlowCompensationRef };

/** A Gating-ML import: the gating tree plus the readable-space setup
 *  (per-parameter transforms + compensation) the gate coordinates are
 *  expressed in. Apply the setup to the sample before evaluating the
 *  populations, or the gates select different events than the file
 *  specifies. */
export interface GatingMlImport extends FlowGatingRef {
  transforms: FlowTransformRef[];
  compensation: GatingMlCompensation;
  /** Non-fatal notes: definitions no gate dimension referenced, so
   *  they were not imported (a gateless parameter's transform). */
  warnings: string[];
}

const xmlEscape = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const xmlUnescape = (s: string): string => {
  // A numeric reference past U+10FFFF (or a lone surrogate) is refused
  // with the module's own error — String.fromCodePoint would throw a
  // raw RangeError that reads as an unhandled crash, not a bad file.
  const codePoint = (digits: string, radix: number): string => {
    const cp = parseInt(digits, radix);
    if (!Number.isInteger(cp) || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
      throw new Error(
        `Invalid numeric character reference "&#${radix === 16 ? "x" : ""}${digits};" in Gating-ML — not a valid Unicode code point.`,
      );
    }
    return String.fromCodePoint(cp);
  };
  // One pass: text a replacement generates must never be decoded again
  // (`&#x26;#55296;` is a literal `&#55296;` after decoding `&#x26;`,
  // not a surrogate reference). The chained replaces decoded twice.
  return s.replace(/&(#x[0-9a-fA-F]+|#\d+|quot|apos|gt|lt|amp);/g, (_, body: string) => {
    switch (body) {
      case "quot":
        return '"';
      case "apos":
        return "'";
      case "gt":
        return ">";
      case "lt":
        return "<";
      case "amp":
        return "&";
      default:
        return body.startsWith("#x") ? codePoint(body.slice(2), 16) : codePoint(body.slice(1), 10);
    }
  });
};
const num = (v: number): string => {
  if (!Number.isFinite(v)) throw new Error("A gate coordinate must be a finite number.");
  return String(v);
};

/** Scatter / Time channels are never compensated (the workspace writer's
 *  rule, mirrored here): an uncompensated gate on one of them can share a
 *  readable space with compensated fluorescence gates. */
function isScatterOrTime(param: string): boolean {
  return param.startsWith("FSC-") || param.startsWith("SSC-") || param.startsWith("Time");
}

// ── Export ─────────────────────────────────────────────────────────────

interface ExportSetup {
  /** Parameter → transformation definition id. */
  transformIdByParam: Map<string, string>;
  /** The compensation-ref for a parameter's dimension. */
  compensationRefFor: (param: string) => string;
  /** Definition elements (transformations + spectrumMatrix), in order. */
  definitions: string[];
  /** Detector (Titer record) name → the distinct fluorochrome alias the
   *  spectrumMatrix declares for it (Gating-ML §4.1: the fluorochrome and
   *  detector lists are disjoint; dimensions naming a compensated
   *  parameter carry the alias, in matrix row order). */
  fluorAliasByParam: Map<string, string>;
  /** Gate coordinate on a parameter, converted into the CURRENT
   *  convention space the exported standard definition declares
   *  (sweep 131): identity except for a legacy logicle/hyperlog,
   *  whose saved bounds live in the unreflected space. */
  convertCoord: (param: string, y: number) => number;
}

function exportSetup(sample: FlowSampleRef): ExportSetup {
  const definitions: string[] = [];
  const transformIdByParam = new Map<string, string>();
  const idByKey = new Map<string, string>();
  // Every id emitted so far (plus the spectrumMatrix id below): the
  // generated id carries base/floor — two log transforms differing
  // only there must not share an id — and sanitisation can still
  // collide (1.5 vs 1_5), so uniquify against this set.
  const usedIds = new Set<string>(["TiterCompensation"]);
  const convertByParam = new Map<string, (y: number) => number>();
  for (const ref of sample.transforms ?? []) {
    const resolved = transformFromRef(ref);
    // Sweep 131: a legacy-convention transform exported as the plain
    // standard definition silently re-read its gate bounds in the
    // reflected (current) space — a saved legacy bound below the
    // reflection point moved by orders of magnitude in data space.
    // The standard definition IS the current convention, so convert
    // every exported coordinate (bounds, vertices, thresholds, ellipse
    // centre — see gateXml) from legacy to current space instead:
    // y_current = current(invert_legacy(y_legacy)), identity at/above
    // the reflection point x1 = (A+W)/(M+A) and for every other kind.
    // Output bounds are display coordinates too, so they convert the
    // same way (unbounded copies, so neither clamp double-applies).
    const legacy =
      resolved.convention === FLOW_TRANSFORM_CONVENTION_LEGACY &&
      (resolved.kind === "logicle" || resolved.kind === "hyperlog");
    const convert = (y: number): number => {
      if (!legacy) return y;
      const x1 = (resolved.A + resolved.W) / (resolved.M + resolved.A);
      if (!(y < x1)) return y;
      const unbounded = { ...resolved, boundMin: undefined, boundMax: undefined };
      return applyTransformValue(
        { ...unbounded, convention: FLOW_TRANSFORM_CONVENTION_CURRENT },
        invertTransformValue(unbounded, y),
      );
    };
    convertByParam.set(ref.parameter, convert);
    const t = {
      ...resolved,
      convention: FLOW_TRANSFORM_CONVENTION_CURRENT,
      ...(resolved.boundMin !== undefined ? { boundMin: convert(resolved.boundMin) } : {}),
      ...(resolved.boundMax !== undefined ? { boundMax: convert(resolved.boundMax) } : {}),
    };
    const key = [t.kind, t.T, t.W, t.M, t.A, t.base, t.floor, t.convention ?? "", t.boundMin ?? "", t.boundMax ?? ""].join("|");
    let id = idByKey.get(key);
    if (!id) {
      const boundsId =
        t.boundMin !== undefined || t.boundMax !== undefined ? `_${t.boundMin ?? ""}_${t.boundMax ?? ""}` : "";
      const baseId = `Titer_${t.kind}_${t.T}_${t.W}_${t.M}_${t.A}_${t.base}_${t.floor}${boundsId}`.replace(
        /[^A-Za-z0-9_.-]/g,
        "_",
      );
      id = baseId;
      for (let n = 2; usedIds.has(id); n++) id = `${baseId}_${n}`;
      usedIds.add(id);
      idByKey.set(key, id);
      const bounds =
        `${t.boundMin !== undefined ? ` transforms:boundMin="${num(t.boundMin)}"` : ""}` +
        `${t.boundMax !== undefined ? ` transforms:boundMax="${num(t.boundMax)}"` : ""}`;
      const inner =
        t.kind === "logicle"
          ? `<transforms:logicle transforms:T="${num(t.T)}" transforms:W="${num(t.W)}" transforms:M="${num(t.M)}" transforms:A="${num(t.A)}"${bounds}/>`
          : t.kind === "hyperlog"
            ? `<transforms:hyperlog transforms:T="${num(t.T)}" transforms:W="${num(t.W)}" transforms:M="${num(t.M)}" transforms:A="${num(t.A)}"${bounds}/>`
            : t.kind === "arcsinh"
              ? `<transforms:fasinh transforms:T="${num(t.T)}" transforms:M="${num(t.M)}" transforms:A="${num(t.A)}"${bounds}/>`
              : t.kind === "log"
                ? `<transforms:flog transforms:T="${num(t.T)}" transforms:M="${num(t.M)}"${t.base !== 10 ? ` titer:base="${num(t.base)}"` : ""}${t.floor !== 0 ? ` titer:floor="${num(t.floor)}"` : ""}${bounds}/>`
                : `<transforms:flin transforms:T="${num(t.T)}" transforms:A="${num(t.A)}"${bounds}/>`;
      definitions.push(`<transforms:transformation transforms:id="${xmlEscape(id)}">${inner}</transforms:transformation>`);
    }
    transformIdByParam.set(ref.parameter, id);
  }
  const comp = sample.compensation;
  const applied = comp?.applied && comp.fluorochromes.length > 0 ? comp : undefined;
  // The Titer record names its compensated columns by detector; Gating-ML
  // §4.1 requires the fluorochrome list disjoint from the detectors, so
  // each detector gets a distinct fluorochrome alias (row order kept —
  // the importer maps alias i back to detector i, and dimensions below
  // name the alias). Appending "_" until unique against both lists keeps
  // the alias off every detector name, even a detector literally called
  // "FL1_fluor".
  const fluorAliasByParam = new Map<string, string>();
  if (applied) {
    const detectors = applied.fluorochromes;
    const aliases: string[] = [];
    // Sweep 131: uniquify against EVERY parameter name, not just the
    // detectors — a non-detector parameter literally named "FL1_fluor"
    // collided with FL1's alias, and its dimension then read back as
    // the compensated FL1 column.
    const allParamNames = new Set<string>([
      ...sample.parameters.map((param) => param.name),
      ...(sample.transforms ?? []).map((ref) => ref.parameter),
    ]);
    for (const pop of sample.gating?.populations ?? []) {
      const pred = pop.predicate;
      if (!pred) continue;
      if (pred.kind === "range") allParamNames.add(pred.param);
      else if (pred.kind === "rect" || pred.kind === "polygon" || pred.kind === "ellipse" || pred.kind === "quadrant") {
        allParamNames.add(pred.xParam);
        allParamNames.add(pred.yParam);
      }
    }
    for (const f of detectors) {
      let alias = `${f}_fluor`;
      while (detectors.includes(alias) || aliases.includes(alias) || allParamNames.has(alias)) alias += "_";
      aliases.push(alias);
      fluorAliasByParam.set(f, alias);
    }
    const dimensionList = (list: string[]) =>
      list.map((f) => `<data-type:fcs-dimension data-type:name="${xmlEscape(f)}"/>`).join("");
    const spectra = applied.spillover
      .map(
        (row) =>
          `<transforms:spectrum>${row.map((v) => `<transforms:coefficient transforms:value="${num(v)}"/>`).join("")}</transforms:spectrum>`,
      )
      .join("");
    definitions.push(
      `<transforms:spectrumMatrix transforms:id="TiterCompensation" titer:source="${xmlEscape(applied.source)}">` +
        `<transforms:fluorochromes>${dimensionList(aliases)}</transforms:fluorochromes>` +
        `<transforms:detectors>${dimensionList(detectors)}</transforms:detectors>${spectra}</transforms:spectrumMatrix>`,
    );
  }
  return {
    transformIdByParam,
    compensationRefFor: (param) =>
      applied && applied.fluorochromes.includes(param) ? "TiterCompensation" : "uncompensated",
    definitions,
    fluorAliasByParam,
    convertCoord: (param, y) => convertByParam.get(param)?.(y) ?? y,
  };
}

function dimensionXml(setup: ExportSetup, name: string, min?: number, max?: number): string {
  const transformId = setup.transformIdByParam.get(name);
  const attrs =
    ` gating:compensation-ref="${xmlEscape(setup.compensationRefFor(name))}"` +
    (transformId ? ` gating:transformation-ref="${xmlEscape(transformId)}"` : "") +
    (min !== undefined ? ` gating:min="${num(setup.convertCoord(name, min))}"` : "") +
    (max !== undefined ? ` gating:max="${num(setup.convertCoord(name, max))}"` : "");
  // A compensated dimension names its fluorochrome alias (the detector
  // name is the readable column it lands in, not the dimension's name).
  const dimName = setup.fluorAliasByParam.get(name) ?? name;
  return `<gating:dimension${attrs}><data-type:fcs-dimension data-type:name="${xmlEscape(dimName)}"/></gating:dimension>`;
}

function gateXml(
  pop: FlowPopulationRef,
  setup: ExportSetup,
  takenIds: Set<string>,
  byId: Map<string, FlowPopulationRef>,
): string {
  // `parent_id` is an IDREF: it must name an emitted gate. A predicate-less
  // parent emits none (the all-events root included), so the standard
  // parent is the nearest EMITTED ancestor, or omitted when there is none;
  // the original parent stays in the `titer:tree` extension below.
  let ancestor = pop.parentId ? byId.get(pop.parentId) : undefined;
  while (ancestor && !ancestor.predicate) ancestor = ancestor.parentId ? byId.get(ancestor.parentId) : undefined;
  const parent = ancestor ? ` gating:parent_id="${xmlEscape(ancestor.id)}"` : "";
  const pred = pop.predicate;
  if (!pred) return "";
  switch (pred.kind) {
    case "range":
      return `<gating:RectangleGate gating:id="${xmlEscape(pop.id)}"${parent}>${dimensionXml(setup, pred.param, pred.min, pred.max)}</gating:RectangleGate>`;
    case "rect":
      // Low41 residual: Gating-ML dimension maxima carry no exclusivity
      // marker in this writer, so a .wsp-imported exclusive rect exports
      // at its numeric max and re-reads inclusive. The .wsp writer
      // (workspace.ts) round-trips the exclusivity exactly.
      return (
        `<gating:RectangleGate gating:id="${xmlEscape(pop.id)}"${parent}>` +
        `${dimensionXml(setup, pred.xParam, pred.xMin, pred.xMax)}${dimensionXml(setup, pred.yParam, pred.yMin, pred.yMax)}` +
        `</gating:RectangleGate>`
      );
    case "polygon": {
      const vertices = pred.vertices
        .map(
          ([x, y]) =>
            `<gating:vertex><gating:coordinate data-type:value="${num(setup.convertCoord(pred.xParam, x))}"/><gating:coordinate data-type:value="${num(setup.convertCoord(pred.yParam, y))}"/></gating:vertex>`,
        )
        .join("");
      return (
        `<gating:PolygonGate gating:id="${xmlEscape(pop.id)}"${parent}>` +
        `${dimensionXml(setup, pred.xParam)}${dimensionXml(setup, pred.yParam)}${vertices}</gating:PolygonGate>`
      );
    }
    case "ellipse": {
      // EllipsoidGate carries the mean + covarianceMatrix +
      // distanceSquare (Gating-ML 2.0). The covariance is
      // R·diag(rx², ry²)·Rᵀ for the rotation, so the import recovers
      // rx/ry/rotation by eigen-decomposition.
      const theta = ((pred.rotation ?? 0) * Math.PI) / 180;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const a = pred.rx * pred.rx;
      const b = pred.ry * pred.ry;
      // Sweep 131: the centre converts legacy→current like every
      // other coordinate; the covariance follows by the conversion's
      // Jacobian at the centre (diag(sx, sy) · cov · diag(sx, sy)) —
      // exact for the identity conversion, first-order where the
      // reflection bends the axis.
      const scaleAt = (param: string, y: number): number => {
        const h = 1e-7 * Math.max(1, Math.abs(y));
        if (setup.convertCoord(param, y + h) === y + h && setup.convertCoord(param, y - h) === y - h) return 1;
        const scale = (setup.convertCoord(param, y + h) - setup.convertCoord(param, y - h)) / (2 * h);
        return Number.isFinite(scale) && scale > 0 ? scale : 1;
      };
      const sx = scaleAt(pred.xParam, pred.cx);
      const sy = scaleAt(pred.yParam, pred.cy);
      const cxx = (a * cos * cos + b * sin * sin) * sx * sx;
      const cxy = (a - b) * cos * sin * sx * sy;
      const cyy = (a * sin * sin + b * cos * cos) * sy * sy;
      return (
        `<gating:EllipsoidGate gating:id="${xmlEscape(pop.id)}"${parent}>` +
        `${dimensionXml(setup, pred.xParam)}${dimensionXml(setup, pred.yParam)}` +
        `<gating:mean><gating:coordinate data-type:value="${num(setup.convertCoord(pred.xParam, pred.cx))}"/><gating:coordinate data-type:value="${num(setup.convertCoord(pred.yParam, pred.cy))}"/></gating:mean>` +
        `<gating:covarianceMatrix><gating:row><gating:entry data-type:value="${num(cxx)}"/><gating:entry data-type:value="${num(cxy)}"/></gating:row>` +
        `<gating:row><gating:entry data-type:value="${num(cxy)}"/><gating:entry data-type:value="${num(cyy)}"/></gating:row></gating:covarianceMatrix>` +
        `<gating:distanceSquare data-type:value="1"/>` +
        `</gating:EllipsoidGate>`
      );
    }
    case "quadrant": {
      // Standard form: two dividers (values as element text) and one
      // Quadrant child for the selected quadrant. The child carries the
      // population id; the gate element gets a derived id.
      let gateId = `${pop.id}__quadrantGate`;
      while (takenIds.has(gateId)) gateId += "_";
      const xAbove = pred.quadrant === "Q1" || pred.quadrant === "Q4";
      const yAbove = pred.quadrant === "Q1" || pred.quadrant === "Q2";
      const location = (threshold: number, above: boolean) => {
        const step = Math.abs(threshold) * 0.01 || 0.01;
        return num(threshold + (above ? step : -step));
      };
      const divider = (axis: string, param: string, threshold: number) => {
        const transformId = setup.transformIdByParam.get(param);
        const attrs =
          ` gating:id="${xmlEscape(`${pop.id}__${axis}`)}"` +
          ` gating:compensation-ref="${xmlEscape(setup.compensationRefFor(param))}"` +
          (transformId ? ` gating:transformation-ref="${xmlEscape(transformId)}"` : "");
        return (
          `<gating:divider${attrs}>` +
          `<data-type:fcs-dimension data-type:name="${xmlEscape(setup.fluorAliasByParam.get(param) ?? param)}"/>` +
          `<gating:value>${num(threshold)}</gating:value></gating:divider>`
        );
      };
      const xThreshold = setup.convertCoord(pred.xParam, pred.xThreshold);
      const yThreshold = setup.convertCoord(pred.yParam, pred.yThreshold);
      return (
        `<gating:QuadrantGate gating:id="${xmlEscape(gateId)}"${parent}>` +
        divider("x", pred.xParam, xThreshold) +
        divider("y", pred.yParam, yThreshold) +
        `<gating:Quadrant gating:id="${xmlEscape(pop.id)}">` +
        `<gating:position gating:divider_ref="${xmlEscape(`${pop.id}__x`)}" gating:location="${location(xThreshold, xAbove)}"/>` +
        `<gating:position gating:divider_ref="${xmlEscape(`${pop.id}__y`)}" gating:location="${location(yThreshold, yAbove)}"/>` +
        `</gating:Quadrant></gating:QuadrantGate>`
      );
    }
    case "boolean": {
      const refs = pred.populationIds.map((id) => `<gating:gateReference gating:ref="${xmlEscape(id)}"/>`).join("");
      const inner =
        pred.op === "and" ? `<gating:and>${refs}</gating:and>` : pred.op === "or" ? `<gating:or>${refs}</gating:or>` : `<gating:not>${refs}</gating:not>`;
      return `<gating:BooleanGate gating:id="${xmlEscape(pop.id)}"${parent}>${inner}</gating:BooleanGate>`;
    }
  }
}

/** Export a sample's gating tree as Gating-ML 2.0 XML in the standard
 *  dialect (see the section header), with the sample's transforms and
 *  applied compensation declared so the gate coordinates keep their
 *  meaning, plus the `titer:tree` extension for names, predicate-less
 *  populations and order. */
export function exportGatingMl(sample: FlowSampleRef): string {
  const populations = sample.gating?.populations ?? [];
  const setup = exportSetup(sample);
  const takenIds = new Set(populations.map((p) => p.id));
  const byId = new Map(populations.map((p) => [p.id, p] as const));
  const gates = populations.map((p) => gateXml(p, setup, takenIds, byId)).filter((g) => g !== "").join("\n  ");
  const tree = populations
    .map(
      (p) =>
        `<titer:population titer:id="${xmlEscape(p.id)}" titer:name="${xmlEscape(p.name)}" titer:parentId="${xmlEscape(p.parentId ?? "")}"/>`,
    )
    .join("\n    ");
  return (
    `<?xml version="1.0" encoding="UTF-8"?>\n` +
    `<gating:Gating-ML xmlns:gating="${GATING_NS}" xmlns:transforms="${TRANSFORMS_NS}" xmlns:data-type="${DATATYPE_NS}" xmlns:titer="${TITER_NS}">\n` +
    (setup.definitions.length ? `  ${setup.definitions.join("\n  ")}\n` : "") +
    `  ${gates}\n` +
    // The schema permits custom content only through
    // `data-type:custom_info`, never as an arbitrary root child — the
    // extension lives inside it (the importer still reads the legacy
    // bare placement below).
    `  <data-type:custom_info><titer:tree>\n    ${tree}\n  </titer:tree></data-type:custom_info>\n` +
    `</gating:Gating-ML>\n`
  );
}

// ── Import ─────────────────────────────────────────────────────────────

// A minimal XML element tree, enough for Gating-ML documents: elements,
// attributes (either quote style), nested children, direct text (divider
// values, custom_info annotations), comments, CDATA and processing
// instructions. Namespace prefixes are canonicalised from the root's
// xmlns declarations, so a file binding the gating URI to another prefix
// (or as the default namespace) reads the same.
interface XmlElement {
  tag: string;
  attrs: Record<string, string>;
  children: XmlElement[];
  text: string;
}

/** Comments stripped and CDATA escaped in one context-aware pass:
 *  a `<!--` inside CDATA (or `]]>` inside a comment) is text, not a
 *  delimiter — two sequential regex passes mistook the CDATA-content
 *  marker for a comment start and ate the section's terminator.
 *  Processing instructions copy verbatim (the tokenizer skips them),
 *  and element tags copy through their closing `>` quote-aware, so a
 *  marker inside an attribute value is never read as markup either.
 *  An unterminated span copies the rest raw — the anchored tokenizer
 *  below refuses it as malformed, as before. */
function stripCommentsAndEscapeCdata(xml: string): string {
  let out = "";
  let i = 0;
  while (i < xml.length) {
    const lt = xml.indexOf("<", i);
    if (lt < 0) {
      out += xml.slice(i);
      break;
    }
    if (xml.startsWith("<!--", lt)) {
      const end = xml.indexOf("-->", lt + 4);
      if (end < 0) {
        out += xml.slice(i);
        break;
      }
      out += xml.slice(i, lt);
      i = end + 3;
    } else if (xml.startsWith("<![CDATA[", lt)) {
      const end = xml.indexOf("]]>", lt + 9);
      if (end < 0) {
        out += xml.slice(i);
        break;
      }
      out += xml.slice(i, lt) + xmlEscape(xml.slice(lt + 9, end));
      i = end + 3;
    } else if (xml.startsWith("<?", lt)) {
      const end = xml.indexOf("?>", lt + 2);
      if (end < 0) {
        out += xml.slice(i);
        break;
      }
      out += xml.slice(i, end + 2);
      i = end + 2;
    } else {
      // An element tag (or doctype): copy through its `>`, honoring
      // quoted attribute values, so markers inside them stay literal.
      let j = lt + 1;
      let quote = "";
      while (j < xml.length) {
        const c = xml[j];
        if (quote) {
          if (c === quote) quote = "";
        } else if (c === '"' || c === "'") {
          quote = c;
        } else if (c === ">") {
          j++;
          break;
        }
        j++;
      }
      out += xml.slice(i, j);
      i = j;
    }
  }
  return out;
}

function parseXml(xml: string): XmlElement {
  const cleaned = stripCommentsAndEscapeCdata(xml);
  const root: XmlElement = { tag: "", attrs: {}, children: [], text: "" };
  const stack: XmlElement[] = [root];
  // XML names are Unicode (seq 898, CodeRabbit Low #200): an NCName
  // starts with a letter or "_" and continues with letters, marks,
  // digits, "_", "-" or "."; a QName is an NCName optionally prefixed
  // by one NCName and a single ":". The ASCII-only pattern refused
  // valid files carrying e.g. <données café="oui"> as malformed.
  // Sweep 146: ":" is not a name-start char here — the seq-898 pattern
  // admitted <:RectangleGate> / :id, which namespace canonicalisation
  // then rewrote through the default namespace into a real
  // gating:RectangleGate / gating:id, and a:b:c / gating: names the
  // collector silently ignored. Token continuity (below) refuses
  // those and genuinely invalid names like <1bad> as malformed.
  const ncName = String.raw`[\p{L}_][\p{L}\p{M}\p{N}_.-]*`;
  const xmlName = String.raw`(?:${ncName}:)?${ncName}`;
  const tokenRe = new RegExp(
    String.raw`<\?[\s\S]*?\?>|<!DOCTYPE[^>]*>|<(\/?)(${xmlName})((?:\s+${xmlName}\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)`,
    "gu",
  );
  let m: RegExpExecArray | null;
  // Tokenisation is anchored: every match must start exactly where
  // the previous one ended. Without this the regex advances past
  // malformed markup (an unquoted attribute, a valueless attribute, a
  // stray "<") and the import succeeds with that gate silently
  // missing — half-read, against this module's contract.
  let expectedAt = 0;
  while ((m = tokenRe.exec(cleaned)) !== null) {
    if (m.index !== expectedAt) {
      throw new Error(
        `Malformed XML in Gating-ML at offset ${expectedAt}: ${JSON.stringify(cleaned.slice(expectedAt, expectedAt + 40))} — refused, never half-read.`,
      );
    }
    expectedAt = tokenRe.lastIndex;
    if (m[5] !== undefined) {
      stack[stack.length - 1].text += xmlUnescape(m[5]);
      continue;
    }
    if (m[2] === undefined) continue; // processing instruction / doctype
    const [, closing, tag, attrText, selfClosing] = m;
    if (closing) {
      const top = stack.pop();
      if (!top || top.tag !== tag) throw new Error(`Mismatched closing tag </${tag}> in Gating-ML.`);
      continue;
    }
    // Sweep 146: null-prototype, so an attribute literally named
    // "__proto__" is stored (and its duplicate refused below) instead
    // of vanishing into the Object.prototype setter.
    const attrs: Record<string, string> = Object.create(null) as Record<string, string>;
    const attrRe = new RegExp(String.raw`(${xmlName})\s*=\s*(?:"([^"]*)"|'([^']*)')`, "gu");
    let a: RegExpExecArray | null;
    while ((a = attrRe.exec(attrText)) !== null) {
      if (Object.hasOwn(attrs, a[1])) {
        throw new Error(`Duplicate attribute "${a[1]}" on <${tag}> in Gating-ML — refused, never half-read.`);
      }
      attrs[a[1]] = xmlUnescape(a[2] ?? a[3] ?? "");
    }
    const el: XmlElement = { tag, attrs, children: [], text: "" };
    stack[stack.length - 1].children.push(el);
    if (!selfClosing) {
      // Depth cap (sweep 129, mirroring pzfx's 200): the namespace
      // walk and the gate collect below recurse over this tree, so a
      // wrapper nested tens of thousands deep must refuse by name
      // here instead of overflowing the stack there.
      if (stack.length > 200) {
        throw new Error("Gating-ML nested deeper than 200 levels — refused, never half-read.");
      }
      stack.push(el);
    }
  }
  if (expectedAt !== cleaned.length) {
    throw new Error(
      `Malformed XML in Gating-ML at offset ${expectedAt}: ${JSON.stringify(cleaned.slice(expectedAt, expectedAt + 40))} — refused, never half-read.`,
    );
  }
  if (stack.length !== 1) throw new Error("Unclosed element in Gating-ML.");
  if (root.text.trim()) throw new Error("Unexpected text outside the Gating-ML root element.");
  const gating = root.children[0];
  if (!gating || root.children.length !== 1) {
    throw new Error("Not a Gating-ML document: no single root element.");
  }
  // Canonicalise namespace prefixes in scope: each element's own
  // xmlns declarations extend or rebind the map for its subtree (a
  // gate declaring `xmlns:g` and using `g:RectangleGate` resolves
  // there, not only against the root's declarations). The default
  // namespace applies to element names, never to unprefixed
  // attributes — XML's own rule.
  const CANONICAL_NS = new Map<string, string>([
    [GATING_NS, "gating"],
    [TRANSFORMS_NS, "transforms"],
    [DATATYPE_NS, "data-type"],
    [TITER_NS, "titer"],
  ]);
  const walk = (el: XmlElement, scope: Map<string, string | null>) => {
    const local = new Map(scope);
    for (const [name, uri] of Object.entries(el.attrs)) {
      if (name !== "xmlns" && !name.startsWith("xmlns:")) continue;
      const prefix = name === "xmlns" ? "" : name.slice("xmlns:".length);
      const canonical = CANONICAL_NS.get(uri);
      // Sweep 131: rebinding a prefix to a NON-canonical URI must
      // unbind the outer canonical binding for this subtree — keeping
      // it canonicalised e.g. <g:RectangleGate> under
      // xmlns:g="http://example.invalid" as a gating gate.
      // Seq 924: record the foreign binding (null), do not just
      // delete it — deleting left the RAW name in place, so a gate
      // rebinding its own prefix (<gating:RectangleGate
      // xmlns:gating="http://example.invalid">) still read as
      // "gating:RectangleGate" to the collector and imported. A
      // foreign-bound name gets a sentinel prefix no collector
      // matches; a merely unbound prefix keeps the legacy leniency.
      local.set(prefix, canonical ?? null);
    }
    const elementName = (name: string): string => {
      const at = name.indexOf(":");
      if (at < 0) {
        const canonical = local.get("");
        if (canonical) return `${canonical}:${name}`;
        return local.has("") ? `\0foreign:${name}` : name;
      }
      const prefix = name.slice(0, at);
      const canonical = local.get(prefix);
      if (canonical) return `${canonical}:${name.slice(at + 1)}`;
      return local.has(prefix) ? `\0foreign:${name}` : name;
    };
    const attributeName = (name: string): string => {
      const at = name.indexOf(":");
      if (at < 0) return name;
      const prefix = name.slice(0, at);
      const canonical = local.get(prefix);
      if (canonical) return `${canonical}:${name.slice(at + 1)}`;
      return local.has(prefix) ? `\0foreign:${name}` : name;
    };
    el.tag = elementName(el.tag);
    // Two prefixes bound to one canonical URI (gating:id + g:id)
    // canonicalise to the same name: refuse like the raw duplicate
    // check in tokenisation, never silently keep the last value.
    const canonicalAttrs: Record<string, string> = Object.create(null) as Record<string, string>;
    for (const [k, v] of Object.entries(el.attrs)) {
      const name = k === "xmlns" || k.startsWith("xmlns:") ? k : attributeName(k);
      if (Object.hasOwn(canonicalAttrs, name)) {
        throw new Error(
          `Duplicate attribute "${name}" on <${el.tag}> in Gating-ML — refused, never half-read.`,
        );
      }
      canonicalAttrs[name] = v;
    }
    el.attrs = canonicalAttrs;
    el.children.forEach((child) => walk(child, local));
  };
  walk(gating, new Map());
  if (gating.tag !== "gating:Gating-ML") {
    throw new Error("Not a Gating-ML document: no gating:Gating-ML root element.");
  }
  return gating;
}

function attr(el: XmlElement, name: string): string | undefined {
  return el.attrs[name];
}

function childrenOf(el: XmlElement, tag: string): XmlElement[] {
  return el.children.filter((c) => c.tag === tag);
}

/** Parse a Gating-ML number: a missing or non-numeric value is refused,
 *  never half-read. The export side's `num()` throws on non-finite for
 *  the same reason — a NaN bound imports silently and then matches
 *  nothing, since NaN comparisons are always false. */
function finiteNumber(raw: string | undefined, what: string): number {
  const value = raw === undefined || raw.trim() === "" ? NaN : Number(raw);
  if (!Number.isFinite(value)) {
    throw new Error(`${what} must be a finite number — a missing or non-numeric gate coordinate is refused, never half-read.`);
  }
  return value;
}

interface MatrixDefinition {
  id: string;
  fluorochromes: string[];
  detectors: string[];
  matrix: number[][];
  source?: string;
}

interface ImportContext {
  transformDefs: Map<string, XmlElement>;
  matrixDefs: Map<string, MatrixDefinition>;
  /** Readable parameter → compensation kind its gates assume. */
  paramComp: Map<string, "uncompensated" | "fcs" | "matrix">;
  /** Whether any dimension named a compensation-ref explicitly. An
   *  omitted ref still registers as raw below (compatibility), but an
   *  all-legacy file — no explicit ref anywhere — keeps reporting
   *  `unspecified` compensation. */
  explicitComp: boolean;
  /** Readable parameter → transform key, or "none" when gated raw. */
  paramTransform: Map<string, string>;
  transformsByParam: Map<string, FlowTransformRef>;
  /** Matrix ids actually referenced by a dimension. */
  usedMatrices: Set<string>;
  /** Transformation ids actually referenced by a dimension. */
  usedTransforms: Set<string>;
  /** Synthetic population ids already taken (complement / dimension). */
  synthetic: Map<string, string>;
  /** Every real gate/quadrant id in the file, collected before any gate
   *  is read so a synthetic id cannot collide with a later real gate. */
  reservedIds: Set<string>;
  populations: FlowPopulationRef[];
}

function parseTransformDefinition(ctx: ImportContext, id: string): { kind: FlowTransformRef["kind"]; params: Record<string, number> } {
  const el = ctx.transformDefs.get(id);
  if (!el) throw new Error(`A Gating-ML dimension references unknown transformation "${id}".`);
  const inner = el.children.find((c) => c.tag !== "data-type:custom_info");
  if (!inner) throw new Error(`Transformation "${id}" defines no transform.`);
  const number = (name: string, fallback?: number): number => {
    const raw = attr(inner, `transforms:${name}`);
    if (raw === undefined && fallback !== undefined) return fallback;
    return finiteNumber(raw, `Transformation "${id}" transforms:${name}`);
  };
  let kind: FlowTransformRef["kind"];
  let params: Record<string, number>;
  switch (inner.tag) {
    case "transforms:logicle":
      kind = "logicle";
      params = { T: number("T"), W: number("W", 0.5), M: number("M"), A: number("A", 0) };
      break;
    case "transforms:hyperlog":
      kind = "hyperlog";
      params = { T: number("T"), W: number("W", 0.5), M: number("M"), A: number("A", 0) };
      break;
    case "transforms:fasinh":
      kind = "arcsinh";
      params = { T: number("T"), M: number("M"), A: number("A", 0) };
      break;
    case "transforms:flog": {
      kind = "log";
      params = { T: number("T"), M: number("M") };
      const base = attr(inner, "titer:base");
      const floor = attr(inner, "titer:floor");
      if (base !== undefined) params.base = finiteNumber(base, `Transformation "${id}" titer:base`);
      if (floor !== undefined) {
        params.floor = finiteNumber(floor, `Transformation "${id}" titer:floor`);
      } else {
        // A standard flog carries no floor: it maps small positives to
        // negative display values (T=100, M=2, x=0.1 → -0.5), which the
        // Titer display default floor 0 would clamp away, silently
        // dropping events a gate on [-1, 0) selects. Carry a floor no
        // real value reaches instead, so the standard mapping survives;
        // Titer's own display transforms keep their 0 floor (attr above).
        params.floor = -1e308;
      }
      break;
    }
    case "transforms:flin":
      kind = "linear";
      params = { T: number("T"), A: number("A", 0) };
      break;
    case "transforms:fratio":
      throw new Error(
        `Transformation "${id}" is a ratio (transforms:fratio) — a derived parameter Titer has no column for. Refused, never half-read.`,
      );
    default:
      throw new Error(`Unsupported Gating-ML transformation "${inner.tag}" in transformation "${id}".`);
  }
  // Standard output bounds, on any kind: dropping them silently evaluated
  // a bounded flin (T=100, boundMax=1: input 200 → 1) as unbounded (→ 2),
  // flipping gate membership. They ride along in params and clamp in the
  // evaluator (transforms.ts); absent bounds stay absent.
  for (const bound of ["boundMin", "boundMax"] as const) {
    const raw = attr(inner, `transforms:${bound}`) ?? attr(inner, bound);
    if (raw !== undefined) params[bound] = finiteNumber(raw, `Transformation "${id}" transforms:${bound}`);
  }
  try {
    resolveTransform(kind, params);
  } catch (e) {
    throw new Error(`Transformation "${id}" is invalid: ${e instanceof Error ? e.message : String(e)}`);
  }
  return { kind, params };
}

/** The inverse of a square matrix (Gauss–Jordan with partial pivoting), or
 *  a refusal naming the matrix — a singular already-inverted matrix has no
 *  spillover form to hand the store. */
function invertMatrix(rows: number[][], id: string): number[][] {
  const n = rows.length;
  const aug = rows.map((row, i) => [...row, ...Array.from({ length: n }, (_, j) => (i === j ? 1 : 0))]);
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let r = col + 1; r < n; r++) if (Math.abs(aug[r][col]) > Math.abs(aug[pivot][col])) pivot = r;
    if (aug[pivot][col] === 0) throw new Error(`Compensation matrix "${id}" is singular — it cannot be un-inverted into spillover form. Refused, never half-read.`);
    [aug[col], aug[pivot]] = [aug[pivot], aug[col]];
    const d = aug[col][col];
    for (let j = 0; j < 2 * n; j++) aug[col][j] /= d;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const f = aug[r][col];
      if (f === 0) continue;
      for (let j = 0; j < 2 * n; j++) aug[r][j] -= f * aug[col][j];
    }
  }
  const inverse = aug.map((row) => row.slice(n));
  // Sweep 131: a finite but near-singular matrix can invert to
  // ±Infinity/NaN entries (a subnormal pivot reciprocates past f64) —
  // handing those to the store compensates every event to NaN.
  // Refuse by name, like the exactly-singular case above.
  if (inverse.some((row) => row.some((v) => !Number.isFinite(v)))) {
    throw new Error(
      `Compensation matrix "${id}" inverts to non-finite coefficients — it is too ill-conditioned to un-invert into spillover form. Refused, never half-read.`,
    );
  }
  return inverse;
}

function parseMatrixDefinition(el: XmlElement): MatrixDefinition {
  const id = attr(el, "transforms:id");
  if (!id) throw new Error("A Gating-ML compensation matrix names no transforms:id.");
  const dimensionNames = (container: XmlElement | undefined, what: string): string[] => {
    const names = (container?.children ?? [])
      .filter((c) => c.tag === "data-type:fcs-dimension" || c.tag === "data-type:parameter")
      .map((c) => attr(c, "data-type:name"));
    if (!names.length || names.some((n) => !n)) {
      throw new Error(`Compensation matrix "${id}" names no ${what}.`);
    }
    if (new Set(names).size !== names.length) {
      throw new Error(`Compensation matrix "${id}" repeats a ${what} name.`);
    }
    // Parameter cap before any n² allocation (sweep 129): a crafted
    // file naming tens of thousands of parameters would force ~10⁹
    // matrix cells from the name list alone. Real matrices are <100.
    if (names.length > 512) {
      throw new Error(
        `Compensation matrix "${id}" names ${names.length} ${what} — over the 512-parameter limit Titer reads. Refused.`,
      );
    }
    return names as string[];
  };
  // `matrix-inverted-already`: the coefficients are already the inverse of
  // the spillover matrix (the standard applies them directly). The store
  // expects spillover form and inverts it again, so un-invert here — a
  // coefficient of 2 with input 1 must compensate to 2, not 0.5. Ordinary
  // spillover matrices (attribute absent/false) pass through unchanged.
  const invertedRaw = attr(el, "transforms:matrix-inverted-already") ?? attr(el, "matrix-inverted-already");
  const invertedAlready = invertedRaw === "true" || invertedRaw === "1";
  if (el.tag === "transforms:spectrumMatrix") {
    const fluorochromes = dimensionNames(childrenOf(el, "transforms:fluorochromes")[0], "fluorochromes");
    const detectors = dimensionNames(childrenOf(el, "transforms:detectors")[0], "detectors");
    if (fluorochromes.length !== detectors.length) {
      throw new Error(
        `Compensation matrix "${id}" has ${fluorochromes.length} fluorochromes but ${detectors.length} detectors — Titer compensation is square.`,
      );
    }
    const rows = childrenOf(el, "transforms:spectrum").map((spectrum) =>
      childrenOf(spectrum, "transforms:coefficient").map((c) =>
        finiteNumber(attr(c, "transforms:value"), `Compensation matrix "${id}" coefficient`),
      ),
    );
    if (rows.length !== fluorochromes.length || rows.some((r) => r.length !== detectors.length)) {
      throw new Error(`Compensation matrix "${id}" is not a ${fluorochromes.length}x${detectors.length} matrix.`);
    }
    return {
      id,
      fluorochromes,
      detectors,
      matrix: invertedAlready ? invertMatrix(rows, id) : rows,
      source: attr(el, "titer:source"),
    };
  }
  // transforms:spilloverMatrix (the FlowJo .wsp form): parameters are
  // both the fluorochromes and the detectors, rows/columns named per
  // coefficient.
  const parameters = dimensionNames(childrenOf(el, "data-type:parameters")[0], "parameters");
  const matrix = parameters.map(() => parameters.map(() => NaN));
  const seenRows = new Set<string>();
  for (const rowEl of childrenOf(el, "transforms:spillover")) {
    const rowName = attr(rowEl, "data-type:parameter");
    const r = rowName ? parameters.indexOf(rowName) : -1;
    if (r < 0) throw new Error(`Compensation matrix "${id}" has a spillover row for unknown parameter "${rowName}".`);
    // Duplicate rows/coefficients refuse (sweep 129), as the WSP
    // reader already does — silently overwriting one imports a
    // plausible-looking matrix that compensates wrongly.
    if (seenRows.has(rowName!)) {
      throw new Error(`Compensation matrix "${id}" repeats the spillover row for "${rowName}".`);
    }
    seenRows.add(rowName!);
    for (const coeff of childrenOf(rowEl, "transforms:coefficient")) {
      const colName = attr(coeff, "data-type:parameter");
      const c = colName ? parameters.indexOf(colName) : -1;
      if (c < 0) throw new Error(`Compensation matrix "${id}" has a coefficient for unknown parameter "${colName}".`);
      if (Number.isFinite(matrix[r][c])) {
        throw new Error(`Compensation matrix "${id}" repeats the coefficient "${rowName}" → "${colName}".`);
      }
      matrix[r][c] = finiteNumber(attr(coeff, "transforms:value"), `Compensation matrix "${id}" coefficient`);
    }
  }
  if (matrix.some((row) => row.some((v) => !Number.isFinite(v)))) {
    throw new Error(`Compensation matrix "${id}" is missing coefficients.`);
  }
  return {
    id,
    fluorochromes: parameters,
    detectors: parameters,
    matrix: invertedAlready ? invertMatrix(matrix, id) : matrix,
    source: attr(el, "titer:source"),
  };
}

interface Dimension {
  /** The readable column the gate evaluates on. */
  param: string;
  min?: number;
  max?: number;
}

/** One gate dimension (or quadrant divider): resolve its parameter
 *  through the compensation reference, register the readable-space
 *  assumptions it makes, and refuse a parameter gated in two spaces. */
function readDimension(ctx: ImportContext, el: XmlElement, gateId: string): Dimension {
  const derived = childrenOf(el, "data-type:new-dimension")[0];
  if (derived) {
    const ref = attr(derived, "data-type:transformation-ref");
    throw new Error(
      `Gate "${gateId}" gates on a derived dimension${ref ? ` (transformation "${ref}")` : ""} — a ratio parameter Titer has no column for. Refused, never half-read.`,
    );
  }
  const fcs = childrenOf(el, "data-type:fcs-dimension")[0];
  const rawName = fcs && attr(fcs, "data-type:name");
  if (!rawName) throw new Error(`Gate "${gateId}" has a dimension naming no parameter.`);
  const compRef = attr(el, "gating:compensation-ref");
  let param = rawName;
  let compKind: "uncompensated" | "fcs" | "matrix" | undefined;
  if (compRef !== undefined) ctx.explicitComp = true;
  if (compRef === "uncompensated") {
    compKind = "uncompensated";
  } else if (compRef === "FCS") {
    compKind = "fcs";
  } else if (compRef === undefined) {
    // Legacy dimension with no compensation-ref: it gates in raw
    // space, so register it as uncompensated for the compatibility
    // checks — a second gate mapping the same parameter through a
    // matrix must conflict exactly as it would against an explicit
    // `uncompensated`. (The file-level choice still reports
    // `unspecified` when no dimension in it names a ref.)
    compKind = "uncompensated";
  } else {
    const matrix = ctx.matrixDefs.get(compRef);
    if (!matrix) throw new Error(`Gate "${gateId}" references unknown compensation matrix "${compRef}".`);
    const at = matrix.fluorochromes.indexOf(rawName);
    if (at < 0) {
      throw new Error(
        `Gate "${gateId}" gates on "${rawName}" under compensation matrix "${compRef}", which has no such fluorochrome.`,
      );
    }
    // The compensated value for fluorochrome i lands in detector i's
    // readable column (the FlowJo Comp- convention).
    param = matrix.detectors[at];
    compKind = "matrix";
    ctx.usedMatrices.add(compRef);
  }
  if (compKind) {
    const existing = ctx.paramComp.get(param);
    if (existing && existing !== compKind) {
      throw new Error(
        `Parameter "${param}" is gated both ${existing} and ${compKind} in this file — Titer gates evaluate in one readable (compensated + transformed) space, so importing it would change what its gates select. Refused, never half-read.`,
      );
    }
    ctx.paramComp.set(param, compKind);
  }
  const transformRef = attr(el, "gating:transformation-ref");
  if (transformRef !== undefined) {
    const def = parseTransformDefinition(ctx, transformRef);
    ctx.usedTransforms.add(transformRef);
    const key = `${def.kind}|${JSON.stringify(def.params)}`;
    const existing = ctx.paramTransform.get(param);
    if (existing === "none") {
      throw new Error(
        `Parameter "${param}" is gated both transformed and untransformed in this file — Titer gates evaluate in one readable (compensated + transformed) space, so importing it would change what its gates select. Refused, never half-read.`,
      );
    }
    if (existing && existing !== key) {
      throw new Error(
        `Parameter "${param}" is gated under two different transforms in this file — Titer gates evaluate in one readable (compensated + transformed) space, so importing it would change what its gates select. Refused, never half-read.`,
      );
    }
    ctx.paramTransform.set(param, key);
    if (!ctx.transformsByParam.has(param)) {
      // Imported now: stamp the current convention (bounds are
      // converted under it below), so the ref never reads back legacy.
      ctx.transformsByParam.set(
        param,
        stampCurrentTransformConvention({ parameter: param, kind: def.kind, params: def.params }),
      );
    }
  } else if (ctx.paramTransform.has(param) && ctx.paramTransform.get(param) !== "none") {
    throw new Error(
      `Parameter "${param}" is gated both transformed and untransformed in this file — Titer gates evaluate in one readable (compensated + transformed) space, so importing it would change what its gates select. Refused, never half-read.`,
    );
  } else {
    ctx.paramTransform.set(param, "none");
  }
  const min = attr(el, "gating:min");
  const max = attr(el, "gating:max");
  return {
    param,
    ...(min !== undefined ? { min: finiteNumber(min, `Gate "${gateId}" gating:min`) } : {}),
    ...(max !== undefined ? { max: finiteNumber(max, `Gate "${gateId}" gating:max`) } : {}),
  };
}

function gateParent(el: XmlElement, gateId: string): string | null {
  const standard = attr(el, "gating:parent_id");
  const legacy = attr(el, "titer:parentId");
  if (standard !== undefined && legacy !== undefined && legacy !== "" && standard !== legacy) {
    throw new Error(`Gate "${gateId}" names two different parents ("${standard}" and "${legacy}").`);
  }
  const parent = standard ?? (legacy === "" ? undefined : legacy);
  return parent === undefined || parent === "" ? null : parent;
}

/** A synthetic population id derived from `base`, uniquified against the
 *  populations already collected, the synthetic ids already minted and
 *  every real gate/quadrant id in the file (a later real gate may carry
 *  the very id this derivation would mint), and reused for the same
 *  derivation. */
function syntheticId(ctx: ImportContext, derivation: string, base: string): string {
  const existing = ctx.synthetic.get(derivation);
  if (existing) return existing;
  const taken = new Set([
    ...ctx.populations.map((p) => p.id),
    ...ctx.synthetic.values(),
    ...ctx.reservedIds,
  ]);
  let id = base;
  while (taken.has(id)) id += "_";
  ctx.synthetic.set(derivation, id);
  return id;
}

/** The next representable double toward +∞ (one ULP): a rectangle's
 *  inclusive finite max, carried into a half-open range predicate,
 *  stays inclusive at exactly that max. The WSP importer applies the
 *  same widening (wsp-reader.ts's `nextUp`). */
function nextUp(x: number): number {
  if (Number.isNaN(x) || x === Infinity) return x;
  if (x === 0) return Number.MIN_VALUE;
  const buf = new DataView(new ArrayBuffer(8));
  buf.setFloat64(0, x);
  let hi = buf.getUint32(0);
  let lo = buf.getUint32(4);
  if (x > 0) {
    lo++;
    if (lo === 0) hi++;
  } else if (lo === 0) {
    hi--;
    lo = 0xffffffff;
  } else {
    lo--;
  }
  buf.setUint32(0, hi);
  buf.setUint32(4, lo);
  return buf.getFloat64(0);
}

function readGate(ctx: ImportContext, el: XmlElement): void {
  const id = attr(el, "gating:id");
  if (!id) throw new Error(`A Gating-ML ${el.tag.replace("gating:", "")} names no gating:id.`);
  const name = attr(el, "gating:name") ?? id;
  const parentId = gateParent(el, id);
  const dims = () => childrenOf(el, "gating:dimension").map((d) => readDimension(ctx, d, id));
  switch (el.tag) {
    case "gating:RectangleGate":
    case "gating:RangeGate": {
      const dimensions = dims();
      if (!dimensions.length) throw new Error(`Gate "${id}" names no dimension.`);
      if (el.tag === "gating:RangeGate" && dimensions.length !== 1) {
        throw new Error(`RangeGate "${id}" needs exactly one dimension.`);
      }
      for (const d of dimensions) {
        if (d.min === undefined && d.max === undefined) {
          throw new Error(`Gate "${id}" has a dimension on "${d.param}" with neither gating:min nor gating:max.`);
        }
        // Inverted bounds match nothing in memory but the persistence
        // reader drops such predicates on reload, widening the
        // population to all parent events — refuse at import.
        if (d.min !== undefined && d.max !== undefined && d.min > d.max) {
          throw new Error(
            `Gate "${id}" has inverted bounds on "${d.param}" (gating:min ${d.min} > gating:max ${d.max}) — refused, never half-read.`,
          );
        }
      }
      if (dimensions.length === 1) {
        const d = dimensions[0];
        ctx.populations.push({
          id,
          name,
          parentId,
          // A RectangleGate max is inclusive where a range max is
          // half-open: widen one ULP so events exactly on the max
          // stay in. A RangeGate's own max already reads half-open.
          predicate: {
            kind: "range",
            param: d.param,
            ...(d.min !== undefined ? { min: d.min } : {}),
            ...(d.max !== undefined ? { max: el.tag === "gating:RectangleGate" ? nextUp(d.max) : d.max } : {}),
          },
        });
        return;
      }
      if (dimensions.length === 2 && dimensions.every((d) => d.min !== undefined && d.max !== undefined)) {
        const [x, y] = dimensions;
        ctx.populations.push({
          id,
          name,
          parentId,
          predicate: { kind: "rect", xParam: x.param, yParam: y.param, xMin: x.min!, xMax: x.max!, yMin: y.min!, yMax: y.max! },
        });
        return;
      }
      // Open or hyper-rectangular: a boolean AND of per-dimension range
      // populations. Rectangle maxima are inclusive where range maxima
      // are half-open, so each finite max widens one ULP.
      const operandIds = dimensions.map((d, i) => {
        const operandId = syntheticId(ctx, `rect-dim:${id}:${i}`, `${id}__dim${i + 1}`);
        ctx.populations.push({
          id: operandId,
          name: `${name} (${d.param})`,
          parentId: null,
          predicate: {
            kind: "range",
            param: d.param,
            ...(d.min !== undefined ? { min: d.min } : {}),
            ...(d.max !== undefined ? { max: nextUp(d.max) } : {}),
          },
        });
        return operandId;
      });
      ctx.populations.push({ id, name, parentId, predicate: { kind: "boolean", op: "and", populationIds: operandIds } });
      return;
    }
    case "gating:PolygonGate": {
      const dimensions = dims();
      if (dimensions.length !== 2) throw new Error(`PolygonGate "${id}" needs exactly two dimensions.`);
      const vertices: [number, number][] = childrenOf(el, "gating:vertex").map((v) => {
        const coords = childrenOf(v, "gating:coordinate");
        if (coords.length !== 2) throw new Error(`PolygonGate "${id}" has a vertex without two coordinates.`);
        return [
          finiteNumber(attr(coords[0], "data-type:value"), `PolygonGate "${id}" vertex x`),
          finiteNumber(attr(coords[1], "data-type:value"), `PolygonGate "${id}" vertex y`),
        ] as [number, number];
      });
      if (vertices.length < 3) throw new Error(`PolygonGate "${id}" needs at least 3 vertices.`);
      ctx.populations.push({
        id,
        name,
        parentId,
        predicate: { kind: "polygon", xParam: dimensions[0].param, yParam: dimensions[1].param, vertices },
      });
      return;
    }
    case "gating:EllipsoidGate": {
      const dimensions = dims();
      if (dimensions.length !== 2) {
        throw new Error(
          `EllipsoidGate "${id}" has ${dimensions.length} dimensions — only 2-D ellipsoid gates import (Titer populations are 2-D). Refused, never half-read.`,
        );
      }
      const mean = childrenOf(el, "gating:mean")[0];
      const meanCoords = mean ? childrenOf(mean, "gating:coordinate") : [];
      if (meanCoords.length !== 2) throw new Error(`EllipsoidGate "${id}" needs a two-coordinate mean.`);
      const covEl =
        childrenOf(el, "gating:covarianceMatrix")[0] ?? childrenOf(el, "gating:covariance-matrix")[0];
      const rows = covEl ? childrenOf(covEl, "gating:row") : [];
      if (rows.length !== 2 || rows.some((r) => childrenOf(r, "gating:entry").length !== 2)) {
        throw new Error(`EllipsoidGate "${id}" needs a 2x2 covariance matrix — every covariance entry must be a finite number.`);
      }
      const entries = rows.map((r) =>
        childrenOf(r, "gating:entry").map((e) => finiteNumber(attr(e, "data-type:value"), `EllipsoidGate "${id}" covariance entry`)),
      );
      const cxx = entries[0][0];
      const cxy = entries[0][1];
      const cyx = entries[1][0];
      const cyy = entries[1][1];
      // Sweep 134: the asymmetry tolerance is relative to the matrix's
      // own scale, not floored at 1 — with the floor, a covariance at
      // display scale (entries ~1e-12) could carry off-diagonals of
      // opposite signs (cxy = -cyx = 4e-13, difference 8e-13 < 1e-9)
      // and import as a rotated ellipse where the symmetric part is a
      // circle. The same scale normalises the eigen-decomposition
      // below: unscaled, cxy² underflows to 0 for subnormal entries
      // (a degenerate line reads as a circle) and the trace overflows
      // for entries near 1e308 (a finite radius refuses).
      const covScale = Math.max(Math.abs(cxx), Math.abs(cyy), Math.abs(cxy), Math.abs(cyx));
      if (Math.abs(cxy - cyx) > 1e-9 * covScale) {
        throw new Error(`EllipsoidGate "${id}" has an asymmetric covariance matrix (${cxy} vs ${cyx}).`);
      }
      const distanceEl = childrenOf(el, "gating:distanceSquare")[0];
      const distanceSquare = distanceEl
        ? finiteNumber(attr(distanceEl, "data-type:value"), `EllipsoidGate "${id}" distanceSquare`)
        : 1;
      if (distanceSquare <= 0) throw new Error(`EllipsoidGate "${id}" distanceSquare must be positive.`);
      // Eigen-decomposition of the 2x2 symmetric covariance, on the
      // scale-normalised entries (sweep 134, see covScale above): the
      // eigenvalues are (rx², ry²) / (distanceSquare · covScale), the
      // eigenvector angle the rotation. A zero matrix has covScale 0;
      // its normalised entries are NaN and l2 refuses below.
      const nxx = cxx / covScale;
      const nyy = cyy / covScale;
      const nxy = cxy / covScale;
      const trace = nxx + nyy;
      const disc = Math.sqrt(Math.max(0, ((nxx - nyy) / 2) ** 2 + nxy * nxy));
      const l1 = trace / 2 + disc;
      // l2 via det/l1, not trace/2 - disc: the subtraction cancels
      // catastrophically when ry << rx (axis-aligned 6000x300 read
      // ry=299.9999999999968, breaking exact Gating-ML round-trip).
      const l2 = l1 > 0 ? (nxx * nyy - nxy * nxy) / l1 : Number.NaN;
      if (!(l2 > 0)) throw new Error(`EllipsoidGate "${id}" covariance is not positive-definite — the ellipse is degenerate.`);
      // The eigenvector angle names the major axis; normalise it to
      // (-45, 45] by swapping the radii past 45°, so an axis-aligned
      // ellipse with ry > rx round-trips as itself instead of as
      // rx/ry swapped at 90° (same geometry, different predicate).
      let rotation = (0.5 * Math.atan2(2 * nxy, nxx - nyy) * 180) / Math.PI;
      // Radius = √λ · √covScale · √distanceSquare, multiplied
      // largest·smallest·middle so no intermediate over/underflows
      // while the radius itself is representable (λ·d and λ·covScale
      // both overflow/underflow at the extremes above). A genuinely
      // non-finite radius still refuses below.
      const radius = (lambda: number): number => {
        const factors = [Math.sqrt(lambda), Math.sqrt(covScale), Math.sqrt(distanceSquare)].sort((a, b) => b - a);
        return factors[0] * factors[2] * factors[1];
      };
      let rx = radius(l1);
      let ry = radius(l2);
      if (rotation > 45) {
        [rx, ry] = [ry, rx];
        rotation -= 90;
      } else if (rotation <= -45) {
        [rx, ry] = [ry, rx];
        rotation += 90;
      }
      // A radius past f64 (huge covariance × huge distanceSquare) is
      // still non-finite: it JSON-persists as null and the predicate
      // drops on reload, silently widening the population. Refuse.
      if (!Number.isFinite(rx) || !Number.isFinite(ry) || !Number.isFinite(rotation)) {
        throw new Error(`EllipsoidGate "${id}" covariance overflows to a non-finite ellipse — refused, never half-read.`);
      }
      ctx.populations.push({
        id,
        name,
        parentId,
        predicate: {
          kind: "ellipse",
          xParam: dimensions[0].param,
          yParam: dimensions[1].param,
          cx: finiteNumber(attr(meanCoords[0], "data-type:value"), `EllipsoidGate "${id}" mean x`),
          cy: finiteNumber(attr(meanCoords[1], "data-type:value"), `EllipsoidGate "${id}" mean y`),
          rx,
          ry,
          ...(Math.abs(rotation) > 1e-9 ? { rotation } : {}),
        },
      });
      return;
    }
    case "gating:QuadrantGate": {
      const dividers = childrenOf(el, "gating:divider");
      // One divider is standard (Gating-ML 2.0 §5.4.2): its single
      // band below converts to a plain range. The legacy dialect
      // branch further down still requires exactly two.
      if (dividers.length < 1) throw new Error(`QuadrantGate "${id}" needs at least one divider.`);
      const axes = dividers.map((divider) => {
        const dimension = readDimension(ctx, divider, id);
        const valueEls = childrenOf(divider, "gating:value");
        const raws = valueEls.length ? valueEls.map((v) => v.text.trim()) : [attr(divider, "gating:value")];
        const thresholds = raws.map((raw) => finiteNumber(raw, `QuadrantGate "${id}" divider value`));
        if (thresholds.some((v, i) => i > 0 && v <= thresholds[i - 1])) {
          throw new Error(`QuadrantGate "${id}" divider values must be strictly increasing.`);
        }
        return { dividerId: attr(divider, "gating:id"), param: dimension.param, thresholds };
      });
      const quadrants = childrenOf(el, "gating:Quadrant");
      if (!quadrants.length) {
        // Legacy Titer dialect: the selected quadrant rides an attribute.
        const quadrant = attr(el, "gating:quadrant");
        if (quadrant !== "Q1" && quadrant !== "Q2" && quadrant !== "Q3" && quadrant !== "Q4") {
          throw new Error(`QuadrantGate "${id}" has no gating:Quadrant children and names no quadrant (Q1–Q4).`);
        }
        if (axes.length !== 2 || axes.some((a) => a.thresholds.length !== 1)) {
          throw new Error(`QuadrantGate "${id}" names a quadrant but does not have two single-value dividers.`);
        }
        ctx.populations.push({
          id,
          name,
          parentId,
          predicate: {
            kind: "quadrant",
            xParam: axes[0].param,
            yParam: axes[1].param,
            xThreshold: axes[0].thresholds[0],
            yThreshold: axes[1].thresholds[0],
            quadrant,
          },
        });
        return;
      }
      for (const quadrantEl of quadrants) {
        const quadrantId = attr(quadrantEl, "gating:id");
        if (!quadrantId) throw new Error(`QuadrantGate "${id}" has a gating:Quadrant naming no gating:id.`);
        const quadrantName = attr(quadrantEl, "gating:name") ?? quadrantId;
        const positions = childrenOf(quadrantEl, "gating:position");
        if (!positions.length) throw new Error(`Quadrant "${quadrantId}" names no divider position.`);
        // Each position selects a band on its divider: below the first
        // value, between two values, or above the last.
        const bands = positions.map((position) => {
          const dividerRef = attr(position, "gating:divider_ref");
          const axis = dividerRef === undefined ? undefined : axes.find((a) => a.dividerId === dividerRef);
          if (!axis) {
            throw new Error(`Quadrant "${quadrantId}" positions on unknown divider "${dividerRef}".`);
          }
          const location = finiteNumber(attr(position, "gating:location"), `Quadrant "${quadrantId}" gating:location`);
          if (axis.thresholds.includes(location)) {
            throw new Error(`Quadrant "${quadrantId}" sits exactly on its divider — its side is undefined.`);
          }
          const band = axis.thresholds.filter((v) => location > v).length;
          return {
            axis,
            min: band > 0 ? axis.thresholds[band - 1] : undefined,
            max: band < axis.thresholds.length ? axis.thresholds[band] : undefined,
          };
        });
        // Exactly one position per divider: a missing axis would
        // otherwise import unbounded on that axis (a partial AND / 1-D
        // range), and a duplicated axis has no single band.
        if (axes.some((axis) => bands.filter((b) => b.axis === axis).length !== 1)) {
          throw new Error(
            `Quadrant "${quadrantId}" needs exactly one position on each of its ${axes.length} dividers (got ${positions.length}) — refused, never half-read.`,
          );
        }
        if (bands.length === 2 && axes.length === 2 && axes.every((a) => a.thresholds.length === 1)) {
          // The common case keeps the quadrant predicate (and its plot
          // overlay): x band then y band, in divider order.
          const byAxis = axes.map((axis) => bands.find((b) => b.axis === axis));
          if (byAxis.some((b) => !b)) throw new Error(`Quadrant "${quadrantId}" needs a position on each divider.`);
          const above = byAxis.map((b) => b!.min !== undefined);
          const quadrant = above[0] && above[1] ? "Q1" : !above[0] && above[1] ? "Q2" : !above[0] && !above[1] ? "Q3" : "Q4";
          ctx.populations.push({
            id: quadrantId,
            name: quadrantName,
            parentId,
            predicate: {
              kind: "quadrant",
              xParam: axes[0].param,
              yParam: axes[1].param,
              xThreshold: axes[0].thresholds[0],
              yThreshold: axes[1].thresholds[0],
              quadrant,
            },
          });
          continue;
        }
        // Multi-divider / banded quadrant: a boolean AND of per-divider
        // range populations — exact, half-open bands included.
        const operandIds = bands.map((band, i) => {
          const operandId = syntheticId(ctx, `quadrant-dim:${quadrantId}:${i}`, `${quadrantId}__dim${i + 1}`);
          ctx.populations.push({
            id: operandId,
            name: `${quadrantName} (${band.axis.param})`,
            parentId: null,
            predicate: {
              kind: "range",
              param: band.axis.param,
              ...(band.min !== undefined ? { min: band.min } : {}),
              ...(band.max !== undefined ? { max: band.max } : {}),
            },
          });
          return operandId;
        });
        if (operandIds.length === 1) {
          // A single-band quadrant is just its range population.
          const operand = ctx.populations.pop()!;
          ctx.populations.push({ id: quadrantId, name: quadrantName, parentId, predicate: operand.predicate });
        } else {
          ctx.populations.push({
            id: quadrantId,
            name: quadrantName,
            parentId,
            predicate: { kind: "boolean", op: "and", populationIds: operandIds },
          });
        }
      }
      return;
    }
    case "gating:BooleanGate": {
      const opEl = el.children.find((c) => c.tag === "gating:and" || c.tag === "gating:or" || c.tag === "gating:not");
      if (!opEl) throw new Error(`BooleanGate "${id}" needs an and / or / not operator.`);
      if (opEl.children.some((c) => c.tag === "gating:and" || c.tag === "gating:or" || c.tag === "gating:not")) {
        throw new Error(`BooleanGate "${id}" nests boolean operators — only flat and / or / not over gate references import.`);
      }
      const refs = childrenOf(opEl, "gating:gateReference").map((r) => {
        const ref = attr(r, "gating:ref");
        if (!ref) throw new Error(`BooleanGate "${id}" has a reference naming no gate.`);
        const complement = attr(r, "gating:use-as-complement");
        // XML Schema booleans: "1"/"0" spell the same values as
        // "true"/"false" and valid files use them.
        const complementIsTrue = complement === "true" || complement === "1";
        if (complement !== undefined && !complementIsTrue && complement !== "false" && complement !== "0") {
          throw new Error(`BooleanGate "${id}" reference "${ref}" has gating:use-as-complement="${complement}" — expected true, false, 1 or 0.`);
        }
        if (!complementIsTrue) return ref;
        const operandId = syntheticId(ctx, `complement:${ref}`, `${ref}__complement`);
        if (!ctx.populations.some((p) => p.id === operandId)) {
          ctx.populations.push({
            id: operandId,
            name: `Not ${ref}`,
            parentId: null,
            predicate: { kind: "boolean", op: "not", populationIds: [ref] },
          });
        }
        return operandId;
      });
      const op = opEl.tag === "gating:and" ? "and" : opEl.tag === "gating:or" ? "or" : "not";
      // Boolean arity is enforced here and in `validateGatingTree` (the
      // shared validator): a `not` with no refs threw a raw TypeError
      // out of `resolvePopulationIndices`, a `not` with two refs
      // silently ignored all but the first, and an `and` / `or` with
      // one ref degenerated to that one population.
      if (op === "not" && refs.length !== 1) {
        throw new Error(`A BooleanGate "not" takes exactly one gate reference (got ${refs.length}).`);
      }
      if (op !== "not" && refs.length < 2) {
        throw new Error(`A BooleanGate "${op}" needs at least two gate references (got ${refs.length}).`);
      }
      // A repeated reference — including the same complement twice,
      // which mints one synthetic id — imports a duplicate-operand
      // boolean the persistence reader drops on reload, silently
      // widening the population (sweep 129; the WSP side already
      // refuses this). validateGatingTree checks the same invariant.
      if (new Set(refs).size !== refs.length) {
        throw new Error(`BooleanGate "${id}" repeats a gate reference — each operand may appear only once.`);
      }
      ctx.populations.push({ id, name, parentId, predicate: { kind: "boolean", op, populationIds: refs } });
      return;
    }
    default:
      throw new Error(
        `Unsupported Gating-ML gate "${el.tag.replace("gating:", "")}" — expected RectangleGate, PolygonGate, EllipsoidGate, QuadrantGate or BooleanGate.`,
      );
  }
}

/** Import a Gating-ML 2.0 document: the gating tree plus the
 *  readable-space setup its coordinates assume (see the section
 *  header). Gate ids become population ids; `gating:parent_id` restores
 *  the hierarchy, and the `titer:tree` extension (when present) restores
 *  names, predicate-less populations and order. Anything Titer cannot
 *  evaluate exactly as written is refused with the reason, never
 *  half-read. */
export function importGatingMl(xml: string): GatingMlImport {
  const root = parseXml(xml);
  const ctx: ImportContext = {
    transformDefs: new Map(),
    matrixDefs: new Map(),
    paramComp: new Map(),
    explicitComp: false,
    paramTransform: new Map(),
    transformsByParam: new Map(),
    usedMatrices: new Set(),
    usedTransforms: new Set(),
    synthetic: new Map(),
    reservedIds: new Set(),
    populations: [],
  };
  const gateTags = new Set([
    "gating:RectangleGate",
    "gating:PolygonGate",
    "gating:EllipsoidGate",
    "gating:QuadrantGate",
    "gating:BooleanGate",
    "gating:RangeGate",
  ]);
  const gates: XmlElement[] = [];
  // Collect definitions and gates at any depth (a wrapper element some
  // writers emit is transparent), skipping custom_info annotations and
  // the titer:tree extension. An unknown gating:/transforms: element is
  // refused rather than silently dropped.
  const collect = (el: XmlElement) => {
    for (const child of el.children) {
      if (child.tag === "data-type:custom_info" || child.tag === "titer:tree") continue;
      if (child.tag === "transforms:transformation") {
        const defId = attr(child, "transforms:id");
        if (!defId) throw new Error("A Gating-ML transformation names no transforms:id.");
        if (ctx.transformDefs.has(defId)) throw new Error(`Duplicate transformation id "${defId}" in Gating-ML.`);
        ctx.transformDefs.set(defId, child);
      } else if (child.tag === "transforms:spectrumMatrix" || child.tag === "transforms:spilloverMatrix") {
        const matrix = parseMatrixDefinition(child);
        if (ctx.matrixDefs.has(matrix.id)) throw new Error(`Duplicate compensation matrix id "${matrix.id}" in Gating-ML.`);
        ctx.matrixDefs.set(matrix.id, matrix);
      } else if (gateTags.has(child.tag)) {
        gates.push(child);
      } else if (child.tag.startsWith("gating:") || child.tag.startsWith("transforms:")) {
        throw new Error(`Unknown Gating-ML element "${child.tag}".`);
      } else {
        collect(child);
      }
    }
  };
  collect(root);
  // Reserve every real gate/quadrant id up front: synthetic operand ids
  // minted while reading an early gate must not collide with a real
  // gate read later (e.g. open rect "a" minting "a__dim1" ahead of a
  // gate literally named "a__dim1").
  for (const gate of gates) {
    const gateId = attr(gate, "gating:id");
    if (gateId) ctx.reservedIds.add(gateId);
    for (const quadrant of childrenOf(gate, "gating:Quadrant")) {
      const quadrantId = attr(quadrant, "gating:id");
      if (quadrantId) ctx.reservedIds.add(quadrantId);
    }
  }
  // Tree-only populations too: a synthetic minted while reading an
  // early gate must not claim the id of a predicate-less population
  // the titer:tree block restores afterwards (the restore would then
  // attach that population's name/parent to the synthetic operand).
  // Sweep 131: reserve from BOTH tree placements — the legacy bare
  // root child AND the current data-type:custom_info placement the
  // exporter writes (the restore below reads both; reserving only
  // the bare one left current exports unprotected).
  const treeBlocks = [
    ...childrenOf(root, "titer:tree"),
    ...childrenOf(root, "data-type:custom_info").flatMap((ci) => childrenOf(ci, "titer:tree")),
  ];
  for (const treeBlock of treeBlocks) {
    for (const entry of childrenOf(treeBlock, "titer:population")) {
      const entryId = attr(entry, "titer:id");
      if (entryId) ctx.reservedIds.add(entryId);
    }
  }
  for (const gate of gates) readGate(ctx, gate);
  const populations = ctx.populations;

  // The compensation choice, resolved once every dimension is read.
  // No explicit compensation-ref anywhere (all-legacy file): the
  // raw registrations above only fed compatibility checks — the
  // file's own space stays unspecified.
  const compKinds = new Set(ctx.paramComp.values());
  let compensation: GatingMlCompensation;
  if (!ctx.explicitComp) {
    compensation = { kind: "unspecified" };
  } else if (compKinds.has("matrix") && compKinds.has("fcs")) {
    throw new Error(
      "This file gates some parameters under a spectrumMatrix and others under the FCS file's compensation — one readable space cannot apply both. Refused, never half-read.",
    );
  } else if (compKinds.has("matrix")) {
    if (ctx.usedMatrices.size !== 1) {
      throw new Error(
        `This file gates under ${ctx.usedMatrices.size} different compensation matrices — one readable space applies one matrix. Refused, never half-read.`,
      );
    }
    const matrix = ctx.matrixDefs.get([...ctx.usedMatrices][0])!;
    for (const [param, kind] of ctx.paramComp) {
      if (kind === "uncompensated" && matrix.detectors.includes(param)) {
        throw new Error(
          `Parameter "${param}" is gated uncompensated but compensation matrix "${matrix.id}" compensates it — one readable space cannot hold both. Refused, never half-read.`,
        );
      }
    }
    const source =
      matrix.source === "file" || matrix.source === "csv" || matrix.source === "manual" ? matrix.source : "manual";
    compensation = {
      kind: "matrix",
      compensation: { fluorochromes: matrix.detectors, spillover: matrix.matrix, source, applied: true },
    };
  } else if (compKinds.has("fcs")) {
    const uncompensatedParams: string[] = [];
    for (const [param, kind] of ctx.paramComp) {
      if (kind !== "uncompensated") continue;
      if (!isScatterOrTime(param)) {
        throw new Error(
          `Parameter "${param}" is gated uncompensated alongside FCS-compensated gates — applying the file's spillover would move it. Refused, never half-read.`,
        );
      }
      uncompensatedParams.push(param);
    }
    compensation =
      uncompensatedParams.length > 0 ? { kind: "fcs", uncompensatedParams } : { kind: "fcs" };
  } else if (compKinds.has("uncompensated")) {
    compensation = { kind: "uncompensated" };
  } else {
    compensation = { kind: "unspecified" };
  }

  // The extension under `data-type:custom_info` (current export), or the
  // legacy bare root child (exports before the schema placement).
  const tree =
    childrenOf(root, "titer:tree")[0] ??
    childrenOf(root, "data-type:custom_info").flatMap((ci) => childrenOf(ci, "titer:tree"))[0];
  if (tree) {
    const byId = new Map(populations.map((p) => [p.id, p]));
    for (const entry of childrenOf(tree, "titer:population")) {
      const entryId = attr(entry, "titer:id");
      if (!entryId) continue;
      const entryName = attr(entry, "titer:name");
      const entryParent = attr(entry, "titer:parentId");
      const existing = byId.get(entryId);
      if (existing) {
        if (entryName) existing.name = entryName;
        existing.parentId = entryParent === undefined || entryParent === "" ? null : entryParent;
      } else {
        // A predicate-less population (e.g. the root): no gate element.
        populations.push({
          id: entryId,
          name: entryName ?? entryId,
          parentId: entryParent === undefined || entryParent === "" ? null : entryParent,
        });
      }
    }
    // The tree block is the order of record for the populations it
    // names; synthetic populations (not in the tree) keep their place
    // after them, in import order.
    const order = childrenOf(tree, "titer:population")
      .map((e) => attr(e, "titer:id"))
      .filter((entryId): entryId is string => typeof entryId === "string");
    const rank = new Map(order.map((entryId, i) => [entryId, i]));
    populations.sort(
      (a, b) => (rank.get(a.id) ?? order.length) - (rank.get(b.id) ?? order.length),
    );
  }
  validateGatingTree(populations);
  // Definitions no dimension referenced (e.g. the transform of a
  // parameter no gate uses, which export writes for every parameter)
  // would vanish on round-trip with no trace; name them instead.
  const warnings: string[] = [];
  for (const defId of ctx.transformDefs.keys()) {
    if (!ctx.usedTransforms.has(defId)) {
      warnings.push(`Transformation "${defId}" is defined but no gate dimension references it — not imported.`);
    }
  }
  for (const matrixId of ctx.matrixDefs.keys()) {
    if (!ctx.usedMatrices.has(matrixId)) {
      warnings.push(`Compensation matrix "${matrixId}" is defined but no gate dimension references it — not imported.`);
    }
  }
  return { populations, transforms: [...ctx.transformsByParam.values()], compensation, warnings };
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
