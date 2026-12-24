// The data grid shared by every table type. Only the visible cells are
// rendered, so it stays fast with tens of thousands of rows. The grid owns the
// selection and the cell being edited; the table's data lives in the project
// store and every change goes through `update` (which Undo can take back).
//
// Layout: everything lives in one scroller. The column headers, the row numbers
// and a frozen Title column are sticky, so macOS moves them together with the
// cells, in the same frame.
//
// Accessibility (#604): the grid exposes itself as an ARIA grid — role=grid
// with its row/column counts, column headers, row headers, and every
// rendered cell as a gridcell with its row/column position — and the active
// cell (the one the keyboard moves and types into) via aria-activedescendant
// on the input that holds the focus. Positions are counted over the DATA
// rows and columns only: data row r is aria-rowindex r+1 and data column c
// is aria-colindex c+1, matching the row numbers the sighted user sees and
// the input's "column, row N" label; the header row itself is not counted,
// so aria-rowcount is the data-row count. Only the visible window is in
// the DOM (virtualization), so a screen reader learns the full size from
// aria-rowcount/aria-colcount and meets each row as it is scrolled into
// view. The frozen Title pane renders its own row wrappers for the same
// rows, but only the main pane's row claims the rowindex (seq 687): the
// frozen pane's row wrapper and the gutter rowheaders claim none, so each
// data row's aria-rowindex appears exactly once at row level. Gridcells
// still carry aria-rowindex per column — the standard virtualized-grid
// pattern — but no row-level element repeats it.
import * as React from "react";
import { clamp, DEFAULT_GRAPH_OPTIONS, SAME_AS_FILL, type TableData, type TableType } from "../../store/types";
import { useProjectActions, useProjectStore } from "../../store/use-project-store";
import {
  clearUnifiedSelection,
  selectionAppliesTo,
  setUnifiedFromTable,
  useUnifiedSelection,
} from "../../store/unified-selection";
import { paletteOf } from "../../lib/palettes";
import { pointStyleItems } from "../graphs/style-menus";
import type { TableMove } from "../../store/references";
import type { EditCommand } from "../../app-menu";
import { parseCell } from "../../lib/numeric";
import {
  DECIMAL_SEPARATOR_CHANGED_EVENT,
  commaDecimalCells,
  displayCellValue,
  loadDecimalSeparator,
  thousandsGroupedCells,
  type DecimalSeparator,
} from "../../lib/decimal-format";
import {
  CATEGORY_AUTOCOMPLETE_CHANGED_EVENT,
  loadCategoryAutocomplete,
} from "../../lib/category-autocomplete";
import { CELL_BACKGROUND_HEX, type CellBackgroundColor } from "../../lib/cell-colors";
import { displayXCell } from "../../lib/date-time";
import { levelSuggestions } from "../../lib/variable-types";
import { fileName } from "../../lib/paths";
import {
  DEFAULT_FONT_CHANGED_EVENT,
  defaultFontFamily,
  loadDefaultFont,
  type DefaultFont,
} from "../../lib/preferences";
import { seriesKeyOf } from "../../lib/columns";
import { formatLabelNodes } from "../../lib/label-format";
import { isGrouped, isNested, leadOf } from "../../lib/dataset";
import { alert, askPasteLink, clipboardText, popupMenu, readClipboardFormats as readClipboardFormatsNative } from "../../native";
import { WarningIcon, XIcon } from "@phosphor-icons/react";
import { cn, Button, IconButton } from "../../ui/controls";
import { CreateSeriesDialog, type CreateSeriesTarget } from "../../components/create-series-dialog";
const ImportDialog = React.lazy(() => import("./import-dialog").then((m) => ({ default: m.ImportDialog })));
import type { ImportChoices, ImportOffer } from "../../lib/import-choices";
import { fillSeries, generateSeries, type SeriesSpec } from "../../lib/series";
import { gridMenu, pointKeysIn, type MenuZone } from "./grid-menu";
import { useFound, useSearch } from "../../store/use-search";
import { parseQuery } from "../../lib/search";

import {
  pasteLinkFromContent,
  pasteLinkFromPath,
  pickLinkedSource,
  refreshLinkedFromFile,
} from "./linked-data";
import {
  applyPastedMarks,
  clearDecimalsForRange,
  clearSavedPasteSpecialOptions,
  columnsBeyond,
  convertCommaDecimals,
  convertThousandsGrouped,
  copiedCellsFor,
  COPY_CELL_LIMIT,
  dataEdge,
  defaultPasteSpecialOptions,
  EXCLUDE_CELL_LIMIT,
  excludeOverLimitMessage,
  fillMarks,
  fillRange,
  filledCellCount,
  findCells,
  findNextCell,
  freshColumnNames,
  integerBlockProblems,
  integerEntryProblem,
  loadSavedPasteSpecialOptions,
  parseTiterCellsFull,
  parseTSV,
  parseTiterCells,
  pasteOverflowAdvice,
  pasteSpecialBlock,
  pasteNames,
  plainPasteBlock,
  rangeCellCount,
  rememberCopiedCells,
  renameColumn,
  renameGroup,
  renameSubcolumn,
  renameSubgroup,
  rowLimit,
  savePasteSpecialOptions,
  setColumnWidths,
  TITER_CELLS_MIME,
  toHTMLTable,
  toTiterCells,
  toTSV,
  toggleExcluded,
  transposeBlock,
  transposeMarks,
  writeBlock,
  type PastedMarks,
  type Range,
} from "./table-data";
import {
  calculatedVariable,
  formulaOfText,
  isCalculatedColumn,
  isFormulaText,
  makeCalculatedVariable,
  setCalculatedFormula,
} from "../../lib/calcvars";
import {
  cellFormulaAt,
  formulaProvenance,
  isA1FormulaText,
  setCellFormula,
  shiftFormulaReferences,
} from "../../lib/formula-engine";

const ROW_H = 24;
const HEAD_H = 26;
const GUTTER_W = 48;
const OVERSCAN = 8;
// Empty rows and columns shown beyond the stored ones: the table feels endless.
const EXTRA_ROWS = 1000;
const EXTRA_COLS = 20;

// ── Column widths: set by the user, or fit to the header and the first rows ──

const FIT_WIDTH = { min: 64, max: 360 };
const SAMPLE_ROWS = 300;
const DRAG_MIN_W = 32;
const ctx = document.createElement("canvas").getContext("2d")!;
const textWidths = new Map<string, number>();
let measuredFont = "";

/** The width of `text` in the grid's font: the canvas measures in the
 *  preferred default font (seq 225 remainder L3), so a column fitted to
 *  its text fits what the grid actually draws. */
function textWidth(text: string): number {
  const font = `13px ${defaultFontFamily(loadDefaultFont())}`;
  if (font !== measuredFont) {
    ctx.font = font;
    measuredFont = font;
    textWidths.clear();
  }
  let w = textWidths.get(text);
  if (w === undefined) {
    if (textWidths.size > 20_000) textWidths.clear();
    textWidths.set(text, (w = ctx.measureText(text).width));
  }
  return w;
}

/** Width that fits `header` and the values of `rows` in column `c`. */
function fitWidth(rows: TableData["rows"], c: number, header: string): number {
  let w = textWidth(header);
  for (const row of rows) if (row[c]) w = Math.max(w, textWidth(row[c]!));
  return clamp(Math.ceil(w) + 20, FIT_WIDTH);
}

function columnWidths(data: TableData, headers: string[]): number[] {
  const sample = data.rows.slice(0, SAMPLE_ROWS);
  return headers.map((header, c) => data.widths?.[data.columns[c]] ?? fitWidth(sample, c, header));
}

/** What one cell shows, as the cell itself (and a screen reader) reads it:
 *  a date/elapsed X cell that can't be read shows "?" (seq 332) — the
 *  original text stays in the cell, so editing it starts from what was typed;
 *  the focused cell shows its full stored digits, not the rounded display. */
function cellText(data: TableData, r: number, c: number, separator: DecimalSeparator, focused: boolean): string {
  const value = data.rows[r]?.[c] ?? null;
  return c === 1 && (data.xFormat === "date" || data.xFormat === "elapsed")
    ? displayXCell(value, data.xFormat, data.xConversion)
    : displayCellValue(value, c >= 1 ? data.decimals?.[data.columns[c]] : undefined, separator, focused);
}

/** The DOM id of one cell's gridcell, so the input's aria-activedescendant
 *  can point at the active cell. Prefixed with the table id: two tables
 *  in two tabs render the same rows, and ids must stay unique. */
const cellId = (tableId: string, r: number, c: number) => `grid-cell-${tableId}-${r}-${c}`;

// ── Selection ──────────────────────────────────────────────────────────

type Point = { r: number; c: number };
type Selection = { anchor: Point; focus: Point };

const toRange = ({ anchor, focus }: Selection): Range => ({
  r0: Math.min(anchor.r, focus.r),
  r1: Math.max(anchor.r, focus.r),
  c0: Math.min(anchor.c, focus.c),
  c1: Math.max(anchor.c, focus.c),
});

const inRange = (g: Range, r: number, c: number) => r >= g.r0 && r <= g.r1 && c >= g.c0 && c <= g.c1;

/** `typed`: started by typing over the cell, so arrow keys save and move (as in Excel). */
type Editing =
  | { kind: "cell"; r: number; c: number; value: string; typed: boolean }
  | { kind: "column"; c: number; value: string }
  | { kind: "group"; key: string; value: string }
  | { kind: "subgroup"; group: string; key: string; value: string }
  | { kind: "subcolumn"; c: number; value: string };

/** Index of the column whose span holds `x` (xs = left edges, ascending). */
function columnAt(xs: number[], x: number): number {
  let lo = 0;
  let hi = xs.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (xs[mid] <= x) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}

interface GridProps {
  /** Its table's id: a search result found in it is shown (`useFound`). */
  id: string;
  /** Its table's name, for the grid's accessible name (#604). */
  label?: string;
  data: TableData;
  type: TableType;
  /** `label` names the edit for Undo ("Paste"); `move`: the columns or groups it renamed
   *  and the rows it moved, for the analyses and graphs that name them. */
  update: (next: TableData, label: string, move?: TableMove) => void;
  /** Shows a grouped table's Groups panel. */
  showGroups: () => void;
  /** Opens the Data Sets dialog (seq 309). */
  showDataSets: () => void;
  /** The table is frozen: no editing until unfrozen (seq 165). */
  tableFrozen?: boolean;
  /** Computed from another table: no editing until unlinked — except column
   *  widths and Keep Visible, which are the view's own. */
  locked?: boolean;
  /** A file offered to the Import dialog (seq 429): the grid shows the
   *  dialog over the live insertion point (`active`). Null when no import
   *  is in flight. */
  importOffer?: ImportOffer | null;
  /** The dialog's Import button: the confirmed choices plus the resolved
   *  insertion point (TableData coords), or null for a new table. */
  onConfirmImport?: (choices: ImportChoices, insertion: { r: number; c: number } | null) => void;
  /** The dialog's Cancel (or backdrop): drop the offer, import nothing. */
  onCancelImport?: () => void;
  /** The dialog's Choose…: pick a different file instead. */
  onChooseImportFile?: () => void;
}

const LAYOUT_EDITS = new Set(["Column Width", "Keep Visible"]);

/** Decimal-comma banner dismissals by table id (seq 728 / sweep 118):
 *  module state, so navigating away and back doesn't re-offer a
 *  convert the user already dismissed for the same detected set. */
const dismissedCommaByTable = new Map<string, string>();

/** Thousands-banner dismissals by table id (seq 951): same module-state
 *  lifetime as the decimal-comma dismissals above. */
const dismissedThousandsByTable = new Map<string, string>();

export function Grid({
  id,
  label,
  data,
  type,
  update: edit,
  showGroups,
  showDataSets,
  tableFrozen,
  importOffer,
  onConfirmImport,
  onCancelImport,
  onChooseImportFile,
  locked,
}: GridProps) {
  const { get, stylePoints, getTabState, updateTableInTab } = useProjectActions();
  const { activeTabId } = useProjectStore();
  const update: GridProps["update"] = (next, label, move) => {
    if (!locked || LAYOUT_EDITS.has(label)) edit(next, label, move);
  };
  const nested = isNested(data);
  const grouped = isGrouped(data) || nested;
  const replicates = data.replicates ?? 1;
  const subgroups = data.subgroups ?? 1;
  // The columns before the groups (Title, and an XY table's X), headed on both rows.
  const lead = leadOf(data);
  const headH = HEAD_H * (nested ? 3 : grouped ? 2 : 1);
  // Shown headers: the stored columns, then (except for grouped tables, whose columns
  // come from their groups) the names new columns would get. Grouped sub-columns show
  // only their part after "A:" — the group row above names the group. Nested
  // sub-columns show only their part after the last ":" ("R1") — the group and
  // subgroup rows above name those.
  const headers = React.useMemo(
    () =>
      grouped
        ? data.columns.map((name, c) =>
            c >= lead ? name.slice((nested ? name.lastIndexOf(":") : name.indexOf(":")) + 1) : name,
          )
        : [...data.columns, ...freshColumnNames(data.columns, type, EXTRA_COLS)],
    [data.columns, grouped, lead, nested, type],
  );
  const nRows = Math.min(data.rows.length + EXTRA_ROWS, rowLimit(data, type));
  const nCols = headers.length;
  // A column being resized shows its new width live; the table stores it on release.
  const [resizing, setResizing] = React.useState<{ cols: number[]; width: number } | null>(null);
  const baseWidths = React.useMemo(() => columnWidths(data, headers), [data, headers]);
  const sizedWidths = resizing
    ? baseWidths.map((w, c) => (resizing.cols.includes(c) ? resizing.width : w))
    : baseWidths;
  // Hidden row titles (seq 338): column 0 takes no width — display only.
  const widths = data.hideRowTitles ? sizedWidths.map((w, c) => (c === 0 ? 0 : w)) : sizedWidths;
  const xs = React.useMemo(() => {
    const out = [0];
    for (const w of widths) out.push(out[out.length - 1] + w);
    return out;
  }, [widths]);
  const totalW = xs[nCols];
  const excluded = React.useMemo(() => new Set(data.excluded), [data.excluded]);

  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const frozen = Boolean(data.freezeTitle) && !data.hideRowTitles;
  const [view, setView] = React.useState({ top: 0, left: 0, width: 800, height: 600 });
  const [sel, setSel] = React.useState<Selection>({ anchor: { r: 0, c: 1 }, focus: { r: 0, c: 1 } });
  const [editing, setEditingState] = React.useState<Editing | null>(null);
  // Create Series' target: the selection's top-left cell, set from the menu.
  const [series, setSeries] = React.useState<{ c: number; r: number; count: number } | null>(null);
  // Mirrors `editing` for finishEdit, which runs twice when saving also blurs the editor.
  const editingRef = React.useRef(editing);
  // Seq 966: the Tab run being entered across a row (Excel's Return
  // rule) — the column the run started in and the last column a Tab
  // committed from. Return then lands under the start column, one row
  // down, instead of under the last edited cell.
  const tabRunRef = React.useRef<{ r: number; start: number; last: number } | null>(null);
  const setEditing = (next: Editing | null) => {
    // A frozen table opens no editor: its values can't change until unfrozen
    // (seq 165). Closing still runs — the editor never opens, so there is
    // nothing to close.
    if (tableFrozen && next !== null) return;
    editingRef.current = next;
    setEditingState(next);
  };
  const range = toRange(sel);
  const active = sel.anchor; // the cell typing goes to, as in Excel
  // Unified selection (seq 953): this grid's row span is the shared
  // selection's rows, so points ring on the table's graphs. Publishing
  // is skipped on mount (a graph's selection reflected here must not be
  // clobbered by the grid's resting cursor) and once after Escape
  // clears the shared selection (the collapse to the active cell must
  // not republish it). Rows picked on a graph of this table light the
  // same row headers (`reflectedRows` below); the grid's own cell
  // selection/editing state stays local, as before.
  const uni = useUnifiedSelection();
  const publishInit = React.useRef(true);
  const suppressPublish = React.useRef(false);
  React.useEffect(() => {
    if (publishInit.current) {
      publishInit.current = false;
      return;
    }
    if (suppressPublish.current) {
      suppressPublish.current = false;
      return;
    }
    const rows: number[] = [];
    for (let r = range.r0; r <= range.r1; r++) rows.push(r);
    setUnifiedFromTable({ tabId: activeTabId, tableId: id, graphId: null }, rows);
  }, [range.r0, range.r1, activeTabId, id]);
  const reflectedRows =
    uni.origin === "graph" && selectionAppliesTo(uni, activeTabId, id) ? uni.rows : null;
  // The decimal separator (Preferences ▸ Data Entry): entry, paste, copy
  // and the cell display all read it; changing it re-renders at once.
  const [separator, setSeparator] = React.useState<DecimalSeparator>(loadDecimalSeparator);
  React.useEffect(() => {
    const onSep = () => setSeparator(loadDecimalSeparator());
    window.addEventListener(DECIMAL_SEPARATOR_CHANGED_EVENT, onSep);
    return () => window.removeEventListener(DECIMAL_SEPARATOR_CHANGED_EVENT, onSep);
  }, []);
  // Seq 728: in point-separator mode, decimal-comma cells ("1,5" typed or
  // pasted from a European collaborator) sit in the table as text and
  // drop out of analyses. Detect them and offer a one-click convert
  // above the grid; dismissing hides the offer until the detected set
  // changes. In comma mode entry already normalizes, so nothing shows.
  const commaCells = React.useMemo(
    () => (separator === "." ? commaDecimalCells(data) : []),
    [data, separator],
  );
  // Memoized (sweep 118): the signature joins every detected cell, and
  // the grid re-renders on scroll — a large pasted European table made
  // every scroll frame rebuild a megabyte-scale string.
  const commaSignature = React.useMemo(
    () => `${id}:${commaCells.map((cell) => `${cell.r},${cell.c}=${cell.value}`).join(";")}`,
    [id, commaCells],
  );
  // Dismissal survives a Grid remount (navigate away and back) via the
  // module map below (sweep 118) — the offer hides until the detected
  // set changes, as the comment above promises.
  const [dismissedComma, setDismissedCommaState] = React.useState<string | null>(
    () => dismissedCommaByTable.get(id) ?? null,
  );
  const setDismissedComma = (signature: string) => {
    dismissedCommaByTable.set(id, signature);
    setDismissedCommaState(signature);
  };
  const showCommaBanner = commaCells.length > 0 && dismissedComma !== commaSignature;
  // Seq 951 (#12 remainder): Excel thousands-grouped cells ("10,000"
  // pasted or typed) sit as text and drop out of analyses — seq 728's
  // detection deliberately leaves them alone. Seq 969 adds the other
  // spellings ("1 234 567", "1'234", "−5.5"), which read as text in
  // either separator mode, so this banner shows in both; in comma mode
  // detection offers only those spellings, never comma grouping.
  // Dismissing hides the offer until the detected set changes, exactly
  // like the decimal-comma banner above. The readings are disjoint, so
  // the two banners never claim the same cell.
  const thousandsCells = React.useMemo(() => thousandsGroupedCells(data, separator), [data, separator]);
  const thousandsSignature = React.useMemo(
    () => `${id}:${thousandsCells.map((cell) => `${cell.r},${cell.c}=${cell.value}`).join(";")}`,
    [id, thousandsCells],
  );
  const [dismissedThousands, setDismissedThousandsState] = React.useState<string | null>(
    () => dismissedThousandsByTable.get(id) ?? null,
  );
  const setDismissedThousands = (signature: string) => {
    dismissedThousandsByTable.set(id, signature);
    setDismissedThousandsState(signature);
  };
  const showThousandsBanner = thousandsCells.length > 0 && dismissedThousands !== thousandsSignature;
  // Category autocomplete (Preferences ▸ Data Entry): the grid re-reads the
  // preference at once, like the decimal separator.
  const [autocomplete, setAutocomplete] = React.useState(loadCategoryAutocomplete);
  React.useEffect(() => {
    const onAc = () => setAutocomplete(loadCategoryAutocomplete());
    window.addEventListener(CATEGORY_AUTOCOMPLETE_CHANGED_EVENT, onAc);
    return () => window.removeEventListener(CATEGORY_AUTOCOMPLETE_CHANGED_EVENT, onAc);
  }, []);
  // The default font (Preferences ▸ Appearance, seq 225 remainder L3):
  // the grid's text is set in it, like a new graph's — re-read at once.
  const [defaultFont, setDefaultFont] = React.useState<DefaultFont>(loadDefaultFont);
  React.useEffect(() => {
    const onFont = () => setDefaultFont(loadDefaultFont());
    window.addEventListener(DEFAULT_FONT_CHANGED_EVENT, onFont);
    return () => window.removeEventListener(DEFAULT_FONT_CHANGED_EVENT, onFont);
  }, []);
  // The highlighted autocomplete suggestion (-1: none) — reset on every
  // keystroke and every new edit, so a stale highlight never fills a value.
  const [suggestIdx, setSuggestIdx] = React.useState(-1);

  // Keep the selection inside the table when it shrinks (undo, delete, resize).
  const clampPoint = (p: Point): Point => ({
    r: Math.max(0, Math.min(nRows - 1, p.r)),
    // A hidden row-title column (seq 338) is never landed on.
    c: Math.max(data.hideRowTitles ? 1 : 0, Math.min(nCols - 1, p.c)),
  });
  if (range.r1 >= nRows || range.c1 >= nCols) {
    setSel({ anchor: clampPoint(sel.anchor), focus: clampPoint(sel.focus) });
  }

  // ── Scrolling and virtualization ─────────────────────────────────────

  const syncView = () => {
    const el = scrollerRef.current!;
    setView({ top: el.scrollTop, left: el.scrollLeft, width: el.clientWidth, height: el.clientHeight });
  };

  React.useLayoutEffect(() => {
    const observer = new ResizeObserver(syncView);
    observer.observe(scrollerRef.current!);
    return () => observer.disconnect();
  }, []);

  // The cells' viewport: the scroller minus the sticky row numbers and headers.
  const bodyW = view.width - GUTTER_W;
  const bodyH = view.height - headH;
  const frozenW = frozen ? widths[0] : 0;
  const r0 = Math.max(0, Math.floor(view.top / ROW_H) - OVERSCAN);
  const r1 = Math.min(nRows - 1, Math.ceil((view.top + bodyH) / ROW_H) + OVERSCAN);
  const c0 = Math.max(0, columnAt(xs, view.left) - 1);
  const c1 = Math.min(nCols - 1, columnAt(xs, view.left + bodyW) + 1);
  const visibleCols = Array.from({ length: c1 - c0 + 1 }, (_, i) => c0 + i);

  /** Scrolls just enough to show cell (r, c) outside the sticky parts. */
  const reveal = ({ r, c }: Point) => {
    const el = scrollerRef.current!;
    const h = el.clientHeight - headH;
    const w = el.clientWidth - GUTTER_W;
    const top = r * ROW_H;
    if (top < el.scrollTop) el.scrollTop = top;
    else if (top + ROW_H > el.scrollTop + h) el.scrollTop = top + ROW_H - h;
    if (frozen && c === 0) return;
    if (xs[c] < el.scrollLeft + frozenW) el.scrollLeft = xs[c] - frozenW;
    else if (xs[c + 1] > el.scrollLeft + w) el.scrollLeft = xs[c + 1] - w;
  };

  // One input always sits on the active cell and holds the keyboard focus. Idle, it's
  // invisible and empty; the first character typed into it starts editing. Keeping the
  // same element means no keystroke is lost and accents and input methods just work.
  const focusGrid = () => inputRef.current?.focus({ preventScroll: true });

  // ── Editing ──────────────────────────────────────────────────────────

  const write = (r: number, c: number, block: (string | null)[][], label: string) =>
    update(writeBlock(data, r, c, block, type, separator), label);
  const clear = (g: Range, label = "Clear") => update(fillRange(data, g, null), label);

  /** The range, cut at the stored data when it runs to the end of the shown rows or
   *  columns (a whole column or row selected), so fills don't write into empty space. */
  const fillable = (g: Range): Range => ({
    ...g,
    r1: g.r1 === nRows - 1 ? Math.max(g.r0, data.rows.length - 1) : g.r1,
    c1: g.c1 === nCols - 1 ? Math.max(g.c0, data.columns.length - 1) : g.c1,
  });

  /** ⌘D: copies the selection's top row down through it — or, with one row selected,
   *  the row above into it. */
  const fillDown = () => {
    const g = fillable(range);
    const from = g.r0 === g.r1 ? g.r0 - 1 : g.r0;
    if (from < 0) return;
    const source = Array.from({ length: g.c1 - g.c0 + 1 }, (_, i) => data.rows[from]?.[g.c0 + i] ?? null);
    // An A1 formula cell fills as a formula (seq 944): relative references
    // shift by the fill distance, `$` absolutes stay (the spreadsheet fill
    // rule), and a shift that would circle is refused leaving the filled
    // value. Other cells fill with their values through the usual write.
    const shiftedFormulas: { r: number; c: number; formula: string }[] = [];
    for (let i = 0; i < source.length; i++) {
      const f = cellFormulaAt(data, from, g.c0 + i);
      if (f) shiftedFormulas.push({ r: from, c: g.c0 + i, formula: f });
    }
    if (shiftedFormulas.length) {
      let next = writeBlock(
        data,
        from + 1,
        g.c0,
        Array.from({ length: g.r1 - from }, () => source),
        type,
        separator,
      );
      for (let r = from + 1; r <= g.r1; r++) {
        for (const { c, formula } of shiftedFormulas) {
          const res = setCellFormula(next, r, c, shiftFormulaReferences(formula, { rowDelta: r - from }));
          if ("data" in res) next = res.data;
        }
      }
      update(next, "Fill Down");
    } else {
      write(
        from + 1,
        g.c0,
        Array.from({ length: g.r1 - from }, () => source),
        "Fill Down",
      );
    }
    // Same silent-drop as the paste fill: a grouped/nested selection ending
    // past the stored columns loses the excess without a word.
    const beyondDown = columnsBeyond(data, g.c0, [source]);
    if (beyondDown)
      void alert(
        "Some Values Weren't Filled",
        `${beyondDown === 1 ? "1 column" : `${beyondDown} columns`} didn't fit in the table. ${pasteOverflowAdvice(type)}`,
      );
  };

  const startEdit = (r: number, c: number, value?: string, typed = false) => {
    // A calculated variable edits as its formula, not as the computed value
    // in the cell — typing over the value would throw the formula away.
    const shown =
      value ??
      (isCalculatedColumn(data, data.columns[c])
        ? `=${calculatedVariable(data, data.columns[c])!.formula}`
        : (cellFormulaAt(data, r, c) ?? (data.rows[r]?.[c] ?? "")));
    reveal({ r, c });
    setEditing({ kind: "cell", r, c, value: shown, typed });
    setSuggestIdx(-1);
    focusGrid();
  };
  const startRename = (c: number) => {
    if (c >= data.columns.length) return; // an empty column gets its name when data is written to it
    const name = data.columns[c];
    if (nested && c > 0) {
      // The bottom header names a replicate ("R1") — renaming it renames its subgroup.
      const parts = name.split(":");
      setEditing({ kind: "subgroup", group: parts[0], key: parts[1], value: parts[1] });
    } else if (grouped && c >= lead) setEditing({ kind: "group", key: seriesKeyOf(name), value: seriesKeyOf(name) });
    else setEditing({ kind: "column", c, value: name });
  };
  /** Renames the subgroup of the column `c` belongs to (the subgroup header row). */
  const startRenameSubgroup = (c: number) => {
    if (c >= data.columns.length) return;
    const parts = data.columns[c].split(":");
    setEditing({ kind: "subgroup", group: parts[0], key: parts[1], value: parts[1] });
  };
  /** Opens the subcolumn-title editor for column `c` (seq 335): the part
   *  after its last ":" — the bottom header's own text. */
  const startRenameSubcolumn = (c: number) => {
    if (c >= data.columns.length) return;
    const name = data.columns[c];
    setEditing({ kind: "subcolumn", c, value: name.slice(name.lastIndexOf(":") + 1) });
  };
  /** Renames the top-level group of the column `c` belongs to (the Group header
   *  row). `startRename` can't do this in a Nested table: its `nested` branch
   *  opens the subgroup editor instead. */
  const startRenameGroup = (c: number) => {
    if (c >= data.columns.length) return;
    const key = seriesKeyOf(data.columns[c]);
    setEditing({ kind: "group", key, value: key });
  };

  /** Ends editing, saving unless `cancel`, then moves the selection by
   *  (dr, dc) — or to `to` when given (seq 966's Return-after-Tab).
   *  Returns whether the edit ended: a refused commit (invalid
   *  formula, hidden row title, non-integer) leaves the editor open
   *  and returns false, so callers must not consume state — the Tab
   *  run above all — for a commit that never happened (sweep 170). */
  const finishEdit = (cancel: boolean, dr = 0, dc = 0, to?: Point): boolean => {
    const ed = editingRef.current;
    if (!ed) return false;
    const value = ed.value.trim();
    if (!cancel && ed.kind === "cell" && type === "multiple" && isFormulaText(value)) {
      // Prism's `=` gesture: a formula typed into a Multiple Variables table
      // becomes (or edits) a calculated variable instead of a typed value.
      // An invalid formula stays in the editor, with the problem named, so
      // the typed formula is never lost to a silent literal write.
      const name = data.columns[ed.c];
      const existing = name !== undefined ? calculatedVariable(data, name) : undefined;
      const columnEmpty =
        ed.c >= 1 && ed.c < data.columns.length && data.rows.every((row) => row[ed.c] == null);
      if (name !== undefined && (existing || columnEmpty)) {
        const res = existing
          ? setCalculatedFormula(data, name, formulaOfText(value))
          : makeCalculatedVariable(data, name, formulaOfText(value));
        if ("data" in res) {
          editingRef.current = null;
          update(res.data, existing ? "Edit Calculated Variable" : "Add Calculated Variable");
          move(to ? to.r - ed.r : dr, to ? to.c - ed.c : dc, false, { r: ed.r, c: ed.c });
          setEditing(null);
          focusGrid();
          return true;
        }
        void alert("That formula could not be used", res.error, "error");
        return false;
      }
    }
    if (
      !cancel &&
      ed.kind === "cell" &&
      ed.c >= 1 &&
      isFormulaText(value) &&
      isA1FormulaText(value) &&
      !isCalculatedColumn(data, data.columns[ed.c])
    ) {
      // The A1 gesture (seq 944): a spreadsheet formula typed into a data
      // cell (`=B2+C2`, `=SUM(B2:B5)`) becomes that cell's formula, its
      // value materialized by the store funnel like a typed value. The
      // Multiple Variables gesture above keeps first claim on its own
      // text (a calculated variable, or an empty column becoming one);
      // A1 text never parses as a named formula, and named text never
      // parses here, so neither gesture steals the other's input. A
      // formula that would circle back on itself is refused loudly and
      // the editor stays open with the typed text.
      const res = setCellFormula(data, ed.r, ed.c, value);
      if ("data" in res) {
        editingRef.current = null;
        update(res.data, "Set Cell Formula");
        move(to ? to.r - ed.r : dr, to ? to.c - ed.c : dc, false, { r: ed.r, c: ed.c });
        setEditing(null);
        focusGrid();
        return true;
      }
      void alert("That formula could not be used", res.error, "error");
      return false;
    }
    // Hidden row titles (seq 338) take no typed edit: the editor would be
    // invisible (zero width), so refuse loudly instead of writing blind.
    if (!cancel && ed.kind === "cell" && ed.c === 0 && data.hideRowTitles && value !== (data.rows[ed.r]?.[0] ?? "")) {
      void alert("Row Titles Are Hidden", "Show the row-title column to edit it (right-click a row number — Show Row Titles).", "error");
      return false;
    }
    // Integer-only columns (seq 337): a non-integer entry is refused
    // loudly and the editor stays open with the typed text — never
    // silently rounded, never silently dropped. A calculated column's
    // plain typing is ignored below anyway, so it is not checked here.
    if (
      !cancel &&
      ed.kind === "cell" &&
      !isCalculatedColumn(data, data.columns[ed.c]) &&
      integerEntryProblem(data, ed.c, value || null) !== null
    ) {
      void alert("Not an Integer", integerEntryProblem(data, ed.c, value)!, "error");
      return false;
    }
    editingRef.current = null;
    if (!cancel && ed.kind === "cell") {
      // A calculated column's values are computed, never typed: a plain
      // value typed into one is left alone (its formula still rules), and
      // only a `=` formula above rewrites it.
      if (!isCalculatedColumn(data, data.columns[ed.c]) && value !== (data.rows[ed.r]?.[ed.c] ?? ""))
        write(ed.r, ed.c, [[value || null]], "Typing");
      move(to ? to.r - ed.r : dr, to ? to.c - ed.c : dc, false, { r: ed.r, c: ed.c });
    }
    if (!cancel && ed.kind === "column") {
      update(renameColumn(data, ed.c, value), "Rename Column", { renamed: { [data.columns[ed.c]]: value } });
    }
    if (!cancel && ed.kind === "group")
      update(renameGroup(data, ed.key, value), "Rename Group", { renamed: { [ed.key]: value } });
    if (!cancel && ed.kind === "subcolumn") {
      const next = renameSubcolumn(data, ed.c, value);
      if (next.columns[ed.c] !== data.columns[ed.c])
        update(next, "Rename Subcolumn", { renamed: { [data.columns[ed.c]]: next.columns[ed.c] } });
    }
    if (!cancel && ed.kind === "subgroup") {
      // Pass the renamed columns through, so per-point styles in the subgroup
      // follow the rename instead of being dropped with their old column names.
      const next = renameSubgroup(data, ed.group, ed.key, value);
      const renamed = Object.fromEntries(
        data.columns
          .map((n, i) => [n, next.columns[i]] as const)
          .filter(([from, to]) => from !== to),
      );
      update(next, "Rename Subgroup", { renamed });
    }
    setEditing(null);
    focusGrid();
    return true;
  };

  /** Moves the active cell (or, extending, the selection's far corner) by (dr, dc). */
  const move = (dr: number, dc: number, extend: boolean, from = extend ? sel.focus : active) => {
    const p = clampPoint({ r: from.r + dr, c: from.c + dc });
    setSel(extend ? { anchor: sel.anchor, focus: p } : { anchor: p, focus: p });
    reveal(p);
  };

  // ── Keyboard, clipboard, edit menu ───────────────────────────────────

  const onCellKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    const arrows: Record<string, [number, number]> = {
      ArrowUp: [-1, 0],
      ArrowDown: [1, 0],
      ArrowLeft: [0, -1],
      ArrowRight: [0, 1],
    };
    if (editing) {
      // While category suggestions are open, the arrows move through them
      // and Enter fills the highlighted one instead of saving — the typed
      // arrow-to-save below only runs when no list is open.
      if (editing.kind === "cell" && suggestions.length > 0) {
        if (e.key === "ArrowDown") {
          setSuggestIdx((i) => Math.min(i + 1, suggestions.length - 1));
          e.preventDefault();
          return;
        }
        if (e.key === "ArrowUp") {
          setSuggestIdx((i) => Math.max(i - 1, -1));
          e.preventDefault();
          return;
        }
        if (e.key === "Enter" && suggestion !== undefined) {
          setEditing({ ...editing, value: suggestion });
          setSuggestIdx(-1);
          e.preventDefault();
          return;
        }
      }
      if (e.key === "Enter" && editing.kind === "cell") {
        // Seq 966: Return after entering across a row with Tab lands
        // under the run's first column, one row down (Excel). A plain
        // Return, or Shift+Return, keeps the straight move. Sweep
        // 170: the run is consumed only when the commit lands — a
        // refused edit (non-integer, invalid formula) keeps the
        // editor and the run, so fixing the value and pressing
        // Return still lands under the run's first column.
        const run = tabRunRef.current;
        const committed =
          !e.shiftKey && run && run.r === editing.r && editing.c > run.start
            ? finishEdit(false, 0, 0, { r: editing.r + 1, c: run.start })
            : finishEdit(false, e.shiftKey ? -1 : 1);
        if (committed) tabRunRef.current = null;
      } else if (e.key === "Enter") finishEdit(false, e.shiftKey ? -1 : 1);
      else if (e.key === "Tab" && editing.kind === "cell" && !e.shiftKey) {
        // Seq 966: a forward Tab that commits an edit starts (or
        // continues, from the next column over) the Tab run. Sweep
        // 170: a refused commit must not extend the run — the retry
        // Tab after fixing the value is the one that continues it,
        // from the original first column.
        const run = tabRunRef.current;
        const nextRun =
          run && run.r === editing.r && editing.c === run.last + 1
            ? { ...run, last: editing.c }
            : { r: editing.r, start: editing.c, last: editing.c };
        if (finishEdit(false, 0, 1)) tabRunRef.current = nextRun;
      } else if (e.key === "Tab") {
        if (finishEdit(false, 0, e.shiftKey ? -1 : 1)) tabRunRef.current = null;
      } else if (e.key === "Escape") {
        if (finishEdit(true)) tabRunRef.current = null;
      } else if (editing.kind === "cell" && editing.typed && arrows[e.key]) {
        if (finishEdit(false, ...arrows[e.key])) tabRunRef.current = null;
      }
      else return;
      e.preventDefault();
      return;
    }
    const extend = e.shiftKey && e.key.startsWith("Arrow");
    if (arrows[e.key] && e.metaKey) {
      tabRunRef.current = null;
      // ⌘+arrow jumps along the data as in Excel; ⌘⇧+arrow selects up to there.
      const from = extend ? sel.focus : active;
      const to = dataEdge(data, from.r, from.c, ...arrows[e.key]);
      move(to.r - from.r, to.c - from.c, extend, from);
      e.preventDefault();
      return;
    }
    const page = Math.max(1, Math.floor(view.height / ROW_H) - 1);
    const steps: Record<string, [number, number]> = {
      ...arrows,
      PageUp: [-page, 0],
      PageDown: [page, 0],
      Enter: [e.shiftKey ? -1 : 1, 0],
      Tab: [0, e.shiftKey ? -1 : 1],
    };
    if (e.key === "Home" || e.key === "End") {
      // Seq 966: Home/End go to the row's ends (first / last stored
      // column — the empty fresh columns past the data are not a row
      // end worth landing on); Cmd/Ctrl takes them to the table's
      // ends. Shift extends the selection there, as Shift+arrow does.
      // While editing, Home/End stay the text cursor's (the branch
      // above never reaches here).
      tabRunRef.current = null;
      const firstC = data.hideRowTitles ? 1 : 0;
      const tableEnd = e.metaKey || e.ctrlKey;
      const target: Point =
        e.key === "Home"
          ? { r: tableEnd ? 0 : active.r, c: firstC }
          : {
              r: tableEnd ? Math.max(0, data.rows.length - 1) : active.r,
              c: Math.max(firstC, data.columns.length - 1),
            };
      const from = e.shiftKey ? sel.focus : active;
      move(target.r - from.r, target.c - from.c, e.shiftKey, from);
    } else if (e.key === "Enter" && !e.shiftKey && tabRunRef.current) {
      // Seq 966: Return pressed on the cell a Tab run landed on (no
      // edit in flight) still returns under the run's first column.
      const run = tabRunRef.current;
      tabRunRef.current = null;
      if (run.r === active.r && active.c > run.start)
        move(1, run.start - active.c, false, active);
      else move(1, 0, false, active);
    } else if (steps[e.key]) {
      // Plain Tab navigation keeps a Tab run alive (the next edit may
      // continue it); every other step ends it.
      if (e.key !== "Tab") tabRunRef.current = null;
      move(...steps[e.key], extend);
    } else if (e.key === "Backspace" || e.key === "Delete") {
      tabRunRef.current = null;
      clear(range);
    }
    // Seq 779: Shift+F2 renames the active column's header (the keyboard
    // path to what double-click / the context menu do with the mouse).
    // Enter commits, Escape cancels, and finishEdit returns focus to the
    // grid input either way. On grouped tables this opens the group
    // header; on nested tables Shift+F2 opens the subgroup (bottom)
    // header, and Ctrl+Shift+F2 opens the top-level group header — the
    // 779 remainder: the top row was mouse-only (double-click) while
    // the bottom row had keyboard parity.
    else if (e.key === "F2" && e.shiftKey && e.ctrlKey && nested) startRenameGroup(active.c);
    else if (e.key === "F2" && e.shiftKey) startRename(active.c);
    else if (e.key === "F2") startEdit(active.r, active.c);
    // Esc closes Paste Special even when focus is back on the grid (it
    // wins over collapsing the selection to the active cell). An Escape
    // another control already handled (Find, say) is theirs — it must
    // not also discard the paste offer or collapse the selection.
    else if (e.key === "Escape" && pasteOffer && !e.defaultPrevented) setPasteOffer(null);
    else if (e.key === "Escape" && !e.defaultPrevented) {
      // Seq 953: Escape also clears the shared selection (the collapse
      // below is the grid's own, unchanged); suppressPublish keeps the
      // collapsed span from immediately republishing rows — armed only
      // when the ROW span collapses, because the publish effect keys on
      // rows alone: a single-row, multi-column collapse never re-runs
      // it, so arming there would swallow the next genuine publish
      // (sweep 140).
      if (range.r0 !== range.r1) suppressPublish.current = true;
      clearUnifiedSelection();
      setSel({ anchor: active, focus: active });
    }
    else if (e.key === " " && e.shiftKey) setSel({ anchor: { r: range.r0, c: 0 }, focus: { r: range.r1, c: lastCol } });
    else if (e.key === " " && e.ctrlKey) setSel({ anchor: { r: 0, c: range.c0 }, focus: { r: lastRow, c: range.c1 } });
    else return; // other keys type into the input, which starts editing
    e.preventDefault();
  };

  const onCopy = (e: React.ClipboardEvent, cut = false) => {
    if (editing) return;
    e.preventDefault();
    // Grid ceiling: the three clipboard formats are built synchronously for
    // the whole range — past COPY_CELL_LIMIT cells that build freezes the UI
    // for seconds and pins hundreds of MB of strings. Refuse loudly instead
    // (a cut refuses too: clearing after a copy that never happened would
    // lose the values).
    const copyCells = rangeCellCount(data, range);
    if (copyCells > COPY_CELL_LIMIT) {
      void alert(
        "Copy Too Large",
        `That selection holds ${copyCells.toLocaleString()} cells — over the ${COPY_CELL_LIMIT.toLocaleString()}-cell ` +
          "copy limit. Select a smaller range and copy again.",
        "error",
      );
      return;
    }
    const tsv = toTSV(data, range, separator);
    // A real table alongside the text (seq 430): Word and Excel paste the
    // HTML form as a table instead of unformatted text. The TSV stays — other
    // consumers depend on it.
    const html = toHTMLTable(data, range, separator);
    // The internal payload (bug 129): the copied cells exactly as stored,
    // so an in-app paste never mistakes a title header or row-title column
    // for data. External apps keep getting the TSV/HTML forms, formatted
    // per the Clipboard preferences.
    const cells = toTiterCells(data, range);
    e.clipboardData.setData("text/plain", tsv);
    e.clipboardData.setData("text/html", html);
    e.clipboardData.setData(TITER_CELLS_MIME, cells);
    rememberCopiedCells(tsv, html, cells);
    if (cut) clear(range, "Cut");
  };

  // Linked paste (Prism 11, seq 168): Edit ▸ Paste Link… and the grid menu's
  // paste the picked file as a link at the selection's top-left cell, so the
  // table updates when the file changes; Update Linked Data re-reads the
  // source; Break Link keeps the values and drops the link. The paste asks
  // first — automatically update, update by hand, or cancel — as Prism's
  // "Automatically update" checkbox does.
  const pasteLink = async (g: Range) => {
    const picked = await pickLinkedSource();
    if (!picked) return;
    const sourceName = "path" in picked ? fileName(picked.path) : picked.name;
    const asked = await askPasteLink(sourceName);
    if (asked === "cancel") return;
    try {
      const res =
        "path" in picked
          ? await pasteLinkFromPath(data, type, g.r0, g.c0, picked.path, asked === "auto")
          : await pasteLinkFromContent(data, type, g.r0, g.c0, picked.name, picked.content, asked === "auto");
      if (!res.changed) return;
      update(res.data, "Paste Link");
      if (res.droppedColumns)
        await alert(
          "Some Values Weren't Pasted",
          `${res.droppedColumns === 1 ? "1 column" : `${res.droppedColumns} columns`} didn't fit in the table. Add groups or sub-columns in the Groups panel, then paste again.`,
        );
    } catch (err) {
      await alert(
        "Couldn't Paste Link",
        err instanceof Error ? err.message : "This file couldn't be pasted as a link.",
        "error",
      );
    }
  };
  const refreshLink = async () => {
    // #654 (2.0.31 tab-targeting): the source read awaits — capture the
    // originating tab up front, and land the update in that tab only,
    // skipping it when the table changed meanwhile (same guard as the
    // auto-update path in `checkLinkedData`). The old `update` wrote into
    // whichever tab was active when the read returned, so a copy of the
    // project in another tab — same table id — took the refresh instead.
    // A computed-from-another table stays locked: `update` is a no-op
    // there, so the targeted write is too.
    const tabId = activeTabId;
    const before = data;
    try {
      const res = await refreshLinkedFromFile(data, type);
      if (!res.changed) return;
      if (locked) return;
      const current = getTabState(tabId)?.nodes[id];
      if (current?.data !== before) return;
      updateTableInTab(tabId, id, res.data, "Update Linked Data");
      if (res.droppedColumns)
        await alert(
          "Some Values Weren't Updated",
          `${res.droppedColumns === 1 ? "1 column" : `${res.droppedColumns} columns`} of the linked file didn't fit in the table. Add groups or sub-columns in the Groups panel, then update again.`,
        );
    } catch (err) {
      await alert(
        "Couldn't Update Linked Data",
        err instanceof Error ? err.message : "The linked file couldn't be read.",
        "error",
      );
    }
  };
  const breakLink = () => {
    if (data.linkedPaste) update({ ...data, linkedPaste: undefined }, "Break Link");
  };

  // Plain Ctrl+V honours the remembered Paste Special options (seq 428
  // remainder): Prism's Import and Paste Special Choices are one dialog
  // for Import AND Paste Special, so its Source-tab choices govern pasting
  // generally — with many-digits remembered on, a plain paste takes the
  // HTML clipboard's full-precision values, as Paste Special does. With
  // both options off (Prism's defaults) this is exactly the text paste it
  // always was.
  const onPaste = (e: React.ClipboardEvent) => {
    if (editing) return;
    e.preventDefault();
    const opts = loadSavedPasteSpecialOptions() ?? defaultPasteSpecialOptions();
    const payload = e.clipboardData.getData(TITER_CELLS_MIME) || null;
    let block: ReturnType<typeof plainPasteBlock>;
    try {
      block = plainPasteBlock(
        e.clipboardData.getData("text/html") || null,
        e.clipboardData.getData("text/plain"),
        opts,
        payload,
      );
    } catch (err) {
      void alert("Couldn't Paste", err instanceof Error ? err.message : "The clipboard text couldn't be read as cells.");
      return;
    }
    // The payload's marks ride with its block, so an excluded cell pastes
    // excluded — whenever the payload supplied the block, as
    // `plainPasteBlock` returns it before the text formats. (Paste
    // Special drops them because it pastes the text block instead;
    // a plain paste under the older-text default still pastes the
    // payload, so its marks must ride along.)
    const marks = parseTiterCellsFull(payload)?.marks ?? null;
    const single = block.length === 1 && block[0].length === 1;
    // One value pasted over a selection fills it, as in Excel.
    if (single && (range.r0 !== range.r1 || range.c0 !== range.c1)) {
      const g = fillable(range);
      const filled = Array.from({ length: g.r1 - g.r0 + 1 }, () => Array(g.c1 - g.c0 + 1).fill(block[0][0]));
      // The one-value fill writes directly (below pasteBlock's guard), so
      // the integer check runs here too (seq 337).
      if (integerBlockProblems(data, g.r0, g.c0, filled).length) {
        void alert(
          "Some Values Aren't Integers",
          `Nothing was pasted: “${block[0][0]}” isn't a whole number, and the selection includes an integer-only column.`,
          "error",
        );
        return;
      }
      let next = writeBlock(data, g.r0, g.c0, filled, type, separator);
      if (opts.manyDigits) next = clearDecimalsForRange(next, g.c0, filled[0].length);
      if (marks) next = applyPastedMarks(next, g.r0, g.c0, fillMarks(marks, filled.length, filled[0].length));
      update(next, "Paste");
      // The fill path writes directly (pasteBlock's warning is bypassed):
      // on a grouped/nested table a selection ending in the empty columns
      // past the stored ones would drop the excess cells silently.
      const beyondFill = columnsBeyond(data, g.c0, filled);
      if (beyondFill)
        void alert(
          "Some Values Weren't Pasted",
          `${beyondFill === 1 ? "1 column" : `${beyondFill} columns`} didn't fit in the table. ${pasteOverflowAdvice(type)}`,
        );
    } else {
      pasteBlock(block, "Paste", { manyDigits: opts.manyDigits }, marks);
    }
  };

  /** Paste Column Names: the clipboard's row or column of names, from column `c` rightwards. */
  const pasteNamesAt = async (c: number) => {
    const text = await clipboardText();
    if (!text) return;
    const pasted = pasteNames(data, type, c, text);
    if ("problem" in pasted) return void alert("Couldn't Paste the Names", pasted.problem);
    if (pasted.data !== data) update(pasted.data, "Paste Names", { renamed: pasted.renamed });
    if (pasted.unplaced)
      void alert(
        "Some Names Weren't Pasted",
        `${pasted.unplaced === 1 ? "1 name" : `${pasted.unplaced} names`} didn't fit in the table. ${type === "xy" ? "Add data sets or replicates in the Replicates panel" : "Add groups in the Groups panel"}, then paste again.`,
      );
  };

  // Commands from the Edit menu (see app-menu.ts), resubscribed with the latest state.
  React.useEffect(() => {
    const onEdit = (e: Event) => {
      const cmd = (e as CustomEvent<EditCommand>).detail;
      const isFind = cmd.startsWith("find");
      if (editing && !isFind) return;
      if (isFind) finishEdit(false);
      if (cmd === "find") {
        if (query === null) openFind();
        else closeFind();
      }
      else if (cmd === "find-next") findStep(1);
      else if (cmd === "find-previous") findStep(-1);
      else if (cmd === "select-all") setSel({ anchor: { r: 0, c: 0 }, focus: { r: lastRow, c: lastCol } });
      // Seq 231: the keys already select this way (Shift+Space / Ctrl+Space);
      // the menu items dispatch the same selection.
      else if (cmd === "select-row")
        setSel({ anchor: { r: range.r0, c: 0 }, focus: { r: range.r1, c: lastCol } });
      else if (cmd === "select-column")
        setSel({ anchor: { r: 0, c: range.c0 }, focus: { r: lastRow, c: range.c1 } });
      // Seq 230: Paste Special reads the clipboard itself (a menu action has
      // no clipboard event); Transpose swaps the block's rows and columns.
      else if (cmd === "paste-transpose") void pasteTransposed();
      else if (cmd === "paste-special") void openPasteSpecial();
      else if (cmd === "fill-down") fillDown();
      else if (cmd === "paste-transposed") void pasteTransposed();
      else if (cmd === "delete") clear(range);
      else if (cmd === "exclude") {
        // Grid ceiling: refuse a whole-huge-table toggle loudly instead of
        // formatting and retaining a "row,col" string per filled cell.
        if (filledCellCount(data, range, EXCLUDE_CELL_LIMIT) > EXCLUDE_CELL_LIMIT)
          void alert("Too Many Cells to Exclude", excludeOverLimitMessage, "error");
        else update(toggleExcluded(data, range), "Exclude / Include");
      }
      else if (cmd === "paste-link") void pasteLink(range);
      else if (cmd === "refresh-link") void refreshLink();
      else if (cmd === "break-link") breakLink();
    };
    window.addEventListener("titer:edit", onEdit);
    return () => window.removeEventListener("titer:edit", onEdit);
  });

  // ── Search ───────────────────────────────────────────────────────────

  // The cells holding the text searched (its filters aside) are marked.
  const { text: searchText } = parseQuery(useSearch()[0]);

  // ── Find ─────────────────────────────────────────────────────────────

  const [query, setQuery] = React.useState<string | null>(null); // null: the find bar is closed
  // Capped (grid ceiling): a common query over a huge table matches millions
  // of cells; findCells stops at FIND_MATCH_LIMIT and says so, instead of
  // retaining every match object per keystroke in the find bar.
  const { matches, truncated: matchesTruncated } = React.useMemo(
    () => (query ? findCells(data, query) : { matches: [], truncated: false }),
    [data, query],
  );
  const current = matches.findIndex((m) => m.r === active.r && m.c === active.c);
  const findRef = React.useRef<HTMLInputElement>(null);

  const openFind = () => {
    setQuery(query ?? "");
    requestAnimationFrame(() => findRef.current?.select());
  };
  const closeFind = () => {
    setQuery(null);
    focusGrid();
  };
  /** Selects the next (1) or previous (-1) match after the active cell, wrapping around. */
  const findStep = (dir: 1 | -1) => {
    if (query === null) return openFind();
    if (!matches.length) return;
    const after = (m: Point) => m.r > active.r || (m.r === active.r && m.c > active.c);
    const before = (m: Point) => m.r < active.r || (m.r === active.r && m.c < active.c);
    // Past the capped prefix a direct scan takes the step (the prefix alone
    // would wrap to the first match and skip everything beyond the cap).
    const stepped = matchesTruncated ? findNextCell(data, query, active, dir) : null;
    const m =
      stepped ??
      (dir === 1 ? (matches.find(after) ?? matches[0]) : (matches.findLast(before) ?? matches[matches.length - 1]));
    setSel({ anchor: m, focus: m });
    reveal(m);
  };

  // A search result found here: its cell (or column) selected and scrolled into view.
  useFound(id, (target) => {
    if (!("cell" in target)) return;
    const { r, c } = target.cell;
    finishEdit(false);
    setSel({ anchor: { r, c }, focus: { r: target.column ? lastRow : r, c } });
    reveal({ r, c });
  });

  // ── Paste Special (seq 230, options seq 428) ─────────────────────────────
  // The clipboard the bar is offering, with its transpose choice and the two
  // Prism Source-tab options (walk2/07): the older text-based format, and as
  // many digits as possible. Plain Ctrl+V keeps pasting the text format, as
  // before — that already behaves like Prism's older-text option (full
  // values); the format choice lives in this dialog, as in Prism.
  const [pasteOffer, setPasteOffer] = React.useState<{
    text: string;
    html: string | null;
    /** The internal payload (bug 129), when the clipboard still holds it. */
    cells: string | null;
    transpose: boolean;
    olderTextFormat: boolean;
    manyDigits: boolean;
    /** Prism's "Use these settings as the default for Import and Paste
     *  Special." (walk2/07 item 33) — checked here, saved on Paste. */
    saveAsDefault: boolean;
  } | null>(null);

  // Esc closes Paste Special from anywhere — focus inside the dialog or
  // back on the grid — and returns focus to the grid input. (A keydown
  // listener, not a handler on the dialog div: jsx-a11y forbids key
  // handlers on non-interactive elements.) A native modal dialog opened
  // over the grid owns Escape while it stands (the sheets' guard): the
  // keystroke must not discard the paste offer or steal focus behind it.
  React.useEffect(() => {
    if (!pasteOffer) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing || e.keyCode === 229 || document.querySelector("dialog[open]")) return;
      setPasteOffer(null);
      focusGrid();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pasteOffer]);

  /** The clipboard's text, or null when it can't be read (no permission, or
   *  nothing copied) — the menu has no clipboard event to fall back on. */
  const readClipboardText = async (): Promise<string | null> => {
    // Native first (seq 439): a menu-bar entry carries no page activation,
    // so the webview read can never succeed from it. A null native result
    // means the clipboard is genuinely empty — no fallback needed.
    try {
      const clip = await readClipboardFormatsNative();
      if (clip !== null) return clip.text;
      return null;
    } catch {
      // Not macOS, or the native read is unavailable — fall through to the
      // webview read.
    }
    try {
      const text = await navigator.clipboard.readText();
      return text ? text : null;
    } catch {
      return null;
    }
  };

  /** All clipboard formats (seq 428, bug 129): Excel copies plain text and
   *  an HTML table; `navigator.clipboard.read()` gives both, readText() only
   *  the text. The internal payload rides alongside when the clipboard holds
   *  a Titer copy — natively via `pbpaste -Prefer`, from the webview read
   *  when the item carries it, or from the remembered copy when the
   *  clipboard still holds exactly what this window wrote. Falls back to
   *  text-only when read() is unavailable. */
  const readClipboardFormats = async (): Promise<{ text: string; html: string | null; cells: string | null } | null> => {
    // Native first (seq 439): a menu-bar entry carries no page activation,
    // so the webview read can never succeed from it. A null native result
    // means the clipboard is genuinely empty — no fallback needed.
    try {
      const clip = await readClipboardFormatsNative();
      if (clip !== null)
        return { text: clip.text, html: clip.html, cells: clip.cells ?? copiedCellsFor(clip.text, clip.html) };
      return null;
    } catch {
      // Not macOS, or the native read is unavailable — fall through to the
      // webview read.
    }
    try {
      const items = await navigator.clipboard.read();
      let text: string | null = null;
      let html: string | null = null;
      let cells: string | null = null;
      for (const item of items) {
        if (text === null && item.types.includes("text/plain"))
          text = await (await item.getType("text/plain")).text();
        if (html === null && item.types.includes("text/html")) html = await (await item.getType("text/html")).text();
        if (cells === null && item.types.includes(TITER_CELLS_MIME))
          cells = await (await item.getType(TITER_CELLS_MIME)).text();
      }
      if (text === null && html === null && cells === null) return null;
      return { text: text ?? "", html, cells: cells ?? copiedCellsFor(text ?? "", html) };
    } catch {
      const text = await readClipboardText();
      return text === null ? null : { text, html: null, cells: copiedCellsFor(text, null) };
    }
  };

  /** Writes `block` at the selection's top-left, as Paste does (growing the
   *  table, warning about columns that don't fit), and selects what landed.
   *  With `manyDigits` (seq 428) the pasted columns also lose their
   *  decimal-places display setting, so the extra digits show. */
  const pasteBlock = (
    block: (string | null)[][],
    label: string,
    opts?: { manyDigits?: boolean },
    marks?: PastedMarks | null,
  ) => {
    if (!block.length || !block[0].length) return;
    // Integer-only columns (seq 337): the whole paste is refused, loudly,
    // naming the offending cells — no partial write, no rounding.
    const intProblems = integerBlockProblems(data, range.r0, range.c0, block);
    if (intProblems.length) {
      const named = intProblems
        .slice(0, 3)
        .map((p) => `“${p.value}” in column “${p.column}” (row ${p.r + 1})`)
        .join(", ");
      void alert(
        "Some Values Aren't Integers",
        `Nothing was pasted: ${named}${intProblems.length > 3 ? `, and ${intProblems.length - 3} more` : ""} ${intProblems.length === 1 ? "isn't" : "aren't"} a whole number, and those columns take integers only.`,
        "error",
      );
      return;
    }
    let next = writeBlock(data, range.r0, range.c0, block, type, separator);
    if (opts?.manyDigits) next = clearDecimalsForRange(next, range.c0, block[0].length);
    if (marks) next = applyPastedMarks(next, range.r0, range.c0, marks);
    update(next, label);
    const beyond = columnsBeyond(data, range.c0, block);
    // A table of summaries holds one row: rows past its limit don't fit,
    // and are said so.
    const below = range.r0 + block.length - rowLimit(data, type);
    if (below > 0)
      void alert(
        "Some Values Weren't Pasted",
        `${below === 1 ? "1 row" : `${below} rows`} didn't fit: a Column table of summaries has only one row.`,
      );
    else if (beyond)
      void alert(
        "Some Values Weren't Pasted",
        `${beyond === 1 ? "1 column" : `${beyond} columns`} didn't fit in the table. ${pasteOverflowAdvice(type)}`,
      );
    setSel({
      anchor: { r: range.r0, c: range.c0 },
      focus: clampPoint({ r: range.r0 + block.length - 1, c: range.c0 + block[0].length - 1 }),
    });
  };

  /** Edit ▸ Paste Transposed: the clipboard's block, rows and columns swapped. */
  const pasteTransposed = async () => {
    const clip = await readClipboardFormats();
    if (clip === null) {
      void alert("Nothing to Paste", "The clipboard is empty or couldn't be read. Copy some cells first, then try again.");
      return;
    }
    // The internal payload wins when it is there (bug 129): the titled text
    // would transpose the header into the block.
    let block: ReturnType<typeof parseTSV>;
    try {
      block = parseTiterCells(clip.cells) ?? parseTSV(clip.text, true);
    } catch (err) {
      void alert("Couldn't Paste", err instanceof Error ? err.message : "The clipboard text couldn't be read as cells.");
      return;
    }
    const full = parseTiterCellsFull(clip.cells);
    pasteBlock(transposeBlock(block), "Paste Transposed", undefined, full ? transposeMarks(full.marks) : null);
  };

  /** Edit ▸ Paste Special…: offers the clipboard with Values / Transpose,
   *  plus the two Prism Source-tab options (seq 428) — seeded from the
   *  remembered defaults (seq 428 remainder), not reset to off each time. */
  const openPasteSpecial = async () => {
    const clip = await readClipboardFormats();
    if (clip === null) {
      void alert("Nothing to Paste", "The clipboard is empty or couldn't be read. Copy some cells first, then try again.");
      return;
    }
    const saved = loadSavedPasteSpecialOptions() ?? defaultPasteSpecialOptions();
    // Focus moves into the dialog (its Values radio autofocuses); sending
    // it back to the grid here would strand a keyboard user outside it,
    // where Tab only moves the cell selection.
    setPasteOffer({ text: clip.text, html: clip.html, cells: clip.cells, transpose: false, ...saved, saveAsDefault: false });
  };

  const confirmPasteSpecial = () => {
    if (!pasteOffer) return;
    if (pasteOffer.saveAsDefault)
      savePasteSpecialOptions({ olderTextFormat: pasteOffer.olderTextFormat, manyDigits: pasteOffer.manyDigits });
    let block: ReturnType<typeof pasteSpecialBlock>;
    try {
      block = pasteSpecialBlock(
        pasteOffer.html,
        pasteOffer.text,
        {
          olderTextFormat: pasteOffer.olderTextFormat,
          manyDigits: pasteOffer.manyDigits,
        },
        pasteOffer.cells,
      );
    } catch (err) {
      void alert("Couldn't Paste", err instanceof Error ? err.message : "The clipboard text couldn't be read as cells.");
      return;
    }
    // The payload's marks align with its block unless the older text
    // format was chosen over it (pasteSpecialBlock then parses the text).
    const full = pasteOffer.olderTextFormat ? null : parseTiterCellsFull(pasteOffer.cells);
    pasteBlock(
      pasteOffer.transpose ? transposeBlock(block) : block,
      pasteOffer.transpose ? "Paste Transposed" : "Paste",
      { manyDigits: pasteOffer.manyDigits },
      full ? (pasteOffer.transpose ? transposeMarks(full.marks) : full.marks) : null,
    );
    setPasteOffer(null);
    focusGrid();
  };

  // ── Mouse ────────────────────────────────────────────────────────────

  /** Cell under a pointer event, in table coordinates (clamped). */
  const cellAt = (e: { clientX: number; clientY: number }): Point => {
    const el = scrollerRef.current!;
    const box = el.getBoundingClientRect();
    const x = e.clientX - box.left - GUTTER_W; // from the columns' left edge on screen
    return clampPoint({
      r: Math.floor((e.clientY - box.top - headH + el.scrollTop) / ROW_H),
      c: x < frozenW ? 0 : columnAt(xs, x + el.scrollLeft),
    });
  };

  /** Starts a drag selection: `at` maps the pointer to the selection's focus point. */
  const dragSelect = (e: React.PointerEvent, anchor: Point, at: (e: PointerEvent) => Point, first: Point) => {
    if (e.button !== 0) return;
    tabRunRef.current = null; // seq 966: a mouse selection ends any Tab run
    if (editing) finishEdit(false);
    const start = e.shiftKey ? sel.anchor : anchor;
    setSel({ anchor: start, focus: first });
    focusGrid();
    const el = scrollerRef.current!;
    const onMove = (ev: PointerEvent) => {
      // Past an edge, scroll so the selection can keep growing.
      const box = el.getBoundingClientRect();
      if (ev.clientY > box.bottom) el.scrollTop += ev.clientY - box.bottom;
      if (ev.clientY < box.top) el.scrollTop -= box.top - ev.clientY;
      if (ev.clientX > box.right) el.scrollLeft += ev.clientX - box.right;
      if (ev.clientX < box.left) el.scrollLeft -= box.left - ev.clientX;
      setSel({ anchor: start, focus: at(ev) });
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
  };

  const lastRow = nRows - 1;
  const lastCol = nCols - 1;

  const onCellDown = (e: React.PointerEvent) => {
    const p = cellAt(e);
    dragSelect(e, p, cellAt, p);
  };
  const onColumnDown = (e: React.PointerEvent, c0: number, c1 = c0) =>
    dragSelect(e, { r: 0, c: c0 }, (ev) => ({ r: lastRow, c: cellAt(ev).c }), { r: lastRow, c: c1 });
  const onRowDown = (e: React.PointerEvent) => {
    const r = cellAt(e).r;
    dragSelect(e, { r, c: 0 }, (ev) => ({ r: cellAt(ev).r, c: lastCol }), { r, c: lastCol });
  };

  const showMenu = async (e: React.MouseEvent, zone: MenuZone) => {
    e.preventDefault();
    // Whether the clipboard holds values, for Paste Transposed: else nothing to offer.
    const text = locked ? null : await clipboardText();
    // Right-clicking outside the selection selects what was clicked first.
    const p = cellAt(e);
    let g = range;
    const hit =
      zone === "cell" ? inRange(g, p.r, p.c) : zone === "row" ? p.r >= g.r0 && p.r <= g.r1 : p.c >= g.c0 && p.c <= g.c1;
    if (!hit) {
      const anchor = zone === "row" ? { r: p.r, c: 0 } : zone === "column" ? { r: 0, c: p.c } : p;
      const focus = zone === "row" ? { r: p.r, c: lastCol } : zone === "column" ? { r: lastRow, c: p.c } : p;
      setSel({ anchor, focus });
      g = toRange({ anchor, focus });
    }
    void popupMenu(
      gridMenu({
        data,
        type,
        zone,
        range: g,
        update,
        rename: startRename,
        renameGroup: startRenameGroup,
        renameSubcolumn: startRenameSubcolumn,
        pasteNames: pasteNamesAt,
        pasteTransposed: text ? () => void pasteTransposed() : undefined,
        showGroups,
        showDataSets,
        tableFrozen,
        pasteLink: (r) => void pasteLink(r),
        refreshLink: () => void refreshLink(),
        breakLink,
        createSeries: (r) => setSeries({ c: r.c0, r: r.r0, count: r.r1 - r.r0 + 1 }),
        locked,
        pointStyle: pointStyleOf(g),
      }),
    );
  };

  /** The Create Series dialog's target, or null when it is closed. */
  const seriesTarget: CreateSeriesTarget | null = series
    ? {
        columnName: data.columns[series.c] ?? `Column ${series.c}`,
        startRow: series.r,
        selectedRows: series.count,
        overwritesFor: (count: number) =>
          data.rows.slice(series.r, series.r + count).filter((row) => row?.[series.c] != null).length,
      }
    : null;
  const runSeries = (spec: SeriesSpec, startRow: number) => {
    if (!series) return;
    const values = generateSeries(spec);
    // Integer-only columns (seq 337) refuse a fractional series loudly,
    // the dialog staying open — never a silently rounded fill.
    if (integerBlockProblems(data, startRow, series.c, values.map((v) => [String(v)])).length) {
      void alert(
        "That Series Has Fractions",
        `Column “${data.columns[series.c]}” takes integers only, and this series produces non-whole values. Nothing was filled.`,
        "error",
      );
      return;
    }
    update(fillSeries(data, series.c, startRow, values), "Create Series");
    setSeries(null);
  };

  /** Point Style: the menu of a graph's selected points, for the points of the cells in
   *  `g`, in every graph of the table (shown as the first graph draws the first one). */
  const pointStyleOf = (g: Range) => {
    const keys = pointKeysIn(data, type, g);
    const { nodes, childOrder } = get();
    const graph = (childOrder[id] ?? []).map((k) => nodes[k]).find((n) => n?.type === "graph");
    if (!graph || !keys.length) return { text: "Point Style", enabled: false };
    const options = { ...DEFAULT_GRAPH_OPTIONS, ...graph.graphOptions };
    const own = options.points?.[keys[0]] ?? {};
    const current = {
      color: own.color ?? "",
      shape: own.shape ?? options.pointShape,
      size: own.size ?? options.pointSize,
      fill: own.fill ?? options.pointFill,
      outline: own.outline ?? options.pointOutline,
      outlineColor: own.outlineColor ?? options.pointOutlineColor ?? SAME_AS_FILL,
      label: own.label ?? false,
    };
    return {
      text: "Point Style",
      items: pointStyleItems(paletteOf(options), current, {
        style: (style) => stylePoints(id, keys, style),
        resize: (by) => stylePoints(id, keys, {}, by),
        reset: () => stylePoints(id, keys, null),
      }),
    };
  };

  /** Drag a header's right edge to resize its column; double-click it to
   *  fit the content. Seq 958: with several columns selected and the
   *  dragged column among them, the drag sets every selected column to
   *  the same width (double-click fits each to its own content) — one
   *  Undo step either way. */
  const resizeHandle = (c: number) =>
    c < data.columns.length && (
      <div
        className="absolute top-0 right-0 z-10 h-full w-1.5 cursor-col-resize hover:bg-accent/40"
        onPointerDown={(e) => {
          e.stopPropagation();
          const cols =
            range.c1 > range.c0 && c >= range.c0 && c <= range.c1
              ? Array.from({ length: range.c1 - range.c0 + 1 }, (_, i) => range.c0 + i).filter(
                  (col) => col < data.columns.length,
                )
              : [c];
          const startX = e.clientX;
          const startW = widths[c];
          let width = startW;
          const onMove = (ev: PointerEvent) => {
            width = Math.max(DRAG_MIN_W, startW + ev.clientX - startX);
            setResizing({ cols, width });
          };
          const onUp = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            setResizing(null);
            if (width !== startW) update(setColumnWidths(data, cols, width), "Column Width");
          };
          // Sweep 158: an OS-cancelled drag (pointercancel) commits
          // nothing — it only clears the live preview, never writes
          // widths or an undo step.
          const onCancel = () => {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onCancel);
            setResizing(null);
          };
          window.addEventListener("pointermove", onMove);
          window.addEventListener("pointerup", onUp);
          window.addEventListener("pointercancel", onCancel);
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          const cols =
            range.c1 > range.c0 && c >= range.c0 && c <= range.c1
              ? Array.from({ length: range.c1 - range.c0 + 1 }, (_, i) => range.c0 + i).filter(
                  (col) => col < data.columns.length,
                )
              : [c];
          update(
            setColumnWidths(data, cols, (col) => fitWidth(data.rows, col, headers[col])),
            "Column Width",
          );
        }}
      />
    );

  // ── Rendering ────────────────────────────────────────────────────────

  const EDITOR = "absolute z-20 bg-surface px-1.5 text-regular outline-2 -outline-offset-1 outline-accent";

  /** Identity of a header editor, so its blur commits only itself —
   *  seq 966's Tab chaining opens the neighbour before the old
   *  editor's blur lands, and that blur must not commit the neighbour. */
  const headerKey = (ed: Editing): string =>
    ed.kind === "column" || ed.kind === "subcolumn"
      ? `${ed.kind}:${ed.c}`
      : ed.kind === "group"
        ? `group:${ed.key}`
        : ed.kind === "subgroup"
          ? `subgroup:${ed.group}:${ed.key}`
          : "cell";

  /** Seq 966: after a header Tab commits, open the neighbouring name
   *  in the same header row (column, subcolumn, group or subgroup).
   *  Past either end there is no neighbour and focus stays on the grid. */
  const openNeighbourHeader = (ed: Editing, dir: 1 | -1) => {
    if (ed.kind === "column") {
      const next = ed.c + dir;
      if (next >= 0 && next < data.columns.length) startRename(next);
    } else if (ed.kind === "subcolumn") {
      const next = ed.c + dir;
      if (next >= 0 && next < data.columns.length)
        if (next >= lead) startRenameSubcolumn(next);
        else startRename(next);
    } else if (ed.kind === "group") {
      const keys = [...new Set(data.columns.slice(lead).map((name) => seriesKeyOf(name)))];
      const next = keys[keys.indexOf(ed.key) + dir];
      if (next !== undefined) setEditing({ kind: "group", key: next, value: next });
    } else if (ed.kind === "subgroup") {
      const pairs = [
        ...new Map(
          data.columns.slice(lead).map((name) => {
            const parts = name.split(":");
            return [`${parts[0]}:${parts[1]}`, { group: parts[0], key: parts[1] }] as const;
          }),
        ).values(),
      ];
      const idx = pairs.findIndex((p) => p.group === ed.group && p.key === ed.key);
      const next = pairs[idx + dir];
      if (next) setEditing({ kind: "subgroup", group: next.group, key: next.key, value: next.key });
    }
  };

  /** Header editor (renaming a column or group), opened with the name selected. */
  const headerEditor = (value: string, style: React.CSSProperties) => {
    const forKey = editing ? headerKey(editing) : "";
    return (
      // Seq 336: Shift+Enter breaks a title over two lines (Prism);
      // Enter still commits. Seq 966: Tab/Shift-Tab commit and open
      // the neighbouring column name.
      <textarea
        // Keyed by editor identity: Tab chaining to a neighbour is a
        // new editor, so it remounts and autoFocus/select fire again
        // instead of reusing the committed editor's DOM node unfocused.
        key={forKey}
        autoFocus
        rows={Math.min(4, value.split("\n").length)}
        onFocus={(e) => e.target.select()}
        value={value}
        style={{ ...style, height: "auto", minHeight: style.height }}
        className={EDITOR}
        onChange={(e) => editing && setEditing({ ...editing, value: e.target.value })}
        onBlur={() => {
          if (editingRef.current && headerKey(editingRef.current) === forKey) finishEdit(false);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter" && e.shiftKey) return;
          if (e.key === "Tab") {
            const ed = editingRef.current;
            if (ed && finishEdit(false)) openNeighbourHeader(ed, e.shiftKey ? -1 : 1);
          } else if (e.key === "Enter") finishEdit(false);
          else if (e.key === "Escape") finishEdit(true);
          else return;
          e.preventDefault();
        }}
      />
    );
  };
  const cellEditing = editing?.kind === "cell" ? editing : null;
  const inputAt = cellEditing ?? active;
  // The active cell's accessible name, for the input that holds the
  // keyboard focus: its column, its row, and what it holds — a screen
  // reader otherwise announces only the coordinates, never the value.
  // While editing the name is coordinates only, and the input's own
  // value is what gets read as it is typed.
  const activeShown = cellEditing ? "" : cellText(data, inputAt.r, inputAt.c, separator, true);
  // An excluded cell is tinted and starred for sighted users, but neither
  // reaches a screen reader — the label (and the cell's own name below)
  // says "excluded" outright. A multi-cell selection likewise names its
  // extent here, the only announcement channel the activedescendant
  // pattern has; a single-cell selection keeps the plain label.
  const cellCount = (range.r1 - range.r0 + 1) * (range.c1 - range.c0 + 1);
  const activeCellLabel =
    `${headers[inputAt.c] ?? ""}, row ${inputAt.r + 1}` +
    `${cellEditing ? "" : activeShown ? `, ${activeShown}` : ", empty"}` +
    `${excluded.has(`${inputAt.r},${inputAt.c}`) ? ", excluded" : ""}` +
    `${!cellEditing && cellCount > 1 ? `, ${cellCount} cells selected` : ""}`;

  /** The levels offered while typing a category: the active cell's column,
   *  when it is a categorical column of a Multiple Variables table and the
   *  preference is on. Anything else suggests nothing. */
  const suggestions =
    cellEditing && type === "multiple" && autocomplete
      ? levelSuggestions(data, data.columns[cellEditing.c] ?? "", cellEditing.value)
      : [];
  const suggestion =
    suggestIdx >= 0 && suggestIdx < suggestions.length ? suggestions[suggestIdx] : undefined;

  const rows: number[] = [];
  for (let r = r0; r <= r1; r++) rows.push(r);
  const selectedCols = (c: number) => c >= range.c0 && c <= range.c1;
  const selectedRow = (r: number) => r >= range.r0 && r <= range.r1;

  // A frozen column 0 gets its own sticky pane; the main pane lays out the other
  // columns from its left edge.
  const first = frozen || data.hideRowTitles ? 1 : 0;
  const inFrozen = (c: number) => frozen && c === 0;
  const box = (c: number, top: number, height: number): React.CSSProperties => ({
    left: inFrozen(c) ? 0 : xs[c] - xs[first],
    top,
    width: widths[c],
    height,
  });
  const mainW = totalW - xs[first];
  const tableH = nRows * ROW_H;
  const mainCols = visibleCols.filter((c) => !inFrozen(c));
  const PANE_EDGE = "bg-surface shadow-[1px_0_0_var(--color-separator)]";

  const headerCell = (c: number) => (
    <div
      key={c}
      role="columnheader"
      tabIndex={-1}
      aria-colindex={c + 1}
      className={cn(
        "absolute flex items-center justify-center border-r border-b border-separator px-2 text-secondary",
        selectedCols(c) && "bg-control text-primary",
      )}
      style={box(c, grouped && c >= lead ? (nested ? 2 * HEAD_H : HEAD_H) : 0, grouped && c < lead ? headH : HEAD_H)}
      onPointerDown={(e) => onColumnDown(e, c)}
      onDoubleClick={() => startRename(c)}
      onContextMenu={(e) => showMenu(e, "column")}
    >
      <span
        className="truncate"
        title={
          isCalculatedColumn(data, data.columns[c])
            ? `Calculated variable: =${calculatedVariable(data, data.columns[c])!.formula}`
            : undefined
        }
      >
        {isCalculatedColumn(data, data.columns[c]) ? (
          <>
            ƒx {formatLabelNodes(headers[c] ?? "")}
          </>
        ) : (
          formatLabelNodes(headers[c] ?? "")
        )}
      </span>
      {c === 0 && data.hideRowTitles ? null : resizeHandle(c)}
    </div>
  );

  // A pane's rows claim the rowindex only when the pane owns it (seq 687):
  // the main pane owns every data row's index; the frozen pane's rows keep
  // role=row (their Title gridcell still needs an owning row) but claim no
  // index, so a screen reader hears each row position exactly once.
  const cells = (from: number, to: number, origin: number, ownsRowindex: boolean) => (
    <Cells
      data={data}
      excluded={excluded}
      cellBackgrounds={data.cellBackgrounds}
      query={query ?? searchText}
      xs={xs}
      r0={r0}
      r1={r1}
      c0={from}
      c1={to}
      origin={origin}
      ownsRowindex={ownsRowindex}
      separator={separator}
      active={active}
      tableId={id}
      // The selection's edges as numbers, not the range object: a fresh
      // object identity every render would make Cells redraw on every
      // keystroke, and typing must not redraw the cells (#604).
      selR0={range.r0}
      selR1={range.r1}
      selC0={range.c0}
      selC1={range.c1}
    />
  );

  const cellEvents = {
    onPointerDown: onCellDown,
    onDoubleClick: (e: React.MouseEvent) => {
      const p = cellAt(e);
      startEdit(p.r, p.c);
    },
    onContextMenu: (e: React.MouseEvent) => showMenu(e, "cell"),
  };

  const cellInput = (
    <input
      ref={inputRef}
      autoFocus
      aria-label={activeCellLabel}
      // The active cell, for a screen reader that follows the grid:
      // arrow keys and PageUp/PageDown move this to the cell the
      // keyboard just landed on, even across a virtualization boundary
      // (the cell is rendered before the move is announced, because
      // reveal() scrolls it into the window first). Dropped while
      // editing, so the editor's own value is what gets read.
      aria-activedescendant={cellEditing ? undefined : cellId(id, inputAt.r, inputAt.c)}
      // Seq 779: Shift+F2 renames this column's header (F2 edits the cell).
      aria-keyshortcuts={cellEditing ? undefined : "Shift+F2"}
      value={cellEditing?.value ?? ""}
      data-grid-idle={cellEditing ? undefined : ""}
      style={box(inputAt.c, inputAt.r * ROW_H, ROW_H)}
      className={cn(EDITOR, !cellEditing && "opacity-0")}
      onChange={(e) => {
        setSuggestIdx(-1);
        setEditing(
          cellEditing
            ? { ...cellEditing, value: e.target.value }
            : { kind: "cell", r: active.r, c: active.c, value: e.target.value, typed: true },
        );
      }}
      onBlur={() => editingRef.current?.kind === "cell" && finishEdit(false)}
      onKeyDown={onCellKey}
      onCopy={onCopy}
      onCut={(e) => onCopy(e, true)}
      onPaste={onPaste}
    />
  );

  /** The selection tint, the active cell's outline and the input — the parts in a pane. */
  const overlays = (frozenPane: boolean) => {
    const lo = Math.max(range.c0, frozenPane ? 0 : first);
    const hi = Math.min(range.c1, frozenPane ? 0 : nCols - 1);
    return (
      <>
        {lo <= hi && (
          <div
            className="pointer-events-none absolute bg-accent/10 outline outline-accent/60"
            style={{ ...box(lo, range.r0 * ROW_H, (range.r1 - range.r0 + 1) * ROW_H), width: xs[hi + 1] - xs[lo] }}
          />
        )}
        {inFrozen(active.c) === frozenPane && (
          <div
            className="pointer-events-none absolute outline-2 -outline-offset-1 outline-accent"
            style={box(active.c, active.r * ROW_H, ROW_H)}
          />
        )}
        {inFrozen(inputAt.c) === frozenPane && cellInput}
        {suggestions.length > 0 && inFrozen(inputAt.c) === frozenPane && (
          <div
            className="absolute z-30 max-h-40 overflow-auto rounded border border-separator bg-surface shadow-md"
            style={{ ...box(inputAt.c, (inputAt.r + 1) * ROW_H, 0), height: "auto" }}
            role="listbox"
            aria-label="Category suggestions"
          >
            {suggestions.map((level, i) => (
              <div
                key={level}
                role="option"
                tabIndex={-1}
                aria-selected={i === suggestIdx}
                className={cn("cursor-pointer px-2 py-1 text-regular", i === suggestIdx && "bg-accent/10")}
                onMouseDown={(e) => e.preventDefault()}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (!cellEditing) return;
                    setEditing({ ...cellEditing, value: level });
                    setSuggestIdx(-1);
                    focusGrid();
                  }
                }}
                onClick={() => {
                  if (!cellEditing) return;
                  setEditing({ ...cellEditing, value: level });
                  setSuggestIdx(-1);
                  focusGrid();
                }}
              >
                {level}
              </div>
            ))}
          </div>
        )}
      </>
    );
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {showCommaBanner && (
        <div
          role="status"
          data-testid="decimal-comma-banner"
          className="flex shrink-0 items-center gap-2 border-t border-separator bg-surface px-3 py-1.5 text-small"
        >
          <WarningIcon className="size-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span className="min-w-0 flex-1 truncate">
            {commaCells.length} cell{commaCells.length === 1 ? "" : "s"} look
            {commaCells.length === 1 ? "s" : ""} like decimal-comma numbers (for example “
            {commaCells[0].value}”), which read as text with a period decimal separator.
          </span>
          <Button
            size="small"
            disabled={tableFrozen || locked}
            onClick={() => update(convertCommaDecimals(data), "Convert Decimal Commas to Points")}
          >
            Convert to numbers
          </Button>
          <IconButton aria-label="Dismiss decimal-comma notice" onClick={() => setDismissedComma(commaSignature)}>
            <XIcon className="size-4" />
          </IconButton>
        </div>
      )}
      {showThousandsBanner && (
        <div
          role="status"
          data-testid="thousands-banner"
          className="flex shrink-0 items-center gap-2 border-t border-separator bg-surface px-3 py-1.5 text-small"
        >
          <WarningIcon className="size-4 shrink-0 text-amber-700 dark:text-amber-400" />
          <span className="min-w-0 flex-1 truncate">
            {thousandsCells.length} cell{thousandsCells.length === 1 ? "" : "s"} look
            {thousandsCells.length === 1 ? "s" : ""} like grouped numbers (for example “{thousandsCells[0].value}”
            → “{thousandsCells[0].converted}”), which read as text, so analyses skip them.
          </span>
          <Button
            size="small"
            disabled={tableFrozen || locked}
            onClick={() => update(convertThousandsGrouped(data, separator), "Convert Thousands Separators to Numbers")}
          >
            Remove separators
          </Button>
          <IconButton aria-label="Dismiss thousands-separator notice" onClick={() => setDismissedThousands(thousandsSignature)}>
            <XIcon className="size-4" />
          </IconButton>
        </div>
      )}
    <div
      role="presentation"
      className="titer-data-grid relative min-h-0 flex-1 overflow-hidden border-t border-separator text-regular"
      style={{ fontFamily: defaultFontFamily(defaultFont) }}
      // Clicks must not take the focus away from the grid's input.
      onMouseDown={(e) => e.target instanceof HTMLInputElement || e.preventDefault()}
    >
      <div ref={scrollerRef} className="absolute inset-0 overflow-auto overscroll-none" onScroll={syncView}>
        <div
          style={{ width: GUTTER_W + totalW, height: headH + tableH }}
          role="grid"
          aria-label={label ? `Data table: ${label}` : "Data table"}
          aria-rowcount={nRows}
          aria-colcount={nCols}
          aria-multiselectable="true"
        >
          {/* Headers: stuck to the top. */}
          <div className="titer-grid-header sticky top-0 z-20 flex" style={{ height: headH }} role="row">
            <div
              className="sticky left-0 z-10 shrink-0 border-r border-b border-separator bg-surface"
              style={{ width: GUTTER_W }}
              role="columnheader"
              tabIndex={-1}
              aria-label="Select all"
              onPointerDown={(e) =>
                dragSelect(e, { r: 0, c: 0 }, () => ({ r: lastRow, c: lastCol }), { r: lastRow, c: lastCol })
              }
            />
            {frozen && (
              <div className={cn("sticky z-10 shrink-0", PANE_EDGE)} style={{ left: GUTTER_W, width: widths[0] }}>
                {headerCell(0)}
                {editing?.kind === "column" && editing.c === 0 && headerEditor(editing.value, box(0, 0, headH))}
              </div>
            )}
            <div className="relative shrink-0 bg-surface" style={{ width: mainW }}>
              {grouped &&
                Array.from({ length: data.groups! }, (_, g) => {
                  // A group spans its subgroups × replicates (nested) or its
                  // replicates (grouped).
                  const spanCols = nested ? subgroups * replicates : replicates;
                  const lo = lead + g * spanCols;
                  const hi = lo + spanCols - 1;
                  const key = seriesKeyOf(data.columns[lo] ?? "");
                  const span = { ...box(lo, 0, HEAD_H), width: xs[hi + 1] - xs[lo] };
                  return editing?.kind === "group" && editing.key === key ? (
                    <React.Fragment key={g}>{headerEditor(editing.value, span)}</React.Fragment>
                  ) : (
                    <div
                      key={g}
                      role="columnheader"
                      tabIndex={-1}
                      aria-colindex={lo + 1}
                      aria-colspan={hi - lo + 1}
                      className={cn(
                        "absolute truncate border-r border-b border-separator px-2 text-center leading-[26px]",
                        selectedCols(lo) && selectedCols(hi) && "bg-control font-medium",
                      )}
                      style={span}
                      onPointerDown={(e) => onColumnDown(e, lo, hi)}
                      onDoubleClick={() => startRenameGroup(lo)}
                      onContextMenu={(e) => showMenu(e, "column")}
                    >
                      {formatLabelNodes(key)}
                    </div>
                  );
                })}
              {nested &&
                Array.from({ length: data.groups! * subgroups }, (_, gs) => {
                  // A subgroup spans its replicates, under its group's row.
                  const lo = 1 + gs * replicates;
                  const hi = lo + replicates - 1;
                  const parts = (data.columns[lo] ?? "").split(":");
                  const key = parts[1] ?? "";
                  const span = { ...box(lo, HEAD_H, HEAD_H), width: xs[hi + 1] - xs[lo] };
                  return editing?.kind === "subgroup" && editing.group === parts[0] && editing.key === key ? (
                    <React.Fragment key={gs}>{headerEditor(editing.value, span)}</React.Fragment>
                  ) : (
                    <div
                      key={gs}
                      role="columnheader"
                      tabIndex={-1}
                      aria-colindex={lo + 1}
                      aria-colspan={hi - lo + 1}
                      className={cn(
                        "absolute truncate border-r border-b border-separator px-2 text-center leading-[26px]",
                        selectedCols(lo) && selectedCols(hi) && "bg-control font-medium",
                      )}
                      style={span}
                      onPointerDown={(e) => onColumnDown(e, lo, hi)}
                      onDoubleClick={() => startRenameSubgroup(lo)}
                      onContextMenu={(e) => showMenu(e, "column")}
                    >
                      {formatLabelNodes(key)}
                    </div>
                  );
                })}
              {mainCols.map(headerCell)}
              {editing?.kind === "column" &&
                !inFrozen(editing.c) &&
                headerEditor(editing.value, box(editing.c, 0, headH))}
              {editing?.kind === "subcolumn" &&
                !inFrozen(editing.c) &&
                headerEditor(editing.value, box(editing.c, nested ? 2 * HEAD_H : HEAD_H, HEAD_H))}
            </div>
          </div>

          {/* Row numbers (stuck to the left), then the cells. */}
          <div className="flex">
            <div className="sticky left-0 z-10 shrink-0 bg-surface" style={{ width: GUTTER_W, height: tableH }}>
              {rows.map((r) => (
                // Seq 687: the rowheader sits inside its own role=row (a
                // rowheader outside a row is not owned by any row) and
                // claims no rowindex — the main pane's row owns the
                // row's index. The number still reaches a screen reader
                // as the rowheader's accessible name, "Row N". The
                // wrapper carries the positioning the rowheader used to,
                // so the layout is pixel-identical.
                <div key={r} role="row" className="absolute inset-x-0" style={{ top: r * ROW_H, height: ROW_H }}>
                  <div
                    role="rowheader"
                    tabIndex={-1}
                    aria-label={`Row ${r + 1}`}
                    className={cn(
                      "h-full border-r border-b border-separator text-center leading-[24px] text-secondary tabular-nums",
                      (selectedRow(r) || reflectedRows?.has(r)) && "bg-control text-primary",
                    )}
                    onPointerDown={onRowDown}
                    onContextMenu={(e) => showMenu(e, "row")}
                  >
                    {r + 1}
                  </div>
                </div>
              ))}
            </div>
            {frozen && (
              <div
                className={cn("sticky z-10 shrink-0", PANE_EDGE)}
                style={{ left: GUTTER_W, width: widths[0], height: tableH }}
                {...cellEvents}
              >
                {cells(0, 0, 0, false)}
                {overlays(true)}
              </div>
            )}
            <div className="relative shrink-0" style={{ width: mainW, height: tableH }} {...cellEvents}>
              {cells(Math.max(c0, first), c1, first, true)}
              {overlays(false)}
            </div>
          </div>
        </div>
      </div>

      {query !== null && (
        <div className="absolute top-1 right-3 z-30 flex items-center gap-2 rounded-lg bg-surface px-2 py-1 shadow-md ring-1 ring-separator">
          <input
            ref={findRef}
            autoFocus
            aria-label="Find in table"
            placeholder="Find"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") findStep(e.shiftKey ? -1 : 1);
              else if (e.key === "Escape") closeFind();
              else return;
              e.preventDefault();
            }}
            className="h-6 w-44 rounded-md bg-control px-2 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent"
          />
          <span role="status" className="w-16 text-small text-secondary tabular-nums">
            {query &&
              (matches.length
                ? `${current + 1 || "–"} of ${matches.length}${matchesTruncated ? "+" : ""}`
                : "No results")}
          </span>
          <IconButton aria-label="Close Find" onClick={closeFind}>
            <XIcon />
          </IconButton>
        </div>
      )}

      {pasteOffer !== null && (
        <div
          role="dialog"
          aria-label="Paste Special"
          className="absolute top-1 right-3 z-30 flex flex-col gap-1 rounded-lg bg-surface px-2 py-1 shadow-md ring-1 ring-separator"
        >
          <div className="flex items-center gap-3">
            <span className="text-regular font-medium">Paste Special</span>
            <label className="flex items-center gap-1 text-regular">
              <input
                autoFocus
                type="radio"
                name="paste-special"
                checked={!pasteOffer.transpose}
                onChange={() => setPasteOffer({ ...pasteOffer, transpose: false })}
              />
              Values
            </label>
            <label className="flex items-center gap-1 text-regular">
              <input
                type="radio"
                name="paste-special"
                checked={pasteOffer.transpose}
                onChange={() => setPasteOffer({ ...pasteOffer, transpose: true })}
              />
              Transpose
            </label>
            <Button variant="accent" size="small" onClick={confirmPasteSpecial}>
              Paste
            </Button>
            <IconButton
              aria-label="Close Paste Special"
              onClick={() => {
                setPasteOffer(null);
                focusGrid();
              }}
            >
              <XIcon />
            </IconButton>
          </div>
          <label className="flex items-center gap-1 text-regular">
            <input
              type="checkbox"
              checked={pasteOffer.manyDigits}
              onChange={(e) => setPasteOffer({ ...pasteOffer, manyDigits: e.target.checked })}
            />
            Paste as many digits as possible. If Excel rounds to 1.23 paste 1.23456.
          </label>
          <label className="flex items-center gap-1 text-regular">
            <input
              type="checkbox"
              checked={pasteOffer.olderTextFormat}
              onChange={(e) => setPasteOffer({ ...pasteOffer, olderTextFormat: e.target.checked })}
            />
            Paste older text-based clipboard format. Not recommended.
          </label>
          <label className="flex items-center gap-1 text-regular">
            <input
              type="checkbox"
              checked={pasteOffer.saveAsDefault}
              onChange={(e) => setPasteOffer({ ...pasteOffer, saveAsDefault: e.target.checked })}
            />
            Use these settings as the default for Import and Paste Special.
          </label>
          <Button
            size="small"
            onClick={() => {
              clearSavedPasteSpecialOptions();
              setPasteOffer({ ...pasteOffer, olderTextFormat: false, manyDigits: false, saveAsDefault: false });
            }}
          >
            Restore original defaults
          </Button>
        </div>
      )}
      <CreateSeriesDialog open={series !== null} target={seriesTarget} onClose={() => setSeries(null)} onGenerate={runSeries} />
      {importOffer != null && onConfirmImport && onCancelImport && onChooseImportFile && (
        <React.Suspense fallback={null}>
          <ImportDialog
            offer={importOffer}
            insertionPoint={active}
            onConfirm={onConfirmImport}
            onCancel={onCancelImport}
            onChooseFile={onChooseImportFile}
          />
        </React.Suspense>
      )}
    </div>
    </div>
  );
}

/** The cells of rows r0–r1 and columns c0–c1, laid out from column `origin`'s left edge.
 *  Apart from the grid, so moving the selection or typing in a cell redraws none of them.
 *  A column's decimal-places setting rounds what a cell shows — except the
 *  focused cell, which shows the full stored digits (seq 333).
 *  Each row is a role=row with its cells as gridcells carrying their row/column
 *  position and whether they are selected (#604) — the row wrappers are
 *  absolutely positioned, so the layout is the flat one the grid always had.
 *  A row wrapper claims aria-rowindex only when its pane owns the row's
 *  index (seq 687): the main pane owns it, the frozen pane's rows do not. */
function Cells({
  data,
  excluded,
  cellBackgrounds,
  query,
  xs,
  r0,
  r1,
  c0,
  c1,
  origin,
  ownsRowindex,
  separator,
  active,
  tableId,
  selR0,
  selR1,
  selC0,
  selC1,
}: {
  data: TableData;
  excluded: Set<string>;
  cellBackgrounds?: Record<string, CellBackgroundColor>;
  query: string | null;
  xs: number[];
  r0: number;
  r1: number;
  c0: number;
  c1: number;
  origin: number;
  ownsRowindex: boolean;
  separator: DecimalSeparator;
  active: Point;
  tableId: string;
  selR0: number;
  selR1: number;
  selC0: number;
  selC1: number;
}) {
  const found = (query ?? "").trim().toLowerCase();
  const rows: React.ReactNode[] = [];
  for (let r = r0; r <= r1; r++) {
    const cells: React.ReactNode[] = [];
    for (let c = c0; c <= c1; c++) {
      const value = data.rows[r]?.[c];
      const shown = cellText(data, r, c, separator, r === active.r && c === active.c);
      const isHit = Boolean(found && value?.toLowerCase().includes(found));
      const tint = cellBackgrounds?.[`${r},${c}`];
      // A formula cell's provenance, as its title — the cell twin of the
      // calculated-variable header's (seq 944): hovering the value shows
      // the formula and what it depends on.
      const formulaTitle = data.cellFormulas?.[`${r},${c}`] ? formulaProvenance(data, r, c) : null;
      cells.push(
        <div
          key={`${r}:${c}`}
          id={cellId(tableId, r, c)}
          role="gridcell"
          aria-rowindex={r + 1}
          aria-colindex={c + 1}
          aria-selected={r >= selR0 && r <= selR1 && c >= selC0 && c <= selC1}
          // Excluded is colour + a CSS "*" for sighted users; a browsing
          // screen reader gets the word itself as the cell's name.
          aria-label={excluded.has(`${r},${c}`) ? `${shown || "empty"}, excluded` : undefined}
          title={formulaTitle ?? undefined}
          className={cn(
            "titer-grid-cell absolute truncate border-r border-b border-separator px-1.5 leading-[24px]",
            value && parseCell(value) !== null && "text-right tabular-nums",
            excluded.has(`${r},${c}`) && "text-excluded italic after:content-['*']",
            isHit && "bg-yellow-300/50",
          )}
          style={{
            left: xs[c] - xs[origin],
            top: 0,
            width: xs[c + 1] - xs[c],
            height: ROW_H,
            // A painted cell keeps its tint; a search hit still shows
            // yellow while finding, so the match stays visible.
            ...(tint && !isHit ? { backgroundColor: CELL_BACKGROUND_HEX[tint] } : {}),
          }}
        >
          {shown}
        </div>,
      );
    }
    rows.push(
      <div
        key={r}
        role="row"
        aria-rowindex={ownsRowindex ? r + 1 : undefined}
        className="absolute"
        style={{ top: r * ROW_H, left: 0, height: ROW_H, width: xs[c1 + 1] - xs[origin] }}
      >
        {cells}
      </div>,
    );
  }
  return rows;
}
