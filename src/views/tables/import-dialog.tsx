// Prism's Import and Paste Special Choices dialog (seq 429): the 5-tab
// dialog from walk2/07–11, worded as Prism words it. A plain fixed
// overlay, not a native <dialog> — the native top layer takes keyboard
// but not pointer events on this Mac WebKit (seq 397), so its buttons
// would take no HID clicks live on the Mac. Focus trapping, Escape and
// Return follow the backup-recovery sheet's contract: Escape cancels,
// Return imports (unless the focus is on a button), Tab stays inside.
//
// The dialog edits the choices and previews them; it places nothing
// itself. Confirm hands the choices plus the resolved insertion point
// (TableData coords, Title column included) to the store, which runs
// computeImport and places the result. The two clipboard checkboxes on
// Prism's Source tab ("Paste as many digits as possible", "Paste older
// text-based clipboard format") are clipboard options — they live in
// Paste Special (seq 428), not in a file import, so they are not here.
// "Open File to Edit Data" (Source tab) and the View tab's "Open File"
// open the file being imported in its default app (seq 451, via the
// shell's `open_file` command) — there is no path on the web build, so
// both buttons are disabled there.
import * as React from "react";
import { alert, openFileInDefaultApp } from "../../native";
import { infoSheetsOf } from "../../lib/info-sheets";
import { invokeErrorMessage } from "../../lib/invoke-error";
import { useProjectStore } from "../../store/use-project-store";
import { Button } from "../../ui/controls";
import { returnFocusTarget } from "../../ui/dialog";
import {
  clearSavedImportChoices,
  dataColumnLetter,
  defaultImportChoices,
  extractInfoSections,
  loadSavedImportChoices,
  parseImportText,
  saveImportChoices,
  type ImportChoices,
  type ImportChoiceTab,
  type ImportOffer,
  type ImportSkipCondition,
} from "../../lib/import-choices";
import {
  applyFlowJoToRows,
  autoDetectFlowJoMapping,
  detectFlowJoTable,
  type FlowJoColumnRole,
} from "../../lib/flowjo-table";
import { applyMultiGridPlateToRows, applyPlateToRows, detectAllPlateGrids, detectPlateGrid } from "../../lib/plate-reader";
import { mergePlateWithMap, parsePlateMapGrid } from "../../lib/plate-map";
import { detectDelimiter, parseDelimited } from "../../lib/tabular-import";

const TABS: ImportChoiceTab[] = ["Source", "View", "Filter", "Placement", "Info & Notes"];

const OPERATORS = [">", "<", "=", ">=", "<="] as const;

/** The column roles the FlowJo mapping editor offers (TITER-460): wide
 *  files map Sample / Data / Ignore; long files also map Gate /
 *  Statistic / Value. */
const FLOWJO_ROLES_WIDE: { value: FlowJoColumnRole; label: string }[] = [
  { value: "sample", label: "Sample" },
  { value: "data", label: "Data column" },
  { value: "ignore", label: "Ignore" },
];
const FLOWJO_ROLES_LONG: { value: FlowJoColumnRole; label: string }[] = [
  { value: "sample", label: "Sample" },
  { value: "population", label: "Gate (population)" },
  { value: "statistic", label: "Statistic" },
  { value: "value", label: "Value" },
  { value: "data", label: "Data column" },
  { value: "ignore", label: "Ignore" },
];

/** A small number field: 1-based counts, clamped to ≥ 1; an empty or
 *  non-numeric edit keeps the last good value. */
function NumInput({
  value,
  onChange,
  label,
  disabled,
}: {
  value: number;
  onChange: (n: number) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <input
      type="number"
      min={1}
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => {
        const n = parseInt(e.target.value, 10);
        if (Number.isFinite(n)) onChange(Math.max(1, n));
      }}
      className="h-6 w-16 rounded-md bg-control px-2 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
    />
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <h3 className="text-regular font-medium">{title}</h3>
      {children}
    </div>
  );
}

function Radio({
  name,
  checked,
  onChange,
  disabled,
  children,
}: {
  name: string;
  checked: boolean;
  onChange: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-center gap-1 text-regular">
      <input type="radio" name={name} checked={checked} onChange={onChange} disabled={disabled} />
      {children}
    </label>
  );
}

function Check({
  checked,
  onChange,
  disabled,
  children,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-center gap-1 text-regular">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
      {children}
    </label>
  );
}

/** One Filter-tab skip row: "Skip all rows until/after/where column #".
 *  Checking the box starts a "column 1 > 0" condition; unchecking clears it. */
function SkipRow({
  label,
  cond,
  onChange,
}: {
  label: string;
  cond: ImportSkipCondition | null;
  onChange: (cond: ImportSkipCondition | null) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-1 text-regular">
      <Check checked={cond !== null} onChange={(on) => onChange(on ? { col: 1, op: ">", value: "0" } : null)}>
        {label}
      </Check>
      <NumInput
        value={cond?.col ?? 1}
        label="Column number"
        disabled={cond === null}
        onChange={(col) => cond && onChange({ ...cond, col })}
      />
      <select
        aria-label="Comparison"
        value={cond?.op ?? ">"}
        disabled={cond === null}
        onChange={(e) => cond && onChange({ ...cond, op: e.target.value as ImportSkipCondition["op"] })}
        className="h-6 rounded-md bg-control px-1 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
      >
        {OPERATORS.map((op) => (
          <option key={op} value={op}>
            {op}
          </option>
        ))}
      </select>
      <input
        type="text"
        aria-label="Value to compare against"
        value={cond?.value ?? "0"}
        disabled={cond === null}
        onChange={(e) => cond && onChange({ ...cond, value: e.target.value })}
        className="h-6 w-20 rounded-md bg-control px-2 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
      />
    </div>
  );
}

/** What a keypress on the sheet does — the Dialog's contract: Escape
 * cancels, Return imports (unless focus is on a button or a field,
 * which takes Return itself). A keypress an IME composition is still
 * consuming, or one another control already handled (defaultPrevented),
 * is not the sheet's: Escape mid-composition cancels the composition,
 * never the sheet and its choices. Pure, so checks pin it. */
export function importSheetKeyAction(e: {
  key: string;
  isComposing: boolean;
  defaultPrevented: boolean;
  targetIsButton: boolean;
  targetIsField: boolean;
}): "cancel" | "confirm" | null {
  if (e.isComposing || e.defaultPrevented) return null;
  if (e.key === "Escape") return "cancel";
  if (e.key === "Enter" && !e.targetIsButton && !e.targetIsField) return "confirm";
  return null;
}

export function ImportDialog({
  offer,
  insertionPoint,
  onConfirm,
  onCancel,
  onChooseFile,
}: {
  offer: ImportOffer;
  /** The grid's live insertion point in TableData coords (column 0 is the
   *  Title column), or null when no table is active. */
  insertionPoint: { r: number; c: number } | null;
  /** The confirmed choices plus the resolved insertion point (TableData
   *  coords), or null for a new table. */
  onConfirm: (choices: ImportChoices, insertion: { r: number; c: number } | null) => void;
  onCancel: () => void;
  onChooseFile: () => void;
}) {
  const [tab, setTab] = React.useState<ImportChoiceTab>("Source");
  const ext = offer.name.toLowerCase().split(".").pop() ?? "";
  const isXlsx = ext === "xlsx";
  const fileLabel = offer.path ?? offer.name;
  const [choices, setChoices] = React.useState<ImportChoices>(() => {
    const loaded = loadSavedImportChoices() ?? defaultImportChoices();
    // A fromRow range saved before the end row was initialized on switch
    // (endRow "last") would still show the from row while consuming every
    // row as Info/Notes — pin the end row to the from row, as the switch
    // does below. A save from before the "After" wrap (seq 155) has no
    // afterValues at all — it reads as off, not as checked-with-undefined.
    const base: ImportChoices = {
      ...loaded,
      placement: { ...loaded.placement, afterValues: loaded.placement.afterValues ?? null },
      // A choices object saved before TITER-460 has no flowJo section —
      // it reads as off, and a malformed one is replaced, never trusted.
      // Sweep 175 A8: loaded.plate was spread unvalidated — a garbled
      // save (string gridIndex, unknown outputType) flowed into the
      // merge. Take each field only when its type/enum checks out.
      plate: {
        multiGrid:
          typeof loaded.plate?.multiGrid === "boolean"
            ? loaded.plate.multiGrid
            : defaultImportChoices().plate.multiGrid,
        subtractGridIndex:
          typeof loaded.plate?.subtractGridIndex === "number" &&
          Number.isInteger(loaded.plate.subtractGridIndex) &&
          loaded.plate.subtractGridIndex >= 0
            ? loaded.plate.subtractGridIndex
            : null,
        // A plate map names one file's wells — never carried into the next.
        mapText: null,
        mapName: null,
        outputType:
          loaded.plate?.outputType === "xy" || loaded.plate?.outputType === "grouped"
            ? loaded.plate.outputType
            : "auto",
        subtractBlanks:
          typeof loaded.plate?.subtractBlanks === "boolean"
            ? loaded.plate.subtractBlanks
            : defaultImportChoices().plate.subtractBlanks,
        gridIndex:
          typeof loaded.plate?.gridIndex === "number" &&
          Number.isInteger(loaded.plate.gridIndex) &&
          loaded.plate.gridIndex >= 0
            ? loaded.plate.gridIndex
            : 0,
      },
      xlsx: { selectedSheets: null },
      flowJo:
        loaded.flowJo && typeof loaded.flowJo.enabled === "boolean" && Array.isArray(loaded.flowJo.columns)
          ? {
              enabled: loaded.flowJo.enabled,
              layout: loaded.flowJo.layout === "long" ? "long" : "wide",
              columns: loaded.flowJo.columns,
            }
          : defaultImportChoices().flowJo,
      info: {
        ...loaded.info,
        infoEndRow:
          loaded.info.infoMode === "fromRow" && loaded.info.infoEndRow === "last"
            ? loaded.info.infoFromRow
            : loaded.info.infoEndRow,
        notesEndRow:
          loaded.info.notesMode === "fromRow" && loaded.info.notesEndRow === "last"
            ? loaded.info.notesFromRow
            : loaded.info.notesEndRow,
      },
    };
    // A FlowJo stats table (TITER-460) is detected from the offered file
    // and its mapping proposed up front — the user accepts or edits it
    // in the View tab. The mapping is per-file, never a saved default.
    if (!isXlsx && offer.text !== null) {
      try {
        const { dataRows } = extractInfoSections(parseImportText(offer.text, ext, base), base);
        const detected = detectFlowJoTable(dataRows);
        if (detected.isFlowJo) {
          base.flowJo = { enabled: true, layout: detected.layout, columns: detected.mapping.columns };
        }
      } catch {
        // Unparseable file (e.g. unterminated quote): the dialog shows
        // the parse error below instead of crashing on open.
      }
    }
    return base;
  });
  const [saveAsDefault, setSaveAsDefault] = React.useState(false);
  const panelRef = React.useRef<HTMLDivElement>(null);

  // The project's info sheets, for the Info & Notes tab's "Import into:"
  // popup (seq 451): a saved default naming a sheet that no longer exists
  // falls back to a new sheet.
  const { nodes, rootOrder } = useProjectStore();
  const infoSheets = infoSheetsOf(nodes, rootOrder);
  const importInto =
    choices.info.importInto === "new" || infoSheets.some((s) => s.id === choices.info.importInto)
      ? choices.info.importInto
      : "new";

  // The file as the Source tab reads it, with the <Info> / <Notes>
  // sections taken out — the View tab shows what will be filtered
  // and placed, not the raw bytes.
  const sheetNames = React.useMemo(
    () =>
      offer.xlsxSheetNames ??
      offer.xlsxSheets?.map((sh) => sh.name) ??
      (offer.sheetName ? [offer.sheetName, ...offer.otherSheets] : []),
    [offer],
  );
  const selectedSheets = React.useMemo(
    () => choices.xlsx?.selectedSheets ?? (sheetNames.length ? [sheetNames[0]!] : []),
    [choices.xlsx?.selectedSheets, sheetNames],
  );
  // Sweep 175 A7: preview parses a newly selected sheet on demand
  // (only that selection), instead of every sheet up front.
  const [lazySheets, setLazySheets] = React.useState<{ name: string; rows: string[][] }[]>([]);
  const [lazyError, setLazyError] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!offer.xlsxBytes) return;
    const have = new Set([...(offer.xlsxSheets ?? []), ...lazySheets].map((sh) => sh.name));
    const missing = selectedSheets.filter((n) => !have.has(n));
    if (missing.length === 0) {
      setLazyError(null);
      return;
    }
    let cancelled = false;
    void import("../../lib/tabular-import")
      .then(({ parseXlsxSheets }) => parseXlsxSheets(offer.xlsxBytes!, selectedSheets))
      .then((parsed) => {
        if (cancelled) return;
        setLazyError(null);
        setLazySheets((prev) => [
          ...prev.filter((sh) => !parsed.sheets.some((p) => p.name === sh.name)),
          ...parsed.sheets,
        ]);
      })
      .catch((err: unknown) => {
        if (!cancelled) setLazyError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
    // lazySheets is read for `have` but must not retrigger the fetch.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offer, selectedSheets]);
  const parsedRows = React.useMemo(() => {
    if (offer.xlsxSheets?.length || lazySheets.length) {
      const all = [...(offer.xlsxSheets ?? []), ...lazySheets];
      const picked = all.filter((sh) => selectedSheets.includes(sh.name));
      return {
        dataRows: (picked[0] ?? all[0]!).rows,
        error: lazyError,
      };
    }
    if (offer.xlsxRows) return { dataRows: offer.xlsxRows, error: null as string | null };
    if (offer.text === null) return { dataRows: [] as string[][], error: null as string | null };
    try {
      const { dataRows } = extractInfoSections(parseImportText(offer.text, ext, choices), choices);
      return { dataRows, error: null as string | null };
    } catch (err) {
      return { dataRows: [] as string[][], error: err instanceof Error ? err.message : String(err) };
    }
  }, [offer, ext, choices, selectedSheets, lazySheets, lazyError]);
  const rawRows = parsedRows.dataRows;
  const parseError = parsedRows.error;
  // A FlowJo stats table (TITER-460), detected from the file itself —
  // the panel in the View tab edits this, and the preview below shows
  // the mapped rows the import will place.
  const flowJoDetection = React.useMemo(
    () => (isXlsx || offer.text === null ? null : detectFlowJoTable(rawRows)),
    [rawRows, isXlsx, offer],
  );
  // A microplate reader export (plane30 lane D), detected from the
  // file itself: the preview shows the one-row-per-well mapping the
  // import will place (computeImport applies the same mapping), unless
  // the FlowJo mapping claimed the file first.
  // computeImport maps a plate grid from .xlsx rows too, after the
  // <Info>/<Notes> extraction the text path already applied to rawRows
  // — detect/preview on that same row set, or an .xlsx plate previews
  // as the raw grid while the import places one row per well
  // (sweep 140).
  const plateRows = React.useMemo(
    () => (isXlsx ? extractInfoSections(rawRows, choices).dataRows : rawRows),
    [rawRows, isXlsx, choices],
  );
  const plateDetection = React.useMemo(
    () => (offer.text === null && !isXlsx ? null : detectPlateGrid(plateRows)),
    [plateRows, isXlsx, offer],
  );
  const plateGrids = React.useMemo(
    () => (choices.flowJo?.enabled ? [] : detectAllPlateGrids(plateRows)),
    [plateRows, choices.flowJo?.enabled],
  );
  const platePreview = React.useMemo((): { rows: string[][]; error: string | null } => {
    const pc = choices.plate ?? defaultImportChoices().plate;
    // Sweep 175 A8: these combinations previously previewed as if the
    // plate map weren't attached, then failed (or silently dropped
    // the map) at confirm. Surface them as preview errors, which
    // disable Import.
    if (pc.mapText && choices.flowJo?.enabled)
      return {
        rows: rawRows,
        error: "A plate map is attached but the FlowJo mapping is enabled, so the plate map would be ignored — remove the plate map or turn off the FlowJo mapping.",
      };
    if (pc.mapText && selectedSheets.length > 1)
      return {
        rows: rawRows,
        error: "A plate map merges with one sheet at a time — select a single sheet, or remove the plate map.",
      };
    if (pc.mapText && plateGrids.length === 0)
      return {
        rows: rawRows,
        error: "A plate map is attached but no microplate grid was detected in this file, so the plate map has nothing to merge with.",
      };
    if (pc.mapText && plateGrids.length > 0) {
      try {
        const mapName = pc.mapName ?? "plate map";
        const map = parsePlateMapGrid(
          parseDelimited(pc.mapText, detectDelimiter(pc.mapText, mapName.toLowerCase().endsWith(".tsv") ? "\t" : ","), true),
        );
        const merged = mergePlateWithMap(plateRows, map, {
          subtractBlanks: pc.subtractBlanks,
          gridIndex: pc.gridIndex,
          subtractGridIndex: pc.subtractGridIndex ?? undefined,
          outputType: pc.outputType === "auto" ? undefined : pc.outputType,
        });
        return {
          rows: [merged.data.columns, ...merged.data.rows.map((r) => r.map((c) => c ?? ""))],
          error: null,
        };
      } catch (err) {
        return { rows: rawRows, error: err instanceof Error ? err.message : String(err) };
      }
    }
    if (plateGrids.length > 1 && pc.multiGrid)
      return {
        rows: applyMultiGridPlateToRows(plateRows, { subtractGridIndex: pc.subtractGridIndex ?? undefined }).rows,
        error: null,
      };
    if (plateDetection?.isPlate) return { rows: applyPlateToRows(plateRows).rows, error: null };
    return { rows: rawRows, error: null };
  }, [plateRows, plateGrids, plateDetection, rawRows, choices.plate, choices.flowJo?.enabled, selectedSheets]);
  const preview = React.useMemo(() => {
    if (choices.flowJo?.enabled) return applyFlowJoToRows(rawRows, choices.flowJo).rows;
    return platePreview.rows;
  }, [rawRows, choices, platePreview]);
  const previewRows = preview.slice(0, 10);
  const previewCols = Math.max(0, ...previewRows.map((r) => r.length));

  const setSource = (patch: Partial<ImportChoices["source"]>) =>
    setChoices((c) => ({ ...c, source: { ...c.source, ...patch } }));
  const setFilter = (patch: Partial<ImportChoices["filter"]>) =>
    setChoices((c) => ({ ...c, filter: { ...c.filter, ...patch } }));
  const setPlacement = (patch: Partial<ImportChoices["placement"]>) =>
    setChoices((c) => ({ ...c, placement: { ...c.placement, ...patch } }));
  const setInfo = (patch: Partial<ImportChoices["info"]>) =>
    setChoices((c) => ({ ...c, info: { ...c.info, ...patch } }));
  const setPlate = (patch: Partial<ImportChoices["plate"]>) =>
    setChoices((c) => ({ ...c, plate: { ...(c.plate ?? defaultImportChoices().plate), ...patch } }));
  const setSelectedSheets = (names: string[]) =>
    setChoices((c) => ({ ...c, xlsx: { selectedSheets: names } }));
  const plateMapInputRef = React.useRef<HTMLInputElement>(null);
  const attachPlateMap = (file: File) => {
    const reader = new FileReader();
    reader.onload = () =>
      setPlate({ mapText: String(reader.result ?? ""), mapName: file.name });
    reader.onerror = () => void alert("Couldn't Read Plate Map", `“${file.name}” couldn't be read.`, "error");
    reader.readAsText(file);
  };
  const setFlowJo = (patch: Partial<ImportChoices["flowJo"]>) =>
    setChoices((c) => ({
      ...c,
      flowJo: { ...(c.flowJo ?? defaultImportChoices().flowJo), ...patch },
    }));

  const confirm = () => {
    if (parseError || platePreview.error) return;
    if (saveAsDefault) saveImportChoices(choices);
    const p = choices.placement;
    // No table is active (a graph, analysis, or the Gallery is showing):
    // the Placement tab shows "Create a new table" checked, so confirm
    // must create one — passing the default "insert" target with a
    // made-up { r: 0, c: 1 } would overwrite the parent table instead.
    if (p.target === "new" || insertionPoint === null)
      return onConfirm({ ...choices, placement: { ...p, target: "new" } }, null);
    if (p.useLiveInsertionPoint && insertionPoint) return onConfirm(choices, insertionPoint);
    return onConfirm(choices, { r: Math.max(1, p.insertRow) - 1, c: Math.max(1, p.insertCol) });
  };

  /** The Source tab's "Open File to Edit Data" and the View tab's
   *  "Open File": the file being imported, in its default app. A file
   *  that moved since it was picked says so and leaves the dialog open. */
  const openSourceFile = async () => {
    if (!offer.path) return;
    try {
      await openFileInDefaultApp(offer.path);
    } catch (err) {
      // Tauri 2 rejects `invoke` with a plain string (BUG-REPORT #109), so
      // the specific Rust message ("…couldn't be found…") would otherwise
      // be discarded for the generic fallback.
      await alert("Couldn't Open File", invokeErrorMessage(err, "The file couldn't be opened."), "error");
    }
  };
  // The keydown listener is registered once (deps [] below), so it must
  // reach the latest confirm/onCancel through refs: calling the closures
  // directly would capture the initial choices and discard every edit
  // the moment the user presses Enter.
  const confirmRef = React.useRef(confirm);
  const onCancelRef = React.useRef(onCancel);
  confirmRef.current = confirm;
  onCancelRef.current = onCancel;

  // Focus the panel on open; return focus to the invoker on close
  // (the dialog unmounts on close, so the restore rides the cleanup).
  React.useEffect(() => {
    const previous = returnFocusTarget() ?? document.activeElement;
    panelRef.current?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, []);
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // A native modal dialog opened over this sheet owns the keyboard:
      // its keystrokes must never reach this listener (the guarded
      // sibling sheets' contract) — Escape/Return there must not also
      // cancel/confirm the import behind it.
      if (document.querySelector("dialog[open]")) return;
      const target = e.target;
      const action = importSheetKeyAction({
        key: e.key,
        isComposing: e.isComposing,
        defaultPrevented: e.defaultPrevented,
        targetIsButton:
          target instanceof HTMLButtonElement ||
          (target instanceof Element &&
            target.closest('a[href], summary, [role="button"], [role="link"], [contenteditable]:not([contenteditable="false"])') !== null),
        targetIsField:
          target instanceof HTMLInputElement ||
          target instanceof HTMLSelectElement ||
          target instanceof HTMLTextAreaElement,
      });
      if (action === "cancel") {
        e.preventDefault();
        onCancelRef.current();
        return;
      }
      if (action === "confirm") {
        e.preventDefault();
        confirmRef.current();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusable = Array.from(
        panelRef.current.querySelectorAll("button, input, select, textarea, [tabindex]:not([tabindex='-1'])"),
      ).filter(
        (el) => !(el as HTMLButtonElement | HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement).disabled,
      ) as HTMLElement[];
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!focusable.includes(document.activeElement as HTMLElement) && document.activeElement !== panelRef.current) {
        // Focus escaped the sheet (programmatic focus, a removed control):
        // pull it back in instead of letting Tab walk the page behind.
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
    // The listener is registered once (the dialog unmounts on close), and
    // reaches the latest confirm/onCancel through confirmRef/onCancelRef
    // above — never the closures captured on mount.
  }, []);

  const liveLabel =
    insertionPoint === null
      ? "No table is active."
      : `Row ${insertionPoint.r + 1}, Column ${insertionPoint.c <= 0 ? "A" : dataColumnLetter(insertionPoint.c - 1)}`;

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="import-choices-title"
        className="flex max-h-[85vh] w-[640px] max-w-[calc(100vw_-_2rem)] flex-col rounded-xl bg-surface p-5 text-primary shadow-2xl ring-1 ring-separator outline-none"
      >
        <div className="flex flex-col gap-1">
          <h2 id="import-choices-title" className="text-large-strong">
            Import and Paste Special Choices
          </h2>
          <p className="text-regular text-secondary">File: {fileLabel}</p>
          {parseError && <p className="text-regular text-support-red">Couldn't import this file: {parseError}</p>}
        </div>

        <div className="mt-4 flex gap-1 border-b border-separator" role="tablist">
          {TABS.map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={
                tab === t
                  ? "border-b-2 border-accent px-3 py-1 text-regular font-medium"
                  : "px-3 py-1 text-regular text-secondary"
              }
            >
              {t}
            </button>
          ))}
        </div>

        <div className="mt-4 min-h-0 flex-1 overflow-auto">
          {tab === "Source" && (
            <div className="flex flex-col gap-4">
              <Section title="Linking and embedding">
                <Radio name="import-link" checked={!choices.source.link} onChange={() => setSource({ link: false })}>
                  Insert data only.
                </Radio>
                <Radio name="import-link" checked={choices.source.link} onChange={() => setSource({ link: true })}>
                  Insert and maintain link.
                </Radio>
                <Check
                  checked={choices.source.autoUpdate}
                  disabled={!choices.source.link}
                  onChange={(autoUpdate) => setSource({ autoUpdate })}
                >
                  Automatically update Prism when the data file is changed.
                </Check>
              </Section>
              <Section title="Commas">
                <Radio
                  name="import-commas"
                  checked={choices.source.comma === "separate"}
                  disabled={isXlsx}
                  onChange={() => setSource({ comma: "separate" })}
                >
                  To separate adjacent columns ("100,000" mean one hundred in one column, zero in the next).
                </Radio>
                <Radio
                  name="import-commas"
                  checked={choices.source.comma === "thousands"}
                  disabled={isXlsx}
                  onChange={() => setSource({ comma: "thousands" })}
                >
                  To delineate thousands ("100,000" means one hundred thousand).
                </Radio>
                <Radio
                  name="import-commas"
                  checked={choices.source.comma === "decimal"}
                  disabled={isXlsx}
                  onChange={() => setSource({ comma: "decimal" })}
                >
                  As decimal place ("100,000" means one hundred point zero, zero, zero).
                </Radio>
                {isXlsx && <p className="text-small text-secondary">Excel cells are already separated — commas don't apply.</p>}
              </Section>
              <Section title="Spaces">
                <Radio
                  name="import-spaces"
                  checked={choices.source.spaces === "headings"}
                  disabled={isXlsx}
                  onChange={() => setSource({ spaces: "headings" })}
                >
                  Only separate words within column heading and X labels.
                </Radio>
                <Radio
                  name="import-spaces"
                  checked={choices.source.spaces === "separate"}
                  disabled={isXlsx}
                  onChange={() => setSource({ spaces: "separate" })}
                >
                  Separate adjacent columns.
                </Radio>
              </Section>
              <p className="text-regular text-secondary">
                Description: {isXlsx ? "Excel" : "Text"}
              </p>
              <p className="text-regular text-secondary">
                The other tabs in this dialog are optional. They let you filter and rearrange the data. To import the
                entire file, click Import button now.
              </p>
              <div className="flex gap-2">
                <Button onClick={onChooseFile}>Choose...</Button>
                <Button onClick={() => void openSourceFile()} disabled={offer.path === null}>
                  Open File to Edit Data
                </Button>
              </div>
            </div>
          )}

          {tab === "View" && (
            <div className="flex flex-col gap-3">
              {flowJoDetection?.isFlowJo && (
                <Section title="FlowJo stats table">
                  <Check
                    checked={choices.flowJo?.enabled ?? false}
                    onChange={(enabled) => {
                      const columns = choices.flowJo?.columns ?? [];
                      const fits = columns.length === flowJoDetection.headerCells.length;
                      setFlowJo({
                        enabled,
                        ...(enabled && !fits
                          ? { layout: flowJoDetection.layout, columns: flowJoDetection.mapping.columns }
                          : {}),
                      });
                    }}
                  >
                    Import as a FlowJo stats table (sample names, gates, frequencies/MFIs).
                  </Check>
                  {choices.flowJo?.enabled && (
                    <>
                      <div className="flex flex-wrap items-center gap-1 text-regular">
                        <span>Layout:</span>
                        <Radio
                          name="flowjo-layout"
                          checked={choices.flowJo.layout === "wide"}
                          onChange={() =>
                            setFlowJo({
                              layout: "wide",
                              columns: autoDetectFlowJoMapping(
                                flowJoDetection.headerCells,
                                "wide",
                                rawRows.slice(flowJoDetection.headerRow + 1),
                              ).columns,
                            })
                          }
                        >
                          Wide — one row per sample
                        </Radio>
                        <Radio
                          name="flowjo-layout"
                          checked={choices.flowJo.layout === "long"}
                          onChange={() =>
                            setFlowJo({
                              layout: "long",
                              columns: autoDetectFlowJoMapping(flowJoDetection.headerCells, "long").columns,
                            })
                          }
                        >
                          Long — one row per sample, gate and statistic
                        </Radio>
                      </div>
                      {flowJoDetection.headerCells.map((name, i) => (
                        <div key={i} className="flex flex-wrap items-center gap-1 text-regular">
                          <label htmlFor={`flowjo-col-${i}`}>
                            Column {i + 1} ({name === "" ? "blank" : name}):
                          </label>
                          <select
                            id={`flowjo-col-${i}`}
                            aria-label={`Column ${i + 1} role`}
                            value={choices.flowJo?.columns[i] ?? "ignore"}
                            onChange={(e) => {
                              const columns = [...(choices.flowJo?.columns ?? flowJoDetection.mapping.columns)];
                              columns[i] = e.target.value as FlowJoColumnRole;
                              setFlowJo({ columns });
                            }}
                            className="h-6 rounded-md bg-control px-1 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            {(choices.flowJo?.layout === "long" ? FLOWJO_ROLES_LONG : FLOWJO_ROLES_WIDE).map(
                              (r) => (
                                <option key={r.value} value={r.value}>
                                  {r.label}
                                </option>
                              ),
                            )}
                          </select>
                        </div>
                      ))}
                      {flowJoDetection.metadata.length > 0 && (
                        <p className="text-regular text-secondary">
                          Experiment info from the file header goes to a new info sheet linked to the table:{" "}
                          {flowJoDetection.metadata.map((m) => `${m.name} ${m.value}`).join("; ")}.
                        </p>
                      )}
                    </>
                  )}
                </Section>
              )}
              {isXlsx && sheetNames.length > 1 && (
                <Section title="Excel sheets">
                  <p className="text-regular text-secondary">
                    Pick the sheets to import — each selected sheet becomes its own table.
                  </p>
                  {sheetNames.map((name) => (
                    <Check
                      key={name}
                      checked={selectedSheets.includes(name)}
                      onChange={(on) => {
                        const next = on
                          ? sheetNames.filter((n) => n === name || selectedSheets.includes(n))
                          : selectedSheets.filter((n) => n !== name);
                        if (next.length > 0) setSelectedSheets(next);
                      }}
                    >
                      {name}
                    </Check>
                  ))}
                </Section>
              )}
              {plateGrids.length > 0 && !choices.flowJo?.enabled && (
                <Section title="Microplate">
                  <p className="text-regular text-secondary">
                    {plateGrids.length === 1
                      ? `Microplate grid detected (${plateGrids[0]!.rowLetters.length}×${plateGrids[0]!.columns.length}): the import places one row per well, with the well id as the row title.`
                      : `${plateGrids.length} microplate grids detected (${plateGrids.map((g) => g.label).join(", ")}).`}
                    {plateDetection?.metadata.length
                      ? ` Plate info from the file header goes to a new info sheet linked to the table: ${plateDetection.metadata.map((m) => `${m.name} ${m.value}`).join("; ")}.`
                      : ""}
                  </p>
                  {plateGrids.length > 1 && (
                    <>
                      <Check
                        checked={choices.plate?.multiGrid ?? true}
                        onChange={(multiGrid) => setPlate({ multiGrid })}
                      >
                        Import every read (one column per grid, one row per well)
                      </Check>
                      <div className="flex flex-wrap items-center gap-1 text-regular">
                        <label htmlFor="plate-reference-grid">Reference read to subtract:</label>
                        <select
                          id="plate-reference-grid"
                          aria-label="Reference read to subtract"
                          value={choices.plate?.subtractGridIndex ?? ""}
                          onChange={(e) =>
                            setPlate({ subtractGridIndex: e.target.value === "" ? null : Number(e.target.value) })
                          }
                          className="h-6 rounded-md bg-control px-1 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <option value="">None</option>
                          {plateGrids.map((g) => (
                            <option key={g.index} value={g.index}>
                              {g.label}
                            </option>
                          ))}
                        </select>
                      </div>
                    </>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <Button onClick={() => plateMapInputRef.current?.click()}>
                      {choices.plate?.mapName ? `Plate map: ${choices.plate.mapName}` : "Attach plate map…"}
                    </Button>
                    {choices.plate?.mapText && (
                      <Button onClick={() => setPlate({ mapText: null, mapName: null })}>Remove plate map</Button>
                    )}
                    <input
                      ref={plateMapInputRef}
                      type="file"
                      accept=".csv,.tsv,.txt"
                      aria-label="Plate map file"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) attachPlateMap(file);
                        e.target.value = "";
                      }}
                    />
                  </div>
                  {choices.plate?.mapText && (
                    <>
                      <p className="text-regular text-secondary">
                        The plate map pivots the wells into a new table (the Filter and Placement tabs don't apply).
                      </p>
                      <div className="flex flex-wrap items-center gap-1 text-regular">
                        <label htmlFor="plate-output-type">Plate map output:</label>
                        <select
                          id="plate-output-type"
                          aria-label="Plate map output"
                          value={choices.plate.outputType}
                          onChange={(e) =>
                            setPlate({ outputType: e.target.value as ImportChoices["plate"]["outputType"] })
                          }
                          className="h-6 rounded-md bg-control px-1 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent"
                        >
                          <option value="auto">Automatic (XY with concentrations, else Grouped)</option>
                          <option value="xy">XY (dose–response)</option>
                          <option value="grouped">Grouped</option>
                        </select>
                      </div>
                      {plateGrids.length > 1 && (
                        <div className="flex flex-wrap items-center gap-1 text-regular">
                          <label htmlFor="plate-map-grid">Read the map against:</label>
                          <select
                            id="plate-map-grid"
                            aria-label="Read the map against"
                            value={choices.plate.gridIndex}
                            onChange={(e) => setPlate({ gridIndex: Number(e.target.value) })}
                            className="h-6 rounded-md bg-control px-1 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent"
                          >
                            {plateGrids.map((g) => (
                              <option key={g.index} value={g.index}>
                                {g.label}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      <Check
                        checked={choices.plate.subtractBlanks}
                        onChange={(subtractBlanks) => setPlate({ subtractBlanks })}
                      >
                        Subtract the mean Blank well
                      </Check>
                    </>
                  )}
                  {platePreview.error && (
                    <p className="text-regular text-support-red">Couldn't merge the plate map: {platePreview.error}</p>
                  )}
                </Section>
              )}
              {previewRows.length === 0 ? (
                <p className="text-regular text-secondary">Nothing to preview — the file has no data rows.</p>
              ) : (
                <div className="overflow-auto rounded-md ring-1 ring-separator">
                  <table className="border-collapse text-regular">
                    <thead>
                      <tr>
                        <th className="border-b border-separator bg-control px-2 py-1 text-left font-medium" />
                        {Array.from({ length: Math.min(previewCols, 8) }, (_, c) => (
                          <th key={c} className="border-b border-separator bg-control px-2 py-1 text-left font-medium">
                            Col. {c + 1}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {previewRows.map((row, r) => (
                        <tr key={r}>
                          <td className="border-b border-separator bg-control px-2 py-1 font-medium">Row {r + 1}</td>
                          {Array.from({ length: Math.min(previewCols, 8) }, (_, c) => (
                            <td key={c} className="border-b border-separator px-2 py-1">
                              {row[c] ?? ""}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {(preview.length > 10 || previewCols > 8) && (
                <p className="text-small text-secondary">
                  Showing the first {Math.min(preview.length, 10)} of {preview.length} rows
                  {previewCols > 8 ? ` and the first 8 of ${previewCols} columns` : ""}.
                </p>
              )}
              <p className="text-regular text-secondary">{fileLabel}</p>
              <div>
                <Button onClick={() => void openSourceFile()} disabled={offer.path === null}>
                  Open File
                </Button>
              </div>
            </div>
          )}

          {tab === "Filter" && (
            <div className="flex flex-col gap-4">
              <Section title="Unknown and excluded values">
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Check
                    checked={choices.filter.missingMarker !== ""}
                    onChange={(on) => setFilter({ missingMarker: on ? "99" : "" })}
                  >
                    Missing values are denoted by
                  </Check>
                  <input
                    type="text"
                    aria-label="Missing-value marker"
                    value={choices.filter.missingMarker}
                    disabled={choices.filter.missingMarker === ""}
                    onChange={(e) => setFilter({ missingMarker: e.target.value })}
                    className="h-6 w-20 rounded-md bg-control px-2 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                  />
                  <span className="text-secondary">(i.e. "99" or "na").</span>
                </div>
                <Check
                  checked={choices.filter.excludeAsterisks}
                  onChange={(excludeAsterisks) => setFilter({ excludeAsterisks })}
                >
                  Exclude values preceded or followed by asterisks (i.e. "45.6*" or "*45.6").
                </Check>
              </Section>
              <Section title="Rows">
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <span>Start at Row</span>
                  <NumInput
                    value={choices.filter.startRow}
                    label="First row to import"
                    onChange={(startRow) => setFilter({ startRow })}
                  />
                  <span>End at:</span>
                  <Radio
                    name="import-end-row"
                    checked={choices.filter.endRow === "last"}
                    onChange={() => setFilter({ endRow: "last" })}
                  >
                    Last Row
                  </Radio>
                  <Radio
                    name="import-end-row"
                    checked={choices.filter.endRow !== "last"}
                    onChange={() => setFilter({ endRow: choices.filter.startRow })}
                  >
                    Row #
                  </Radio>
                  <NumInput
                    value={choices.filter.endRow === "last" ? choices.filter.startRow : choices.filter.endRow}
                    label="Last row to import"
                    disabled={choices.filter.endRow === "last"}
                    onChange={(endRow) => setFilter({ endRow })}
                  />
                </div>
                <SkipRow
                  label="Skip all rows until column #"
                  cond={choices.filter.skipUntil}
                  onChange={(skipUntil) => setFilter({ skipUntil })}
                />
                <SkipRow
                  label="Skip all rows after column #"
                  cond={choices.filter.skipAfter}
                  onChange={(skipAfter) => setFilter({ skipAfter })}
                />
                <SkipRow
                  label="Skip all rows where column #"
                  cond={choices.filter.skipWhere}
                  onChange={(skipWhere) => setFilter({ skipWhere })}
                />
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Check
                    checked={choices.filter.decimate > 0}
                    onChange={(on) => setFilter({ decimate: on ? 1 : 0 })}
                  >
                    Decimate: Import a row, skip
                  </Check>
                  <NumInput
                    value={Math.max(1, choices.filter.decimate)}
                    label="Rows to skip between imported rows"
                    disabled={choices.filter.decimate === 0}
                    onChange={(decimate) => setFilter({ decimate })}
                  />
                  <span>rows, import another row and repeat.</span>
                </div>
              </Section>
              <Section title="Columns">
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <span>Start at Column</span>
                  <NumInput
                    value={choices.filter.startCol}
                    label="First column to import"
                    onChange={(startCol) => setFilter({ startCol })}
                  />
                  <span>End at:</span>
                  <Radio
                    name="import-end-col"
                    checked={choices.filter.endCol === "last"}
                    onChange={() => setFilter({ endCol: "last" })}
                  >
                    Last Column
                  </Radio>
                  <Radio
                    name="import-end-col"
                    checked={choices.filter.endCol !== "last"}
                    onChange={() => setFilter({ endCol: choices.filter.startCol })}
                  >
                    Column #
                  </Radio>
                  <NumInput
                    value={choices.filter.endCol === "last" ? choices.filter.startCol : choices.filter.endCol}
                    label="Last column to import"
                    disabled={choices.filter.endCol === "last"}
                    onChange={(endCol) => setFilter({ endCol })}
                  />
                </div>
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Check
                    checked={choices.filter.unstack !== null}
                    onChange={(on) => setFilter({ unstack: on ? { dataCol: 2, groupCol: 1 } : null })}
                  >
                    Unstack. Column #
                  </Check>
                  <NumInput
                    value={choices.filter.unstack?.dataCol ?? 2}
                    label="Column holding the values"
                    disabled={choices.filter.unstack === null}
                    onChange={(dataCol) =>
                      choices.filter.unstack && setFilter({ unstack: { ...choices.filter.unstack, dataCol } })
                    }
                  />
                  <span>contains data. Column #</span>
                  <NumInput
                    value={choices.filter.unstack?.groupCol ?? 1}
                    label="Column holding the group number"
                    disabled={choices.filter.unstack === null}
                    onChange={(groupCol) =>
                      choices.filter.unstack && setFilter({ unstack: { ...choices.filter.unstack, groupCol } })
                    }
                  />
                  <span>contains group number.</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Check
                    checked={choices.filter.skipColumns > 0}
                    onChange={(on) => setFilter({ skipColumns: on ? 1 : 0 })}
                  >
                    Skip columns. Import a column, skip
                  </Check>
                  <NumInput
                    value={Math.max(1, choices.filter.skipColumns)}
                    label="Columns to skip between imported columns"
                    disabled={choices.filter.skipColumns === 0}
                    onChange={(skipColumns) => setFilter({ skipColumns })}
                  />
                  <span>column(s), import another column, and repeat.</span>
                </div>
              </Section>
            </div>
          )}

          {tab === "Placement" && (
            <div className="flex flex-col gap-4">
              <Section title="Where to put it">
                <Radio
                  name="import-target"
                  checked={choices.placement.target === "insert"}
                  disabled={insertionPoint === null}
                  onChange={() => setPlacement({ target: "insert" })}
                >
                  Insert into the active table
                </Radio>
                <Radio
                  name="import-target"
                  checked={choices.placement.target === "new" || insertionPoint === null}
                  onChange={() => setPlacement({ target: "new" })}
                >
                  Create a new table
                </Radio>
                {insertionPoint === null && (
                  <p className="text-small text-secondary">No table is active — the import creates a new table.</p>
                )}
              </Section>
              <Section title="Names">
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Check checked={choices.placement.rename} onChange={(rename) => setPlacement({ rename })}>
                    Rename data table, using
                  </Check>
                </div>
                <Radio
                  name="import-rename"
                  checked={choices.placement.renameFrom === "file"}
                  disabled={!choices.placement.rename}
                  onChange={() => setPlacement({ renameFrom: "file" })}
                >
                  Imported file name
                </Radio>
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Radio
                    name="import-rename"
                    checked={choices.placement.renameFrom === "row"}
                    disabled={!choices.placement.rename}
                    onChange={() => setPlacement({ renameFrom: "row" })}
                  >
                    Text in row
                  </Radio>
                  <NumInput
                    value={choices.placement.renameRow}
                    label="Row whose text names the table"
                    disabled={!choices.placement.rename || choices.placement.renameFrom !== "row"}
                    onChange={(renameRow) => setPlacement({ renameRow })}
                  />
                </div>
              </Section>
              <Section title="Top-left position of inserted data within Prism">
                <Radio
                  name="import-insert"
                  checked={choices.placement.useLiveInsertionPoint}
                  disabled={insertionPoint === null || choices.placement.target !== "insert"}
                  onChange={() => setPlacement({ useLiveInsertionPoint: true })}
                >
                  The current position of the insertion point ({liveLabel})
                </Radio>
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Radio
                    name="import-insert"
                    checked={!choices.placement.useLiveInsertionPoint}
                    disabled={insertionPoint === null || choices.placement.target !== "insert"}
                    onChange={() => setPlacement({ useLiveInsertionPoint: false })}
                  >
                    Row
                  </Radio>
                  <NumInput
                    value={choices.placement.insertRow}
                    label="Insertion row"
                    disabled={choices.placement.useLiveInsertionPoint || choices.placement.target !== "insert"}
                    onChange={(insertRow) => setPlacement({ insertRow })}
                  />
                  <span>Column</span>
                  <select
                    aria-label="Insertion column"
                    value={dataColumnLetter(Math.max(1, choices.placement.insertCol) - 1)}
                    disabled={choices.placement.useLiveInsertionPoint || choices.placement.target !== "insert"}
                    onChange={(e) =>
                      setPlacement({ insertCol: Math.max(1, "ABCDEFGHIJKLMNOPQRSTUVWXYZ".indexOf(e.target.value) + 1) })
                    }
                    className="h-6 rounded-md bg-control px-1 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50"
                  >
                    {Array.from({ length: 26 }, (_, i) => (
                      <option key={i} value={dataColumnLetter(i)}>
                        {dataColumnLetter(i)}
                      </option>
                    ))}
                  </select>
                </div>
              </Section>
              <Section title="Row and Column Arrangement">
                <Radio
                  name="import-arrangement"
                  checked={choices.placement.arrangement === "maintain"}
                  onChange={() => setPlacement({ arrangement: "maintain" })}
                >
                  Maintain row and column arrangement of the data source.
                </Radio>
                <Radio
                  name="import-arrangement"
                  checked={choices.placement.arrangement === "transpose"}
                  onChange={() => setPlacement({ arrangement: "transpose" })}
                >
                  Transpose. Each row becomes a column.
                </Radio>
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Radio
                    name="import-arrangement"
                    checked={choices.placement.arrangement === "byRows"}
                    onChange={() => setPlacement({ arrangement: "byRows" })}
                  >
                    By rows. Place
                  </Radio>
                  <NumInput
                    value={choices.placement.byRowsRows}
                    label="Rows before starting a new column"
                    disabled={choices.placement.arrangement !== "byRows"}
                    onChange={(byRowsRows) => setPlacement({ byRowsRows })}
                  />
                  <span>rows, start a new column.</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Radio
                    name="import-arrangement"
                    checked={choices.placement.arrangement === "byColumns"}
                    onChange={() => setPlacement({ arrangement: "byColumns" })}
                  >
                    By columns. Stack
                  </Radio>
                  <NumInput
                    value={choices.placement.byColumnsValues}
                    label="Values per column"
                    disabled={choices.placement.arrangement !== "byColumns"}
                    onChange={(byColumnsValues) => setPlacement({ byColumnsValues })}
                  />
                  <span>values in each column.</span>
                </div>
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Check
                    checked={(choices.placement.afterValues ?? null) !== null}
                    disabled={
                      choices.placement.arrangement !== "byRows" && choices.placement.arrangement !== "byColumns"
                    }
                    onChange={(on) => setPlacement({ afterValues: on ? 1 : null })}
                  >
                    After
                  </Check>
                  <NumInput
                    value={choices.placement.afterValues ?? 1}
                    label="Values on each row before starting a new column"
                    disabled={
                      (choices.placement.afterValues ?? null) === null ||
                      (choices.placement.arrangement !== "byRows" && choices.placement.arrangement !== "byColumns")
                    }
                    onChange={(afterValues) => setPlacement({ afterValues })}
                  />
                  <span>values on each row.</span>
                </div>
              </Section>
              <Section title="Empty rows">
                <p className="text-regular text-secondary">If all values in a row are blank:</p>
                <Radio
                  name="import-blank"
                  checked={choices.placement.blankRows === "leave"}
                  onChange={() => setPlacement({ blankRows: "leave" })}
                >
                  Leave a blank row in Prism
                </Radio>
                <Radio
                  name="import-blank"
                  checked={choices.placement.blankRows === "skip"}
                  onChange={() => setPlacement({ blankRows: "skip" })}
                >
                  Skip over that row
                </Radio>
              </Section>
              <Section title="Column titles:">
                <select
                  aria-label="Column titles"
                  value={choices.placement.columnTitles}
                  onChange={(e) =>
                    setPlacement({ columnTitles: e.target.value as ImportChoices["placement"]["columnTitles"] })
                  }
                  className="h-6 rounded-md bg-control px-1 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent"
                >
                  <option value="auto">Choose automatically</option>
                  <option value="firstRow">First row is column titles</option>
                  <option value="none">No column titles</option>
                </select>
              </Section>
            </div>
          )}

          {tab === "Info & Notes" && (
            <div className="flex flex-col gap-4">
              <Section title="Info Constants">
                <Radio
                  name="import-info"
                  checked={choices.info.infoMode === "none"}
                  onChange={() => setInfo({ infoMode: "none" })}
                >
                  Don't import info constants.
                </Radio>
                <Radio
                  name="import-info"
                  checked={choices.info.infoMode === "section"}
                  onChange={() => setInfo({ infoMode: "section" })}
                >
                  {"Import from portion of file between <Info> and </Info>."}
                </Radio>
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Radio
                    name="import-info"
                    checked={choices.info.infoMode === "fromRow"}
                    onChange={() => setInfo({ infoMode: "fromRow", infoEndRow: choices.info.infoFromRow })}
                  >
                    Import starting at row
                  </Radio>
                  <NumInput
                    value={choices.info.infoFromRow}
                    label="First info row"
                    disabled={choices.info.infoMode !== "fromRow"}
                    onChange={(infoFromRow) => setInfo({ infoFromRow })}
                  />
                  <span>and ending at row</span>
                  <NumInput
                    value={choices.info.infoEndRow === "last" ? choices.info.infoFromRow : choices.info.infoEndRow}
                    label="Last info row"
                    disabled={choices.info.infoMode !== "fromRow"}
                    onChange={(infoEndRow) => setInfo({ infoEndRow })}
                  />
                </div>
              </Section>
              <Section title="Notes">
                <Radio
                  name="import-notes"
                  checked={choices.info.notesMode === "none"}
                  onChange={() => setInfo({ notesMode: "none" })}
                >
                  Don't import notes.
                </Radio>
                <Radio
                  name="import-notes"
                  checked={choices.info.notesMode === "section"}
                  onChange={() => setInfo({ notesMode: "section" })}
                >
                  {"Import from portion of file between <Notes> and </Notes>."}
                </Radio>
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <Radio
                    name="import-notes"
                    checked={choices.info.notesMode === "fromRow"}
                    onChange={() => setInfo({ notesMode: "fromRow", notesEndRow: choices.info.notesFromRow })}
                  >
                    Import starting at row
                  </Radio>
                  <NumInput
                    value={choices.info.notesFromRow}
                    label="First notes row"
                    disabled={choices.info.notesMode !== "fromRow"}
                    onChange={(notesFromRow) => setInfo({ notesFromRow })}
                  />
                  <span>and ending at row</span>
                  <NumInput
                    value={choices.info.notesEndRow === "last" ? choices.info.notesFromRow : choices.info.notesEndRow}
                    label="Last notes row"
                    disabled={choices.info.notesMode !== "fromRow"}
                    onChange={(notesEndRow) => setInfo({ notesEndRow })}
                  />
                </div>
              </Section>
              <Section title="Info Sheet">
                <div className="flex flex-wrap items-center gap-1 text-regular">
                  <label htmlFor="import-into">Import into:</label>
                  <select
                    id="import-into"
                    aria-label="Import into"
                    value={importInto}
                    onChange={(e) => setInfo({ importInto: e.target.value })}
                    className="h-6 rounded-md bg-control px-1 text-regular outline-none focus-visible:ring-2 focus-visible:ring-accent"
                  >
                    <option value="new">New info sheet</option>
                    {infoSheets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                </div>
                <p className="text-regular text-secondary">
                  {importInto === "new"
                    ? "Imported info and notes go to a new info sheet linked to the table."
                    : "Imported info and notes go to the chosen info sheet."}
                </p>
              </Section>
              <p className="text-regular text-secondary">
                Note that {"<Info>"} and {"<Notes>"} section must come before any data.
              </p>
            </div>
          )}
        </div>

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-separator pt-4">
          <div className="flex items-center gap-3">
            <Check checked={saveAsDefault} onChange={setSaveAsDefault}>
              Use these settings as the default for Import and Paste Special.
            </Check>
            <Button
              size="small"
              onClick={() => {
                setChoices(defaultImportChoices());
                clearSavedImportChoices();
                setSaveAsDefault(false);
              }}
            >
              Restore original defaults
            </Button>
          </div>
          <div className="flex gap-2">
            <Button onClick={onCancel}>Cancel</Button>
            {/* Sweep 105: with an unparseable file the button used to stay
                enabled and silently do nothing (confirm() returns early
                on parseError) — disable it so the dead click is gone. */}
            <Button variant="accent" onClick={confirm} disabled={!!parseError || !!platePreview.error}>
              Import
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
