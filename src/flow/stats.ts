// FlowJo track, seq 449 (F2c): per-population statistics.
//
// Pure TypeScript, no webR — the stats are closed-form over the stored
// columns, so node tests get fast, deterministic numbers (the F1a store
// stats set the precedent). Quantiles use R type 6 (h = (n+1)p, linear
// interpolation), the method Titer's descriptive statistics use for
// quartiles, so the median here is the same median the stats runner
// reports for the same values.
//
// FlowJo computes its statistics on 4096-binned values, so exact unbinned
// statistics differ from FlowJo's in the last digits. Nothing here bins.
//
// Frequencies: % parent is against the population's parent, % grandparent
// against the grandparent (the root for a direct child of the root), %
// total against all events. A population with an empty parent reads 0%,
// never NaN.

import type { TableData } from "../store/types";
import type { FlowPopulationPredicate, FlowPopulationRef } from "./sample";
import { formatFlowValue } from "./summary";

/** One parameter's statistics inside one population. Counts are the
 *  finite values in that parameter; every other field is null when there
 *  are none (an empty population), and `sd` / `cv` are null below n = 2 /
 *  at a zero mean. */
export interface PopulationParamStats {
  param: string;
  count: number;
  median: number | null;
  mean: number | null;
  geoMean: number | null;
  sd: number | null;
  cv: number | null;
  rSd: number | null;
  rCv: number | null;
  min: number | null;
  max: number | null;
  p10: number | null;
  p25: number | null;
  p75: number | null;
  p90: number | null;
}

/** One population's statistics: its size, its frequencies, and one
 *  `PopulationParamStats` per parameter, in the sample's parameter order. */
export interface PopulationStats {
  id: string;
  name: string;
  count: number;
  pctParent: number;
  pctGrandparent: number;
  pctTotal: number;
  params: PopulationParamStats[];
}

/** R type-6 quantile over an ascending array: h = (n+1)p, linear
 *  interpolation between the bracketing order statistics. */
function quantileType6(sorted: readonly number[], p: number): number {
  const n = sorted.length;
  const h = (n + 1) * p;
  if (h <= 1) return sorted[0];
  if (h >= n) return sorted[n - 1];
  const lo = Math.floor(h);
  const frac = h - lo;
  return sorted[lo - 1] * (1 - frac) + sorted[lo] * frac;
}

function statsForParam(param: string, values: readonly number[]): PopulationParamStats {
  const sorted = values.filter((v) => Number.isFinite(v)).sort((a, b) => a - b);
  const n = sorted.length;
  const none: PopulationParamStats = {
    param,
    count: 0,
    median: null,
    mean: null,
    geoMean: null,
    sd: null,
    cv: null,
    rSd: null,
    rCv: null,
    min: null,
    max: null,
    p10: null,
    p25: null,
    p75: null,
    p90: null,
  };
  if (n === 0) return none;
  let sum = 0;
  for (const v of sorted) sum += v;
  const mean = sum / n;
  // Sample SD (n-1), null below n = 2.
  let sd: number | null = null;
  if (n > 1) {
    let sq = 0;
    for (const v of sorted) {
      const d = v - mean;
      sq += d * d;
    }
    sd = Math.sqrt(sq / (n - 1));
  }
  // Geometric mean over the positive values only — flow data routinely has
  // zero or negative compensated values, so the all-positive rule R's
  // descriptive stats use would null the field on most real samples.
  // Null when no value is positive.
  let geoMean: number | null = null;
  let logSum = 0;
  let positives = 0;
  for (const v of sorted) {
    if (v > 0) {
      logSum += Math.log(v);
      positives++;
    }
  }
  if (positives > 0) geoMean = Math.exp(logSum / positives);
  const median = quantileType6(sorted, 0.5);
  // Robust SD / CV, FlowJo's definitions: half the central 68.27%
  // (p84.13 − p15.87), and 100 × robust SD / median.
  const rSd = (quantileType6(sorted, 0.8413) - quantileType6(sorted, 0.1587)) / 2;
  return {
    param,
    count: n,
    median,
    mean,
    geoMean,
    sd,
    cv: sd !== null && mean !== 0 ? (100 * sd) / mean : null,
    rSd,
    rCv: median !== 0 ? (100 * rSd) / median : null,
    min: sorted[0],
    max: sorted[n - 1],
    p10: quantileType6(sorted, 0.1),
    p25: quantileType6(sorted, 0.25),
    p75: quantileType6(sorted, 0.75),
    p90: quantileType6(sorted, 0.9),
  };
}

/** Resolve every population to its event indices. Parents resolve before
 *  their children regardless of the tree's order; an unknown parent or a
 *  cycle is refused, never silently treated as a root. A predicate filters
 *  the parent's indices: half-open [min, max) for a 1-D range — the lower
 *  bound inclusive, the upper exclusive — so a pair of gates at the same
 *  cut (CD4 ≥ 1000 / CD4 < 1000) partitions the events with no overlap and
 *  no gap; INCLUSIVE on both ends for the 2-D kinds (rect / polygon /
 *  ellipse / quadrant) — except a rect with `upperExclusive` (Low41,
 *  .wsp-imported rectangles), matching what the plot shows inside the
 *  drawn shape. A boolean predicate combines sibling populations (`and` / `or`
 *  over two or more, `not` over exactly one) and the result is intersected
 *  with the parent — a boolean child never escapes its parent. Non-finite
 *  values never pass a gate.
 *
 *  Binding rule (seq 450, F3): the columns handed in here are the store's
 *  READABLE columns — compensated + transformed, the same values the plot
 *  shows — so a gate drawn on a logicle axis selects exactly the events
 *  the plot shows inside it. The Rust engine (`flow_gating.rs`) evaluates
 *  over the same readable columns; the two sides share the pipeline. */
/** Deepest parent/boolean chain `resolvePopulationIndices` will walk
 *  (bug16-C4); deeper trees are refused by name. */
export const MAX_GATING_DEPTH = 200;

export function resolvePopulationIndices(
  columns: readonly Float32Array[],
  paramNames: readonly string[],
  populations: readonly FlowPopulationRef[],
): Map<string, number[]> {
  const total = columns.length ? columns[0].length : 0;
  const byParam = new Map(paramNames.map((name, i) => [name, columns[i]]));
  // Sweep 137: duplicate ids collapsed silently in byId (the last
  // population's predicate resolved for both) — refuse by the
  // validator's own wording, like the boolean-arity checks below,
  // since production callers reach this resolver unvalidated.
  const seenIds = new Set<string>();
  for (const pop of populations) {
    if (seenIds.has(pop.id)) throw new Error(`Duplicate population id "${pop.id}".`);
    seenIds.add(pop.id);
  }
  const byId = new Map(populations.map((p) => [p.id, p]));
  for (const pop of populations) {
    if (pop.parentId !== null && !byId.has(pop.parentId)) {
      throw new Error(`Population "${pop.name}" has unknown parent "${pop.parentId}".`);
    }
  }
  const out = new Map<string, number[]>();
  const all = Array.from({ length: total }, (_, i) => i);
  /** One event against a non-boolean predicate, on the readable columns. */
  const testPredicate = (predicate: FlowPopulationPredicate, i: number): boolean => {
    switch (predicate.kind) {
      case "range": {
        const column = byParam.get(predicate.param);
        if (!column) throw new Error(`Population gates on unknown parameter "${predicate.param}".`);
        const v = column[i];
        if (!Number.isFinite(v)) return false;
        if (predicate.min !== undefined && v < predicate.min) return false;
        if (predicate.max !== undefined && v >= predicate.max) return false;
        return true;
      }
      case "rect": {
        const x = byParam.get(predicate.xParam);
        const y = byParam.get(predicate.yParam);
        if (!x) throw new Error(`Population gates on unknown parameter "${predicate.xParam}".`);
        if (!y) throw new Error(`Population gates on unknown parameter "${predicate.yParam}".`);
        const xv = x[i];
        const yv = y[i];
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
        const x = byParam.get(predicate.xParam);
        const y = byParam.get(predicate.yParam);
        if (!x) throw new Error(`Population gates on unknown parameter "${predicate.xParam}".`);
        if (!y) throw new Error(`Population gates on unknown parameter "${predicate.yParam}".`);
        const xv = x[i];
        const yv = y[i];
        if (!Number.isFinite(xv) || !Number.isFinite(yv)) return false;
        return pointInPolygon(xv, yv, predicate.vertices);
      }
      case "ellipse": {
        const x = byParam.get(predicate.xParam);
        const y = byParam.get(predicate.yParam);
        if (!x) throw new Error(`Population gates on unknown parameter "${predicate.xParam}".`);
        if (!y) throw new Error(`Population gates on unknown parameter "${predicate.yParam}".`);
        const xv = x[i];
        const yv = y[i];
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
        const x = byParam.get(predicate.xParam);
        const y = byParam.get(predicate.yParam);
        if (!x) throw new Error(`Population gates on unknown parameter "${predicate.xParam}".`);
        if (!y) throw new Error(`Population gates on unknown parameter "${predicate.yParam}".`);
        const xv = x[i];
        const yv = y[i];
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
        // Boolean gates combine whole populations, not single events —
        // handled in `resolve` below, never here.
        throw new Error("A boolean predicate is evaluated over populations, not single events.");
    }
  };
  const resolve = (id: string, seen: readonly string[]): number[] => {
    const cached = out.get(id);
    if (cached) return cached;
    const pop = byId.get(id)!;
    if (seen.includes(id)) throw new Error(`Gating cycle at population "${pop.name}".`);
    // Bug16-C4: resolution recurses over parent / boolean-reference
    // chains. A child-first ordering of a deep tree (crafted .wsp /
    // Gating-ML) overflowed the JS stack with a cryptic RangeError;
    // refuse by name past a depth no real gating tree approaches
    // (the XML parsers' depth-cap precedent).
    if (seen.length >= MAX_GATING_DEPTH) {
      throw new Error(
        `Gating tree nested deeper than ${MAX_GATING_DEPTH} levels at population "${pop.name}".`,
      );
    }
    let indices = pop.parentId === null ? all : resolve(pop.parentId, [...seen, id]);
    if (pop.predicate) {
      if (pop.predicate.kind === "boolean") {
        // Resolve every referenced sibling (each in its own right, so a
        // referenced population's own parent still bounds it), combine
        // the masks, then intersect with this population's parent.
        // Boolean arity (Round 25): refuse by the validator's own
        // wording here too — production callers (mcp-flow stats,
        // viewer) reach this resolver without validateGatingTree, and
        // base behaviour was a raw TypeError for NOT-over-empty and
        // silent degeneration for every other bad arity.
        const operandIds = pop.predicate.populationIds;
        if (pop.predicate.op === "not" && operandIds.length !== 1) {
          throw new Error(
            `Population "${pop.name}" uses NOT over ${operandIds.length} populations — NOT takes exactly one.`,
          );
        }
        if (pop.predicate.op !== "not" && operandIds.length < 2) {
          throw new Error(
            `Population "${pop.name}" uses ${pop.predicate.op.toUpperCase()} over ${operandIds.length} populations — AND / OR need at least two.`,
          );
        }
        if (new Set(operandIds).size !== operandIds.length) {
          throw new Error(
            `Population "${pop.name}" repeats a boolean operand — each population may appear only once.`,
          );
        }
        const sets = pop.predicate.populationIds.map((refId) => {
          const ref = byId.get(refId);
          if (!ref) throw new Error(`Population "${pop.name}" references unknown population "${refId}".`);
          return new Set(resolve(refId, [...seen, id]));
        });
        const parentSet = new Set(indices);
        const inCombined = (i: number): boolean => {
          if (pop.predicate!.kind !== "boolean") return false;
          const pred = pop.predicate as Extract<FlowPopulationPredicate, { kind: "boolean" }>;
          if (pred.op === "not") return !sets[0].has(i);
          if (pred.op === "and") return sets.every((s) => s.has(i));
          return sets.some((s) => s.has(i));
        };
        indices = indices.filter((i) => parentSet.has(i) && inCombined(i));
      } else {
        indices = indices.filter((i) => testPredicate(pop.predicate!, i));
      }
    }
    out.set(id, indices);
    return indices;
  };
  for (const pop of populations) resolve(pop.id, []);
  return out;
}

/** Ray-cast point-in-polygon (even-odd rule), boundary-inclusive: a point
 *  on an edge or a vertex counts as inside — the plot shows the boundary
 *  inside the gate. Shared with the gating engine so both sides agree. */
export function pointInPolygon(x: number, y: number, vertices: readonly (readonly [number, number])[]): boolean {
  // On a vertex or on an edge: inside, without relying on the ray cast.
  for (let i = 0; i < vertices.length; i++) {
    const [x1, y1] = vertices[i];
    const [x2, y2] = vertices[(i + 1) % vertices.length];
    if (x === x1 && y === y1) return true;
    const cross = (x - x1) * (y2 - y1) - (y - y1) * (x2 - x1);
    if (cross === 0) {
      const dot = (x - x1) * (x - x2) + (y - y1) * (y - y2);
      if (dot <= 0) return true;
    }
  }
  let inside = false;
  for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
    const [xi, yi] = vertices[i];
    const [xj, yj] = vertices[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Per-population statistics over the resolved indices. `indicesById` is
 *  `resolvePopulationIndices`'s result; populations keep their input
 *  order. Percentages are against the parent, the grandparent and the
 *  whole sample. A missing ancestor uses the whole sample as its baseline. */
export function computePopulationStats(
  columns: readonly Float32Array[],
  paramNames: readonly string[],
  populations: readonly FlowPopulationRef[],
  indicesById: ReadonlyMap<string, readonly number[]>,
): PopulationStats[] {
  const total = columns[0]?.length ?? 0;
  // Sweep 137: same duplicate-id refusal as the resolver — byId
  // would otherwise report one population's parentage for both.
  const seenIds = new Set<string>();
  for (const pop of populations) {
    if (seenIds.has(pop.id)) throw new Error(`Duplicate population id "${pop.id}".`);
    seenIds.add(pop.id);
  }
  const byId = new Map(populations.map((p) => [p.id, p]));
  return populations.map((pop) => {
    const indices = indicesById.get(pop.id) ?? [];
    const parent = pop.parentId !== null ? byId.get(pop.parentId) : undefined;
    const parentCount = parent ? (indicesById.get(parent.id)?.length ?? 0) : total;
    const grandparent =
      parent?.parentId !== null && parent?.parentId !== undefined ? byId.get(parent.parentId) : undefined;
    const grandparentCount = grandparent ? (indicesById.get(grandparent.id)?.length ?? 0) : total;
    const params = paramNames.map((name, pi) => {
      const column = columns[pi];
      const values: number[] = [];
      for (const i of indices) values.push(column[i]);
      return statsForParam(name, values);
    });
    return {
      id: pop.id,
      name: pop.name,
      count: indices.length,
      pctParent: parentCount === 0 ? 0 : (100 * indices.length) / parentCount,
      pctGrandparent: grandparentCount === 0 ? 0 : (100 * indices.length) / grandparentCount,
      pctTotal: total === 0 ? 0 : (100 * indices.length) / total,
      params,
    };
  });
}

const STAT_LABELS = [
  "median",
  "mean",
  "geo mean",
  "SD",
  "CV %",
  "robust SD",
  "robust CV %",
  "min",
  "max",
  "p10",
  "p25",
  "p75",
  "p90",
] as const;

type StatField = "median" | "mean" | "geoMean" | "sd" | "cv" | "rSd" | "rCv" | "min" | "max" | "p10" | "p25" | "p75" | "p90";
const STAT_FIELDS: StatField[] = [
  "median",
  "mean",
  "geoMean",
  "sd",
  "cv",
  "rSd",
  "rCv",
  "min",
  "max",
  "p10",
  "p25",
  "p75",
  "p90",
];

/** The stats as an ordinary table: one row per population, the population
 *  name, frequencies and event count first, then a thirteen-column block
 *  per parameter. Values read through `formatFlowValue` (six significant
 *  figures), the same bridge the summary table uses — a stats table is
 *  read by eye and by the stats runner, not bit-compared. */
export function buildPopulationStatsTable(
  stats: readonly PopulationStats[],
  paramNames: readonly string[],
): TableData {
  const columns = [
    "Population",
    "% Parent",
    "% Grandparent",
    "% Total",
    "Events",
    ...paramNames.flatMap((name) => STAT_LABELS.map((label) => `${name} ${label}`)),
  ];
  const rows = stats.map((pop) => {
    const byParam = new Map(pop.params.map((p) => [p.param, p]));
    return [
      pop.name,
      formatFlowValue(pop.pctParent),
      formatFlowValue(pop.pctGrandparent),
      formatFlowValue(pop.pctTotal),
      String(pop.count),
      ...paramNames.flatMap((name) => {
        const s = byParam.get(name);
        if (!s) return STAT_LABELS.map(() => null);
        return STAT_FIELDS.map((field) => formatFlowValue(s[field]));
      }),
    ] as (string | null)[];
  });
  return { columns, rows };
}
