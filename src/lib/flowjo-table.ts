// FlowJo stats-table import (TITER-460, Mansi, post-2.0).
//
// Mansi's workflow ends with a FlowJo Table Editor export — one row per
// sample, columns such as `CD4+/Foxp3+ | Freq. of Parent`, `Count` or
// `Median : FITC-A` (wide layout) — and, from other labs, the long form:
// one row per (sample, population, statistic) with Sample / Population /
// Statistic / Value columns. The export layouts vary, so the mapping is
// BOTH: auto-detect with a preview, and manual mapping/editing in the
// Import dialog (the user chooses).
//
// This module is the pure engine — parsed rows in, mapped rows +
// experiment metadata out. It takes rows, never file text, so it stays
// free of the delimiter detection in tabular-import.ts (and free of an
// import cycle with it). The Import dialog (import-dialog.tsx) edits the
// mapping; computeImport (import-choices.ts) and importTabularFile
// (tabular-import.ts) apply it.
//
// What a FlowJo export looks like, as detected here:
//   * An optional metadata header above the table: leading `Key: Value`
//     lines (one per row, `Experiment: CD4 T cell panel`, `Date Run:
//     2026-11-20`, `Operator: Mansi`, `Genotype: WT`, `Sex: Female`,
//     `Animal: Mouse`) — the experiment info the issue asks to preserve
//     as a project/info record. A leading title line without a colon is
//     skipped, not data and not metadata.
//   * A column header row: the first row (within the first 10) whose
//     cells are all text and that carries FlowJo markers — a sample-ish
//     column ("Sample", "Name", "Specimen", "File"…) and/or statistic
//     columns ("Freq. of Parent", "Count", "Median : FITC-A", or
//     `<population> | <statistic>`).
//   * Wide layout: one row per sample; every non-sample column is a
//     statistic for a population. Long layout: Sample / Population /
//     Statistic / Value columns; the mapping pivots it to wide (one row
//     per sample, one column per `Population | Statistic` pair).
//
// The mapping is deliberately forgiving: a file that merely looks like a
// FlowJo table but isn't one still imports with its values intact (the
// wide mapping is the identity over the data columns), and every
// judgement call is reported in `notes`.

export type FlowJoLayout = "wide" | "long";

/** One file column's role in the mapping. Wide uses sample / data /
 *  ignore; long uses sample / population / statistic / value / data /
 *  ignore (a "data" column in a long file is carried per sample, from
 *  the group's first row). */
export type FlowJoColumnRole = "sample" | "population" | "statistic" | "value" | "data" | "ignore";

export interface FlowJoColumnMapping {
  layout: FlowJoLayout;
  /** One role per file column, by index. */
  columns: FlowJoColumnRole[];
}

/** One experiment-metadata constant from the file's header block. */
export interface FlowJoMetadata {
  name: string;
  value: string;
}

export interface FlowJoDetection {
  isFlowJo: boolean;
  layout: FlowJoLayout;
  /** 0-based row index of the column header row, -1 when not FlowJo. */
  headerRow: number;
  /** The header row's cells (for the dialog's mapping editor). */
  headerCells: string[];
  /** The proposed mapping (auto-detect). */
  mapping: FlowJoColumnMapping;
  /** Metadata constants from the leading `Key: Value` rows. */
  metadata: FlowJoMetadata[];
  notes: string[];
}

// ── Recognising a FlowJo table ───────────────────────────────────────────

const SAMPLE_HEADERS = new Set([
  "name",
  "sample",
  "sample name",
  "specimen",
  "specimen name",
  "file",
  "file name",
  "sample id",
  "sampleid",
  "id",
  "tube",
  "well",
]);
const POPULATION_HEADERS = new Set(["population", "gate", "population name", "gate name"]);
const STATISTIC_HEADERS = new Set(["statistic", "stat", "statistic name", "measure"]);
const VALUE_HEADERS = new Set(["value", "result"]);

/** Words a FlowJo statistic column carries: frequencies, counts, MFIs and
 *  the rest of the Table Editor's statistics. */
const STAT_WORDS = [
  /freq/i,
  /frequency/i,
  /%/,
  /count/i,
  /events/i,
  /median/i,
  /mean/i,
  /geo\s*mean/i,
  /\bsd\b/i,
  /\bcv\b/i,
  /rsd/i,
  /rcv/i,
  /\bmin\b/i,
  /\bmax\b/i,
  /percentile/i,
  /%ile/i,
  /\bmode\b/i,
  /robust/i,
];

const NUMERIC_CELL = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const isNumericCell = (c: string): boolean => NUMERIC_CELL.test(c.trim());

const cleanHeader = (c: string): string => c.trim().toLowerCase();
const isSampleHeader = (c: string): boolean => SAMPLE_HEADERS.has(cleanHeader(c));
const isPopulationHeader = (c: string): boolean => POPULATION_HEADERS.has(cleanHeader(c));
const isStatisticHeader = (c: string): boolean => STATISTIC_HEADERS.has(cleanHeader(c));
const isValueHeader = (c: string): boolean => VALUE_HEADERS.has(cleanHeader(c));
/** A statistic column: `<population> | <statistic>`, or a statistic word
 *  ("Freq. of Parent", "Count", "Median : FITC-A"). */
const isStatisticColumn = (c: string): boolean =>
  c.includes("|") || STAT_WORDS.some((re) => re.test(c));

/** Whether the row reads like a column header: at least two non-empty
 *  cells, every one of them text. */
const isHeaderLike = (row: string[]): boolean => {
  const cells = row.filter((c) => c.trim() !== "");
  return cells.length >= 2 && cells.every((c) => !isNumericCell(c));
};

// ── Metadata header ──────────────────────────────────────────────────────

/** The issue's known experiment fields, canonicalised so "Date",
 *  "Run Date" and "Date Run" land as one constant. Anything else is
 *  kept verbatim (cleaned), so no experiment info is ever dropped. */
const METADATA_FIELD_NAMES: Record<string, string> = {
  date: "Date Run",
  "date run": "Date Run",
  "run date": "Date Run",
  "date ran": "Date Run",
  "experiment date": "Date Run",
  "acquisition date": "Date Run",
  operator: "Operator",
  "run by": "Operator",
  "ran by": "Operator",
  "who ran it": "Operator",
  "acquired by": "Operator",
  genotype: "Genotype",
  sex: "Sex",
  animal: "Animal",
  species: "Animal",
  organism: "Animal",
  strain: "Strain",
  experiment: "Experiment",
  "experiment name": "Experiment",
  group: "Group",
  condition: "Condition",
  treatment: "Condition",
};

const cleanMetadataName = (name: string): string =>
  name
    .trim()
    .replace(/:$/, "")
    .replace(/\s+/g, " ")
    .slice(0, 100);

/** The leading `Key: Value` rows above the header row, as info
 *  constants. A row is metadata when it is one cell holding `Key:
 *  Value`, or two cells (key, value). Anything else up there — a
 *  title line, a blank line — is skipped, not data and not metadata.
 *  A repeated name keeps its last value. */
export function extractFlowJoMetadata(rows: string[][], headerRow: number): FlowJoMetadata[] {
  const found: FlowJoMetadata[] = [];
  for (let i = 0; i < headerRow && i < rows.length; i++) {
    const cells = (rows[i] ?? []).filter((c) => c.trim() !== "");
    let name = "";
    let value = "";
    if (cells.length === 1) {
      const m = /^([^:]{1,60}):\s*(.+)$/.exec(cells[0].trim());
      if (!m) continue;
      name = m[1];
      value = m[2];
    } else if (cells.length === 2) {
      if (isNumericCell(cells[0])) continue;
      name = cells[0];
      value = cells[1];
    } else {
      continue;
    }
    name = cleanMetadataName(name);
    value = value.trim().slice(0, 500);
    if (name === "" || value === "") continue;
    const canonical = METADATA_FIELD_NAMES[name.toLowerCase()] ?? name;
    const at = found.findIndex((f) => f.name === canonical);
    if (at === -1) found.push({ name: canonical, value });
    else found[at] = { name: canonical, value };
  }
  return found;
}

// ── Auto-detect ──────────────────────────────────────────────────────────

/** The proposed mapping for a header row under a layout. `dataRows`
 *  (the rows below the header) decide the sample-column fallback in a
 *  wide file with no sample-named column: the first column is the
 *  sample column when its values are all text. */
export function autoDetectFlowJoMapping(
  headerRow: string[],
  layout: FlowJoLayout,
  dataRows: string[][] = [],
): FlowJoColumnMapping {
  if (layout === "long") {
    const columns: FlowJoColumnRole[] = headerRow.map(() => "ignore");
    const take = (pred: (c: string) => boolean, role: FlowJoColumnRole): void => {
      const at = headerRow.findIndex((c, i) => columns[i] === "ignore" && pred(c));
      if (at !== -1) columns[at] = role;
    };
    take(isSampleHeader, "sample");
    take(isPopulationHeader, "population");
    take(isStatisticHeader, "statistic");
    take(isValueHeader, "value");
    return { layout, columns };
  }
  const columns: FlowJoColumnRole[] = headerRow.map(() => "data");
  let sampleAt = headerRow.findIndex((c) => isSampleHeader(c));
  if (sampleAt === -1 && headerRow.length > 0) {
    // No sample-named column: the first column is the sample column
    // when its values read as sample names (all text), not numbers.
    const firstValues = dataRows.map((r) => r[0] ?? "");
    if (
      firstValues.length > 0 &&
      firstValues.every((c) => c.trim() === "" || !isNumericCell(c)) &&
      !isStatisticColumn(headerRow[0])
    ) {
      sampleAt = 0;
    }
  }
  if (sampleAt !== -1) columns[sampleAt] = "sample";
  return { layout, columns };
}

const hasAllLongRoles = (columns: FlowJoColumnRole[]): boolean =>
  (["sample", "population", "statistic", "value"] as const).every((r) => columns.includes(r));

/** Does these parsed rows look like a FlowJo stats table? The header
 *  row is the first header-like row (within the first 10) carrying
 *  FlowJo markers; the layout follows from its columns. */
export function detectFlowJoTable(rows: string[][]): FlowJoDetection {
  const none: FlowJoDetection = {
    isFlowJo: false,
    layout: "wide",
    headerRow: -1,
    headerCells: [],
    mapping: { layout: "wide", columns: [] },
    metadata: [],
    notes: [],
  };
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const row = rows[i] ?? [];
    if (!isHeaderLike(row)) continue;
    const headerCells = row.map((c) => c.trim());
    const longMapping = autoDetectFlowJoMapping(headerCells, "long");
    if (hasAllLongRoles(longMapping.columns)) {
      const metadata = extractFlowJoMetadata(rows, i);
      return {
        isFlowJo: true,
        layout: "long",
        headerRow: i,
        headerCells,
        mapping: longMapping,
        metadata,
        notes: ["Detected a FlowJo stats table (long layout: one row per sample, population and statistic)."],
      };
    }
    const statCount = headerCells.filter((c) => isStatisticColumn(c)).length;
    if (statCount >= 1 && headerCells.filter((c) => c !== "").length >= 2) {
      const dataRows = rows.slice(i + 1);
      const mapping = autoDetectFlowJoMapping(headerCells, "wide", dataRows);
      const metadata = extractFlowJoMetadata(rows, i);
      return {
        isFlowJo: true,
        layout: "wide",
        headerRow: i,
        headerCells,
        mapping,
        metadata,
        notes: ["Detected a FlowJo stats table (wide layout: one row per sample)."],
      };
    }
  }
  return none;
}

// ── Applying a mapping ───────────────────────────────────────────────────

/** The stored mapping, resolved against the detection: the stored
 *  columns are trusted when they fit the header (same length — a source
 *  change that re-parses the file falls back to auto-detect), and a
 *  long mapping must carry all four roles. Anything else falls back to
 *  auto-detect with a note, so a stale or broken mapping never eats
 *  the import. */
export function resolveFlowJoMapping(
  detection: FlowJoDetection,
  choice: { layout: FlowJoLayout; columns: FlowJoColumnRole[] },
): { mapping: FlowJoColumnMapping; note: string | null } {
  const width = detection.headerCells.length;
  if (choice.columns.length === width && width > 0) {
    const mapping: FlowJoColumnMapping = { layout: choice.layout, columns: [...choice.columns] };
    if (mapping.layout === "long" && !hasAllLongRoles(mapping.columns)) {
      return {
        mapping: detection.mapping,
        note: "The FlowJo mapping was missing a Sample, Gate, Statistic or Value column, so auto-detect was used instead.",
      };
    }
    const keepsData =
      mapping.layout === "long" ? mapping.columns.includes("value") : mapping.columns.includes("data");
    if (!keepsData) {
      return {
        mapping: detection.mapping,
        note: "The FlowJo mapping kept no data columns, so auto-detect was used instead.",
      };
    }
    return { mapping, note: null };
  }
  return { mapping: detection.mapping, note: null };
}

/** The mapped rows (header row first, then data rows) for a mapping. */
export function applyFlowJoMapping(
  rows: string[][],
  headerRow: number,
  mapping: FlowJoColumnMapping,
): { rows: string[][]; notes: string[] } {
  const header = rows[headerRow] ?? [];
  const rawBody = rows.slice(headerRow + 1);
  const body = rawBody.filter((r) => r.some((c) => c.trim() !== ""));
  // Low87: the shared filter drops all-blank records before rowsToTable
  // can count them, so the mapping itself reports the drop — the same
  // skipped-row note an ordinary import produces.
  const droppedEmpty = rawBody.length - body.length;
  const emptyNotes =
    droppedEmpty > 0
      ? [`${droppedEmpty} empty row${droppedEmpty === 1 ? "" : "s"} ${droppedEmpty === 1 ? "was" : "were"} skipped.`]
      : [];
  if (mapping.layout === "long") {
    const sampleAt = mapping.columns.indexOf("sample");
    const popAt = mapping.columns.indexOf("population");
    const statAt = mapping.columns.indexOf("statistic");
    const valueAt = mapping.columns.indexOf("value");
    const dataAts = mapping.columns
      .map((role, i) => (role === "data" ? i : -1))
      .filter((i) => i !== -1);
    const pairs: string[] = [];
    const pairAt = new Map<string, number>();
    const samples: string[] = [];
    const bySample = new Map<string, { pairs: Map<string, string>; data: string[] }>();
    for (const r of body) {
      const sample = (r[sampleAt] ?? "").trim();
      if (sample === "") continue;
      const pair = `${(r[popAt] ?? "").trim()} | ${(r[statAt] ?? "").trim()}`;
      if (!pairAt.has(pair)) {
        pairAt.set(pair, pairs.length);
        pairs.push(pair);
      }
      let entry = bySample.get(sample);
      if (!entry) {
        entry = { pairs: new Map(), data: dataAts.map((i) => (r[i] ?? "").trim()) };
        bySample.set(sample, entry);
        samples.push(sample);
      }
      entry.pairs.set(pair, (r[valueAt] ?? "").trim());
    }
    const outHeader = [header[sampleAt] ?? "Sample", ...pairs, ...dataAts.map((i) => header[i] ?? "")];
    const out: string[][] = [outHeader];
    for (const s of samples) {
      const entry = bySample.get(s)!;
      out.push([s, ...pairs.map((p) => entry.pairs.get(p) ?? ""), ...entry.data]);
    }
    return {
      rows: out,
      notes: [
        ...emptyNotes,
        `Pivoted the long FlowJo table: ${samples.length} sample${samples.length === 1 ? "" : "s"} × ${pairs.length} population/statistic column${pairs.length === 1 ? "" : "s"}.`,
      ],
    };
  }
  const sampleAt = mapping.columns.indexOf("sample");
  const keepAts = mapping.columns
    .map((role, i) => (role === "data" || role === "sample" ? i : -1))
    .filter((i) => i !== -1);
  const ordered = sampleAt !== -1 ? [sampleAt, ...keepAts.filter((i) => i !== sampleAt)] : keepAts;
  const ignored = mapping.columns.filter((r) => r === "ignore").length;
  const out: string[][] = [ordered.map((i) => header[i] ?? "")];
  for (const r of body) out.push(ordered.map((i) => r[i] ?? ""));
  return {
    rows: out,
    notes: [
      ...emptyNotes,
      `Mapped the wide FlowJo table: ${body.length} sample row${body.length === 1 ? "" : "s"}, ${ordered.length - (sampleAt !== -1 ? 1 : 0)} statistic column${ordered.length - (sampleAt !== -1 ? 1 : 0) === 1 ? "" : "s"}${ignored > 0 ? `, ${ignored} column${ignored === 1 ? "" : "s"} ignored` : ""}.`,
    ],
  };
}

/** A FlowJo file's rows, mapped under the given choice: the mapped
 *  table rows (header first), the metadata constants from the header
 *  block, and the notes. When the choice is off or the file isn't a
 *  FlowJo table, the rows come back untouched and the metadata is
 *  empty. */
export function applyFlowJoToRows(
  rows: string[][],
  choice: { enabled: boolean; layout: FlowJoLayout; columns: FlowJoColumnRole[] },
): { rows: string[][]; metadata: FlowJoMetadata[]; notes: string[]; detection: FlowJoDetection } {
  const detection = detectFlowJoTable(rows);
  if (!choice.enabled || !detection.isFlowJo) {
    return { rows, metadata: [], notes: [], detection };
  }
  const { mapping, note } = resolveFlowJoMapping(detection, choice);
  const mapped = applyFlowJoMapping(rows, detection.headerRow, mapping);
  const notes = [...detection.notes, ...mapped.notes];
  if (note !== null) notes.push(note);
  if (detection.metadata.length > 0) {
    notes.push(
      `Experiment info from the FlowJo header: ${detection.metadata.map((m) => `${m.name} ${m.value}`).join("; ")}.`,
    );
  }
  return { rows: mapped.rows, metadata: detection.metadata, notes, detection };
}
