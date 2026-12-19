// "Venn" and "UpSet" (seq 939): set diagrams from a membership table.
//
// Reading of the table (both graphs): each set is a grouped table's group
// (a Column table's column, a Multiple Variables table's variable), each row
// is one element, and an element belongs to a set when its cell in that set
// is a number over 0 (any replicate column of the group counts). Zero, blank
// and negative cells are non-membership. An intersection's size is the number
// of elements whose membership pattern is exactly that combination, so the
// counts are exact element counts — never estimated from the drawing.
//
// The Venn's circle placement is area-proportional: circle areas are the set
// totals and lens areas are the pairwise totals, solved by the ported
// Graphitix geometry in lib/venn-geometry.ts (MIT, © 2026 Michel Wassef).
// The UpSet rendering (intersection bars, membership matrix, set-size bars)
// is Titer's own Plotly drawing in the conventional UpSet layout, which
// Graphitix also uses; no upstream drawing code is ported.
import type { GraphOptions, TableType } from "../../store/types";
import type { GraphFigure, GraphModule } from ".";
import { seriesKeyOf } from "../../lib/columns";
import type { Column } from "../../lib/dataset";
import { circleIntersectionArea, layoutFromCounts } from "../../lib/venn-geometry";
import { num } from "../../lib/format";
import { INK, addNote, graphFontFamily, pieLayout, rowCountOf, type Paint } from "./plot-helpers";

export interface SetRegion {
  /** Membership bitmask over `sets` (bit i = set i), exact pattern. */
  mask: number;
  setIdx: number[];
  size: number;
  rows: number[];
}

export interface SetMembership {
  sets: { name: string; size: number; rows: number[] }[];
  /** Every exact membership pattern with at least one element, mask order. */
  regions: SetRegion[];
  rowCount: number;
  rowsInNoSet: number;
  /** Some member cell held a value other than 1: magnitudes were ignored. */
  magnitudeIgnored: boolean;
  /** Cells below zero (read as non-membership). */
  negativeCells: number;
}

/** The set a column belongs to: its group on a grouped table, else itself. */
const setOf = (c: Column, tableType?: TableType) =>
  tableType === "grouped" ? seriesKeyOf(c.name) : (c.set ?? c.name);

/** The membership model of a table's columns: sets, exact regions, edge counts. */
export function membershipModel(columns: Column[], tableType?: TableType): SetMembership {
  const names: string[] = [];
  const bySet = new Map<string, Column[]>();
  for (const c of columns) {
    const key = setOf(c, tableType);
    if (!bySet.has(key)) {
      bySet.set(key, []);
      names.push(key);
    }
    bySet.get(key)!.push(c);
  }
  const rowCount = rowCountOf(columns);
  const sizes = names.map(() => 0);
  // Regions key by their member-index list, not a 32-bit mask: `1 << i`
  // wraps at i = 32 (and goes negative at 31), so a table with more than
  // 31 sets counted a member of set 33 as a member of set 1 (sweep 138).
  // `mask` stays the sum of 2**i (exact to 53 sets) for callers that read
  // it; `setIdx` is authoritative.
  const regionMap = new Map<string, SetRegion>();
  let rowsInNoSet = 0;
  let magnitudeIgnored = false;
  let negativeCells = 0;
  for (let r = 0; r < rowCount; r++) {
    const member: number[] = [];
    names.forEach((name, i) => {
      for (const c of bySet.get(name)!) {
        const v = c.byRow[r];
        if (v == null) continue;
        if (v < 0) negativeCells++;
        else if (v > 0) {
          if (!member.includes(i)) member.push(i);
          if (v !== 1) magnitudeIgnored = true;
        }
      }
    });
    if (member.length === 0) {
      rowsInNoSet++;
      continue;
    }
    for (const i of member) sizes[i]++;
    const key = member.join(",");
    const region = regionMap.get(key) ?? {
      mask: member.reduce((s, i) => s + 2 ** i, 0),
      setIdx: member,
      size: 0,
      rows: [],
    };
    region.size++;
    region.rows.push(r);
    regionMap.set(key, region);
  }
  return {
    sets: names.map((name, i) => ({
      name,
      size: sizes[i],
      rows: [...regionMap.values()].filter((r) => r.setIdx.includes(i)).flatMap((r) => r.rows),
    })),
    regions: [...regionMap.values()].sort(
      (a, b) => a.mask - b.mask || a.setIdx.length - b.setIdx.length || a.setIdx.join(",").localeCompare(b.setIdx.join(",")),
    ),
    rowCount,
    rowsInNoSet,
    magnitudeIgnored,
    negativeCells,
  };
}

/** The exact-region size of a membership mask (0 when no element has it). */
export const regionSize = (model: SetMembership, mask: number) =>
  model.regions.find((r) => r.mask === mask)?.size ?? 0;

/** The pairwise-total overlap of sets `a` and `b` (triple members included). */
const pairTotal = (model: SetMembership, a: number, b: number) =>
  model.regions.filter((r) => r.setIdx.includes(a) && r.setIdx.includes(b)).reduce((s, r) => s + r.size, 0);

/** UpSet intersection orderings (the modes Graphitix's UpSet offers). */
export function sortRegions(regions: SetRegion[], mode: GraphOptions["upsetSort"]): SetRegion[] {
  const bySizeDesc = (a: SetRegion, b: SetRegion) => b.size - a.size || b.setIdx.length - a.setIdx.length;
  const list = [...regions];
  switch (mode) {
    case "size-asc":
      return list.sort((a, b) => a.size - b.size || a.setIdx.length - b.setIdx.length || a.mask - b.mask);
    case "degree-desc":
      return list.sort((a, b) => b.setIdx.length - a.setIdx.length || b.size - a.size || a.mask - b.mask);
    case "degree-asc":
      return list.sort((a, b) => a.setIdx.length - b.setIdx.length || b.size - a.size || a.mask - b.mask);
    case "input":
      return list;
    default:
      return list.sort((a, b) => bySizeDesc(a, b) || a.mask - b.mask);
  }
}

const membershipNotes = (model: SetMembership, shown: number, label: string): string[] => {
  const notes: string[] = [];
  if (model.magnitudeIgnored)
    notes.push("Membership is binary here: any value over 0 counts as in the set, so magnitudes other than 1 are ignored.");
  if (model.rowsInNoSet > 0)
    notes.push(`${model.rowsInNoSet} ${model.rowsInNoSet === 1 ? "row is" : "rows are"} in no set and ${model.rowsInNoSet === 1 ? "is" : "are"} not drawn.`);
  if (model.negativeCells > 0)
    notes.push(`${model.negativeCells} negative ${model.negativeCells === 1 ? "cell is" : "cells are"} read as not in the set.`);
  if (shown < model.sets.length)
    notes.push(
      `Only the first ${shown} sets are shown (${model.sets.slice(0, shown).map((s) => `“${s.name}”`).join(", ")}); ${model.sets.slice(shown).map((s) => `“${s.name}”`).join(", ")} ${model.sets.length - shown === 1 ? "is" : "are"} left out — ${label}.`,
    );
  return notes;
};

const textFont = (options: GraphOptions, size = options.fontSize) => ({
  family: graphFontFamily(),
  size: Math.max(size, 10),
  color: INK,
});

const unit = (x: number, y: number): [number, number] => {
  const d = Math.hypot(x, y);
  return d > 0 ? [x / d, y / d] : [1, 0];
};

// ── Venn ───────────────────────────────────────────────────────────────────

function buildVenn(columns: Column[], options: GraphOptions, paint: Paint, _titles?: (string | null)[], _summary?: unknown, tableType?: TableType): GraphFigure {
  const model = membershipModel(columns, tableType);
  const layout: Record<string, unknown> = {
    ...pieLayout(options),
    showlegend: false,
    xaxis: {
      range: [-1.3, 1.3],
      showticklabels: false,
      showgrid: false,
      zeroline: false,
      ...(options.xLabel ? { title: { text: options.xLabel, font: textFont(options) } } : {}),
    },
    yaxis: {
      range: [-1.3, 1.3],
      showticklabels: false,
      showgrid: false,
      zeroline: false,
      scaleanchor: "x",
      scaleratio: 1,
      ...(options.yLabel ? { title: { text: options.yLabel, font: textFont(options) } } : {}),
    },
  };
  const fig: GraphFigure = {
    data: [
      {
        type: "scatter",
        mode: "markers",
        x: [-1.3, 1.3],
        y: [-1.3, 1.3],
        marker: { opacity: 0, size: 1 },
        hoverinfo: "skip",
        showlegend: false,
      },
    ],
    layout,
  };
  const notes: string[] = [];
  if (model.sets.length < 2) {
    addNote(
      fig,
      model.sets.length === 1
        ? `“${model.sets[0].name}” is the only set — a Venn diagram needs at least two sets.`
        : "No sets to draw — a Venn diagram needs at least two sets with numbers.",
      options,
    );
    return fig;
  }
  const shown = model.sets.slice(0, 3);
  notes.push(...membershipNotes(model, shown.length, "a Venn diagram shows at most three sets"));
  const zeroSets = shown.filter((s) => s.size === 0);
  if (zeroSets.length)
    notes.push(`${zeroSets.map((s) => `“${s.name}”`).join(", ")} ${zeroSets.length === 1 ? "is empty" : "are empty"} (no element is in ${zeroSets.length === 1 ? "it" : "them"}), so ${zeroSets.length === 1 ? "its circle" : "their circles"} draw at zero size.`);

  const [nA, nB, nC] = [0, 1, 2].map((i) => shown[i]?.size ?? 0);
  const pairAB = pairTotal(model, 0, 1);
  const pairAC = pairTotal(model, 0, 2);
  const pairBC = pairTotal(model, 1, 2);
  const L = layoutFromCounts(nA, nB, nC, pairAB, pairAC, pairBC);
  if (shown.length === 3) {
    // Not every pairwise triple is realizable by three circles: when the
    // demanded distances violate the triangle inequality, trilateration
    // clamps C and a drawn lens can come out far from its pair total
    // (plane31: B and C each inside A but disjoint draws AC as empty).
    // Never let that pass silently — the labelled counts stay exact, so
    // say on the figure that the overlap areas are approximate. A
    // deviation under half an element is invisible at any drawn size.
    const realised: [number, number][] = [
      [circleIntersectionArea(L.rA, L.rB, Math.hypot(L.Bx - L.Ax, L.By - L.Ay)), pairAB],
      [circleIntersectionArea(L.rA, L.rC, Math.hypot(L.Cx - L.Ax, L.Cy - L.Ay)), pairAC],
      [circleIntersectionArea(L.rB, L.rC, Math.hypot(L.Cx - L.Bx, L.Cy - L.By)), pairBC],
    ];
    const off = realised.some(([got, want]) => {
      const dev = Math.abs(got - want);
      return dev > 0.5 && dev > 0.01 * Math.max(got, want);
    });
    if (off)
      notes.push(
        "Three circles cannot show all pairwise overlaps exactly for these counts, so the overlap areas are approximate — the labelled counts are exact.",
      );
  }
  const raw = [
    { x: L.Ax, y: L.Ay, r: L.rA },
    { x: L.Bx, y: L.By, r: L.rB },
    { x: L.Cx, y: L.Cy, r: L.rC },
  ].slice(0, shown.length);
  const minX = Math.min(...raw.map((c) => c.x - c.r));
  const maxX = Math.max(...raw.map((c) => c.x + c.r));
  const minY = Math.min(...raw.map((c) => c.y - c.r));
  const maxY = Math.max(...raw.map((c) => c.y + c.r));
  const span = Math.max(maxX - minX, maxY - minY);
  const scale = span > 0 ? 2 / span : 1;
  const midX = (minX + maxX) / 2;
  const midY = (minY + maxY) / 2;
  const circles = raw.map((c) => ({ x: (c.x - midX) * scale, y: (c.y - midY) * scale, r: c.r * scale }));
  const centroid = {
    x: circles.reduce((s, c) => s + c.x, 0) / circles.length,
    y: circles.reduce((s, c) => s + c.y, 0) / circles.length,
  };

  const shapes: Record<string, unknown>[] = [];
  const annotations: Record<string, unknown>[] = [];
  shown.forEach((set, i) => {
    const c = circles[i];
    const pattern = paint.pattern(set.name, i);
    const edge = paint.edge(set.name, i);
    shapes.push({
      type: "circle",
      xref: "x",
      yref: "y",
      x0: c.x - c.r,
      y0: c.y - c.r,
      x1: c.x + c.r,
      y1: c.y + c.r,
      fillcolor: paint.fill(set.name, i),
      line: { color: edge.color, width: edge.width },
      ...(pattern ? { fillpattern: { pattern: pattern.shape, fgcolor: pattern.fgcolor, bgcolor: pattern.bgcolor } } : {}),
    });
    const [ux, uy] = unit(c.x - centroid.x, c.y - centroid.y);
    annotations.push({
      x: c.x + ux * (c.r + 0.14),
      y: c.y + uy * (c.r + 0.14),
      xref: "x",
      yref: "y",
      text: set.name,
      showarrow: false,
      xanchor: "center",
      yanchor: "middle",
      font: textFont(options),
    });
  });

  if (options.setShowCounts !== false) {
    // A label point per exact region: singletons sit outboard in their own
    // circle, a pair lens sits between its two centres pushed off the third,
    // and the triple sits at the centroid.
    const labelFor = (region: SetRegion): [number, number] | null => {
      const cs = region.setIdx.map((i) => circles[i]);
      const mx = cs.reduce((s, c) => s + c.x, 0) / cs.length;
      const my = cs.reduce((s, c) => s + c.y, 0) / cs.length;
      if (cs.length === 1) {
        const [ux, uy] = unit(cs[0].x - centroid.x, cs[0].y - centroid.y);
        return [cs[0].x + ux * cs[0].r * 0.45, cs[0].y + uy * cs[0].r * 0.45];
      }
      const others = shown.flatMap((_, i) => (region.setIdx.includes(i) ? [] : [circles[i]]));
      if (!others.length) return [mx, my];
      const [ux, uy] = unit(mx - others[0].x, my - others[0].y);
      const r = Math.min(...cs.map((c) => c.r));
      return [mx + ux * r * 0.3, my + uy * r * 0.3];
    };
    for (const region of model.regions) {
      if (region.setIdx.some((i) => i >= shown.length)) continue;
      const at = labelFor(region);
      if (!at) continue;
      annotations.push({
        x: at[0],
        y: at[1],
        xref: "x",
        yref: "y",
        text: num(region.size),
        showarrow: false,
        xanchor: "center",
        yanchor: "middle",
        font: textFont(options),
      });
    }
  }
  layout.shapes = shapes;
  layout.annotations = annotations;
  if (notes.length) addNote(fig, notes.join(" "), options);
  return fig;
}

export const venn: GraphModule = {
  label: "Venn diagram",
  family: "sets",
  axes: () => ({}),
  defaults: { fill: 0.45, setShowCounts: true },
  patterns: () => true,
  build: buildVenn as GraphModule["build"],
};

// ── UpSet ──────────────────────────────────────────────────────────────────

/** How many sets an UpSet draws at most (rows of the membership matrix). */
export const UPSET_MAX_SETS = 12;

function buildUpSet(columns: Column[], options: GraphOptions, paint: Paint, _titles?: (string | null)[], _summary?: unknown, tableType?: TableType): GraphFigure {
  const all = membershipModel(columns, tableType);
  const shownNames = new Set(all.sets.slice(0, UPSET_MAX_SETS).map((s) => s.name));
  const shownColumns = columns.filter((c) => shownNames.has(setOf(c, tableType)));
  const model = shownColumns.length ? membershipModel(shownColumns, tableType) : all;
  const layout = pieLayout(options);
  const fig: GraphFigure = { data: [], layout };
  const notes: string[] = [];
  if (model.sets.length < 2) {
    addNote(
      fig,
      model.sets.length === 1
        ? `“${model.sets[0].name}” is the only set — an UpSet plot needs at least two sets.`
        : "No sets to draw — an UpSet plot needs at least two sets with numbers.",
      options,
    );
    return fig;
  }
  notes.push(...membershipNotes(all, model.sets.length, "an UpSet plot shows at most 12 sets"));
  const intersections = sortRegions(model.regions, options.upsetSort ?? "size-desc");
  if (!intersections.length) {
    addNote(fig, "No element is in any set, so there is no intersection to draw.", options);
    return fig;
  }
  const setNames = model.sets.map((s) => s.name);
  const k = setNames.length;
  const n = intersections.length;
  const first = model.sets[0];
  const barEdge = paint.edge(first.name, 0);
  const maxSet = Math.max(...model.sets.map((s) => s.size), 1);
  // The matrix subplot (below the intersection bars) runs on one numeric
  // axis: matrix column i sits at x = i, matrix row j at y = j (0 at the
  // top), and the set-size bars occupy a left band
  // [BAND_X0, BAND_X0 + BAND_W] scaled by size, so every bar and dot lands
  // on its set's row by construction.
  const BAND_X0 = -1.1;
  const BAND_W = 0.95;

  const matrixTraces: Record<string, unknown>[] = [];
  const inactive: { x: number[]; y: number[] } = { x: [], y: [] };
  intersections.forEach((region, i) => {
    const memberSet = new Set(region.setIdx);
    setNames.forEach((_, j) => {
      if (!memberSet.has(j)) {
        inactive.x.push(i);
        inactive.y.push(j);
      }
    });
    const lineColor = paint.color(setNames[region.setIdx[0]], region.setIdx[0]);
    matrixTraces.push({
      type: "scatter",
      yaxis: "y2",
      mode: "lines+markers",
      x: region.setIdx.map(() => i),
      y: [...region.setIdx],
      line: { color: lineColor, width: options.lineWidth },
      marker: {
        color: region.setIdx.map((j) => paint.dot(setNames[j], j)),
        size: 11,
        line: { color: INK, width: 1 },
      },
      hoverinfo: "skip",
      showlegend: false,
    });
  });

  fig.data = [
    {
      type: "bar",
      yaxis: "y2",
      orientation: "h",
      x: model.sets.map((s) => (s.size / maxSet) * BAND_W),
      base: BAND_X0,
      y: model.sets.map((_, j) => j),
      width: 0.7,
      customdata: model.sets.map((s) => s.size),
      marker: {
        color: model.sets.map((s, i) => paint.fill(s.name, i)),
        line: { color: model.sets.map((s, i) => paint.edge(s.name, i).color), width: options.outline },
      },
      hovertemplate: "%{customdata}<extra>Set size</extra>",
      showlegend: false,
    },
    {
      type: "bar",
      x: intersections.map((_, i) => i),
      y: intersections.map((r) => r.size),
      customdata: intersections.map((r) => r.setIdx.map((j) => setNames[j]).join(" & ")),
      marker: { color: paint.fill(first.name, 0), line: { color: barEdge.color, width: barEdge.width } },
      ...(options.setShowCounts !== false
        ? { text: intersections.map((r) => num(r.size)), textposition: "outside", textfont: textFont(options) }
        : {}),
      hovertemplate: "%{customdata}: %{y}<extra>Intersection size</extra>",
      showlegend: false,
    },
    ...(inactive.x.length
      ? [
          {
            type: "scatter",
            yaxis: "y2",
            mode: "markers",
            x: inactive.x,
            y: inactive.y,
            marker: { color: "#D1D5DB", size: 8 },
            hoverinfo: "skip",
            showlegend: false,
          },
        ]
      : []),
    ...matrixTraces,
  ];
  layout.showlegend = false;
  // Room for the set names left of the band: this layout has no Y tick labels
  // for Plotly's automargin to reserve space for, so ask for it outright.
  layout.margin = { ...((layout.margin as Record<string, unknown>) ?? {}), l: 175 };
  layout.xaxis = {
    range: [BAND_X0 - 0.18, n - 1 + 0.65],
    showticklabels: false,
    zeroline: false,
    showgrid: false,
    // The x axis enumerates intersections; their sizes are the y axis
    // (sweep 138: "Intersection size" titled the wrong axis).
    title: { text: options.xLabel || "Intersection", font: textFont(options) },
  };
  // Two stacked plots on the shared x axis: intersection sizes on a value
  // axis above (y), the membership matrix and set-size bars below (y2, rows
  // top-down). One axis cannot serve both — counts and row indices are
  // different units, and mixing them made bar heights meaningless.
  const maxInt = Math.max(...intersections.map((r) => r.size), 1);
  layout.yaxis = {
    domain: [0.55, 1],
    range: [0, maxInt * 1.18],
    zeroline: false,
    showgrid: false,
    tickfont: textFont(options),
    title: { text: "Intersection size", font: textFont(options) },
  };
  layout.yaxis2 = {
    domain: [0, 0.45],
    anchor: "x",
    range: [k - 0.5, -0.5],
    showticklabels: false,
    zeroline: false,
    showgrid: false,
  };
  layout.annotations = [
    {
      x: BAND_X0 + BAND_W / 2,
      y: -0.48,
      xref: "x",
      yref: "y2",
      text: options.yLabel || "Set size",
      showarrow: false,
      xanchor: "center",
      yanchor: "bottom",
      font: textFont(options),
    },
    ...setNames.map((name, j) => ({
      x: BAND_X0 - 0.08,
      y: j,
      xref: "x",
      yref: "y2",
      text: name,
      showarrow: false,
      xanchor: "right",
      yanchor: "middle",
      font: textFont(options),
    })),
  ];
  if (notes.length) addNote(fig, notes.join(" "), options);
  return fig;
}

export const upset: GraphModule = {
  label: "UpSet plot",
  family: "sets",
  axes: () => ({}),
  defaults: { setShowCounts: true, upsetSort: "size-desc" },
  patterns: () => true,
  build: buildUpSet as GraphModule["build"],
};
