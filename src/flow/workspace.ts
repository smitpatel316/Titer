// FlowJo track, F3 (wsp): the FlowJo v10 `.wsp` workspace writer.
//
// Single-group, experimental. The writer serializes `FlowSampleRef` +
// `FlowGatingRef` + per-population stats to the XML FlowJo v10 writes —
// the community-documented structure, never decompiled FlowJo. The
// product `.wsp` reader is src/flow/wsp-reader.ts; writer/reader
// round-trips are pinned in tests (e.g. tests/sweep131/flow.ts).
//
// ── Sources ─────────────────────────────────────────────────────────────
// * FlowKit's `.wsp` parser + exporter
//   (whitews/FlowKit, src/flowkit/_utils/wsp_utils.py): the element tree
//   — Workspace > Matrices / Groups / SampleList > Sample > DataSet /
//   Transformations / Keywords / SampleNode > Subpopulations >
//   Population > Gate + Subpopulations; boolean gates as AndNode /
//   OrNode / NotNode with Dependents / Dependent; spilloverMatrix and
//   transform shapes; the Comp- dimension prefix rule; gate ids
//   `ID<sample><n>`.
// * Gating-ML 2.0 (ISAC Recommendation, 2015-03-16, Spidlen et al.):
//   RectangleGate (dimensions with gating:min / gating:max), PolygonGate
//   (dimensions + vertex / coordinate), EllipsoidGate (dimensions +
//   mean + covarianceMatrix + distanceSquare), QuadrantGate (divider +
//   value, Quadrant + position / divider_ref / location), BooleanGate
//   (and / or / not + gateReference) — the gate grammar FlowJo's .wsp
//   embeds under the `gating:` namespace.
// * CytoML / flowWorkspace docs: the group/sample/gate hierarchy and
//   the "one gate tree per sample, groups only list members" rule.
// * A real FlowJo 10.0.7r2 .wsp (public WebDAV copy): Workspace attrs
//   (version="20.0", flowJoVersion, curGroup), the Gating-ML namespace
//   URIs and schemaLocation, Population count attributes.
//
// ── Mapping notes ────
// * Gate geometry is written in DATA space (compensated-linear values),
//   as FlowJo stores it: Titer predicates live in readable
//   (compensated + display-transformed) space, so the writer inverts
//   each axis transform before serializing. The real-data lane proved
//   display-space coordinates do not interchange — FlowKit read a
//   Singlets vertex at (0.328, 0.164) where FlowJo stores
//   (86016, 43008).
// * `range` → 1-D RectangleGate; `rect` → 2-D RectangleGate; `polygon` →
//   PolygonGate; `ellipse` → EllipsoidGate (mean = centre, covariance =
//   R(θ)·diag(rx², ry²)·R(θ)ᵀ, distanceSquare = 1, plus a custom_info
//   carrying a=rx, b=ry, rotation="θdg" after the spec's example 19);
//   `quadrant` → QuadrantGate with one divider per axis and a single
//   Quadrant child for the selected quadrant; `boolean` → FlowJo's
//   AndNode / OrNode / NotNode under Subpopulations, operands named by
//   their slash-joined path from the sample root (FlowKit's convention).
// * Compensation: one transforms:spilloverMatrix per compensated sample
//   under <Matrices>; gate dimensions for compensated parameters carry
//   the sample's spillover prefix (Comp- for the first compensated
//   sample, Comp1-, Comp2-, … for later ones — the prefix its matrix was
//   declared under), except FSC- / SSC- / Time, FlowKit's rule.
// * Statistics ride on each Population as a `count` attribute plus a
//   <Statistics> block (Count, % Parent / Grandparent / Total, and one
//   "<param> <label>" row per parameter); the root population's count
//   rides on the SampleNode. FlowJo recomputes statistics on load —
//   this block is Titer's stored record of the values it computed.
// * Hyperlog has no .wsp transform form in FlowKit's supported set, so
//   its transform declaration is omitted with a warning, never silently
//   rewritten as logicle. Its gate coordinates are still
//   inverse-transformed to data space like every other kind — omitting
//   the declaration must not leave display-space values in the file,
//   where FlowJo/FlowKit would read them as data-space geometry.
//   Stats are omitted (with a warning) for a sample whose tree holds any
//   non-range gate: the stats engine evaluates 1-D ranges only until
//   the gating lane's Rust evaluator lands.

import type { FlowPopulationPredicate, FlowPopulationRef, FlowSampleRef } from "./sample";
import type { PopulationStats } from "./stats";
import { invertTransformValue, transformFromRef, type ResolvedFlowTransform } from "./transforms";

/** FlowJo v10 workspace version, as the `version` attribute reads. */
export const FLOW_WORKSPACE_VERSION = "20.0";
/** The FlowJo version the file claims to come from. */
export const FLOW_WORKSPACE_FLOWJO_VERSION = "10.6.2";
/** The single group every sample belongs to. */
export const FLOW_WORKSPACE_GROUP_NAME = "All Samples";

const GATING_NS = "http://www.isac-net.org/std/Gating-ML/v2.0/gating";
const TRANSFORMS_NS = "http://www.isac-net.org/std/Gating-ML/v2.0/transformations";
const DATA_TYPE_NS = "http://www.isac-net.org/std/Gating-ML/v2.0/datatypes";
const XSI_NS = "http://www.w3.org/2001/XMLSchema-instance";
const SCHEMA_LOCATION =
  `${GATING_NS} ${GATING_NS}/Gating-ML.v2.0.xsd ` +
  `${TRANSFORMS_NS} ${GATING_NS}/Transformations.v2.0.xsd ` +
  `${DATA_TYPE_NS} ${GATING_NS}/DataTypes.v2.0.xsd`;

/** One sample to write, with its per-population stats when computed. */
export interface WorkspaceSampleInput {
  sample: FlowSampleRef;
  stats?: PopulationStats[];
}

export interface BuildFlowWorkspaceOptions {
  samples: WorkspaceSampleInput[];
  /** The single group name. Default: "All Samples". */
  groupName?: string;
  /** FlowJo-style modDate ("Thu Aug 20 12:19:04 EDT 2020"). Defaults to
   *  now; pass a fixed value for deterministic (golden) output. */
  modDate?: string;
}

export interface BuildFlowWorkspaceResult {
  xml: string;
  /** Non-fatal notes: skipped stats, omitted transforms, anything the
   *  file does not carry. The caller surfaces these, never hides them. */
  warnings: string[];
  sampleIds: string[];
}

const escAttr = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const escText = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The next representable double toward +∞ (one ULP). An inclusive
 *  rectangle max written to .wsp widens by one ULP (Low41): FlowJo
 *  rectangle maxima read back exclusive, and no representable value
 *  sits between a max and its nextUp, so events exactly on the max
 *  stay inside through the round trip. Same helper as gating.ts's. */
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

/** Shortest round-trip form for a double: parseFloat(String(n)) === n. */
const fmt = (n: number): string => {
  if (!Number.isFinite(n)) throw new Error(`Cannot write a non-finite number (${n}) to a .wsp file.`);
  return String(n);
};

/** FlowJo's modDate shape: "Thu Aug 20 12:19:04 EDT 2020". */
function flowJoModDate(now = new Date()): string {
  const days = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const tz =
    new Intl.DateTimeFormat("en-US", { timeZoneName: "short" })
      .formatToParts(now)
      .find((p) => p.type === "timeZoneName")?.value ?? "UTC";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${days[now.getDay()]} ${months[now.getMonth()]} ${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())} ${tz} ${now.getFullYear()}`;
}

/** FlowKit's rule: compensated dimensions carry the sample's spillover
 *  prefix (`Comp-` for the first compensated sample, `Comp1-`,
 *  `Comp2-`, … for later ones — the same prefix its matrix is declared
 *  under in <Matrices>), except scatter and Time channels, which
 *  FlowJo never compensates. */
function isScatterOrTime(param: string): boolean {
  return param.startsWith("FSC-") || param.startsWith("SSC-") || param.startsWith("Time");
}

function displayDimName(param: string, compensated: boolean, compPrefix = "Comp-"): string {
  return compensated && !isScatterOrTime(param) ? `${compPrefix}${param}` : param;
}

type XmlEl = (tag: string, attrs: string, depth: number, children?: () => void) => void;
type XmlTextEl = (tag: string, attrs: string, depth: number, text: string) => void;

function xmlLines(): {
  lines: string[];
  el(tag: string, attrs: string, depth: number, children?: () => void): void;
  textEl(tag: string, attrs: string, depth: number, text: string): void;
} {
  const lines: string[] = [];
  const indent = (depth: number) => "  ".repeat(depth);
  const el = (tag: string, attrs: string, depth: number, children?: () => void) => {
    if (!children) {
      lines.push(`${indent(depth)}<${tag}${attrs ? ` ${attrs}` : ""}/>`);
      return;
    }
    lines.push(`${indent(depth)}<${tag}${attrs ? ` ${attrs}` : ""}>`);
    children();
    lines.push(`${indent(depth)}</${tag}>`);
  };
  const textEl = (tag: string, attrs: string, depth: number, text: string) => {
    lines.push(`${indent(depth)}<${tag}${attrs ? ` ${attrs}` : ""}>${escText(text)}</${tag}>`);
  };
  return { lines, el, textEl };
}

type GateId = string;

interface SampleWriteState {
  sample: FlowSampleRef;
  transformsByParam: Map<string, ResolvedFlowTransform>;
  /** Parameters whose declared transform failed to resolve (param ->
   *  refusal message): gate geometry on them cannot be converted to
   *  data space and must refuse, never write display values as data. */
  unresolvableTransforms: Map<string, string>;
  matrixId: string | null;
  statsById: Map<string, PopulationStats>;
  compensated: boolean;
  compPrefix: string;
  sampleIdx: number;
  gateCounter: number;
  gateIds: Map<string, GateId>;
  childrenByParent: Map<string | null, FlowPopulationRef[]>;
  byId: Map<string, FlowPopulationRef>;
  warnings: string[];
}

/** The slash-joined path of a population from the sample root, excluding
 *  the root itself — FlowKit's Dependent naming. The root has no path. */
function populationPath(state: SampleWriteState, id: string): string {
  const parts: string[] = [];
  let current = state.byId.get(id);
  while (current && current.parentId !== null) {
    parts.unshift(current.name);
    current = state.byId.get(current.parentId);
  }
  if (!current) throw new Error(`Population "${id}" is not in the sample's gating tree.`);
  return parts.join("/");
}

function quadrantSide(quadrant: "Q1" | "Q2" | "Q3" | "Q4"): { xAbove: boolean; yAbove: boolean } {
  switch (quadrant) {
    case "Q1":
      return { xAbove: true, yAbove: true };
    case "Q2":
      return { xAbove: false, yAbove: true };
    case "Q3":
      return { xAbove: false, yAbove: false };
    case "Q4":
      return { xAbove: true, yAbove: false };
  }
}

/** A representative value on one side of a divider: any value on the
 *  right side defines the same quadrant (Gating-ML §5.4.1), so a small
 *  step off the threshold is enough — and it must differ from the
 *  divider value itself (§5.4.3h). */
function quadrantLocation(threshold: number, above: boolean): number {
  // The threshold is in readable space, where a display transform puts
  // it near [0, 1] — a step floored at 1 would jump a whole display
  // range (and inverse-transform to a representative point decades from
  // the divider). 1% of the threshold scales in both spaces; the
  // fallback covers a threshold of exactly 0.
  const step = Math.abs(threshold) * 0.01 || 0.01;
  return threshold + (above ? step : -step);
}

/** Deterministic matrix id binding Matrices, the per-sample matrix and
 *  the Cytometers TransformStore — FlowJo uses a UUID here. */
function matrixIdFor(sampleIdx: number): string {
  return `00000000-0000-4000-8000-${String(sampleIdx).padStart(12, "0")}`;
}

/** One spilloverMatrix element (Matrices section and per-sample copy
 *  share this shape and id, as in a real FlowJo workspace). */
function writeSpilloverMatrix(
  el: XmlEl,
  depth: number,
  sample: FlowSampleRef,
  prefix: string,
  sampleIdx: number,
): void {
  const comp = sample.compensation!;
  el(
    "transforms:spilloverMatrix",
    `transforms:id="${matrixIdFor(sampleIdx)}" spectral="0" prefix="${prefix}" name="Comp-${sampleIdx}" version="FlowJo-${FLOW_WORKSPACE_FLOWJO_VERSION}" suffix=""`,
    depth,
    () => {
      el("data-type:parameters", "", depth + 1, () => {
        for (const fluor of comp.fluorochromes) {
          el(
            "data-type:parameter",
            `data-type:name="${escAttr(fluor)}" userProvidedCompInfix="${escAttr(prefix + fluor)}"`,
            depth + 2,
          );
        }
      });
      comp.spillover.forEach((row, r) => {
        el(
          "transforms:spillover",
          `data-type:parameter="${escAttr(comp.fluorochromes[r])}" userProvidedCompInfix="${escAttr(prefix + comp.fluorochromes[r])}"`,
          depth + 1,
          () => {
            row.forEach((value, c) => {
              el(
                "transforms:coefficient",
                `data-type:parameter="${escAttr(comp.fluorochromes[c])}" transforms:value="${fmt(value)}"`,
                depth + 2,
              );
            });
          },
        );
      });
    },
  );
}

/** Predicate coordinate (readable/display space) → data space for the
 *  .wsp file: invert the parameter's display transform when one is
 *  declared; no transform means the coordinate is already data-space. */
function dataValue(state: SampleWriteState, param: string, display: number): number {
  const unresolvable = state.unresolvableTransforms.get(param);
  if (unresolvable !== undefined) {
    throw new Error(
      `Sample "${state.sample.name}": gate coordinate on "${param}" cannot be converted to data space — its transform does not resolve (${unresolvable}). Refusing to write display-space geometry as data space.`,
    );
  }
  const t = state.transformsByParam.get(param);
  // Hyperlog included: only its transform *declaration* has no .wsp
  // form (omitted with a warning below). The coordinates must still be
  // inverse-mapped to data space — writing the display value unchanged
  // would leave a ~[0, 1] number where FlowJo/FlowKit read data-space
  // gate geometry.
  return t ? invertTransformValue(t, display) : display;
}

function writeDimension(
  el: XmlEl,
  depth: number,
  param: string,
  min?: number,
  max?: number,
): void {
  const attrs = [
    min !== undefined ? `gating:min="${fmt(min)}"` : "",
    max !== undefined ? `gating:max="${fmt(max)}"` : "",
  ]
    .filter(Boolean)
    .join(" ");
  el("gating:dimension", attrs, depth, () => {
    el("data-type:fcs-dimension", `data-type:name="${escAttr(param)}"`, depth + 1);
  });
}

/** The gate element for one non-boolean population, in Gating-ML 2.0
 *  form. `gateId` / `parentGateId` ride on the element itself, FlowKit's
 *  exporter shape (they also ride on the wrapping <Gate>). */
function writeGateElement(
  el: XmlEl,
  textEl: XmlTextEl,
  depth: number,
  predicate: FlowPopulationPredicate,
  gateId: GateId,
  parentGateId: GateId | null,
  state: SampleWriteState,
): void {
  const idAttrs = `gating:id="${gateId}"${parentGateId ? ` gating:parent_id="${parentGateId}"` : ""}`;
  const dim = (param: string) => displayDimName(param, state.compensated, state.compPrefix);
  switch (predicate.kind) {
    case "range":
      el("gating:RectangleGate", `eventsInside="1" ${idAttrs}`, depth, () => {
        writeDimension(el, depth + 1, dim(predicate.param), predicate.min === undefined ? undefined : dataValue(state, predicate.param, predicate.min), predicate.max === undefined ? undefined : dataValue(state, predicate.param, predicate.max));
      });
      return;
    case "rect":
      el("gating:RectangleGate", `eventsInside="1" percentX="0" percentY="0" ${idAttrs}`, depth, () => {
        // Inclusive maxima widen one ULP in display space (Low41) so
        // the exclusive-maxima reimport keeps boundary events inside;
        // exclusive rects write their maxima exactly.
        const xMax = predicate.upperExclusive ? predicate.xMax : nextUp(predicate.xMax);
        const yMax = predicate.upperExclusive ? predicate.yMax : nextUp(predicate.yMax);
        writeDimension(el, depth + 1, dim(predicate.xParam), predicate.xMin === undefined ? undefined : dataValue(state, predicate.xParam, predicate.xMin), predicate.xMax === undefined ? undefined : dataValue(state, predicate.xParam, xMax));
        writeDimension(el, depth + 1, dim(predicate.yParam), predicate.yMin === undefined ? undefined : dataValue(state, predicate.yParam, predicate.yMin), predicate.yMax === undefined ? undefined : dataValue(state, predicate.yParam, yMax));
      });
      return;
    case "polygon":
      el("gating:PolygonGate", `eventsInside="1" quadID="-1" gateResolution="256" ${idAttrs}`, depth, () => {
        writeDimension(el, depth + 1, dim(predicate.xParam));
        writeDimension(el, depth + 1, dim(predicate.yParam));
        for (const [x, y] of predicate.vertices) {
          el("gating:vertex", "", depth + 1, () => {
            el("gating:coordinate", `data-type:value="${fmt(dataValue(state, predicate.xParam, x))}"`, depth + 2);
            el("gating:coordinate", `data-type:value="${fmt(dataValue(state, predicate.yParam, y))}"`, depth + 2);
          });
        }
      });
      return;
    case "ellipse": {
      // Under a display transform an ellipse boundary is not an
      // ellipsoid in data space: sample the boundary in display
      // space, inverse-transform each point, and write a PolygonGate.
      // Any transform on either axis triggers this, hyperlog included
      // (its declaration is omitted, but its coordinates are still
      // written in data space) — a mixed hyperlog/non-hyperlog ellipse
      // must not inverse-transform one axis and leave the other in
      // display space inside an EllipsoidGate.
      const xT = state.transformsByParam.get(predicate.xParam);
      const yT = state.transformsByParam.get(predicate.yParam);
      if (
        xT ||
        yT ||
        state.unresolvableTransforms.has(predicate.xParam) ||
        state.unresolvableTransforms.has(predicate.yParam)
      ) {
        const theta0 = ((predicate.rotation ?? 0) * Math.PI) / 180;
        const vertices: [number, number][] = [];
        for (let i = 0; i < 64; i++) {
          const a = (i / 64) * 2 * Math.PI;
          const ex = predicate.rx * Math.cos(a);
          const ey = predicate.ry * Math.sin(a);
          vertices.push([
            predicate.cx + ex * Math.cos(theta0) - ey * Math.sin(theta0),
            predicate.cy + ex * Math.sin(theta0) + ey * Math.cos(theta0),
          ]);
        }
        el("gating:PolygonGate", `eventsInside="1" quadID="-1" gateResolution="256" ${idAttrs}`, depth, () => {
          writeDimension(el, depth + 1, dim(predicate.xParam));
          writeDimension(el, depth + 1, dim(predicate.yParam));
          for (const [x, y] of vertices) {
            el("gating:vertex", "", depth + 1, () => {
              el("gating:coordinate", `data-type:value="${fmt(dataValue(state, predicate.xParam, x))}"`, depth + 2);
              el("gating:coordinate", `data-type:value="${fmt(dataValue(state, predicate.yParam, y))}"`, depth + 2);
            });
          }
        });
        return;
      }
      // EllipsoidGate: mean + covarianceMatrix + distanceSquare (Gating-ML
      // §5.3). Covariance from the axis-aligned radii rotated by θ:
      // R(θ)·diag(rx², ry²)·R(θ)ᵀ, so rotation 0 is exactly diagonal.
      const theta = ((predicate.rotation ?? 0) * Math.PI) / 180;
      const cos = Math.cos(theta);
      const sin = Math.sin(theta);
      const rx2 = predicate.rx * predicate.rx;
      const ry2 = predicate.ry * predicate.ry;
      const c11 = rx2 * cos * cos + ry2 * sin * sin;
      const c12 = (rx2 - ry2) * cos * sin;
      const c22 = rx2 * sin * sin + ry2 * cos * cos;
      el("gating:EllipsoidGate", `eventsInside="1" ${idAttrs}`, depth, () => {
        el("data-type:custom_info", `a="${fmt(predicate.rx)}" b="${fmt(predicate.ry)}" rotation="${fmt(predicate.rotation ?? 0)}dg"`, depth + 1);
        writeDimension(el, depth + 1, dim(predicate.xParam));
        writeDimension(el, depth + 1, dim(predicate.yParam));
        el("gating:mean", "", depth + 1, () => {
          el("gating:coordinate", `data-type:value="${fmt(predicate.cx)}"`, depth + 2);
          el("gating:coordinate", `data-type:value="${fmt(predicate.cy)}"`, depth + 2);
        });
        el("gating:covarianceMatrix", "", depth + 1, () => {
          el("gating:row", "", depth + 2, () => {
            el("gating:entry", `data-type:value="${fmt(c11)}"`, depth + 3);
            el("gating:entry", `data-type:value="${fmt(c12)}"`, depth + 3);
          });
          el("gating:row", "", depth + 2, () => {
            el("gating:entry", `data-type:value="${fmt(c12)}"`, depth + 3);
            el("gating:entry", `data-type:value="${fmt(c22)}"`, depth + 3);
          });
        });
        el("gating:distanceSquare", `data-type:value="1"`, depth + 1);
      });
      return;
    }
    case "quadrant": {
      const { xAbove, yAbove } = quadrantSide(predicate.quadrant);
      const xDim = dim(predicate.xParam);
      const yDim = dim(predicate.yParam);
      el("gating:QuadrantGate", `eventsInside="1" ${idAttrs}`, depth, () => {
        el("gating:divider", `gating:id="${escAttr(xDim)}" gating:compensation-ref="uncompensated"`, depth + 1, () => {
          el("data-type:fcs-dimension", `data-type:name="${escAttr(xDim)}"`, depth + 2);
          // Divider values are element text, not attributes (Gating-ML §5.4.2j).
          textEl("gating:value", "", depth + 2, fmt(dataValue(state, predicate.xParam, predicate.xThreshold)));
        });
        el("gating:divider", `gating:id="${escAttr(yDim)}" gating:compensation-ref="uncompensated"`, depth + 1, () => {
          el("data-type:fcs-dimension", `data-type:name="${escAttr(yDim)}"`, depth + 2);
          textEl("gating:value", "", depth + 2, fmt(dataValue(state, predicate.yParam, predicate.yThreshold)));
        });
        el("gating:Quadrant", `gating:id="${predicate.quadrant}"`, depth + 1, () => {
          el(
            "gating:position",
            `gating:divider_ref="${escAttr(xDim)}" gating:location="${fmt(dataValue(state, predicate.xParam, quadrantLocation(predicate.xThreshold, xAbove)))}"`,
            depth + 2,
          );
          el(
            "gating:position",
            `gating:divider_ref="${escAttr(yDim)}" gating:location="${fmt(dataValue(state, predicate.yParam, quadrantLocation(predicate.yThreshold, yAbove)))}"`,
            depth + 2,
          );
        });
      });
      return;
    }
    case "boolean":
      // Booleans never reach here: they are AndNode / OrNode / NotNode
      // siblings of Population, not Gate children.
      throw new Error(`Boolean gate "${predicate.op}" must be written as a boolean node, not a Gate.`);
  }
}

const STAT_LABELS: [key: string, label: string][] = [
  ["median", "median"],
  ["mean", "mean"],
  ["geoMean", "geo mean"],
  ["sd", "SD"],
  ["cv", "CV %"],
  ["rSd", "robust SD"],
  ["rCv", "robust CV %"],
  ["min", "min"],
  ["max", "max"],
  ["p10", "p10"],
  ["p25", "p25"],
  ["p75", "p75"],
  ["p90", "p90"],
] as const;

function writeStatistics(
  el: XmlEl,
  depth: number,
  stats: PopulationStats,
): void {
  el("Statistics", "", depth, () => {
    const stat = (name: string, value: number | null) => {
      if (value === null || value === undefined) return;
      el("Statistic", `name="${escAttr(name)}" value="${fmt(value)}"`, depth + 1);
    };
    stat("Count", stats.count);
    stat("% Parent", stats.pctParent);
    stat("% Grandparent", stats.pctGrandparent);
    stat("% Total", stats.pctTotal);
    for (const param of stats.params) {
      for (const [key, label] of STAT_LABELS) {
        stat(`${param.param} ${label}`, param[key as keyof typeof param] as number | null);
      }
    }
  });
}

/** Emit one population — a Population with a Gate, or a boolean node —
 *  plus its children, recursively. Returns nothing; appends to `el`. */
function writePopulationNode(
  el: XmlEl,
  textEl: XmlTextEl,
  depth: number,
  pop: FlowPopulationRef,
  state: SampleWriteState,
  groupName: string,
): void {
  const children = state.childrenByParent.get(pop.id) ?? [];
  const gateId = `ID${state.sampleIdx}${state.gateCounter++}`;
  state.gateIds.set(pop.id, gateId);
  const parentGateId =
    pop.parentId === null ? null : (state.gateIds.get(pop.parentId) ?? null);
  const predicate = pop.predicate;
  if (predicate?.kind === "boolean") {
    const tag = predicate.op === "and" ? "AndNode" : predicate.op === "or" ? "OrNode" : "NotNode";
    el(tag, `name="${escAttr(pop.name)}" annotation="" owningGroup="${escAttr(groupName)}" gating:id="${gateId}"`, depth, () => {
      el("Dependents", "", depth + 1, () => {
        for (const operandId of predicate.populationIds) {
          el("Dependent", `name="${escAttr(populationPath(state, operandId))}"`, depth + 2);
        }
      });
      if (children.length) {
        el("Subpopulations", "", depth + 1, () => {
          for (const child of children) writePopulationNode(el, textEl, depth + 2, child, state, groupName);
        });
      }
    });
    return;
  }
  const stats = state.statsById.get(pop.id);
  el(
    "Population",
    `name="${escAttr(pop.name)}" annotation="" owningGroup="${escAttr(groupName)}" expanded="1"${stats ? ` count="${stats.count}"` : ""}`,
    depth,
    () => {
      if (pop.predicate) {
        el("Gate", `gating:id="${gateId}"${parentGateId ? ` gating:parent_id="${parentGateId}"` : ""}`, depth + 1, () => {
          writeGateElement(el, textEl, depth + 2, pop.predicate!, gateId, parentGateId, state);
        });
      }
      if (children.length) {
        el("Subpopulations", "", depth + 1, () => {
          for (const child of children) writePopulationNode(el, textEl, depth + 2, child, state, groupName);
        });
      }
      if (stats) writeStatistics(el, depth + 1, stats);
    },
  );
}

function validateTree(sample: FlowSampleRef): void {
  const pops = sample.gating?.populations ?? [];
  const byId = new Map(pops.map((p) => [p.id, p]));
  const roots = pops.filter((p) => p.parentId === null);
  if (pops.length && roots.length !== 1) {
    throw new Error(`Sample "${sample.sampleId}" must have exactly one root population (found ${roots.length}).`);
  }
  // Real FlowJo trees reuse names under different parents (CD107a+ /
  // IFNg+ / IL2+ / TNFa+ under both CD4+ and CD8+ in the 8-color ICS
  // workspace). Boolean gates reference operands by full slash path, so
  // only a duplicate path — same name under the same parent — is
  // ambiguous and refused.
  const paths = new Set<string>();
  for (const pop of pops) {
    const path = pop.parentId === null ? pop.name : `${pop.parentId}\0${pop.name}`;
    if (paths.has(path)) {
      throw new Error(`Sample "${sample.sampleId}" has two sibling populations named "${pop.name}" — sibling population names must be unique (boolean gates reference them by path).`);
    }
    paths.add(path);
    if (pop.parentId !== null && !byId.has(pop.parentId)) {
      throw new Error(`Population "${pop.name}" has unknown parent "${pop.parentId}".`);
    }
  }
  // Cycle check: walk every chain to the root.
  for (const pop of pops) {
    const seen = new Set<string>();
    let current: FlowPopulationRef | undefined = pop;
    while (current) {
      if (seen.has(current.id)) throw new Error(`Gating cycle at population "${current.name}".`);
      seen.add(current.id);
      current = current.parentId === null ? undefined : byId.get(current.parentId);
    }
  }
  for (const pop of pops) {
    if (pop.predicate?.kind !== "boolean") continue;
    const parents = new Set(pop.predicate.populationIds.map((id) => byId.get(id)?.parentId ?? null));
    if (parents.size !== 1) {
      throw new Error(`Boolean population "${pop.name}" must reference sibling populations (one shared parent).`);
    }
    if (pop.predicate.populationIds.includes(pop.id)) {
      throw new Error(`Boolean population "${pop.name}" must not reference itself.`);
    }
    if (pop.predicate.populationIds.some((id) => byId.get(id)?.parentId === null)) {
      throw new Error(`Boolean population "${pop.name}" must not reference the root population (it has no gate path).`);
    }
    for (const id of pop.predicate.populationIds) {
      if (!byId.has(id)) throw new Error(`Boolean population "${pop.name}" references unknown population "${id}".`);
    }
  }
}

function writeSample(
  el: XmlEl,
  textEl: XmlTextEl,
  depth: number,
  input: WorkspaceSampleInput,
  sampleIdx: number,
  groupName: string,
  compCounter: { n: number },
  warnings: string[],
): void {
  const sample = input.sample;
  if (!sample.sampleId) throw new Error("A workspace sample needs a sampleId.");
  if (!sample.parameters.length) throw new Error(`Sample "${sample.sampleId}" has no parameters.`);
  validateTree(sample);
  const statsById = new Map((input.stats ?? []).map((s) => [s.id, s]));
  const compensated = !!sample.compensation;
  const compPrefix = compensated ? (compCounter.n === 0 ? "Comp-" : `Comp${compCounter.n}-`) : "";
  if (compensated) compCounter.n++;
  const childrenByParent = new Map<string | null, FlowPopulationRef[]>();
  const byId = new Map<string, FlowPopulationRef>();
  for (const pop of sample.gating?.populations ?? []) {
    byId.set(pop.id, pop);
    const list = childrenByParent.get(pop.parentId) ?? [];
    list.push(pop);
    childrenByParent.set(pop.parentId, list);
  }
  // Sweep 133: two transforms for one parameter previously wrote
  // both declarations while transformsByParam kept only the last —
  // re-import silently dropped one, and when the first was
  // unresolvable the map and the writer disagreed about which
  // transform the gate geometry used. Refuse duplicates by name.
  const seenTransformParams = new Set<string>();
  for (const t of sample.transforms ?? []) {
    if (seenTransformParams.has(t.parameter)) {
      throw new Error(
        `Sample "${sample.name}": duplicate transform for parameter "${t.parameter}" — a parameter carries one transform; refusing to export a workspace whose re-import would silently drop one.`,
      );
    }
    seenTransformParams.add(t.parameter);
  }
  const transformsByParam = new Map<string, ResolvedFlowTransform>();
  const unresolvableTransforms = new Map<string, string>();
  for (const t of sample.transforms ?? []) {
    try {
      transformsByParam.set(t.parameter, transformFromRef(t));
    } catch (e) {
      // The Transformations writer below warns and omits the
      // declaration; gate geometry on this parameter refuses in
      // dataValue instead of writing display values as data space.
      unresolvableTransforms.set(t.parameter, e instanceof Error ? e.message : String(e));
    }
  }
  const state: SampleWriteState = {
    sample,
    transformsByParam,
    unresolvableTransforms,
    matrixId: compensated ? matrixIdFor(sampleIdx) : null,
    statsById,
    compensated,
    compPrefix,
    sampleIdx,
    gateCounter: 1,
    gateIds: new Map(),
    childrenByParent,
    byId,
    warnings,
  };
  const root = (sample.gating?.populations ?? []).find((p) => p.parentId === null);
  const rootStats = root ? statsById.get(root.id) : undefined;
  if (!input.stats && (sample.gating?.populations ?? []).some((p) => p.parentId !== null)) {
    warnings.push(
      `Sample "${sample.sampleId}" ("${sample.name}"): no per-population statistics were supplied, so its populations are written without a Statistics block — compute them first (titer_flow_population_stats) to include statistics.`,
    );
  }

  el("Sample", "", depth, () => {
    const uri = sample.sourcePath
      ? `file:${encodeURI(sample.sourcePath)}`
      : `file:${encodeURIComponent(sample.name)}.fcs`;
    el("DataSet", `uri="${escAttr(uri)}" sampleID="${sampleIdx}"`, depth + 1);
    // Per-sample matrix copy with the shared transforms:id — FlowKit
    // binds a sample's compensation from this element; without it the
    // Comp- dimensions resolve to nothing (real-data lane readback).
    if (compensated) writeSpilloverMatrix(el, depth + 1, sample, compPrefix, sampleIdx);
    // Transforms, in GatingML form. Hyperlog has no .wsp form — its
    // declaration is omitted with a warning, never rewritten as
    // logicle; its gate coordinates are inverse-transformed to data
    // space by dataValue, like every other kind.
    el("Transformations", "", depth + 1, () => {
      for (const t of sample.transforms ?? []) {
        let resolved;
        try {
          resolved = transformFromRef(t);
        } catch (e) {
          const detail = e instanceof Error ? e.message : String(e);
          // A log transform that cannot resolve (e.g. the M·ln(base)
          // display-collapse cap) has no representable .wsp offset;
          // omitting it would silently lose the floor pile-up.
          if (t.kind === "log") {
            throw new Error(
              `Sample "${sample.name}": log transform on "${t.parameter}" has no representable .wsp offset (${detail}) — refusing to export a workspace whose reader would silently re-base it.`,
            );
          }
          warnings.push(`Sample "${sample.name}": transform on "${t.parameter}" omitted (${detail}).`);
          continue;
        }
        // Sweep 132: the log offset T·base^(−M) can underflow to 0
        // (log has no M cap: T=1e6, M=400) — written as offset="0" the
        // reader re-bases T to its default, silently changing the
        // transform; omitting the declaration instead loses the
        // floor pile-up, so a gate bound at the floor re-imports
        // admitting the negative events it excluded. Refuse the
        // export by name rather than write either wrong form.
        if (resolved.kind === "log") {
          const offset = resolved.T * Math.pow(resolved.base, -resolved.M);
          if (!(offset > 0) || !Number.isFinite(offset)) {
            throw new Error(
              `Sample "${sample.name}": log transform on "${t.parameter}" has no representable .wsp offset (T·base^(−M) underflows for T=${resolved.T}, M=${resolved.M}, base=${resolved.base}) — refusing to export a workspace whose reader would silently re-base it.`,
            );
          }
        }
        const names = [t.parameter];
        if (compensated && !isScatterOrTime(t.parameter)) names.push(`${compPrefix}${t.parameter}`);
        for (const name of names) {
          switch (resolved.kind) {
            case "logicle":
              el(
                "transforms:logicle",
                `transforms:length="256" transforms:T="${fmt(resolved.T)}" transforms:W="${fmt(resolved.W)}" transforms:M="${fmt(resolved.M)}" transforms:A="${fmt(resolved.A)}"`,
                depth + 2,
                () => {
                  el("data-type:parameter", `data-type:name="${escAttr(name)}"`, depth + 3);
                },
              );
              break;
            case "linear":
              el(
                "transforms:linear",
                `transforms:minRange="${fmt(resolved.A)}" transforms:maxRange="${fmt(resolved.T)}" gain="1"`,
                depth + 2,
                () => {
                  el("data-type:parameter", `data-type:name="${escAttr(name)}"`, depth + 3);
                },
              );
              break;
            case "log":
              el(
                "transforms:log",
                // FlowJo's offset is a RAW threshold (it clamps input to
                // offset, then log10(x/offset)/decades): the raw value
                // whose Titer display is 0, T·base^(−M) — with the
                // reader's mapping (T = offset·base^decades) gate
                // coordinates round-trip exactly. Writing the display
                // floor here instead moved every FlowJo-side bound.
                // Sweep 131: offset/decades encode only base-10 /
                // floor-0 — record a non-default base/floor as
                // titer:base / titer:floor so the reader restores
                // them instead of silently re-basing the transform.
                `transforms:offset="${fmt(resolved.T * Math.pow(resolved.base, -resolved.M))}" transforms:decades="${fmt(resolved.M)}"${resolved.base !== 10 ? ` titer:base="${fmt(resolved.base)}"` : ""}${resolved.floor !== 0 ? ` titer:floor="${fmt(resolved.floor)}"` : ""}`,
                depth + 2,
                () => {
                  el("data-type:parameter", `data-type:name="${escAttr(name)}"`, depth + 3);
                },
              );
              break;
            case "arcsinh":
              el(
                "transforms:fasinh",
                `transforms:length="256" transforms:T="${fmt(resolved.T)}" transforms:A="${fmt(resolved.A)}" transforms:M="${fmt(resolved.M)}"`,
                depth + 2,
                () => {
                  el("data-type:parameter", `data-type:name="${escAttr(name)}"`, depth + 3);
                },
              );
              break;
            case "hyperlog":
              warnings.push(
                `Sample "${sample.name}": hyperlog transform on "${t.parameter}" has no FlowJo v10 .wsp form, so the transform declaration was omitted (gate coordinates are inverse-transformed and written in data space; re-apply the transform in FlowJo if needed).`,
              );
              break;
          }
        }
      }
    });
    el("Keywords", "", depth + 1, () => {
      const kw = (name: string, value: string) =>
        el("Keyword", `name="${escAttr(name)}" value="${escAttr(value)}"`, depth + 2);
      kw("$TOT", String(sample.eventCount));
      kw("$PAR", String(sample.parameters.length));
      sample.parameters.forEach((p, i) => kw(`$P${i + 1}N`, p.name));
      if (sample.instrument) kw("$CYT", sample.instrument);
      // Keyword preservation (seq 715): the source file's $TIMESTEP, so
      // the workspace records the tick scale its Time gate coordinates
      // (seconds in Titer) were read under.
      if (sample.timeStep) kw("$TIMESTEP", fmt(sample.timeStep));
      const base = sample.sourcePath.split(/[\\/]/).pop();
      if (base) kw("$FIL", base);
    });
    el(
      "SampleNode",
      `name="${escAttr(sample.name)}" annotation="" owningGroup="" sampleID="${sampleIdx}"${rootStats ? ` count="${rootStats.count}"` : ""}`,
      depth + 1,
      () => {
        el("Subpopulations", "", depth + 2, () => {
          for (const child of childrenByParent.get(root?.id ?? null) ?? []) {
            writePopulationNode(el, textEl, depth + 3, child, state, groupName);
          }
        });
      },
    );
  });
}

/** Serialize samples to a FlowJo v10 `.wsp` document (single group).
 *  Throws on a malformed gating tree (unknown parent, cycle, duplicate
 *  name/id, boolean over non-siblings); skips stats/transforms it cannot
 *  represent and reports each skip in `warnings`. */
export function buildFlowWorkspace(options: BuildFlowWorkspaceOptions): BuildFlowWorkspaceResult {
  const groupName = options.groupName ?? FLOW_WORKSPACE_GROUP_NAME;
  if (!groupName.trim()) throw new Error("The workspace group name must not be empty.");
  if (!options.samples.length) throw new Error("A FlowJo workspace needs at least one sample.");
  const warnings: string[] = [];
  const { lines, el, textEl } = xmlLines();
  lines.push('<?xml version="1.0" encoding="UTF-8"?>');
  const modDate = options.modDate ?? flowJoModDate();
  const sampleIds = options.samples.map((s) => s.sample.sampleId);
  if (new Set(sampleIds).size !== sampleIds.length) {
    throw new Error("Workspace samples must have distinct sampleIds.");
  }
  el(
    "Workspace",
    `version="${FLOW_WORKSPACE_VERSION}" modDate="${escAttr(modDate)}" flowJoVersion="${FLOW_WORKSPACE_FLOWJO_VERSION}" curGroup="${escAttr(groupName)}" xmlns:xsi="${XSI_NS}" xmlns:gating="${GATING_NS}" xmlns:transforms="${TRANSFORMS_NS}" xmlns:data-type="${DATA_TYPE_NS}" xmlns:titer="https://titer.example/flow" xsi:schemaLocation="${escAttr(SCHEMA_LOCATION)}"`,
    0,
    () => {
      // Matrices: one spilloverMatrix per compensated sample, each
      // carrying the transforms:id its per-sample copy repeats.
      el("Matrices", "", 1, () => {
        const compCounter = { n: 0 };
        options.samples.forEach((input, i) => {
          if (!input.sample.compensation) return;
          const prefix = compCounter.n === 0 ? "Comp-" : `Comp${compCounter.n}-`;
          compCounter.n++;
          writeSpilloverMatrix(el, 2, input.sample, prefix, i + 1);
        });
      });
      // Cytometers/TransformStore: binds each matrix id to the sample
      // transforms, as a real FlowJo workspace does.
      el("Cytometers", "", 1, () => {
        el("Cytometer", `name="Titer" cyt="" useTransform="1" transformType="BIEX"`, 2, () => {
          el("TransformStore", "", 3, () => {
            options.samples.forEach((input, i) => {
              if (!input.sample.compensation) return;
              el("MatrixID", `matrixId="${matrixIdFor(i + 1)}"`, 4, () => {
                el("Transforms", "", 5, () => {
                  for (const t of input.sample.transforms ?? []) {
                    let resolved;
                    try { resolved = transformFromRef(t); } catch { continue; }
                    if (resolved.kind === "logicle") {
                      el("transforms:logicle", `transforms:length="256" transforms:T="${fmt(resolved.T)}" transforms:W="${fmt(resolved.W)}" transforms:M="${fmt(resolved.M)}" transforms:A="${fmt(resolved.A)}"`, 6, () => {
                        el("data-type:parameter", `data-type:name="${escAttr(t.parameter)}"`, 7);
                      });
                    } else if (resolved.kind === "linear") {
                      el("transforms:linear", `transforms:minRange="${fmt(resolved.A)}" transforms:maxRange="${fmt(resolved.T)}" gain="1"`, 6, () => {
                        el("data-type:parameter", `data-type:name="${escAttr(t.parameter)}"`, 7);
                      });
                    }
                  }
                });
              });
            });
          });
        });
      });
      // Groups: the single group, listing every sample.
      el("Groups", "", 1, () => {
        el("GroupNode", `name="${escAttr(groupName)}" annotation="" owningGroup="${escAttr(groupName)}"`, 2, () => {
          el("Group", `name="${escAttr(groupName)}"`, 3, () => {
            el("SampleRefs", "", 4, () => {
              options.samples.forEach((_s, i) => {
                el("SampleRef", `sampleID="${i + 1}"`, 5);
              });
            });
            el("Keywords", "", 4);
          });
        });
      });
      // SampleList: one Sample per input, in order.
      el("SampleList", "", 1, () => {
        const compCounter = { n: 0 };
        options.samples.forEach((input, i) => {
          writeSample(el, textEl, 2, input, i + 1, groupName, compCounter, warnings);
        });
      });
    },
  );
  return { xml: lines.join("\n") + "\n", warnings, sampleIds };
}
