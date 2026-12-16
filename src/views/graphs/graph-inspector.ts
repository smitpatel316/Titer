// The Graph Inspector (seq 413): a read-only panel showing the resolved
// formatting of what is picked on a graph — a drawn point (its drawn
// style against its own override), a picked drawing, or, with nothing
// picked, the graph's frame and axes as they resolve. Editing stays in
// the Format sections that already own each field; the inspector only
// reports, so its values can never disagree with what is drawn.
import { clamp, GRAPH_LIMITS, type Drawing, type GraphOptions, type PointStyle } from "../../store/types";
import { parsePointKey } from "../../lib/columns";
import { resolvedFrameColors } from "./axis-frame";
import { INK } from "./plot-helpers";

export interface InspectorRow {
  label: string;
  value: string;
}

export interface InspectorGroup {
  title: string;
  rows: InspectorRow[];
}

export interface GraphInspectorInput {
  options: GraphOptions;
  /** The picked points' keys, in pick order. */
  selectedKeys: string[];
  /** The style the figure draws for a key (see `drawnStyle`). */
  drawnStyleOf: (key: string) => { color: string; size: number; shape: string; fill: number; outline: number } | undefined;
  /** The picked drawing, when one is picked. */
  pickedDrawing?: Drawing;
  /** The X axis drew date/elapsed labels, so row-title labels never applied. */
  dateX?: boolean;
  /** A horizontal graph (its row-title labels draw on the Y settings' axis). */
  horizontal?: boolean;
}

const row = (rows: InspectorRow[], label: string, value: string) => rows.push({ label, value });

/** The inspector's groups for the current pick. A picked drawing wins
 *  over picked points (the Drawings section's pick is the graph view's
 *  active element); with neither, the graph's own resolved frame and
 *  axes are reported. */
export function graphInspectorGroups(input: GraphInspectorInput): InspectorGroup[] {
  const { options, selectedKeys, drawnStyleOf, pickedDrawing, dateX, horizontal } = input;
  if (pickedDrawing) {
    const d = pickedDrawing;
    const rows: InspectorRow[] = [];
    row(rows, "Kind", d.kind);
    row(rows, "From", `${d.x0}${d.y0 !== undefined ? `, ${d.y0}` : ""}`);
    if (d.x1 !== undefined || d.y1 !== undefined) row(rows, "To", `${d.x1 ?? ""}${d.y1 !== undefined ? `, ${d.y1}` : ""}`);
    row(rows, "Line colour", d.color ?? INK);
    row(rows, "Line width", `${d.width} px`);
    row(rows, "Line dashes", d.dash);
    if (d.fill !== undefined) row(rows, "Fill", d.fill);
    if (d.opacity !== undefined) row(rows, "Opacity", `${d.opacity}`);
    if (d.text !== undefined) row(rows, "Text", d.text);
    if (d.fontSize !== undefined) row(rows, "Text size", `${d.fontSize} px`);
    if (d.textColor !== undefined) row(rows, "Text colour", d.textColor);
    if (d.behind) row(rows, "Layer", "behind the data");
    return [{ title: "Picked drawing", rows }];
  }
  if (selectedKeys.length) {
    const key = selectedKeys[0];
    const { column, row: rowIndex } = parsePointKey(key);
    const drawn = drawnStyleOf(key);
    const own: PointStyle | undefined = options.points?.[key];
    const rows: InspectorRow[] = [];
    row(rows, "Point", key);
    row(rows, "Column · row", `${column} · ${rowIndex + 1}`);
    if (selectedKeys.length > 1) row(rows, "Also picked", `${selectedKeys.length - 1} more`);
    if (drawn) {
      row(rows, "Drawn colour", drawn.color);
      row(rows, "Drawn size", `${drawn.size} px`);
      row(rows, "Drawn shape", drawn.shape);
      row(rows, "Drawn fill", `${Math.round(drawn.fill * 100)}%`);
      row(rows, "Drawn outline", `${drawn.outline} px`);
    } else {
      row(rows, "Drawn", "not currently drawn");
    }
    const ownBits = own
      ? Object.entries(own)
          .filter(([, v]) => v !== undefined)
          .map(([k, v]) => `${k}: ${k === "labelOffset" ? "moved by hand" : String(v)}`)
      : [];
    row(rows, "Its own style", ownBits.length ? ownBits.join(", ") : "none — the series/graph look");
    return [{ title: "Picked point", rows }];
  }
  const frame = resolvedFrameColors(options);
  const axes: InspectorRow[] = [];
  row(axes, "Frame", frame.frame);
  row(axes, "Paper colour", frame.paper);
  row(axes, "Plot colour", frame.plot);
  row(axes, "X spine", `${frame.xSpine}, ${frame.xSpineWidth} px`);
  row(axes, "Y spine", `${frame.ySpine}, ${frame.ySpineWidth} px`);
  if (options.rightYDataset) row(axes, "Right Y spine", `${frame.y2Spine}, ${frame.y2SpineWidth} px`);
  if (options.xOrigin !== undefined) row(axes, "X origin", `${options.xOrigin}`);
  if (options.yOrigin !== undefined) row(axes, "Y origin", `${options.yOrigin}`);
  // Resolved as the frame pass draws them — clamped to GRAPH_LIMITS, so
  // an out-of-range file value cannot make the inspector disagree with
  // the figure (sweep 129 L10).
  const finite = (v: number | undefined): v is number => typeof v === "number" && Number.isFinite(v);
  const titleAt = finite(options.yTitleLocation)
    ? clamp(options.yTitleLocation, GRAPH_LIMITS.yTitleLocation)
    : 0.5;
  row(axes, "Y title along axis", `${titleAt} (0 bottom, 1 top)`);
  const titleTurn = finite(options.yTitleRotation)
    ? clamp(options.yTitleRotation, GRAPH_LIMITS.yTitleRotation)
    : -90;
  row(axes, "Y title rotation", `${titleTurn}°`);
  const skip = finite(options.catTickSkip)
    ? Math.max(1, Math.floor(clamp(options.catTickSkip, GRAPH_LIMITS.catTickSkip)))
    : 1;
  const turned = finite(options.catTickRotate)
    ? `, turned ${clamp(options.catTickRotate, GRAPH_LIMITS.catTickRotate)}°`
    : "";
  row(axes, "Category labels", `every ${skip}${turned}`);
  if (options.xRowTitleLabels) {
    // As the frame pass applies them: a break, a log scale, hand-listed
    // X ticks, a date axis or a horizontal graph each leave the option
    // set but undrawn — report that rather than claiming row titles.
    const applied =
      !dateX &&
      !horizontal &&
      !options.xBreak &&
      options.xScale === "linear" &&
      !options.xTicks?.length;
    row(axes, "X tick labels", applied ? "row titles" : "row titles (option set, not drawn)");
  }
  const hidden = [
    options.xHidden ? "X" : null,
    options.yHidden ? "Y" : null,
    options.y2Hidden ? "right Y" : null,
  ].filter(Boolean);
  if (hidden.length) row(axes, "Hidden axes", hidden.join(", "));
  return [
    { title: "Graph", rows: axes },
    {
      title: "Pick something",
      rows: [{ label: "Points & drawings", value: "Pick a point or a drawing to inspect its resolved style" }],
    },
  ];
}
