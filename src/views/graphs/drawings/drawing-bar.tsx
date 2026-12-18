// The drawing bar: floating over the desk, above the graph, its tools to draw by hand: the
// pointer, then each kind (`DRAWING_KINDS`). Plotly draws; this only says with what. Under
// it, the style of the drawing picked, each setting a native menu (as every color, dash
// and size of Titer), its text typed in place.
import * as React from "react";
import {
  ArrowUpRightIcon,
  CircleIcon,
  CursorIcon,
  LineSegmentIcon,
  SquareIcon,
  TextTIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { cn, IconButton } from "../../../ui/controls";
import { DRAWING_FONT_SIZE, GRAPH_LIMITS, type Drawing, type GraphPalette } from "../../../store/types";
import type { DrawTool } from "./drawings";
import { chooseDash, chooseDrawingColor, chooseValue, DASH_ARRAYS } from "../style-menus";
import { INK } from "../plot-helpers";

// The pointer, then a tool per kind of drawing: its name and icon name the drawings in the
// Format panel too (Drawings).
export const TOOLS: { tool: DrawTool; label: string; icon: React.ReactNode }[] = [
  { tool: "select", label: "Select", icon: <CursorIcon /> },
  { tool: "line", label: "Line", icon: <LineSegmentIcon /> },
  { tool: "arrow", label: "Arrow", icon: <ArrowUpRightIcon /> },
  { tool: "rect", label: "Rectangle", icon: <SquareIcon /> },
  { tool: "ellipse", label: "Ellipse", icon: <CircleIcon /> },
  { tool: "text", label: "Text", icon: <TextTIcon /> },
];

/** The tools, the one in hand shown pressed (gray, as the panels' buttons).
 *  A toolbar: one Tab stop (the tool in hand), ←/→ move between tools and take
 *  the one landed on, Home/End jump to the ends. */
export function DrawingBar({ tool, onTool }: { tool: DrawTool; onTool: (tool: DrawTool) => void }) {
  const onKeyDown = (index: number) => (e: React.KeyboardEvent<HTMLButtonElement>) => {
    // Modified arrows keep their graph shortcuts (Shift+Arrow nudges a
    // drawing 10 px); only the plain keys navigate the toolbar.
    if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    const step = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    const next = e.key === "Home" ? 0 : e.key === "End" ? TOOLS.length - 1 : step ? index + step : -1;
    if (next < 0 && !step) return;
    e.preventDefault();
    const wrapped = ((next % TOOLS.length) + TOOLS.length) % TOOLS.length;
    [...(e.currentTarget.parentElement?.querySelectorAll("button") ?? [])][wrapped]?.focus();
    onTool(TOOLS[wrapped]!.tool);
  };
  return (
    <div
      role="toolbar"
      aria-label="Draw"
      className="flex gap-0.5 rounded-lg border border-separator bg-surface p-1 shadow-sheet"
    >
      {TOOLS.map((t, i) => (
        <IconButton
          key={t.tool}
          tabIndex={tool === t.tool ? 0 : -1}
          aria-label={t.label}
          aria-pressed={tool === t.tool}
          className={cn(tool === t.tool && "bg-control text-primary")}
          onClick={() => onTool(t.tool)}
          onKeyDown={onKeyDown(i)}
        >
          {t.icon}
        </IconButton>
      ))}
    </div>
  );
}

// The values a drawing's settings take, within the limits every line, fill and text takes.
const THICKNESSES = [0.5, 1, 1.5, 2, 3, 4, 5, 6].filter((w) => w <= GRAPH_LIMITS.lineWidth.max);
const OPACITIES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1];
const FONT_SIZES = [8, 9, 10, 11, 12, 13, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72].filter(
  (v) => v <= DRAWING_FONT_SIZE.max,
);

/** A button of the style bar: its name, and what it holds (a color, a size…). */
function Setting({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="flex h-7 items-center gap-1.5 rounded-md px-2 text-small whitespace-nowrap text-secondary hover:bg-control"
    >
      {children}
    </button>
  );
}

/** A color's mark, as the Format panel's (a thin edge, so white shows too); none: `none`. */
const Swatch = ({ color, none }: { color?: string; none: string }) =>
  color ? (
    <svg viewBox="0 0 36 36" className="size-4 shrink-0">
      <circle cx="18" cy="18" r="14" className="fill-edge" />
      <circle cx="18" cy="18" r="12" fill={color} />
    </svg>
  ) : (
    <span>{none}</span>
  );

/** The style of a drawing picked on the graph: its line (color, thickness, dashes), its
 *  fill and opacity (a rectangle, an ellipse), its words (along a line, inside a shape, or
 *  the text itself: shown as they are typed) and their size, and Delete. `typing` changes
 *  when its words are wanted (a text just placed, a double-click): its field takes the keys. */
export function DrawingStyle({
  drawing: d,
  palette,
  fontSize,
  typing,
  onChange,
  onDelete,
}: {
  drawing: Drawing;
  palette: GraphPalette;
  /** The graph's own: a text's, until it is given its own. */
  fontSize: number;
  typing: number;
  onChange: (patch: Partial<Drawing>) => void;
  onDelete: () => void;
}) {
  const fills = d.kind === "rect" || d.kind === "ellipse";
  const isText = d.kind === "text";
  const field = React.useRef<HTMLTextAreaElement>(null);
  React.useEffect(() => {
    if (typing) field.current?.select();
  }, [typing]);
  // ←/→ move between the bar's buttons (the text field keeps its caret keys);
  // Enter/Space still press the button focused.
  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!(e.target instanceof HTMLButtonElement)) return;
    const buttons = [...e.currentTarget.querySelectorAll("button")];
    const index = buttons.indexOf(e.target);
    if (index < 0) return;
    // Modified arrows keep their graph shortcuts (Shift+Arrow nudges).
    if (e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
    const next =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? buttons.length - 1
          : e.key === "ArrowRight"
            ? index + 1
            : e.key === "ArrowLeft"
              ? index - 1
              : -1;
    if (next < 0) return;
    // Consume recognized navigation even at the edge: an unconsumed
    // ArrowRight here would reach the graph as a drawing nudge.
    e.preventDefault();
    if (next >= buttons.length) return;
    buttons[next]?.focus();
  };
  return (
    <div
      role="toolbar"
      aria-label="Drawing style"
      onKeyDown={onKeyDown}
      className="flex items-center gap-0.5 rounded-lg border border-separator bg-surface p-1 shadow-sheet"
    >
      <Setting
        label={isText ? "Color" : "Line color"}
        onClick={() => void chooseDrawingColor(palette, d.color, INK, (color) => onChange({ color }))}
      >
        {isText ? "Color" : "Line"} <Swatch color={d.color ?? INK} none="" />
      </Setting>
      {!isText && (
        <>
          <Setting
            label="Thickness"
            onClick={() =>
              void chooseValue(
                fills ? [0, ...THICKNESSES] : THICKNESSES, // a shape filled may have no outline
                d.width,
                (w) => `${w} px`,
                (width) => onChange({ width }),
              )
            }
          >
            {d.width} px
          </Setting>
          {d.kind !== "arrow" && (
            <Setting label="Dash" onClick={() => void chooseDash(d.dash, (dash) => onChange({ dash }))}>
              <svg viewBox="0 0 28 8" className="h-2 w-7">
                <line
                  x1="1"
                  y1="4"
                  x2="27"
                  y2="4"
                  stroke="currentColor"
                  strokeWidth={2}
                  strokeDasharray={DASH_ARRAYS[d.dash].join(" ")}
                />
              </svg>
            </Setting>
          )}
        </>
      )}
      {fills && (
        <>
          <Setting
            label="Fill"
            onClick={() => void chooseDrawingColor(palette, d.fill, null, (fill) => onChange({ fill }))}
          >
            Fill <Swatch color={d.fill} none="None" />
          </Setting>
          {d.fill && (
            <Setting
              label="Opacity"
              onClick={() =>
                void chooseValue(
                  OPACITIES,
                  d.opacity ?? 1,
                  (o) => `${Math.round(o * 100)}%`,
                  (opacity) => onChange({ opacity }),
                )
              }
            >
              {Math.round((d.opacity ?? 1) * 100)}%
            </Setting>
          )}
        </>
      )}
      <textarea
        ref={field}
        aria-label="Text"
        placeholder="Text"
        value={d.text ?? ""}
        rows={Math.min(4, Math.max(1, (d.text ?? "").split("\n").length))}
        className="mx-1 w-36 resize-none rounded-md border border-separator bg-surface px-2 py-1 text-regular"
        onChange={(e) => onChange({ text: e.currentTarget.value || undefined })}
        // Enter breaks the line (seq 727); Escape (or ⌘/Ctrl+Enter) leaves
        // the words; ⌫ with none left deletes the drawing itself (not a
        // held ⌫ still erasing them).
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === "Escape" || (e.key === "Enter" && (e.metaKey || e.ctrlKey))) e.currentTarget.blur();
          else if ((e.key === "Backspace" || e.key === "Delete") && !e.currentTarget.value && !e.repeat) onDelete();
        }}
        // A text left without words is no text: it goes.
        onBlur={() => isText && !d.text && onDelete()}
      />
      {(isText || d.text) && (
        <>
          <button
            type="button"
            aria-label="Bold"
            title="Bold"
            aria-pressed={!!d.bold}
            onClick={() => onChange({ bold: d.bold ? undefined : true })}
            className={cn(
              "h-7 w-9 shrink-0 rounded-md text-regular font-bold ring-1 ring-separator",
              d.bold ? "bg-chosen text-primary shadow-sm" : "text-secondary",
            )}
          >
            B
          </button>
          <button
            type="button"
            aria-label="Italic"
            title="Italic"
            aria-pressed={!!d.italic}
            onClick={() => onChange({ italic: d.italic ? undefined : true })}
            className={cn(
              "h-7 w-9 shrink-0 rounded-md text-regular font-bold italic ring-1 ring-separator",
              d.italic ? "bg-chosen text-primary shadow-sm" : "text-secondary",
            )}
          >
            I
          </button>
          <button
            type="button"
            aria-label="Underline"
            title="Underline"
            aria-pressed={!!d.underline}
            onClick={() => onChange({ underline: d.underline ? undefined : true })}
            className={cn(
              "h-7 w-9 shrink-0 rounded-md text-regular font-bold underline ring-1 ring-separator",
              d.underline ? "bg-chosen text-primary shadow-sm" : "text-secondary",
            )}
          >
            U
          </button>
        </>
      )}
      {d.text && (
        <Setting
          label="Text size"
          onClick={() =>
            void chooseValue(
              FONT_SIZES,
              d.fontSize ?? fontSize,
              (v) => `${v} px`,
              (fontSize) => onChange({ fontSize }),
            )
          }
        >
          {d.fontSize ?? fontSize} px
        </Setting>
      )}
      <IconButton aria-label="Delete" onClick={onDelete}>
        <TrashIcon />
      </IconButton>
    </div>
  );
}
