// The grid's right-click menu (a native macOS menu). What it offers depends
// on where the click landed: a cell, a row number, or a column header.
// Deleting rows or columns is only offered from their own header, so a stray
// right-click on a cell can't lose data.
import { hasXColumn, type TableData, type TableType } from "../../store/types";
import type { TableMove } from "../../store/references";
import { alert, type MenuItems } from "../../native";
import { isGrouped, isNested, leadOf } from "../../lib/dataset";
import { pointKeyOf } from "../../lib/columns";
import { decimalsSupported, loadDecimalSeparator, setDecimalPlaces } from "../../lib/decimal-format";
import {
  CELL_BACKGROUND_COLORS,
  CELL_BACKGROUND_LABELS,
  type CellBackgroundColor,
} from "../../lib/cell-colors";
import {
  convertCommaDecimals,
  convertThousandsGrouped,
  columnsDeleted,
  columnsInserted,
  deleteColumns,
  deleteRows,
  EXCLUDE_CELL_LIMIT,
  excludeOverLimitMessage,
  filledCellCount,
  hasCommaDecimals,
  hasThousandsGrouped,
  insertColumns,
  insertRows,
  isRangeExcluded,
  rangeCellBackground,
  rowsDeleted,
  rowLimit,
  rowsInserted,
  canTransposeTable,
  checkTableCompatibility,
  isIntegerColumn,
  rowOrderForSort,
  rowsSortedMove,
  setCellBackground,
  setIntegerColumn,
  sortRowsByColumn,
  toggleExcluded,
  transposeMove,
  transposeTable,
  type Range,
} from "./table-data";

export type MenuZone = "cell" | "row" | "column";

/** The keys of the points the cells of `range` are, as the graphs key them: a value's cell
 *  its point; a row title's (or an XY table's X) the points of its row. */
export function pointKeysIn(data: TableData, type: TableType, range: Range): string[] {
  const lead = hasXColumn(type) ? 2 : 1;
  const keys: string[] = [];
  for (let r = range.r0; r <= range.r1; r++)
    data.columns.forEach((name, c) => {
      if (c >= lead && (range.c0 < lead || (c >= range.c0 && c <= range.c1))) keys.push(pointKeyOf(name, r));
    });
  return keys;
}

type Item = MenuItems[number];

const SEPARATOR = { item: "Separator" } as const;

/** Prism's paint-bucket (seq 325) as menu items: the 8 colors, checked on
 *  the range's uniform color, then None to clear. Shared by the data grid's
 *  context menu and the results tables' cell menu — the pick closes over
 *  the caller's update. */
export function cellBackgroundMenuItems(
  current: CellBackgroundColor | "mixed" | null,
  onPick: (color: CellBackgroundColor | null) => void,
): Item[] {
  return [
    ...CELL_BACKGROUND_COLORS.map(
      (color) =>
        ({
          text: CELL_BACKGROUND_LABELS[color],
          checked: current === color,
          action: () => onPick(color),
        }) as Item,
    ),
    SEPARATOR,
    {
      text: "None",
      enabled: current !== null,
      action: () => onPick(null),
    },
  ];
}

const plural = (n: number, word: string) => (n > 1 ? `${n} ${word}s` : word);

interface MenuContext {
  data: TableData;
  type: TableType;
  zone: MenuZone;
  range: Range;
  /** Applies an edit, named for Undo. */
  update: (next: TableData, label: string, move?: TableMove) => void;
  rename: (column: number) => void;
  /** Renames the top-level group of the column's group (Nested tables only). */
  renameGroup: (column: number) => void;
  /** Renames one subcolumn's title of a grouped/nested table (seq 335). */
  renameSubcolumn?: (column: number) => void;
  /** Opens Create Series for the selection (Prism: Insert → Create Series…). */
  createSeries: (range: Range) => void;
  /** Pastes the clipboard's values turned over (rows ↔ columns) from the cell clicked;
   *  none when the clipboard holds no values. */
  pasteTransposed?: () => void;
  /** Names the columns from the clipboard's text, from this one rightwards. */
  pasteNames: (column: number) => void;
  /** Shows a grouped table's Groups panel. */
  showGroups: () => void;
  /** Opens the Data Sets dialog (seq 309). */
  showDataSets: () => void;
  /** The table is frozen: the mutating items are disabled (seq 165). */
  tableFrozen?: boolean;
  /** Pastes a picked file as a link at `range`'s top-left cell (seq 168). */
  pasteLink: (range: Range) => void;
  /** Re-reads the table's linked source into it (seq 168). */
  refreshLink: () => void;
  /** Drops the table's link, keeping its values (seq 168). */
  breakLink: () => void;
  /** A table computed from another: copying alone. */
  locked?: boolean;
  /** The style of the selected cells' points in the table's graphs (a submenu). */
  pointStyle?: Item;
}

export function gridMenu({ data, type, zone, range, update, rename, renameGroup, renameSubcolumn, pasteNames, pasteTransposed, showGroups, showDataSets, tableFrozen, pasteLink, refreshLink, breakLink, createSeries, locked, pointStyle }: MenuContext): MenuItems {
  if (locked) return [{ item: "Copy" }];
  const nested = isNested(data);
  const grouped = isGrouped(data) || nested;
  const rows = range.r1 - range.r0 + 1;
  const cols = range.c1 - range.c0 + 1;
  // Row titles (and an X column) stay first: nothing is inserted before them or deletes them.
  const firstData = Math.max(hasXColumn(type) ? 2 : 1, range.c0);
  // Column actions need a stored column: the empty ones shown beyond have nothing to act on.
  const onCells = zone !== "row" && range.c0 < data.columns.length;
  const exclude = isRangeExcluded(data, range) ? "Include in Analysis" : "Exclude from Analysis";
  const items: Item[] = [
    {
      text: exclude,
      accelerator: "CmdOrCtrl+E",
      enabled: !tableFrozen,
      // Grid ceiling: same loud refusal as the Edit-menu ⌘E path.
      action: () => {
        if (filledCellCount(data, range, EXCLUDE_CELL_LIMIT) > EXCLUDE_CELL_LIMIT)
          void alert("Too Many Cells to Exclude", excludeOverLimitMessage, "error");
        else update(toggleExcluded(data, range), exclude);
      },
    },
    // Prism's paint-bucket (seq 325): Titer has no Change menu, so the
    // grid's right-click menu carries it — beside Exclude, the other
    // per-cell flag.
    {
      text: "Cell Background Color",
      enabled: !tableFrozen,
      items: cellBackgroundMenuItems(rangeCellBackground(data, range), (color) =>
        update(
          setCellBackground(data, range, color),
          color === null ? "Clear Cell Background Color" : `Cell Background Color: ${CELL_BACKGROUND_LABELS[color]}`,
        ),
      ),
    } as Item,
    SEPARATOR,
    { item: "Cut" },
    { item: "Copy" },
    { item: "Paste" },
    // What was copied or cut, turned over: a column of values becomes a row, and back.
    ...(pasteTransposed ? [{ text: "Paste Transposed", accelerator: "CmdOrCtrl+T", action: pasteTransposed }] : []),
    SEPARATOR,
    ...(pointStyle ? [pointStyle] : []),
  ];

  // Linked paste (Prism 11, seq 168): a file pasted as a link at the
  // selection, or — when this table has one — its source re-read, or the
  // link broken (values stay). A cell menu only: a row or column menu's
  // range would anchor the paste over the row titles.
  if (zone === "cell") {
    items.push({ text: "Paste Link…", action: () => pasteLink(range) });
    if (data.linkedPaste) {
      items.push(
        { text: "Update Linked Data", action: refreshLink },
        { text: "Break Link", action: breakLink },
      );
    }
  }
  // Prism's Insert → Create Series…: fill the selection's column with an
  // arithmetic or geometric series, starting at the selection's top-left
  // cell. Row titles (column 0) take no series.
  if (zone === "cell" && onCells && range.c0 >= 1) {
    items.push(SEPARATOR, { text: "Create Series…", action: () => createSeries(range) });
  }

  // A table of one row (a Column table of summaries) takes no other.
  if (zone !== "column" && rowLimit(data, type) === Infinity) {
    items.push(
      SEPARATOR,
      {
        text: `Insert ${plural(rows, "Row")} Above`,
        enabled: !tableFrozen,
        action: () =>
          update(insertRows(data, range.r0, rows), `Insert ${plural(rows, "Row")}`, {
            rows: rowsInserted(range.r0, rows),
          }),
      },
      {
        text: `Insert ${plural(rows, "Row")} Below`,
        enabled: !tableFrozen,
        action: () =>
          update(insertRows(data, range.r1 + 1, rows), `Insert ${plural(rows, "Row")}`, {
            rows: rowsInserted(range.r1 + 1, rows),
          }),
      },
    );
  }

  if (onCells && !grouped) {
    items.push(
      SEPARATOR,
      {
        text: `Insert ${plural(cols, "Column")} Left`,
        enabled: !tableFrozen,
        action: () =>
          update(
            insertColumns(data, firstData, cols, type),
            `Insert ${plural(cols, "Column")}`,
            // TITER-588 follow-up 4: the insertion carries its column-move,
            // so a fit pinned at or after the insertion point shifts with
            // its column — without it the fit keeps the old slot, which the
            // column that moved into it silently rebinds it to.
            columnsInserted(data, firstData, cols),
          ),
      },
      {
        text: `Insert ${plural(cols, "Column")} Right`,
        enabled: !tableFrozen,
        action: () =>
          update(
            insertColumns(data, range.c1 + 1, cols, type),
            `Insert ${plural(cols, "Column")}`,
            columnsInserted(data, range.c1 + 1, cols),
          ),
      },
    );
  }

  if (onCells) {
    items.push(SEPARATOR, {
      text:
        nested && range.c0 > 0
          ? "Rename Subgroup"
          : grouped && range.c0 >= leadOf(data)
            ? (type === "xy" ? "Rename Data Set" : "Rename Group")
            : "Rename Column",
      enabled: !tableFrozen,
      action: () => rename(range.c0),
    });
    // One subcolumn's own title (seq 335): grouped/nested tables only,
    // under its group/subgroup.
    if (grouped && renameSubcolumn && range.c0 >= leadOf(data)) {
      items.push({
        text: "Rename Subcolumn…",
        enabled: !tableFrozen,
        action: () => renameSubcolumn(range.c0),
      });
    }
    // A Nested table has two renameable levels: the subgroup above, and the
    // top-level group it belongs to.
    if (nested && range.c0 > 0) {
      items.push({
        text: "Rename Group",
        enabled: !tableFrozen,
        action: () => renameGroup(range.c0),
      });
    }
    // Paste column names from the clipboard, from this column rightwards.
    if (zone === "column") {
      const what = grouped && range.c0 >= leadOf(data) ? (type === "xy" ? "Data Set" : "Group") : "Column";
      items.push({
        text: `Paste ${what} Names`,
        enabled: !tableFrozen,
        action: () => pasteNames(range.c0),
      });
    }
  }

  // Per-column decimal places (Prism 11, seq 333): Default (full precision)
  // or 0–6 decimals, applied to every stored data column the selection
  // covers. Display-only — the values keep full precision. Not offered on
  // contingency or survival-Y tables.
  if (decimalsSupported(type) && zone !== "row" && onCells && range.c1 >= 1) {
    const first = Math.max(range.c0, 1);
    const last = Math.min(range.c1, data.columns.length - 1);
    if (first <= last) {
      const current = data.decimals?.[data.columns[first]];
      const setPlaces = (places: number | undefined) => {
        let next = data;
        for (let c = first; c <= last; c++) next = setDecimalPlaces(next, data.columns[c], places);
        update(next, places === undefined ? "Decimal Places: Default" : `Decimal Places: ${places}`);
      };
      items.push(SEPARATOR, {
        text: "Decimal Places",
        items: [
          {
            text: "Default (full precision)",
            checked: current === undefined,
            enabled: !tableFrozen,
            action: () => setPlaces(undefined),
          },
          ...[0, 1, 2, 3, 4, 5, 6].map((n) => ({
            text: `${n} decimal${n === 1 ? "" : "s"}`,
            checked: current === n,
            enabled: !tableFrozen,
            action: () => setPlaces(n),
          })),
        ],
      });
    }
  }

  // Sort the rows by this column (seq 334) and integer-only entry
  // (seq 337): column-header items on a stored data column. A sort with
  // row bands is refused loudly — it would tear the bands apart.
  if (zone === "column" && range.c0 >= 1 && range.c0 < data.columns.length) {
    const sortBy = (direction: "asc" | "desc") => () => {
      if (rowOrderForSort(data, range.c0, direction) === null) {
        void alert(
          "Can't Sort Rows",
          data.linkedPaste && data.linkedPaste.rows > 1
            ? "This table holds a linked paste spanning several rows. Sorting would scatter its rows, so remove the link first, then sort."
            : "This table's rows are in bands (a third factor) that must stay together. Remove the bands, then sort.",
          "error",
        );
        return;
      }
      update(
        sortRowsByColumn(data, range.c0, direction),
        `Sort Rows ${direction === "asc" ? "Ascending" : "Descending"}`,
        rowsSortedMove(data, range.c0, direction),
      );
    };
    items.push(
      SEPARATOR,
      { text: "Sort Rows Ascending", enabled: !tableFrozen, action: sortBy("asc") },
      { text: "Sort Rows Descending", enabled: !tableFrozen, action: sortBy("desc") },
      {
        text: "Integer Entries Only",
        checked: isIntegerColumn(data, range.c0),
        enabled: !tableFrozen,
        action: () =>
          update(
            setIntegerColumn(data, data.columns[range.c0]!, !isIntegerColumn(data, range.c0)),
            isIntegerColumn(data, range.c0) ? "Allow Non-Integer Entries" : "Integer Entries Only",
          ),
      },
    );
  }

  // Row titles show/hide (seq 338): display-only, the data is untouched.
  // Offered from the row-number gutter too (sweep 129 M1): once hidden,
  // column 0 is zero-width and its header loses hit-testing to column
  // 1's, so the column-header item alone left titles stuck hidden
  // after a reopen — the gutter is always reachable.
  const rowTitlesItem: Item = {
    text: "Show Row Titles",
    checked: !data.hideRowTitles,
    enabled: !tableFrozen,
    action: () =>
      update(
        { ...data, hideRowTitles: data.hideRowTitles ? undefined : true },
        data.hideRowTitles ? "Show Row Titles" : "Hide Row Titles",
      ),
  };
  if (zone === "row") items.push(SEPARATOR, rowTitlesItem);

  if (zone === "column" && range.c0 === 0) {
    items.push(SEPARATOR, {
      text: "Keep Visible When Scrolling",
      checked: Boolean(data.freezeTitle),
      enabled: !tableFrozen,
      action: () => update({ ...data, freezeTitle: data.freezeTitle ? undefined : true }, "Keep Visible"),
    });
    items.push(rowTitlesItem);
    // The Prism-compatibility preflight for this table (seq 328).
    items.push({
      text: "Check Prism Compatibility…",
      action: () => {
        const findings = checkTableCompatibility(data, type);
        void alert(
          "Prism Compatibility",
          findings.length
            ? findings.map((f) => `${f.severity === "error" ? "✕" : f.severity === "warn" ? "!" : "•"} ${f.message}`).join("\n\n")
            : "No compatibility risks found in this table.",
          findings.some((f) => f.severity === "error") ? "error" : undefined,
        );
      },
    });
  }

  if (grouped || type === "xy")
    items.push(SEPARATOR, { text: type === "xy" ? "Show Replicates" : "Show Groups", action: showGroups });

  // The Data sets dialog (seq 309): the table's sets in one place — reorder,
  // add, remove — on every table, from any zone. It opens on a frozen table
  // too; the dialog itself disables its edits there.
  items.push(SEPARATOR, { text: "Data Sets…", action: showDataSets });

  if (zone === "row") {
    const text = `Delete ${plural(rows, "Row")}`;
    items.push(SEPARATOR, {
      text,
      enabled: !tableFrozen,
      action: () => update(deleteRows(data, range.r0, rows), text, { rows: rowsDeleted(range.r0, rows) }),
    });
  }
  if (zone === "column" && !grouped && onCells && range.c1 >= firstData) {
    const count = Math.min(range.c1, data.columns.length - 1) - firstData + 1;
    items.push(SEPARATOR, {
      text: `Delete ${plural(count, "Column")}`,
      enabled: !tableFrozen,
      action: () =>
        update(
          deleteColumns(data, firstData, count),
          `Delete ${plural(count, "Column")}`,
          // TITER-588 follow-up 3: the deletion carries its column-move, so
          // a fit pinned to a deleted column is orphaned and survivors
          // remap — without it the fit keeps the old slot, which a
          // same-titled surviving column silently rebinds it to.
          columnsDeleted(data, firstData, count),
        ),
    });
  }
  if (hasCommaDecimals(data)) {
    const text = "Convert Decimal Commas to Points";
    items.push(SEPARATOR, { text, enabled: !tableFrozen, action: () => update(convertCommaDecimals(data), text) });
  }
  // Seq 969: alternate spellings ("1 234", "1'234", "−5.5") are offered
  // in either separator mode; comma grouping only in point mode, where
  // a comma can't be the decimal point.
  const separator = loadDecimalSeparator();
  if (hasThousandsGrouped(data, separator)) {
    const text = "Convert Thousands Separators to Numbers";
    items.push(SEPARATOR, {
      text,
      enabled: !tableFrozen,
      action: () => update(convertThousandsGrouped(data, separator), text),
    });
  }
  // Flip the whole table in place (parity/table-transpose): rows become
  // columns and back, exclusions and backgrounds following their cells.
  // Only a plain grid can flip (canTransposeTable); through update() it
  // is one undo step and stales dependent analyses like any other edit.
  // The move deletes every old data column (only column 0 survives as a
  // column), so a yColumn/name-pinned fit orphans instead of silently
  // rebinding to a same-titled transposed column in its slot.
  if (canTransposeTable(data, type)) {
    const text = "Transpose Rows and Columns";
    items.push(SEPARATOR, {
      text,
      enabled: !tableFrozen,
      action: () => update(transposeTable(data, type), text, transposeMove(data)),
    });
  }
  return items;
}
