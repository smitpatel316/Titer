// Plotly, loaded on the first graph shown rather than at startup. The full
// `dist-min` build includes WebGL traces (`scattergl`) for large scatter plots (volcano).
import type { GraphTextElement } from "../../store/types";
import type { AxisBreakDisplay } from "./axis-breaks";

/** The display maps for the physical axes that drew a break, as
 *  `applyAxisBreaks` returns them — the conversions below take them so a
 *  pointer's place reads back in data, not display, coordinates. */
export type BreakMaps = { x?: AxisBreakDisplay; y?: AxisBreakDisplay };

type Plotly = {
  react: (el: HTMLElement, data: unknown[], layout: object, config: object) => Promise<unknown>;
  purge: (el: HTMLElement) => void;
  relayout: (el: HTMLElement, update: object) => Promise<unknown>;
  toImage: (
    figure: HTMLElement | { data: unknown[]; layout: object },
    opts: { format: "png" | "jpeg" | "svg"; width: number; height: number; scale: number },
  ) => Promise<string>;
};

let plotly: Promise<Plotly> | null = null;

export const loadPlotly = () => (plotly ??= import("plotly.js-dist-min").then((m) => m.default as Plotly));

/** The per-render uid Plotly draws from `Math.random()` (`plotly.min.js`:
 *  `fullLayout._uid = randstr(...)`, then `defs-<uid>`, `topdefs-<uid>`,
 *  `clip<uid>…`, `legend<uid>`, and one `trace<uid>` class per trace) —
 *  so even two renders on the same machine differ in SVG bytes (L8
 *  §4 cause 1), and the same machine's two exports differ too.
 *
 *  A second, smaller nondeterminism rides along: Plotly's `toSVG` sets
 *  `style.background = ""` on the root `<svg>` and only then appends
 *  `viewBox`, so whether the plotted svg already carried a `viewBox`
 *  decides the root tag's attribute order — it flips run to run
 *  (`style="" viewBox="…"` vs `viewBox="…" style=""`).
 *
 *  `normalizePlotlySvg` removes both, in the EXPORTER only (the
 *  on-screen view is untouched — it never serializes): every random id
 *  becomes the fixed `uid` (default `000000`, Plotly's own 6-hex shape),
 *  and the root tag's attributes are emitted in one canonical order
 *  (alphabetical by name; attribute order has no XML semantics). The
 *  result is deterministic per export on one machine: the same graph
 *  exported twice is byte-identical in SVG. Cross-platform PNG/SVG
 *  byte-equality is still out of reach (font rasterization, L8 cause 2)
 *  — screenshot tests keep the L8 similarity threshold.
 *
 *  `uid` scopes the ids: a lone graph exports with the default, while a
 *  figure's panels each pass their own (`p0`, `p1`, …) so panels composed
 *  into one SVG never share an id — normalizing every panel to the same
 *  token would make `url(#clip…)` resolve to the first panel's clip.
 *  Pure string surgery, fail-open: an SVG whose root tag doesn't parse
 *  is returned with its ids normalized and the tag untouched. */
export function normalizePlotlySvg(svg: string, uid = "000000"): string {
  const ids = svg
    .replace(/defs-[0-9a-f]{6}/g, `defs-${uid}`)
    .replace(/topdefs-[0-9a-f]{6}/g, `topdefs-${uid}`)
    .replace(/clip[0-9a-f]{6}/g, `clip${uid}`)
    .replace(/legend[0-9a-f]{6}/g, `legend${uid}`)
    .replace(/trace[0-9a-f]{6}/g, `trace${uid}`);
  const open = ids.indexOf("<svg");
  if (open < 0) return ids;
  let i = open + 4;
  let inQuote: string | null = null;
  while (i < ids.length) {
    const ch = ids[i];
    if (inQuote) {
      if (ch === inQuote) inQuote = null;
    } else if (ch === '"' || ch === "'") inQuote = ch;
    else if (ch === ">") break;
    i++;
  }
  if (i >= ids.length) return ids;
  const attrs = [...ids.slice(open + 4, i).matchAll(/([^\s=/>]+)="([^"]*)"/g)];
  if (!attrs.length) return ids;
  attrs.sort((a, b) => (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0));
  return ids.slice(0, open) + "<svg " + attrs.map((a) => `${a[1]}="${a[2]}"`).join(" ") + ">" + ids.slice(i + 1);
}

// The only file that knows Plotly's own shapes: its functions, the element it draws into
// and its events, and what it resolved once drawn (fields it doesn't document, read here alone).

/** What Plotly reports of something moved or drawn by hand: its new place, by attribute
 *  ("legend.x"…), or every shape once one is drawn (`shapes`). */
export type PlotMove = Record<string, unknown>;
/** A point event: the points under the pointer, and the mouse event. */
interface PlotEvent {
  points: { customdata?: unknown }[];
  event: MouseEvent;
}
/** The element Plotly draws into: its layout as given, and its events. */
export type PlotElement = HTMLDivElement & {
  layout: { annotations?: { name?: string }[]; shapes?: { name?: string }[] };
  on(name: "plotly_relayout", handler: (moved: PlotMove) => void): void;
  on(name: "plotly_restyle", handler: (update: [PlotMove, number[]]) => void): void;
  on(name: string, handler: (e: PlotEvent) => void): void;
  removeAllListeners(name: string): void;
};

/** An axis as Plotly drew it: its length in px, its range (log10 of the values on a log
 *  axis, places on an axis of categories), and its ticks, each at such a place. */
export type DrawnAxis = {
  _length?: number;
  _offset?: number;
  range?: number[];
  type?: string;
  _vals?: { x: number; text: string }[];
  p2l?: (px: number) => number;
  l2p?: (l: number) => number;
};
/** A plot as Plotly drew it: its size, margins and axes. */
export interface DrawnLayout {
  width?: number;
  height?: number;
  _size?: { l: number; r: number; t: number; b: number };
  xaxis?: DrawnAxis;
  yaxis?: DrawnAxis;
}
/** What Plotly resolved when it last drew in `el` (none before). */
export const drawnLayout = (el: HTMLElement): DrawnLayout | undefined =>
  (el as { _fullLayout?: DrawnLayout })._fullLayout;

/** The space around the plot area of `el`'s X and Y axes as Plotly drew them, in px: its
 *  margins, and on a graph with a second plot under it (survival's number at risk) that
 *  plot too. None before it has drawn. */
export function aroundAxes(el: HTMLElement): { l: number; r: number; t: number; b: number } | undefined {
  const { width, height, xaxis: xa, yaxis: ya } = drawnLayout(el) ?? {};
  if (!width || !height || xa?._offset == null || ya?._offset == null) return undefined;
  const [l, t] = [xa._offset, ya._offset];
  return { l, t, r: width - l - (xa._length ?? 0), b: height - t - (ya._length ?? 0) };
}

/** A place on the plot area, in its px (the graph's own, unzoomed). */
type Px = { x: number; y: number };

/** Where a point of the screen falls on the plot area `el` drew, in its px (a zoomed view's
 *  scale taken out); with `inside`, none outside the plot area. */
export function plotPixel(el: HTMLElement, clientX: number, clientY: number, inside = true): Px | undefined {
  const drawn = drawnLayout(el);
  const { xaxis: xa, yaxis: ya } = drawn ?? {};
  if (!drawn?.width || xa?._offset == null || ya?._offset == null) return undefined;
  const box = el.getBoundingClientRect();
  const scale = box.width / drawn.width;
  const p = { x: (clientX - box.left) / scale - xa._offset, y: (clientY - box.top) / scale - ya._offset };
  const out = p.x < 0 || p.y < 0 || p.x > (xa._length ?? 0) || p.y > (ya._length ?? 0);
  return inside && out ? undefined : p;
}

const lin = (axis: DrawnAxis, v: number) => (axis.type === "log" ? Math.log10(v) : v);
const value = (axis: DrawnAxis, l: number) => (axis.type === "log" ? 10 ** l : l);

/** Where values (x, y) of its axes stand on the plot area `el` drew, in its px. With a
 *  break's map for an axis, the values first go through the forward map (a value in the
 *  omitted range snaps to its nearest edge, as the figure's own shapes do) — never on a
 *  log axis, where no break ever draws. */
export function pixelOf(el: HTMLElement, x: number, y: number, maps?: BreakMaps): Px {
  const { xaxis: xa, yaxis: ya } = drawnLayout(el) ?? {};
  const at = (axis: DrawnAxis | undefined, v: number, map?: AxisBreakDisplay) =>
    axis?.l2p ? axis.l2p(map && axis.type !== "log" ? (map.map(v) ?? map.clamp(v)) : lin(axis, v)) : NaN;
  return { x: at(xa, x, maps?.x), y: at(ya, y, maps?.y) };
}

/** The values of its axes at a place of the plot area `el` drew, in its px. With a break's
 *  map for an axis, the display place reads back through the inverse (a place over the gap
 *  snaps to its nearest edge) — never on a log axis, where no break ever draws. */
export function valuesOf(el: HTMLElement, p: Px, maps?: BreakMaps): { x: number; y: number } {
  const { xaxis: xa, yaxis: ya } = drawnLayout(el) ?? {};
  const at = (axis: DrawnAxis | undefined, px: number, map?: AxisBreakDisplay) => {
    if (!axis?.p2l) return NaN;
    const d = axis.p2l(px);
    return map && axis.type !== "log" ? map.inverse(d) : value(axis, d);
  };
  return { x: at(xa, p.x, maps?.x), y: at(ya, p.y, maps?.y) };
}

/** The place under a point of the screen, at values of the axes `el` drew; none outside its
 *  plot area. */
export function valuesAt(
  el: HTMLElement,
  clientX: number,
  clientY: number,
  maps?: BreakMaps,
): { x: number; y: number } | undefined {
  const p = plotPixel(el, clientX, clientY);
  return p && valuesOf(el, p, maps);
}

/** The name of the text under `target` that Plotly moves itself: "legend" for the legend or
 *  a color legend, an annotation's name ("" when it has none); none elsewhere. */
export function textUnder(el: PlotElement, target: EventTarget): string | undefined {
  if (!(target instanceof Element)) return undefined;
  if (target.closest(".legend, .colorbar")) return "legend";
  const a = target.closest(".annotation");
  return a ? (el.layout.annotations?.[Number(a.getAttribute("data-index"))]?.name ?? "") : undefined;
}

/** Which title: the graph's ("plot") or an axis's (as drawn). */
export type TitleOf = "plot" | "x" | "y" | "y2";

/** The title under `target`: the graph's ("plot") or an axis's (as drawn), and its element. */
export function titleUnder(target: EventTarget): { of: TitleOf; el: Element } | undefined {
  const el = target instanceof Element ? target.closest(".g-gtitle, .g-xtitle, .g-ytitle, .g-y2title") : null;
  if (!el) return undefined;
  const of = (["g-gtitle", "g-xtitle", "g-ytitle", "g-y2title"] as const).find((c) => el.classList.contains(c))!;
  return { of: ({ "g-gtitle": "plot", "g-xtitle": "x", "g-ytitle": "y", "g-y2title": "y2" } as const)[of], el };
}

// Selected Text (2.0.19 F13): the text element under `target`, for
// click-to-select on the canvas — a title, the legend, or a named
// annotation (the fit note). The right Y axis's title is the second
// `.g-ytitle` Plotly draws (the left's is the first); with one Y title it
// is the Y axis's, as before.
export type SelectedTextHit = { element: GraphTextElement; el: Element };
export function selectedTextUnder(
  el: PlotElement,
  target: EventTarget,
): SelectedTextHit | undefined {
  const title = titleUnder(target);
  if (title) {
    if (title.of === "plot") return { element: "title", el: title.el };
    if (title.of === "x") return { element: "xLabel", el: title.el };
    const yTitles = [...el.querySelectorAll(".g-ytitle")];
    return { element: yTitles.length > 1 && yTitles[1] === title.el ? "y2Label" : "yLabel", el: title.el };
  }
  const name = textUnder(el, target);
  if (name === "legend") {
    const legend = target instanceof Element ? target.closest(".legend, .colorbar") : null;
    return legend ? { element: "legend", el: legend } : undefined;
  }
  // The dense layer's thinning note ("dense-error-note", DENSE_NOTE_NAME
  // in plot-helpers) selects as the note it is; exports strip it by name.
  if (name === "note" || name === "dense-error-note") {
    const note = target instanceof Element ? target.closest(".annotation") : null;
    return note ? { element: "note", el: note } : undefined;
  }
  // A relocated axis title (axis-frame placement) draws as a named
  // annotation, not a .g-xtitle/.g-ytitle: it selects as its axis label.
  if (name === "x-title" || name === "y-title") {
    const note = target instanceof Element ? target.closest(".annotation") : null;
    return note ? { element: name === "x-title" ? "xLabel" : "yLabel", el: note } : undefined;
  }
  return undefined;
}

/** The element a text element draws as, for the selection's outline: the
 *  title's group, the axis title's group (the right Y axis's is the second
 *  `.g-ytitle`), the legend, or the note's annotation. None when it isn't
 *  drawn (no title text, no legend, no note). */
export function textElementNode(el: PlotElement, element: GraphTextElement): Element | null {
  switch (element) {
    case "title":
      return el.querySelector(".g-gtitle");
    case "xLabel": {
      const i = el.layout.annotations?.findIndex((a) => a.name === "x-title") ?? -1;
      return i >= 0
        ? (el.querySelector(`.annotation[data-index="${i}"]`) ?? el.querySelector(".g-xtitle"))
        : el.querySelector(".g-xtitle");
    }
    case "yLabel": {
      const i = el.layout.annotations?.findIndex((a) => a.name === "y-title") ?? -1;
      return i >= 0
        ? (el.querySelector(`.annotation[data-index="${i}"]`) ?? el.querySelector(".g-ytitle"))
        : el.querySelector(".g-ytitle");
    }
    case "y2Label": {
      const all = el.querySelectorAll(".g-ytitle");
      return all.length > 1 ? all[1] : null;
    }
    case "legend":
      return el.querySelector(".legend, .colorbar");
    case "note": {
      const i = el.layout.annotations?.findIndex((a) => a.name === "note" || a.name === "dense-error-note") ?? -1;
      return i < 0 ? null : el.querySelector(`.annotation[data-index="${i}"]`);
    }
  }
}

/** Redraws the title of `axis` (as drawn) `gap` px from its tick labels. */
export const setTitleGap = (el: HTMLElement, axis: "x" | "y" | "y2", gap: number) =>
  loadPlotly().then((Plotly) =>
    Plotly.relayout(el, { [`${axis === "y2" ? "yaxis2" : `${axis}axis`}.title.standoff`]: gap }),
  );

/** The box of the text named `name` as Plotly drew it in `el`, its corners in px of the plot
 *  area (none if it isn't drawn). */
export function textBox(el: PlotElement, name: string): [number, number, number, number] | undefined {
  const i = el.layout.annotations?.findIndex((a) => a.name === name) ?? -1;
  const box = i < 0 ? undefined : el.querySelector(`.annotation[data-index="${i}"]`)?.getBoundingClientRect();
  const a = box && plotPixel(el, box.left, box.top, false);
  const b = box && plotPixel(el, box.right, box.bottom, false);
  return a && b ? [a.x, a.y, b.x, b.y] : undefined;
}
