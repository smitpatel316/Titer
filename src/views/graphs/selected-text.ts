// Selected Text (2.0.19 F13, Prism's Change > Selected Text): one text
// element's own font, size, colour and emphasis, applied to that element
// only. The pure half — the model, its file reader, and the Plotly/SVG
// font it resolves to — so the checks can pin it without a browser. The
// views (graph-view, figure-view) and the menu own the selection and the
// dialog; the renderers (plot-helpers, figure.ts) own applying it.
import type { FigureLabelStyle, FigureTextElement, GraphOptions, GraphTextElement, TextStyle } from "../../store/types";
import type { SelectedText } from "../../store/selected-text";

/** A press on a text element selects it — unless it is already the
 *  selection, when the press keeps its old meaning (type the title in
 *  place, drag an axis title's gap). */
export const pressSelectsText = (
  current: SelectedText | null,
  nodeId: string,
  element: GraphTextElement,
): boolean => !(current?.kind === "graph" && current.nodeId === nodeId && current.element === element);

/** The faces the dialog offers: the graph's default font, or a named face
 *  (the same faces as the Compact Letter Display's `lettersFont` — see
 *  `LETTERS_FONT_FAMILIES` in significance-overlay.ts). The model stores
 *  the CSS family string itself (undefined: the default font), so a style
 *  needs no lookup to draw. */
export const TEXT_FONT_FAMILIES: { value: string; label: string; family: string | undefined }[] = [
  { value: "default", label: "Default", family: undefined },
  { value: "arial", label: "Arial", family: "Arial, sans-serif" },
  { value: "helvetica", label: "Helvetica", family: "Helvetica, Arial, sans-serif" },
  { value: "times", label: "Times New Roman", family: "'Times New Roman', Times, serif" },
  { value: "georgia", label: "Georgia", family: "Georgia, serif" },
  { value: "courier", label: "Courier New", family: "'Courier New', Courier, monospace" },
  { value: "verdana", label: "Verdana", family: "Verdana, sans-serif" },
];

/** The faces a file may hold, as CSS strings. */
const KNOWN_FAMILIES = new Set(TEXT_FONT_FAMILIES.map((f) => f.family).filter((f): f is string => f !== undefined));

/** A graph-wide font face (seq 352) as a file holds it: a known CSS family
 *  string, or undefined — an unknown face reads as no graph font (the
 *  Default font preference), never as a substituted guess. */
export const readGraphFontFamily = (raw: unknown): string | undefined =>
  typeof raw === "string" && KNOWN_FAMILIES.has(raw) ? raw : undefined;

/** An element's size, in px on a graph and pt on a figure: a title may run
 *  larger than the graph's own font-size limits, so the range is wider
 *  than `GRAPH_LIMITS.fontSize`. */
export const TEXT_SIZE_LIMITS = { min: 6, max: 72 };

/** The style a figure element holds now: the figure title's own, the
 *  panel labels' shared font fields (as a text style), or one panel's
 *  title style. */
export const figureTextStyle = (
  node: { figureTitleStyle?: TextStyle; labelStyle?: FigureLabelStyle },
  element: FigureTextElement,
  panel?: { titleStyle?: TextStyle },
): TextStyle | undefined => {
  if (element === "figureTitle") return node.figureTitleStyle;
  if (element === "labels") {
    const s = node.labelStyle;
    if (!s) return undefined;
    const next: TextStyle = {};
    if (s.fontFamily !== undefined) next.fontFamily = s.fontFamily;
    if (s.color !== undefined) next.color = s.color;
    if (s.italic !== undefined) next.italic = s.italic;
    if (s.underline !== undefined) next.underline = s.underline;
    return Object.keys(next).length ? next : undefined;
  }
  return panel?.titleStyle;
};

/** The GraphOptions key holding an element's style. */
export const textStyleKey = (element: GraphTextElement): keyof GraphOptions =>
  (({ title: "titleStyle", xLabel: "xLabelStyle", yLabel: "yLabelStyle", y2Label: "y2LabelStyle", legend: "legendStyle", note: "noteStyle" }) as Record<
    GraphTextElement,
    "titleStyle" | "xLabelStyle" | "yLabelStyle" | "y2LabelStyle" | "legendStyle" | "noteStyle"
  >)[element];

/** An element's name, as the dialog's title shows it. */
export const GRAPH_TEXT_ELEMENT_LABELS: Record<GraphTextElement, string> = {
  title: "Graph title",
  xLabel: "X axis title",
  yLabel: "Y axis title",
  y2Label: "Right Y axis title",
  legend: "Legend",
  note: "Fit note",
};

/** A figure element's name, as the dialog's title shows it. */
export const FIGURE_TEXT_ELEMENT_LABELS: Record<FigureTextElement, string> = {
  figureTitle: "Figure title",
  labels: "Panel labels",
  panelTitle: "Panel title",
};

/** The style an element holds, if any. */
export const graphTextStyle = (options: GraphOptions, element: GraphTextElement): TextStyle | undefined =>
  options[textStyleKey(element)] as TextStyle | undefined;

/** A style with its empty fields stripped; undefined when nothing is set —
 *  an override set to nothing must not linger in the stored record as a
 *  dead key (seq 375). */
export const cleanTextStyle = (style: TextStyle): TextStyle | undefined => {
  const next: TextStyle = {};
  if (style.fontFamily !== undefined) next.fontFamily = style.fontFamily;
  if (style.fontSize !== undefined) next.fontSize = style.fontSize;
  if (style.color !== undefined) next.color = style.color;
  if (style.bold !== undefined) next.bold = style.bold;
  if (style.italic !== undefined) next.italic = style.italic;
  if (style.underline !== undefined) next.underline = style.underline;
  return Object.keys(next).length ? next : undefined;
};

/** `options` with `element`'s style replaced by `style` — and nothing else
 *  touched, so a change lands on that element only. An empty style clears
 *  the element's key, back to the defaults. */
export const applyTextStyle = (options: GraphOptions, element: GraphTextElement, style: TextStyle): GraphOptions => {
  const key = textStyleKey(element);
  const next = { ...options };
  const cleaned = cleanTextStyle(style);
  const styles = next as unknown as Record<string, TextStyle | undefined>;
  if (cleaned) styles[key] = cleaned;
  else delete styles[key];
  return next;
};

const isHex = (v: unknown): v is string => typeof v === "string" && /^#[0-9a-fA-F]{6}$/.test(v);

/** A text style as a file holds it: only well-formed fields survive — a
 *  bogus family, size or colour is dropped on its own, never the whole
 *  style. Out-of-range sizes clamp, as the graph's own limits do. */
export const readTextStyle = (raw: unknown): TextStyle | undefined => {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const next: TextStyle = {};
  if (typeof o.fontFamily === "string" && KNOWN_FAMILIES.has(o.fontFamily)) next.fontFamily = o.fontFamily;
  if (typeof o.fontSize === "number" && Number.isFinite(o.fontSize))
    next.fontSize = Math.max(TEXT_SIZE_LIMITS.min, Math.min(TEXT_SIZE_LIMITS.max, Math.round(o.fontSize)));
  if (isHex(o.color)) next.color = o.color;
  if (typeof o.bold === "boolean") next.bold = o.bold;
  if (typeof o.italic === "boolean") next.italic = o.italic;
  if (typeof o.underline === "boolean") next.underline = o.underline;
  return Object.keys(next).length ? next : undefined;
};

/** The Plotly font fields a style sets, over the element's usual font —
 *  only the fields the style names, so an unset style changes nothing. */
export const fontOverrides = (
  style: TextStyle | undefined,
): { family?: string; size?: number; color?: string } => {
  if (!style) return {};
  return {
    ...(style.fontFamily !== undefined ? { family: style.fontFamily } : {}),
    ...(style.fontSize !== undefined ? { size: style.fontSize } : {}),
    ...(style.color !== undefined ? { color: style.color } : {}),
  };
};

/** A style resolved against the element's usual font, whole: family, size
 *  and colour, each falling back to the usual value. */
export const resolveTextFont = (
  style: TextStyle | undefined,
  base: { family: string; size: number; color: string },
): { family: string; size: number; color: string } => ({
  family: style?.fontFamily ?? base.family,
  size: style?.fontSize ?? base.size,
  color: style?.color ?? base.color,
});

/** Plotly draws bold/italic/underline as markup in the text itself (its
 *  `font` carries no weight or slant — the same `<sup>` precedent the
 *  titles already use). No emphasis: the text comes back untouched. */
export const styledPlotlyText = (text: string, style: TextStyle | undefined): string => {
  if (!style || (!style.bold && !style.italic && !style.underline)) return text;
  let out = text;
  if (style.underline) out = `<u>${out}</u>`;
  if (style.italic) out = `<i>${out}</i>`;
  if (style.bold) out = `<b>${out}</b>`;
  return out;
};
