// The compact controls of a graph's Format panel: one labelled row each.
import * as React from "react";
import { CaretUpDownIcon, PaletteIcon } from "@phosphor-icons/react";
import { Input, Segmented, Select, Switch, cn } from "../../ui/controls";
import { Row, SETTING_LINE, STEPPER_COLUMNS, Stepper } from "../../components/inspector";
import { colorName, paletteBackground, paletteNamed } from "../../lib/palettes";
import { TINT, visibleOutline } from "./plot-helpers";
import { PaletteDialog, draftFrom, type PaletteDraft } from "./palette-dialog";
import {
  CENTER_SHORT,
  chooseCenter,
  chooseColor,
  chooseDash,
  chooseError,
  chooseLineWidth,
  chooseXyStyle,
  XY_STYLE_SHORT,
  choosePalette,
  choosePattern,
  chooseShape,
  chooseSwatch,
  DASH_ARRAYS,
  ERROR_SHORT,
  PATTERN_PATHS,
  SHAPE_DOT,
  SHAPE_PATHS,
} from "./style-menus";
import {
  clamp,
  GRAPH_LIMITS,
  SAME_AS_FILL,
  type FillPattern,
  type GraphOptions,
  type GraphPalette,
  type Limits,
  type LineDash,
  isDotted,
  type PointShape,
  type SeriesStyle,
} from "../../store/types";

export type SetOptions = (patch: Partial<GraphOptions>) => void;

export function TextRow({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Row label={label}>
      <Input aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder="None" />
    </Row>
  );
}

/** A palette's colors in a small band. */
const PaletteBand = ({ palette }: { palette: GraphPalette }) => (
  <span
    className="h-3 w-16 shrink-0 rounded-sm border border-edge bg-origin-border"
    style={{ backgroundImage: paletteBackground(palette) }}
  />
);

/** The graph's palette: a native menu of them all (only gradients when `gradients`),
 *  Reverse Colors, and the window making or editing one of My Palettes. */
export function PaletteRow({
  value,
  gradients,
  onChange,
  onReverse,
}: {
  value: GraphPalette;
  gradients: boolean;
  onChange: (palette: GraphPalette) => void;
  onReverse: () => void;
}) {
  const [draft, setDraft] = React.useState<PaletteDraft | null>(null);
  const choose = () =>
    choosePalette(value, gradients, {
      pick: onChange,
      reverse: onReverse,
      create: (mine) => setDraft(draftFrom(value, mine)),
      edit: (palette, mine) => setDraft({ palette, mine, editing: palette.name }),
    });
  return (
    <Row label="Palette">
      <button
        type="button"
        aria-haspopup="menu"
        className="flex h-7 w-full items-center gap-2 rounded-md bg-control px-2 text-regular"
        onClick={() => void choose()}
      >
        <span className="truncate">{paletteNamed(value.name)?.label ?? value.name}</span>
        <span className="flex-1" />
        <PaletteBand palette={value} />
        <CaretUpDownIcon className="size-3.5 shrink-0 text-secondary" />
      </button>
      {draft && <PaletteDialog draft={draft} gradients={gradients} onClose={() => setDraft(null)} onDone={onChange} />}
    </Row>
  );
}

// Every mark of the panel (color, shape, line, pattern) fills about 80 % of its 20 px
// box, so they look the same size side by side, and has a thin edge (`--edge`) so a
// white mark shows in light mode and a black one in dark mode.
const HALO = "[filter:drop-shadow(0_0_0.5px_var(--edge))_drop-shadow(0_0_0.5px_var(--edge))]";

/** A point shape, drawn as in the menus (a circle's 24 of the 30 shown). */
function ShapeIcon({ shape, color }: { shape: PointShape; color: string }) {
  return (
    <svg viewBox="3 3 30 30" className={cn("size-5 shrink-0", isDotted(shape) && HALO)}>
      {isDotted(shape) ? (
        <>
          <path d={SHAPE_PATHS[shape]} fill="none" stroke={color} strokeWidth={3} />
          <path d={SHAPE_DOT} fill={color} />
        </>
      ) : (
        <path d={SHAPE_PATHS[shape]} fill={color} className="stroke-edge" strokeWidth={1.5} />
      )}
    </svg>
  );
}

/** A series' color: the Series section's own icon (Phosphor's Palette), drawn in it. */
const ColorIcon = ({ color }: { color: string }) => (
  <PaletteIcon className={cn("size-5 shrink-0", HALO)} color={color} />
);

/** A line with its dashes, drawn as in the menus. */
function LineIcon({ dash, color }: { dash: LineDash; color: string }) {
  return (
    <svg viewBox="0 0 36 36" className={cn("size-5 shrink-0", HALO)}>
      <path d="M4 18H32" stroke={color} strokeWidth={3} strokeDasharray={DASH_ARRAYS[dash].join(" ")} />
    </svg>
  );
}

/** A chip tinted with `color` under its pattern, as in the menus. */
function PatternIcon({ color, pattern }: { color: string; pattern?: FillPattern }) {
  const id = React.useId();
  return (
    <svg viewBox="0 0 20 20" className={cn("size-5 shrink-0", HALO)}>
      <pattern id={id} width={8} height={8} patternUnits="userSpaceOnUse">
        {pattern && <path d={PATTERN_PATHS[pattern]} stroke={color} strokeWidth={1.5} />}
      </pattern>
      <rect x={2} y={2} width={16} height={16} rx={2} fill={color} fillOpacity={TINT} stroke={color} />
      <rect x={2} y={2} width={16} height={16} rx={2} fill={`url(#${id})`} />
    </svg>
  );
}

/** What a series offers besides its color, while the graph draws it: its points'
 *  shape, its line's dashes, the pattern over its fill — and, where the graph
 *  summarizes (seq 375), its own center and error bars. */
interface SeriesOffer {
  shape?: boolean;
  dash?: boolean;
  pattern?: boolean;
  center?: boolean;
  error?: boolean;
  lineWidth?: boolean;
  xyStyle?: boolean;
}

// The columns of the series' rows, in order, and what heads each. The picture
// columns sit on a stepper's columns (`STEPPER_COLUMNS`), so they line up with
// the −/+ buttons below; the center/error words need w-24 of their own.
const COLUMNS = [
  ["color", "Color"],
  ["shape", "Shape"],
  ["dash", "Line"],
  ["pattern", "Pattern"],
] as const;
const TEXT_COLUMNS = [
  ["center", "Center"],
  ["error", "Error"],
  ["lineWidth", "Line"],
  ["xyStyle", "Draw"],
] as const;
const CELL = "flex shrink-0 justify-center";
// Where the series' 1, 2 or 3 picture columns sit, on a stepper's columns: the first
// on −, the last on +, a middle one on the value. Four (a graph with points, lines
// and patterns at once) takes four equal columns instead — still lined up, row to
// row, under the header.
const SLOTS: Record<number, string[]> = {
  1: ["col-start-3"],
  2: ["col-start-1", "col-start-3"],
  3: ["col-start-1", "col-start-2", "col-start-3"],
  4: ["col-start-1", "col-start-2", "col-start-3", "col-start-4"],
};

/** `cells` in the series' picture columns. */
function SeriesColumns({ cells }: { cells: React.ReactNode[] }) {
  const columns =
    cells.length > 3
      ? "grid shrink-0 grid-cols-[1.5rem_1.5rem_1.5rem_1.5rem] items-center gap-1"
      : STEPPER_COLUMNS;
  return (
    <div className={columns}>
      {cells.map((cell, i) => (
        <span key={i} className={cn("flex justify-center", SLOTS[cells.length]?.[i])}>
          {cell}
        </span>
      ))}
    </div>
  );
}

/** What each column of the series' rows sets, above them. */
export function SeriesHeader({ offer }: { offer: SeriesOffer }) {
  return (
    <div className="flex items-center gap-1">
      <span className="flex-1" />
      <SeriesColumns
        cells={COLUMNS.filter(([key]) => key === "color" || offer[key]).map(([, title]) => title)}
      />
      {TEXT_COLUMNS.filter(([key]) => offer[key]).map(([key, title]) => (
        <span key={key} className={cn(CELL, "w-24", "text-small text-secondary")}>
          {title}
        </span>
      ))}
    </div>
  );
}

/** A button drawn as what it picks (`icon`), opening a native menu of pictures. */
const PictureButton = ({ label, icon, onClick }: { label: string; icon: React.ReactNode; onClick: () => void }) => (
  <button type="button" aria-haspopup="menu" aria-label={label} title={label} onClick={onClick}>
    {icon}
  </button>
);

/** One series' name, then one button per thing it offers, each its own native menu:
 *  its color, then its points' shape, its line's dashes, its fill's pattern —
 *  and, where the graph summarizes (seq 375), its center and error bars, each
 *  Default (the graph's choice, shown as such) or its own kind. Every
 *  series offers the same, so the buttons line up in columns under `SeriesHeader`,
 *  each saying what it sets on hover (its help tag). Only
 *  the color is drawn in color: the others in gray, so the columns read apart (their
 *  menus show the series' color). */
export function SeriesRow({
  label,
  palette,
  style,
  offer,
  center,
  error,
  lineWidth = 2,
  xyStyle = "points",
  own,
  onChange,
}: {
  label: string;
  palette: GraphPalette;
  style: { color: string; shape: PointShape; dash: LineDash; pattern?: FillPattern };
  offer: SeriesOffer;
  /** The graph's Center / Error bars choices — what Default means for this series. */
  center: GraphOptions["center"];
  error: GraphOptions["error"];
  /** The graph's line width / XY draw mode — what Default means here (seq 367/368). */
  lineWidth?: number;
  xyStyle?: GraphOptions["xyStyle"];
  /** This series' own overrides, if any (undefined = all Default). */
  own?: SeriesStyle;
  onChange: (style: SeriesStyle) => void;
}) {
  const { color } = style;
  const cell = (button: React.ReactNode, width = "w-24") => <span className={cn(CELL, width)}>{button}</span>;
  const centerText = own?.center ? CENTER_SHORT[own.center] : `Default (${CENTER_SHORT[center]})`;
  const errorText = own?.error ? ERROR_SHORT[own.error] : `Default (${ERROR_SHORT[error]})`;
  const pictures = [
    <PictureButton
      label={`${label} color: ${colorName(palette, color)}`}
      icon={<ColorIcon color={color} />}
      onClick={() => void chooseSwatch(palette, color, (c) => onChange({ color: c }))}
    />,
    offer.shape && (
      <PictureButton
        label={`${label} shape`}
        icon={<ShapeIcon shape={style.shape} color="currentColor" />}
        onClick={() => void chooseShape(style.shape, (shape) => onChange({ shape }), color)}
      />
    ),
    offer.dash && (
      <PictureButton
        label={`${label} line`}
        icon={<LineIcon dash={style.dash} color="currentColor" />}
        onClick={() => void chooseDash(style.dash, (dash) => onChange({ dash }), color)}
      />
    ),
    offer.pattern && (
      <PictureButton
        label={`${label} pattern`}
        icon={<PatternIcon color="currentColor" pattern={style.pattern} />}
        onClick={() => void choosePattern(color, style.pattern, (pattern) => onChange({ pattern }))}
      />
    ),
  ].filter(Boolean);
  return (
    <div className="flex items-center gap-1 text-secondary">
      <span className="flex-1 truncate text-small text-primary">{label}</span>
      <SeriesColumns cells={pictures} />
      {offer.center &&
        cell(
          <button
            type="button"
            aria-label={`${label} center: ${centerText}`}
            title={centerText}
            className="w-24 truncate text-small text-secondary"
            onClick={() => void chooseCenter(own?.center, center, (c) => onChange({ center: c }))}
          >
            {centerText}
          </button>,
        )}
      {offer.error &&
        cell(
          <button
            type="button"
            aria-label={`${label} error bars: ${errorText}`}
            title={errorText}
            className="w-24 truncate text-small text-secondary"
            onClick={() => void chooseError(own?.error, error, (e) => onChange({ error: e }))}
          >
            {errorText}
          </button>,
        )}
      {offer.lineWidth &&
        cell(
          <button
            type="button"
            aria-label={`${label} line width: ${own?.lineWidth ?? `Default (${lineWidth}px)`}`}
            title={own?.lineWidth !== undefined ? `${own.lineWidth}px` : `Default (${lineWidth}px)`}
            className="w-24 truncate text-small text-secondary"
            onClick={() => void chooseLineWidth(own?.lineWidth, lineWidth, (w) => onChange({ lineWidth: w }))}
          >
            {own?.lineWidth !== undefined ? `${own.lineWidth}px` : `Default (${lineWidth}px)`}
          </button>,
        )}
      {offer.xyStyle &&
        cell(
          <button
            type="button"
            aria-label={`${label} draw: ${own?.xyStyle ? XY_STYLE_SHORT[own.xyStyle] : `Default (${XY_STYLE_SHORT[xyStyle]})`}`}
            title={own?.xyStyle ? XY_STYLE_SHORT[own.xyStyle] : `Default (${XY_STYLE_SHORT[xyStyle]})`}
            className="w-24 truncate text-small text-secondary"
            onClick={() => void chooseXyStyle(own?.xyStyle, xyStyle, (s) => onChange({ xyStyle: s }))}
          >
            {own?.xyStyle ? XY_STYLE_SHORT[own.xyStyle] : `Default (${XY_STYLE_SHORT[xyStyle]})`}
          </button>,
        )}
    </div>
  );
}

/** A color picked from a native menu, or none (or `SAME_AS_FILL`): the color it takes
 *  by default, which `same` names ("Same as Fill"). Shown as a ring of the color. */
export function ColorRow({
  label,
  palette,
  color,
  same,
  onChange,
}: {
  label: string;
  palette: GraphPalette;
  color: string | undefined;
  same: string;
  onChange: (color: string) => void;
}) {
  const chosen = color && color !== SAME_AS_FILL ? color : undefined;
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-small text-secondary">{label}</span>
      <button
        type="button"
        aria-haspopup="menu"
        title={chosen && colorName(palette, chosen)}
        aria-label={`${label}: ${chosen ? colorName(palette, chosen) : same}`}
        className="text-small text-secondary"
        onClick={() => void chooseColor(palette, color, same, onChange)}
      >
        {!chosen ? (
          same
        ) : (
          <svg viewBox="0 0 36 36" className="size-5 shrink-0">
            <circle cx="18" cy="18" r="13" fill="none" className="stroke-edge" strokeWidth={9} />
            <circle cx="18" cy="18" r="13" fill="none" stroke={chosen} strokeWidth={6} />
          </svg>
        )}
      </button>
    </div>
  );
}

/** A thickness in pixels, by half pixels within its `limits` (GRAPH_LIMITS: from 0, none,
 *  for outlines): outlines, lines, error bars, axes. */
export function ThicknessRow({
  label,
  value,
  limits,
  onChange,
}: {
  label: string;
  value: number;
  limits: Limits;
  onChange: (v: number) => void;
}) {
  return <Stepper label={label} value={value} min={limits.min} max={limits.max} step={0.5} onChange={onChange} />;
}

/** A share in steps of 10 %, within its `limits` (1 = 100 %): how opaque a fill is, how
 *  wide a gap. */
export function PercentRow({
  label,
  value,
  limits,
  help,
  onChange,
}: {
  label: string;
  value: number;
  limits: Limits;
  help?: string;
  onChange: (v: number) => void;
}) {
  return (
    <Stepper
      label={`${label} (%)`}
      help={help}
      value={Math.round(value * 100)}
      min={limits.min * 100}
      max={limits.max * 100}
      step={10}
      onChange={(v) => onChange(v / 100)}
    />
  );
}

/** An outline: its thickness, and its color (`width` comes with it when an outline of
 *  none must show). The same rows for shapes, points and selected points. */
export function OutlineRows({
  palette,
  width,
  limits,
  color,
  onWidth,
  onColor,
}: {
  palette: GraphPalette;
  width: number;
  limits: Limits;
  color: string | undefined;
  onWidth: (width: number) => void;
  onColor: (color: string, width?: number) => void;
}) {
  return (
    <>
      <ThicknessRow label="Outline" value={width} limits={limits} onChange={onWidth} />
      <ColorRow
        label="Outline color"
        palette={palette}
        color={color}
        same="Same as Fill"
        onChange={(c) => onColor(c, visibleOutline(width, c))}
      />
    </>
  );
}

/** A titled group of rows inside a section: what they all draw (Bars, Points…). */
export function Group({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-small font-medium text-primary">{title}</span>
      {children}
    </div>
  );
}

/** A choice drawn as a picture (`icon`), from a native menu of pictures. */
function PickRow({ label, icon, onClick }: { label: string; icon: React.ReactNode; onClick: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 text-primary">
      <span className="text-small text-secondary">{label}</span>
      <PictureButton label={label} icon={icon} onClick={onClick} />
    </div>
  );
}

/** The shape of every point. */
export const ShapeRow = ({ value, onChange }: { value: PointShape; onChange: (shape: PointShape) => void }) => (
  <PickRow
    label="Shape"
    icon={<ShapeIcon shape={value} color="currentColor" />}
    onClick={() => void chooseShape(value, onChange)}
  />
);

/** The dashes of every line. */
export const DashRow = ({ value, onChange }: { value: LineDash; onChange: (dash: LineDash) => void }) => (
  <PickRow
    label="Dash"
    icon={<LineIcon dash={value} color="currentColor" />}
    onClick={() => void chooseDash(value, onChange)}
  />
);

/** A number field, blank (reading "Auto") when Titer chooses it: any number typed applies,
 *  when the field is left or on Return, so the graph doesn't redraw for each digit typed. */
export function NumRow({
  label,
  value,
  required,
  accept,
  help,
  onChange,
}: {
  label: string;
  value?: number;
  /** A number it must hold: left blank, the field shows it again. */
  required?: boolean;
  /** A typed number outside this is rejected and the field shows the
   *  stored value again, instead of keeping the rejected text. */
  accept?: (v: number) => boolean;
  help?: string;
  onChange: (v?: number) => void;
}) {
  const shown = value === undefined ? "" : String(value);
  return (
    <Row label={label} help={help}>
      <Input
        aria-label={label}
        // A new key when the value changes elsewhere (Reset, Undo) shows it.
        key={shown}
        type="number"
        defaultValue={shown}
        placeholder={required ? undefined : "Auto"}
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        onBlur={(e) => {
          const typed = e.currentTarget.value;
          if (typed === shown) return;
          if (typed === "" && required) e.currentTarget.value = shown;
          else if (typed === "") onChange(undefined);
          else if (Number.isFinite(Number(typed)) && (!accept || accept(Number(typed)))) onChange(Number(typed));
          else e.currentTarget.value = shown;
        }}
      />
    </Row>
  );
}

/** The tick positions a TicksRow's text holds (seq 402): comma-, space-
 *  or semicolon-separated numbers, each once, in axis order; anything
 *  that is not a finite number is left out. Pure, so the checks pin the
 *  parsing without a DOM. */
export function parseTicksText(text: string): number[] {
  return [
    ...new Set(
      text
        .split(/[\s,;]+/)
        .filter((s) => s !== "")
        .map((s) => Number(s))
        .filter((v) => Number.isFinite(v)),
    ),
  ].sort((a, b) => a - b);
}

/** The persisted tick-list cap (project-file's MAX_EXTRA_TICKS): an edit
 *  past it would save whole and silently lose its tail on reopen. */
export const MAX_TICKS = 500;

/** A comma-separated list of tick positions (seq 402), committed on blur
 *  like NumRow — the text stays as typed while editing, and Reset/Undo
 *  (a new value) re-keys the field. Blank clears the list. */
export function TicksRow({
  label,
  value,
  help,
  onChange,
}: {
  label: string;
  value?: number[];
  help?: string;
  onChange: (v?: number[]) => void;
}) {
  const shown = value?.length ? value.join(", ") : "";
  return (
    <Row label={label} help={help}>
      <Input
        aria-label={label}
        key={shown}
        type="text"
        defaultValue={shown}
        placeholder="None"
        onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
        onBlur={(e) => {
          const typed = e.currentTarget.value;
          if (typed === shown) return;
          const parsed = parseTicksText(typed);
          // Past the persisted cap the edit would lose its tail on
          // reopen (Low#220): refuse it and restore the committed text.
          if (parsed.length > MAX_TICKS) {
            e.currentTarget.value = shown;
            return;
          }
          onChange(parsed.length ? parsed : undefined);
        }}
      />
    </Row>
  );
}

/** A labelled single-select row built on SegmentedControl. `wrap` lets the
 *  options flow onto more rows instead of squeezing into one (a long model
 *  list would clip otherwise). */
export function Choice<T extends string>({
  label,
  value,
  onChange,
  items,
  wrap,
  help,
}: {
  label: string;
  value: T;
  onChange: (v: T) => void;
  items: { value: T; label: string }[];
  wrap?: boolean;
  help?: string;
}) {
  return (
    <Row label={label} help={help}>
      <Segmented value={value} onChange={onChange} options={items} wrap={wrap} />
    </Row>
  );
}

export function Toggle({
  label,
  checked,
  disabled,
  help,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  help?: string;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className={SETTING_LINE} title={help}>
      <span className={cn("text-small text-secondary", disabled && "opacity-40")}>{label}</span>
      <Switch checked={checked} disabled={disabled} onChange={onChange} />
    </label>
  );
}

/** A labelled column-picker Select. `allowNone` adds a "None" option (→ undefined). */
export function ColumnSelectRow({
  label,
  value,
  names,
  allowNone,
  help,
  onChange,
}: {
  label: string;
  value?: string;
  names: string[];
  allowNone?: boolean;
  help?: string;
  onChange: (v: string | undefined) => void;
}) {
  return (
    <Row label={label} help={help}>
      <Select
        ariaLabel={label}
        value={value ?? ""}
        onChange={(v) => onChange(v || undefined)}
        placeholder={allowNone ? "None" : "Choose…"}
        options={names.map((n) => ({ value: n, label: n }))}
      />
    </Row>
  );
}

/** The drawing's width × height in px. A field applies when left or on Return, so a
 *  number half typed (the "6" of "640") isn't clamped on the way. */
export function SizeRow({
  width,
  height,
  onChange,
}: {
  width: number;
  height: number;
  onChange: (size: { width: number; height: number }) => void;
}) {
  const field = (key: "width" | "height", value: number) => (
    <Input
      // A new key when the size changes elsewhere (dragging an axis) shows the new value; the
      // field's own name in it, so a width equal to the height never shares the height's key.
      key={`${key}:${value}`}
      type="number"
      aria-label={key === "width" ? "Width" : "Height"}
      defaultValue={value}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onBlur={(e) => {
        const typed = e.currentTarget.valueAsNumber;
        const next = Number.isFinite(typed) ? clamp(Math.round(typed), GRAPH_LIMITS[key]) : value;
        e.currentTarget.value = String(next);
        if (next !== value) onChange({ width, height, [key]: next });
      }}
    />
  );
  return (
    <Row label="Size (px)" help="The graph's size as exported, at 96 px per inch; dragging an axis sets it too.">
      <div className="flex items-center gap-1.5">
        {field("width", width)}
        <span className="text-small text-secondary">×</span>
        {field("height", height)}
      </div>
    </Row>
  );
}
