// Interactive 96/384-well plate-map importer dialog (Roadmap D4-2b).
//
// Combines multi-grid plate-reader exports (src/lib/plate-reader.ts) with a
// plate-map layout (src/lib/plate-map.ts) for optional dual-wavelength
// subtraction (e.g. OD450 - OD570), Blank subtraction, and XY/Grouped table
// preview before import. Pure preview helper exported for Node unit tests.
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button, Checkbox } from "../ui/controls";
import { detectAllPlateGrids, type PlateGridBlock } from "../lib/plate-reader";
import { detectDelimiter, parseDelimited } from "../lib/tabular-import";
import {
  mergePlateWithMap,
  parsePlateMapGrid,
  type MergePlateResult,
  type PlateMap,
  type WellRole,
} from "../lib/plate-map";

export interface PlateImportPreviewInput {
  readerText: string;
  mapText: string;
  gridIndex?: number;
  referenceGridIndex?: number | null;
  subtractBlanks?: boolean;
  outputType?: "auto" | "xy" | "grouped";
}

export interface PlateImportPreview {
  grids: PlateGridBlock[];
  plateMap: PlateMap | null;
  merged: MergePlateResult | null;
  error: string | null;
}

/** Hostile-input cap for pasted plate text (seq 925 registry). */
export const MAX_PLATE_IMPORT_CHARS = 64 * 1024 * 1024;

/** Parse CSV or TSV text into a 2D array of string cells. Sweep 175
 *  A5: use the importer's delimiter detection + quoted-field parser —
 *  the naive first-line split read a TSV whose title line has no tab
 *  as comma data, and split quoted CSV fields on their inner commas. */
export function parseDelimitedText(text: string): string[][] {
  if (text.length > MAX_PLATE_IMPORT_CHARS) return [];
  if (text.trim().length === 0) return [];
  const rows = parseDelimited(text, detectDelimiter(text), true);
  return rows
    .filter((row) => row.some((cell) => cell.trim().length > 0))
    .map((row) => row.map((cell) => cell.trim()));
}

/** Pure helper computing detected grids, parsed plate map, and pivoted table preview. */
export function computePlateImportPreview(input: PlateImportPreviewInput): PlateImportPreview {
  // Sweep 176 C9: over-cap text is an explicit error, not an empty
  // preview that looks like no data.
  if (input.readerText.length > MAX_PLATE_IMPORT_CHARS || input.mapText.length > MAX_PLATE_IMPORT_CHARS) {
    return {
      grids: [],
      plateMap: null,
      merged: null,
      error: `That paste is larger than the ${Math.round(MAX_PLATE_IMPORT_CHARS / (1024 * 1024))} MB plate-import limit — split the reader export or trim it before importing.`,
    };
  }
  const readerRows = parseDelimitedText(input.readerText);
  if (readerRows.length === 0) {
    return { grids: [], plateMap: null, merged: null, error: null };
  }
  const grids = detectAllPlateGrids(readerRows);
  if (grids.length === 0) {
    return {
      grids: [],
      plateMap: null,
      merged: null,
      error: "No plate-reader grid (consecutive columns 1..N with row letters A..P) was detected.",
    };
  }
  const mapRows = parseDelimitedText(input.mapText);
  if (mapRows.length === 0) {
    return { grids, plateMap: null, merged: null, error: null };
  }
  let plateMap: PlateMap;
  try {
    plateMap = parsePlateMapGrid(mapRows);
  } catch (err) {
    return {
      grids,
      plateMap: null,
      merged: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
  const gridIndex = Math.min(Math.max(0, input.gridIndex ?? 0), grids.length - 1);
  // Sweep 176 C9: the primary grid as its own reference subtracts the
  // read from itself and zeroes every well — refuse it by name.
  if (input.referenceGridIndex != null && input.referenceGridIndex === gridIndex) {
    return {
      grids,
      plateMap,
      merged: null,
      error:
        "The reference wavelength is the same read as the primary — subtracting it from itself would zero every well. Pick a different reference read, or None.",
    };
  }
  const subtractGridIndex =
    input.referenceGridIndex != null && input.referenceGridIndex >= 0 && input.referenceGridIndex < grids.length
      ? input.referenceGridIndex
      : undefined;

  try {
    const merged = mergePlateWithMap(readerRows, plateMap, {
      gridIndex,
      subtractGridIndex,
      subtractBlanks: input.subtractBlanks,
      outputType: input.outputType === "auto" || !input.outputType ? undefined : input.outputType,
    });
    return { grids, plateMap, merged, error: null };
  } catch (err) {
    return {
      grids,
      plateMap,
      merged: null,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

/** Synthetic 96-well dual-wavelength (OD450 + OD570) ELISA example. */
export const EXAMPLE_96_READER = [
  "OD450",
  ",1,2,3,4,5,6,7,8,9,10,11,12",
  "A,0.08,0.09,0.22,0.24,0.45,0.47,0.88,0.92,1.65,1.61,2.42,2.48",
  "B,0.09,0.08,0.21,0.23,0.44,0.46,0.86,0.90,1.60,1.58,2.39,2.44",
  "C,0.18,0.20,0.41,0.43,0.78,0.81,1.35,1.39,2.10,2.05,2.60,2.58",
  "D,0.19,0.21,0.40,0.42,0.76,0.80,1.32,1.37,2.08,2.02,2.55,2.59",
  "OD570",
  ",1,2,3,4,5,6,7,8,9,10,11,12",
  "A,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04",
  "B,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04",
  "C,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04",
  "D,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04,0.04",
].join("\n");

export const EXAMPLE_96_MAP = [
  ",1,2,3,4,5,6,7,8,9,10,11,12",
  "A,Blank,Blank,Std:1,Std:1,Std:5,Std:5,Std:20,Std:20,Std:80,Std:80,Std:320,Std:320",
  "B,Blank,Blank,Std:1,Std:1,Std:5,Std:5,Std:20,Std:20,Std:80,Std:80,Std:320,Std:320",
  "C,DrugA:1,DrugA:1,DrugA:5,DrugA:5,DrugA:20,DrugA:20,DrugA:80,DrugA:80,DrugA:320,DrugA:320,Ctrl:0,Ctrl:0",
  "D,DrugA:1,DrugA:1,DrugA:5,DrugA:5,DrugA:20,DrugA:20,DrugA:80,DrugA:80,DrugA:320,DrugA:320,Ctrl:0,Ctrl:0",
].join("\n");

const ROLE_COLORS: Record<WellRole, string> = {
  blank: "bg-control text-secondary",
  standard: "bg-accent/20 text-primary",
  sample: "bg-support-green/20 text-primary",
  control: "bg-support-blue/20 text-primary",
  empty: "bg-surface text-secondary",
};

export interface PlateImportDialogProps {
  open: boolean;
  onClose: () => void;
  onImport: (result: MergePlateResult) => void;
}

export function PlateImportDialog({ open, onClose, onImport }: PlateImportDialogProps) {
  const [readerText, setReaderText] = useState("");
  const [mapText, setMapText] = useState("");
  const [gridIndex, setGridIndex] = useState(0);
  const [refGridIndex, setRefGridIndex] = useState<string>("none");
  const [subtractBlanks, setSubtractBlanks] = useState(true);
  const [outputType, setOutputType] = useState<"auto" | "xy" | "grouped">("auto");

  const preview = useMemo(
    () =>
      computePlateImportPreview({
        readerText,
        mapText,
        gridIndex,
        referenceGridIndex: refGridIndex === "none" ? null : Number(refGridIndex),
        subtractBlanks,
        outputType,
      }),
    [readerText, mapText, gridIndex, refGridIndex, subtractBlanks, outputType],
  );

  // The select shows the grid the preview actually uses, even after
  // the reader text shrinks to fewer grids (sweep 176 C9).
  const effectiveGridIndex =
    preview.grids.length === 0 ? 0 : Math.min(gridIndex, preview.grids.length - 1);

  const loadExample = () => {
    setReaderText(EXAMPLE_96_READER);
    setMapText(EXAMPLE_96_MAP);
    setGridIndex(0);
    setRefGridIndex("none");
    setSubtractBlanks(true);
    setOutputType("auto");
  };

  const roleCounts = useMemo(() => {
    const counts: Record<WellRole, number> = { blank: 0, standard: 0, sample: 0, control: 0, empty: 0 };
    if (!preview.plateMap) return counts;
    for (const w of Object.values(preview.plateMap.wells)) counts[w.role]++;
    return counts;
  }, [preview.plateMap]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Import Microplate with Plate Map"
      size="wide"
      start={
        <Button size="small" onClick={loadExample}>
          Load 96-well ELISA example
        </Button>
      }
      footer={
        <Button
          variant="accent"
          disabled={!preview.merged}
          onClick={() => preview.merged && onImport(preview.merged)}
        >
          Import Table
        </Button>
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          <div className="flex flex-col gap-1">
            <label htmlFor="plate-reader-input" className="font-medium">
              Plate Reader Data (CSV / TSV)
            </label>
            <textarea
              id="plate-reader-input"
              rows={5}
              value={readerText}
              onChange={(e) => setReaderText(e.target.value)}
              placeholder="Paste 96- or 384-well reader grid(s)…"
              className="rounded-md border border-separator bg-control p-2 font-mono text-small outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="plate-map-input" className="font-medium">
              Plate Map Layout (CSV / TSV)
            </label>
            <textarea
              id="plate-map-input"
              rows={5}
              value={mapText}
              onChange={(e) => setMapText(e.target.value)}
              placeholder="e.g. Blank, Std:10, DrugA:5…"
              className="rounded-md border border-separator bg-control p-2 font-mono text-small outline-none focus:ring-2 focus:ring-accent"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-1.5" htmlFor="plate-primary-grid">
            <span>Primary read:</span>
            <select
              id="plate-primary-grid"
              value={effectiveGridIndex}
              onChange={(e) => setGridIndex(Number(e.target.value))}
              className="rounded border border-separator bg-control px-2 py-1"
            >
              {preview.grids.length === 0 ? (
                <option value={0}>None detected</option>
              ) : (
                preview.grids.map((g, i) => (
                  <option key={`${g.label}-${i}`} value={i}>
                    {g.label || `Read ${i + 1}`}
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="flex items-center gap-1.5" htmlFor="plate-ref-grid">
            <span>Reference wavelength:</span>
            <select
              id="plate-ref-grid"
              value={refGridIndex}
              onChange={(e) => setRefGridIndex(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1"
            >
              <option value="none">None</option>
              {preview.grids.map((g, i) => (
                <option
                  key={`ref-${g.label}-${i}`}
                  value={String(i)}
                  disabled={i === effectiveGridIndex}
                >
                  {g.label || `Read ${i + 1}`}
                  {i === effectiveGridIndex ? " (primary)" : ""}
                </option>
              ))}
            </select>
          </label>

          <label className="flex items-center gap-1.5" htmlFor="plate-output-type">
            <span>Output table:</span>
            <select
              id="plate-output-type"
              value={outputType}
              onChange={(e) => setOutputType(e.target.value as "auto" | "xy" | "grouped")}
              className="rounded border border-separator bg-control px-2 py-1"
            >
              <option value="auto">Auto</option>
              <option value="xy">XY (dose-response)</option>
              <option value="grouped">Grouped</option>
            </select>
          </label>

          <label className="flex items-center gap-1.5" htmlFor="plate-subtract-blanks">
            <Checkbox
              id="plate-subtract-blanks"
              checked={subtractBlanks}
              onChange={setSubtractBlanks}
              aria-label="Subtract Blank wells"
            />
            <span>Subtract Blank wells</span>
          </label>
        </div>

        {preview.error && (
          <p role="alert" className="rounded border border-support-red bg-support-red/10 p-2 text-support-red">
            {preview.error}
          </p>
        )}

        {preview.plateMap && (
          <div className="flex flex-wrap gap-2" aria-label="Well role summary">
            {(["blank", "standard", "sample", "control", "empty"] as WellRole[]).map((role) => (
              <span key={role} className={`rounded px-2 py-0.5 ${ROLE_COLORS[role]}`}>
                {role}: {roleCounts[role]}
              </span>
            ))}
          </div>
        )}

        {preview.merged && (
          <div className="flex flex-col gap-1.5">
            <p className="font-medium">
              Preview ({preview.merged.tableType.toUpperCase()} — {preview.merged.data.rows.length} rows ×{" "}
              {preview.merged.data.columns.length} columns)
            </p>
            <div className="max-h-40 overflow-auto rounded border border-separator">
              <table className="w-full border-collapse text-left font-mono text-small">
                <thead className="bg-control">
                  <tr>
                    {preview.merged.data.columns.map((c) => (
                      <th key={c} className="border-b border-separator px-2 py-1">
                        {c}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {preview.merged.data.rows.slice(0, 8).map((row, ri) => (
                    <tr key={ri}>
                      {row.map((cell, ci) => (
                        <td key={ci} className="border-b border-separator/50 px-2 py-0.5">
                          {cell ?? ""}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.merged.notes.length > 0 && (
              <ul className="list-disc pl-5 text-secondary">
                {preview.merged.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
