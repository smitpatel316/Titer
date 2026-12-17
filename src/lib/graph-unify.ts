// Graph unify (seq 458, Prism-style, bidirectional): several graphs take
// one graph's style and stay linked, so a later style change to any member
// propagates back to the rest.
//
// What unify copies is appearance only — the style dimensions the issue
// names (colours, fonts, axis labels, legend position, symbol/line styles)
// plus the graph's size and axis scales. It never copies what a graph
// shows: its data sets, its title (the title names the graph), its axis
// ranges, its reference lines, its per-point styles, or its analysis
// links. Per-series colours and marks apply positionally (the first series
// takes the first's, as Match does), so a graph for a different dataset
// still takes the scheme.
//
// What does not map is reported, never silently applied: an axis field
// only maps when the two graphs' axes are the same kind (an XY graph's X
// step is no step of columns), a right-axis field only when the target has
// a right axis, and a categorical palette is no gradient for a heatmap.
// A target nothing maps to is a no-op with its reasons.
//
// The one-shot copy reuses Match (lib/graph-match.ts, Prism's Magic); the
// bidirectional part is new: unified graphs share a `unifyGroup` id on the
// node, and the store re-applies a member's changed style fields to the
// rest of its group on every edit.

import { asMatched, matched, PROPERTIES, type Matched } from "./graph-match";
import { paletteOf } from "./palettes";
import { axisKind, GRAPHS } from "../views/graphs";
import type { GraphOptions, ProjectNode } from "../store/types";

/** The Match property groups unify applies (one-shot style copy). Left out
 *  on purpose: `titles` (it would copy the graph's own title — the title
 *  names the graph; axis labels are applied separately below), `ranges`
 *  (axis ranges are the data's, not the style's), `refLines` (a threshold
 *  belongs to its data), and `styled` (points styled one by one belong to
 *  their table). */
export const UNIFY_MATCH_IDS = ["points", "shapes", "lines", "errors", "colors", "marks", "text", "axes", "sheet"];

/** The extra style keys unify applies beyond the Match groups: axis labels,
 *  the legend position, the right axis, number/date formats, the
 *  significance letters' font, and tick/grid detail. */
export const UNIFY_EXTRA_KEYS = [
  "xLabel",
  "yLabel",
  "y2Label",
  "legend",
  "y2Scale",
  "xNumberFormat",
  "yNumberFormat",
  "y2NumberFormat",
  "xDateFormat",
  "xElapsedFormat",
  "lettersFont",
  "lettersSize",
  "lettersColor",
  "lettersFontAuto",
  // One text element's own style (2.0.19 F13): appearance, like the
  // letters' font — a unified graph takes its members' text styles.
  "titleStyle",
  "xLabelStyle",
  "yLabelStyle",
  "y2LabelStyle",
  "legendStyle",
  "noteStyle",
  "lettersLocation",
  "lettersDirection",
  "lettersIdentifier",
  "tickLength",
  "tickDirection",
  "gridX",
  "gridY",
  // Seq 401: a hidden axis is appearance, so unify carries it (the
  // additional ticks and scale bars stay out — they are in the source
  // graph's data units and span, like its ranges).
  "xHidden",
  "yHidden",
  "y2Hidden",
  // Seq 409/411/412/414: frame, page colours, spines, Y-title placement
  // and category ticks are appearance, so unify carries them. Row-title
  // labels and origin positions stay out — they name the source graph's
  // rows and data values, like its ranges.
  "frameStyle",
  "paperColor",
  "plotColor",
  "xSpineColor",
  "ySpineColor",
  "y2SpineColor",
  "xSpineWidth",
  "ySpineWidth",
  "y2SpineWidth",
  "yTitleLocation",
  "yTitleRotation",
  "catTickSkip",
  "catTickRotate",
  // Seq 405-407: reversal travels with the scales it directs; minor-tick
  // mode, label prefix/suffix and rotation are appearance, like the
  // number formats above.
  "xReversed",
  "yReversed",
  "y2Reversed",
  "xShowMinorTicks",
  "yShowMinorTicks",
  "y2ShowMinorTicks",
  "xTickPrefix",
  "xTickSuffix",
  "yTickPrefix",
  "yTickSuffix",
  "y2TickPrefix",
  "y2TickSuffix",
  "xTickAngle",
  "yTickAngle",
  "y2TickAngle",
] as const satisfies readonly (keyof GraphOptions)[];

/** Every scalar style key unify can copy or propagate: the Match groups'
 *  keys plus the extras. `series` (per-series styles, applied
 *  positionally) travels alongside them but is not a scalar key. */
export const UNIFY_SCALAR_KEYS: (keyof GraphOptions)[] = [
  ...new Set<string>([
    ...PROPERTIES.filter((p) => UNIFY_MATCH_IDS.includes(p.id)).flatMap((p) => p.keys ?? []),
    ...UNIFY_EXTRA_KEYS,
  ]),
] as (keyof GraphOptions)[];

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** A plain JSON value, copied so a unified graph never shares a reference
 *  with its source (editing one must never move the other). */
function deepCopy<T>(value: T): T {
  return value === undefined ? value : JSON.parse(JSON.stringify(value));
}

/** Whether style key `key` maps from `example` onto `target`: null when it
 *  maps, else the reason it does not. The axis rules are Match's (an axis
 *  field only maps when the two graphs' axes are the same kind); the rest
 *  are unify's own (a right-axis field needs a right axis, a categorical
 *  palette is no gradient for a heatmap). */
export function styleFieldMaps(key: keyof GraphOptions, target: Matched, example: Matched): string | null {
  const xKind = axisKind(target.type, target.options, "x");
  const yKind = axisKind(target.type, target.options, "y");
  const exKind = axisKind(example.type, example.options, "x");
  const eyKind = axisKind(example.type, example.options, "y");
  switch (key) {
    case "xScale":
    case "xReversed":
      if (!xKind) return "no X axis to scale";
      if (xKind !== exKind) return `X axis is ${xKind} here, ${exKind} there`;
      return null;
    case "yScale":
    case "yReversed":
      if (!yKind) return "no Y axis to scale";
      if (yKind !== eyKind) return `Y axis is ${yKind} here, ${eyKind} there`;
      return null;
    case "xNumberFormat":
    case "xDateFormat":
    case "xElapsedFormat":
    case "xShowMinorTicks":
    case "xTickPrefix":
    case "xTickSuffix":
      if (!xKind || !exKind) return "no X axis for the format";
      if (xKind !== exKind || xKind !== "scale") return `X axis is ${xKind} here, ${exKind} there`;
      return null;
    case "yNumberFormat":
    case "yShowMinorTicks":
    case "yTickPrefix":
    case "yTickSuffix":
      if (!yKind || !eyKind) return "no Y axis for the format";
      if (yKind !== eyKind || yKind !== "scale") return `Y axis is ${yKind} here, ${eyKind} there`;
      return null;
    case "xTickAngle":
      if (!xKind) return "no X axis to rotate labels on";
      return null;
    case "yTickAngle":
      if (!yKind) return "no Y axis to rotate labels on";
      return null;
    case "y2Scale":
    case "y2Label":
    case "y2NumberFormat":
    case "y2Hidden":
    case "y2SpineColor":
    case "y2SpineWidth":
    case "y2Reversed":
    case "y2ShowMinorTicks":
    case "y2TickPrefix":
    case "y2TickSuffix":
    case "y2TickAngle":
      if (!target.options.rightYDataset) return "no right Y axis";
      return null;
    case "xSpineColor":
    case "xSpineWidth":
      if (!xKind) return "no X axis for its spine";
      return null;
    case "ySpineColor":
    case "ySpineWidth":
    case "yTitleLocation":
    case "yTitleRotation":
      if (!yKind) return "no Y axis for its spine/title";
      return null;
    case "catTickSkip":
    case "catTickRotate":
      if (!xKind && !yKind) return "no axes for category ticks";
      return null;
    case "xLabel":
      if (!xKind) return "no X axis to label";
      return null;
    case "yLabel":
      if (!yKind) return "no Y axis to label";
      return null;
    case "gridX":
    case "xHidden":
      if (!xKind) return "no X axis for gridlines";
      return null;
    case "gridY":
    case "yHidden":
      if (!yKind) return "no Y axis for gridlines";
      return null;
    case "tickLength":
    case "tickDirection":
      if (!xKind && !yKind) return "no axes for tick marks";
      return null;
    case "palette":
      if (GRAPHS[target.type].family === "heatmap" && paletteOf(example.options).kind === "categorical")
        return "a categorical palette is no gradient for a heatmap";
      return null;
    default:
      return null;
  }
}

/** One target's unify outcome: the options it takes (when it takes the
 *  style), which style keys changed, and what did not map and why. A
 *  `skipped` entry is a key the target would have taken but the guard
 *  refused — a refused key both graphs already agree on held nothing
 *  back, so it is not reported (otherwise a re-unify of identical
 *  graphs would read as "nothing mapped" instead of "already
 *  identical"). */
export interface UnifyTargetResult {
  id: string;
  options?: GraphOptions;
  applied: string[];
  skipped: string[];
  /** Set when the target takes nothing: why (incompatible, or already identical). */
  noop?: string;
}

/** `target`'s options with `example`'s style. The Match groups come from
 *  `matched()`; the extras are applied on top with the same guards — and a
 *  field the guard refuses is reverted to the target's own value, so the
 *  result never carries a style that does not map. A refused field is
 *  reported in `skipped` only when it would have changed the target: a
 *  refused key both graphs already agree on held nothing back, so a
 *  re-unify of identical graphs reads as already identical rather than
 *  nothing mapped. */
export function unifyOptions(
  target: Matched,
  example: Matched,
): { options: GraphOptions; applied: string[]; skipped: string[] } {
  const options = matched(target, example, UNIFY_MATCH_IDS);
  const skipped: string[] = [];
  // The Match groups' guarded keys: Match copies an axis scale when both
  // axes are missing (undefined === undefined) and a palette a heatmap
  // can't use is already left out — report both, and revert the scale.
  for (const key of ["xScale", "yScale", "palette"] as const) {
    const reason = styleFieldMaps(key, target, example);
    if (!reason) continue;
    if (!same(options[key], target.options[key])) {
      if (key === "palette") options.palette = target.options.palette;
      else options[key] = target.options[key];
      skipped.push(`${key}: ${reason}`);
    }
  }
  for (const key of UNIFY_EXTRA_KEYS) {
    const reason = styleFieldMaps(key, target, example);
    if (reason) {
      if (!same(example.options[key], target.options[key])) skipped.push(`${key}: ${reason}`);
      continue;
    }
    const value = example.options[key];
    if (value === undefined) delete (options as unknown as Record<string, unknown>)[key];
    else (options as unknown as Record<string, unknown>)[key] = deepCopy(value);
  }
  const applied = ([...UNIFY_SCALAR_KEYS, "series"] as (keyof GraphOptions)[]).filter(
    (k) => !same(options[k], target.options[k]),
  );
  return { options, applied, skipped };
}

/** The unify plan for a source graph and its targets: the option updates,
 *  the group id they share, which targets joined, and per-target what
 *  applied, what did not map, and what was a no-op. */
export type UnifyPlanResult =
  | {
      plan: {
        updates: { id: string; options: GraphOptions }[];
        groupId: string;
        joined: string[];
        results: UnifyTargetResult[];
      };
    }
  | { error: string };

const defaultNextGroupId = () => `unify_${Math.random().toString(36).slice(2, 10)}`;

/**
 * Plans unifying `targetIds` to `sourceId`'s style: pure, so the store
 * dispatches the plan as one undoable step and the tests drive it
 * directly. A target whose graph or table is gone, or that is the source
 * itself, is a no-op with its reason — never fatal. A target nothing maps
 * to is a no-op with its reasons and does not join the group; a target
 * that takes the style, or already matches it, does.
 */
export function unifyGraphsPlan(
  nodes: Record<string, ProjectNode>,
  sourceId: string,
  targetIds: string[],
  nextGroupId: () => string = defaultNextGroupId,
): UnifyPlanResult {
  const source = nodes[sourceId];
  if (!source) return { error: `No graph “${sourceId}” to unify from.` };
  if (source.type !== "graph") return { error: `“${source.name}” is a ${source.type}, not a graph.` };
  if (!source.parentId || !nodes[source.parentId]) return { error: `The graph “${source.name}” has no data table.` };
  if (!source.graphType) return { error: `The graph “${source.name}” has no graph type.` };
  const groupId = source.unifyGroup ?? nextGroupId();
  const sourceMatched = asMatched(source, nodes);
  const updates: { id: string; options: GraphOptions }[] = [];
  const joined: string[] = [];
  const results: UnifyTargetResult[] = [];
  for (const id of targetIds) {
    const target = nodes[id];
    if (!target) {
      results.push({ id, applied: [], skipped: [], noop: "no such graph" });
      continue;
    }
    if (target.type !== "graph") {
      results.push({ id, applied: [], skipped: [], noop: `“${target.name}” is a ${target.type}, not a graph` });
      continue;
    }
    if (id === sourceId) {
      results.push({ id, applied: [], skipped: [], noop: "is the source graph" });
      continue;
    }
    if (!target.parentId || !nodes[target.parentId] || !target.graphType) {
      results.push({ id, applied: [], skipped: [], noop: "has no data table" });
      continue;
    }
    const { options, applied, skipped } = unifyOptions(asMatched(target, nodes), sourceMatched);
    if (applied.length) {
      updates.push({ id, options });
      joined.push(id);
      results.push({ id, options, applied, skipped });
    } else if (skipped.length) {
      results.push({ id, applied, skipped, noop: `nothing mapped: ${skipped.join("; ")}` });
    } else {
      joined.push(id);
      results.push({ id, applied, skipped, noop: "already identical" });
    }
  }
  if (!joined.length && !updates.length) return { error: "Nothing to unify: no target took the style." };
  return { plan: { updates, groupId, joined, results } };
}

/** The unify style keys that changed between two option sets: the scalar
 *  keys plus `series` (per-series styles, applied positionally). Content
 *  keys (data sets, titles, ranges, analysis links) are never style, so
 *  they never propagate. */
export function changedStyleKeys(oldOptions: GraphOptions, newOptions: GraphOptions): (keyof GraphOptions)[] {
  return ([...UNIFY_SCALAR_KEYS, "series"] as (keyof GraphOptions)[]).filter(
    (k) => !same(oldOptions[k], newOptions[k]),
  );
}

/**
 * The nodes after a member of a unify group was edited: the changed style
 * fields re-applied to the rest of the group, so the edit propagates
 * backwards. A field that does not map onto a member (its axes changed
 * type since unifying, say) is left alone on that member — never forced.
 * `exclude` (a batch edit) keeps the propagation off graphs the same
 * batch edited — their batch value wins. Returns the input map when
 * nothing propagates.
 */
export function propagateUnifyStyle(
  nodes: Record<string, ProjectNode>,
  editedId: string,
  oldOptions: GraphOptions,
  newOptions: GraphOptions,
  exclude: ReadonlySet<string> = new Set(),
): Record<string, ProjectNode> {
  const edited = nodes[editedId];
  if (!edited || edited.type !== "graph" || !edited.unifyGroup || !edited.graphOptions) return nodes;
  const keys = changedStyleKeys(oldOptions, newOptions);
  if (!keys.length) return nodes;
  const groupId = edited.unifyGroup;
  const editedMatched =
    edited.parentId && nodes[edited.parentId] ? asMatched({ ...edited, graphOptions: newOptions }, nodes) : null;
  let out = nodes;
  let changed = false;
  for (const member of Object.values(nodes)) {
    if (member.id === editedId || exclude.has(member.id)) continue;
    if (member.type !== "graph" || member.unifyGroup !== groupId) continue;
    if (!member.parentId || !nodes[member.parentId] || !member.graphOptions) continue;
    const target = asMatched(member, nodes);
    const next: GraphOptions = { ...member.graphOptions };
    for (const key of keys) {
      if (key === "series") {
        if (!editedMatched) continue;
        // Forward only the aspects this edit changed: a color-only edit
        // (e.g. the grayscale preset clearing hand colors) must not
        // overwrite a peer's marks with the edited graph's, nor the
        // reverse. Aspect fields per graph-match PROPERTIES.
        const aspectChanged = (fields: readonly string[]): boolean => {
          const before = oldOptions.series ?? {};
          const after = newOptions.series ?? {};
          const names = new Set([...Object.keys(before), ...Object.keys(after)]);
          return [...names].some((n) =>
            fields.some((f) => !same(before[n]?.[f as keyof (typeof before)[string]], after[n]?.[f as keyof (typeof before)[string]])),
          );
        };
        const aspects = [
          ...(aspectChanged(["color"]) ? ["colors"] : []),
          ...(aspectChanged(["shape", "dash", "pattern"]) ? ["marks"] : []),
        ];
        if (!aspects.length) continue;
        const seriesOptions = matched(target, editedMatched, aspects);
        if (!same(seriesOptions.series, next.series)) next.series = seriesOptions.series;
        continue;
      }
      if (styleFieldMaps(key, target, editedMatched ?? target)) continue;
      const value = newOptions[key];
      if (value === undefined) delete (next as unknown as Record<string, unknown>)[key];
      else (next as unknown as Record<string, unknown>)[key] = deepCopy(value);
    }
    if (same(next, member.graphOptions)) continue;
    out = { ...out, [member.id]: { ...member, graphOptions: next } };
    changed = true;
  }
  return changed ? out : nodes;
}
