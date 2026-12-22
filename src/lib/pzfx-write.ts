// `.hlx` → `.pzfx` writer (in-app).
//
// Builds a GraphPad Prism `.pzfx` file (XML) from a Titer project: data
// tables with their values, and info sheets. Analyses, graphs and layouts
// are NEVER written — a `.pzfx` file never contains analysis results (they
// live in the `<Template>` blob), and Prism recomputes them when it opens
// the file. Titer writes an EMPTY `<Template>` element (no blob): Prism
// 11.2.0 shows its XML-compliance dialog for any file whose
// CreatedByProgram isn't "GraphPad Prism" UNLESS a <Template> element is
// present (BUG-21, real-Prism ablation Nov 17, 2026 — 26 files: the dialog
// fires iff Program != GraphPad Prism AND no Template; a non-empty minimal
// blob is WORSE — an unnamed error dialog and no open at all). The empty
// element is XSD-valid, round-trips identically through Titer's own
// importer, and opens in real Prism 11.2.0 with no dialog, titled with
// the filename. A canned blob from another project is NOT used: the blob
// encodes that project's table titles and printer name.
//
// The spec is the vault note `Research/.pzfx write spec.md` — this file
// implements it. Anything the spec marks unknown is left out, never
// guessed. Clean-room: written from files Prism wrote, never from Prism's
// program. IDs are fresh sequential `Table0…`/`Info0…` per write;
// `CreatedByProgram` is honestly "Titer", never "GraphPad Prism".
//
// Table emission is the reverse of src/lib/pzfx.ts's import mapping:
//   column     → OneWay, one YColumn per dataset (replicates regrouped from
//                 `T_1…T_n` names; summary suffixes → summary YFormats)
//   grouped    → TwoWay, one YColumn per group (replicates; summaries keep
//                 their YFormat and read back as Grouped summary tables —
//                 the importer maps a summary YFormat back to its
//                 summaryFormat, #675)
//   xy         → XY, X + Y datasets (X error as a second X subcolumn,
//                 date X via XAdvancedColumn)
//   survival   → Survival, X = time, one YColumn per group
//   contingency→ Contingency, one YColumn per column
//   nested / multiple → written as a OneWay (Column) table, with a warning
//                 in the transfer report naming the table (seq 163, the
//                 .pzfx mirror of seq 162 for .prism). No values or column
//                 names are dropped; only the table type is lost, and the
//                 report says so. No verified native representation exists
//                 (see src/lib/pzfx.ts: no public .pzfx file or reader
//                 shows a distinct TableType for a nested table), so a
//                 guessed one would risk the file Prism rejects — the same
//                 crash class seq 175 fixed. This mirrors the import
//                 direction, which reads Prism nested tables as Column
//                 with the same warning.
//   A table past 52 subcolumns in a data set (or 104 data sets) writes as
//   <HugeTable>, as Prism writes it — the reader takes either tag.
// A table whose datasets mix formats (one replicates, one SDN) cannot be
// expressed in one table-level YFormat, so it SPLITS into one table per
// format — "Name (SDN)", "Name (replicates)" — with a warning naming the
// table and the split (seq 163). Every value is preserved across the
// pieces; nothing is silently rewritten as something else, and the whole
// write never fails on one mixed table.

import type { ProjectFilePayload } from "./project-file";
import type { PrismWriteReport } from "./prism-write";
import { groupRuns } from "./columns";
import {
  convertXCell,
  earliestDateMs,
  formatPrismDate,
  parseDateCell,
  parseElapsedCell,
  type XConversion,
} from "./date-time";
import { summaryFormatDef, summaryFormatOf, type SummaryFormat } from "./summary-format";
import {
  collectGraphsLayoutsNotWritten,
  graphsLayoutsWarning,
  unwrittenGraphNames,
} from "./prism-write-report";

export interface PzfxWriteResult {
  bytes: Uint8Array;
  report: PrismWriteReport;
}

/** One Titer data column's values, as text, per row. */
interface WriteColumn {
  name: string;
  values: (string | null)[];
}

/** A dataset to emit: its title, its columns' positions, and the YFormat
 *  the importer reads back from it (null = a single, no YFormat implied). */
interface WriteSet {
  title: string;
  /** Indices into the table's Y columns. */
  columns: number[];
  yFormat: string | null;
}

/** Summary subcolumn shapes, by the Titer column-name suffixes the importer
 *  produces for them (src/lib/pzfx.ts SUBCOLUMN_SUFFIXES). `.pzfx`
 *  distinguishes `low-high` from `upper-lower-limits`, where `.prism` does
 *  not — both shapes are here. */
const PZFX_SUMMARY_FORMATS: { suffixes: string[]; yFormat: string }[] = [
  { suffixes: ["_MEAN", "_SD", "_N"], yFormat: "SDN" },
  { suffixes: ["_MEAN", "_SEM", "_N"], yFormat: "SEN" },
  { suffixes: ["_MEAN", "_CV", "_N"], yFormat: "CVN" },
  { suffixes: ["_MEAN", "_SD"], yFormat: "SD" },
  { suffixes: ["_MEAN", "_SE"], yFormat: "SE" },
  { suffixes: ["_MEAN", "_CV"], yFormat: "CV" },
  { suffixes: ["_MEAN", "_PLUSERROR", "_MINUSERROR"], yFormat: "low-high" },
  { suffixes: ["_MEAN", "_UPPERLIMIT", "_LOWERLIMIT"], yFormat: "upper-lower-limits" },
];

/** A grouped table's summary format, by its subcolumn labels
 *  ("Mean"/"SD"/"N" after the "Group:" prefix) — the `.pzfx` YFormat it
 *  writes as. */
const GROUPED_SUMMARY_YFORMAT: Record<Exclude<SummaryFormat, "replicates">, string> = {
  "mean-sd-n": "SDN",
  "mean-sem-n": "SEN",
  "mean-cv-n": "CVN",
  "mean-sd": "SD",
  "mean-sem": "SE",
  "mean-cv": "CV",
  "mean-plus-minus": "low-high",
  "mean-upper-lower": "upper-lower-limits",
};

const DATE_SHAPE = /^\d{1,2}-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)-\d{4}$/;

/** The first character XML 1.0 cannot represent in this text, named as
 *  `U+XXXX` — or null when the text is representable. XML forbids the C0
 *  controls except tab/LF/CR, the noncharacters U+FFFE/U+FFFF, and lone
 *  surrogates (which UTF-8 encoding would silently replace with U+FFFD). */
const xmlUnrepresentable = (text: string): string | null => {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code === 0xfffe || code === 0xffff || (code < 0x20 && code !== 0x09 && code !== 0x0a && code !== 0x0d)) {
      return `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
    }
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = text.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) i++;
      else return `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
    } else if (code >= 0xdc00 && code <= 0xdfff) {
      return `U+${code.toString(16).toUpperCase().padStart(4, "0")}`;
    }
  }
  return null;
};

/** Escape a value for XML text. Rich-text objects and primitives never
 *  throw (BUG-5: a stray object must not take the whole export down — rich
 *  text unwraps to its plain string, other primitives take their String()
 *  form, null/undefined/other objects become "", never "[object Object]").
 *  The one loud failure is a character XML cannot represent at all
 *  (C0 controls, U+FFFE/U+FFFF, lone surrogates): emitting it raw would
 *  write a file no XML parser (Prism included) can open, and silently
 *  replacing it would lose the character without a word — so the write
 *  refuses and names the character instead. */
const escapeXml = (s: unknown): string => {
  let text: string;
  if (typeof s === "string") text = s;
  else if (s === null || s === undefined) text = "";
  else if (typeof s === "object") {
    const rich = (s as { string?: unknown }).string;
    text = typeof rich === "string" ? rich : "";
  } else text = String(s);
  const bad = xmlUnrepresentable(text);
  if (bad !== null)
    throw new Error(
      `Cannot write .pzfx: a value contains ${bad}, which XML cannot represent — remove that character and try again.`,
    );
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
};

/** Split Titer Y columns into `.pzfx` datasets. Mirrors
 *  `prism-write.ts` `groupDatasets` (summary groups, then replicate groups,
 *  then singles, in that order; datasets sorted by first column position).
 *  Rule 0 covers Titer colon groups ("A:Y1"… / "A:Mean", "A:SD", "A:N"):
 *  native XY tables name subcolumns after the group, split at the LAST ":". */
function groupYColumns(columns: WriteColumn[], format?: SummaryFormat): WriteSet[] {
  const sets: WriteSet[] = [];
  const used = new Set<number>();
  // 0. Titer colon groups: a summary set's suffixes are the summary
  // format's subcolumn labels (the same labels summary-format.ts defines);
  // replicates are "Y1"…"Yn" consecutive from 1. A lone "A:Y1" stays a
  // single, like a lone "Base_1".
  const colonSummary: { suffixes: string[]; yFormat: string }[] = [
    { suffixes: [":Mean", ":SD", ":N"], yFormat: "SDN" },
    { suffixes: [":Mean", ":SEM", ":N"], yFormat: "SEN" },
    { suffixes: [":Mean", ":CV", ":N"], yFormat: "CVN" },
    { suffixes: [":Mean", ":SD"], yFormat: "SD" },
    { suffixes: [":Mean", ":SEM"], yFormat: "SE" },
    { suffixes: [":Mean", ":CV"], yFormat: "CV" },
    { suffixes: [":Mean", ":+error", ":−error"], yFormat: "low-high" },
    { suffixes: [":Mean", ":Upper limit", ":Lower limit"], yFormat: "upper-lower-limits" },
  ];
  for (let i = 0; i < columns.length; i++) {
    if (used.has(i)) continue;
    const sep = columns[i].name.lastIndexOf(":");
    if (sep <= 0) continue;
    const base = columns[i].name.slice(0, sep);
    const first = columns[i].name.slice(sep + 1);
    if (first === "") continue;
    let matched = false;
    for (const { suffixes, yFormat } of colonSummary) {
      if (suffixes[0].slice(1) !== first) continue;
      const group = suffixes.map((s) => columns.findIndex((c, j) => !used.has(j) && c.name === base + s));
      if (group.every((g) => g >= 0)) {
        group.forEach((g) => used.add(g));
        sets.push({ title: base, columns: group, yFormat });
        matched = true;
        break;
      }
    }
    if (matched) continue;
    // 0b. The model's declared format (Med #55, seq804): a renamed
    // subcolumn ("A:Average") matches no canonical suffix above, but a
    // consecutive run sharing this base at the format's width — and not
    // canonical replicate names — is the summary set.
    if (format && format !== "replicates") {
      const def = summaryFormatDef(format);
      const w = def.subcolumns.length;
      const run = columns.slice(i, i + w);
      const sameBase =
        run.length === w &&
        run.every((c, k) => !used.has(i + k) && c.name.slice(0, c.name.lastIndexOf(":")) === base);
      const replicateNamed = run.every((c, k) => c.name.slice(c.name.lastIndexOf(":") + 1) === `Y${k + 1}`);
      if (sameBase && !replicateNamed) {
        const group = run.map((_, k) => i + k);
        group.forEach((g) => used.add(g));
        sets.push({ title: base, columns: group, yFormat: GROUPED_SUMMARY_YFORMAT[format] });
        continue;
      }
    }
    if (first !== "Y1") continue;
    const group = [i];
    for (let n = 2; ; n++) {
      const j = columns.findIndex((c, k) => !used.has(k) && c.name === `${base}:Y${n}`);
      if (j < 0) break;
      group.push(j);
    }
    if (group.length > 1) {
      group.forEach((g) => used.add(g));
      sets.push({ title: base, columns: group, yFormat: "replicates" });
    }
  }
  // 1. Summary groups: exact suffix sets, same base.
  for (let i = 0; i < columns.length; i++) {
    if (used.has(i)) continue;
    for (const { suffixes, yFormat } of PZFX_SUMMARY_FORMATS) {
      if (!columns[i].name.endsWith(suffixes[0])) continue;
      const base = columns[i].name.slice(0, -suffixes[0].length);
      const group = suffixes.map((s) => columns.findIndex((c, j) => !used.has(j) && c.name === base + s));
      if (group.every((g) => g >= 0)) {
        group.forEach((g) => used.add(g));
        sets.push({ title: base, columns: group, yFormat });
        break;
      }
    }
  }
  // 2. Replicate groups: `Base_1`…`Base_n`, consecutive from 1. A lone
  // `Base_1` with no `Base_2` stays a single (same rule as groupDatasets).
  for (let i = 0; i < columns.length; i++) {
    if (used.has(i)) continue;
    const m = /^([\s\S]*)_1$/.exec(columns[i].name); // base may hold line breaks (sweep136 8c)
    if (!m) continue;
    const base = m[1];
    const group = [i];
    for (let n = 2; ; n++) {
      const j = columns.findIndex((c, k) => !used.has(k) && c.name === `${base}_${n}`);
      if (j < 0) break;
      group.push(j);
    }
    if (group.length > 1) {
      group.forEach((g) => used.add(g));
      sets.push({ title: base, columns: group, yFormat: "replicates" });
    }
  }
  // 3. Singles, in column order.
  for (let i = 0; i < columns.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    sets.push({ title: columns[i].name, columns: [i], yFormat: null });
  }
  sets.sort((a, b) => Math.min(...a.columns) - Math.min(...b.columns));
  return sets;
}

/** Split datasets by their implied YFormat: a `.pzfx` table holds only one
 *  table-level YFormat, so a table whose datasets mix formats is written
 *  as one table per format (seq 163) instead of refusing the whole write.
 *  The label is the YFormat itself ("SDN", "replicates"), or "values" for
 *  datasets that imply none — it becomes the split table's title suffix.
 *  A single-format table yields one partition and keeps its own title. */
interface FormatPartition {
  label: string;
  sets: WriteSet[];
  yFormat: string | null;
}
function partitionSetsByFormat(sets: WriteSet[]): FormatPartition[] {
  const parts: FormatPartition[] = [];
  for (const set of sets) {
    const label = set.yFormat ?? "values";
    let part = parts.find((p) => p.label === label);
    if (!part) {
      part = { label, sets: [], yFormat: set.yFormat };
      parts.push(part);
    }
    part.sets.push(set);
  }
  return parts;
}

/** The split warning for a table written as several tables, one per Y
 *  format — naming the original table, the formats, and the new titles. */
function splitWarning(displayName: string, parts: { label: string; title: string }[]): string {
  const labels = parts.map((p) => p.label);
  const titles = parts.map((p) => `“${p.title}”`);
  return `${displayName} mixes Y formats (${labels.join(" and ")}), and a .pzfx table holds only one Y format — it was written as ${parts.length} tables, one per format (${titles.join(", ")}), with all values preserved.`;
}

/** The tag a table is written under: Prism writes `<HugeTable>` instead of
 *  `<Table>` once a table passes 52 subcolumns in a data set or 104 data
 *  sets (R pzfx 0.2.0 NEWS) — the XSD allows either tag in the table list,
 *  and the reader takes both, so a table Titer writes past that size reads
 *  back in Prism the way Prism's own huge tables do. */
const tableTag = (datasets: number, maxSubcolumns: number): "Table" | "HugeTable" =>
  datasets > 104 || maxSubcolumns > 52 ? "HugeTable" : "Table";

export function writePzfx(project: ProjectFilePayload, appVersion: string): PzfxWriteResult {
  const report: PrismWriteReport = {
    tables: [],
    analyses: [],
    analysesNotWritten: [],
    ...collectGraphsLayoutsNotWritten(project),
    infoSheets: [],
    issues: [],
  };
  const issues = report.issues;

  const tables = project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "table");
  if (tables.length === 0) {
    throw new Error("This project has no data tables to write — a .pzfx file with no tables isn't a Prism file.");
  }

  const writtenTableIds = new Set<string>();
  const tableXml: string[] = [];
  const tableIds: string[] = [];

  for (const table of tables) {
    const name = table.name;
    const displayName = `“${name}”`;
    const data = table.data;
    if (!data || data.columns.length < 2) {
      issues.push({ severity: "warning", message: `${displayName} holds no data columns; it was left out.` });
      continue;
    }
    const tableType = table.tableType ?? "column";
    if (tableType === "nested" || tableType === "multiple") {
      // Written as a OneWay (Column) table, never refused and never
      // dropped: the whole write used to fail here, so a project holding
      // one nested or MV table could not be saved as .pzfx at all. All
      // values and column names survive verbatim (the generic path below
      // emits one YColumn per dataset); only the table type is lost, and
      // the report says so. The type can't be preserved honestly: no
      // verified native representation exists (see the header note), so
      // guessing a nested TableType would risk the file Prism rejects.
      issues.push({
        severity: "warning",
        message:
          tableType === "nested"
            ? `${displayName} is a Nested table — no verified .pzfx representation of a nested table exists in Titer's file corpus, so it was written as a OneWay (Column) table with all values and column names preserved; re-create the group/subgroup nesting in Prism.`
            : `${displayName} is a Multiple variables table — .pzfx has no separate table format for it in Titer's verified file corpus, so it was written as a OneWay (Column) table with all values and column names preserved; re-create it as a Multiple Variables table in Prism.`,
      });
    }
    // Presentation/metadata a .pzfx table cannot carry is named, never
    // dropped silently (mirroring the .prism writer): cell colors, display
    // decimals, factor-C row bands, the MV-only extras, a linked paste's
    // live link, a simulation spec and provenance note, custom widths, a
    // frozen title column, an SD error format, a custom row-title heading
    // and a computed table's transform link. Every value is written.
    if (tableType === "multiple") {
      const mvBits: string[] = [];
      if (data.calculated?.length) {
        mvBits.push(
          `calculated variables (${data.calculated.map((c) => c.name).join(", ")}) — their values are written, their formulas are not`,
        );
      }
      if (data.variableTypes && Object.keys(data.variableTypes).length > 0) mvBits.push("per-column variable types");
      if (data.levelOrder && Object.keys(data.levelOrder).length > 0) mvBits.push("categorical level orders");
      if (data.labelVariable) mvBits.push(`its label variable “${data.labelVariable}”`);
      if (mvBits.length) {
        issues.push({
          severity: "warning",
          message: `${displayName} also loses ${mvBits.join("; ")} — not written to .pzfx.`,
        });
      }
    }
    const cellBackgroundCount = data.cellBackgrounds ? Object.keys(data.cellBackgrounds).length : 0;
    if (cellBackgroundCount > 0) {
      issues.push({
        severity: "warning",
        message: `${displayName} has ${cellBackgroundCount} cell background color${cellBackgroundCount === 1 ? "" : "s"} — cell colors are not written to .pzfx; every value, colored cells included, is written.`,
      });
    }
    if (data.decimals && Object.keys(data.decimals).length > 0) {
      issues.push({
        severity: "warning",
        message: `${displayName} has per-column decimal places (${Object.keys(data.decimals).join(", ")}) — display decimals are not written to .pzfx (every column writes Decimals="0"); values are written at full precision.`,
      });
    }
    if (data.rowGroups && data.rowGroups.length > 0) {
      issues.push({
        severity: "warning",
        message: `${displayName} has factor-C row bands (${data.rowGroups.map((g) => g.name).join(", ")}) — .pzfx carries no row bands, so the table was written without them; re-create the bands in Prism.`,
      });
    }
    const droppedTableBits: string[] = [];
    if (data.linkedPaste) droppedTableBits.push("its linked-paste link (values are written as static values)");
    if (data.simulation) droppedTableBits.push("its simulation spec");
    if (data.notes) droppedTableBits.push("its provenance note");
    if (data.widths && Object.keys(data.widths).length > 0) droppedTableBits.push("custom column widths");
    if (data.freezeTitle) droppedTableBits.push("its frozen title column");
    if (data.errorFormat === "sd") droppedTableBits.push("its SD error format");
    // The row-title heading is not written (the reader restores "Title"):
    // named whether it lives in rowTitleHeader (the imported-heading
    // sentinel under a "Title" columns[0]) or in a renamed columns[0] —
    // the sentinel-only check used to let a renamed heading vanish
    // unnamed.
    const rowTitleHeading = data.columns[0] === "Title" ? data.rowTitleHeader : data.columns[0];
    if (rowTitleHeading && rowTitleHeading !== "Title") {
      droppedTableBits.push(`its row-title heading “${rowTitleHeading}”`);
    }
    if (table.transform) droppedTableBits.push("its transform link (written with its current values as a static table)");
    if (data.integerColumns && Object.keys(data.integerColumns).length > 0) {
      droppedTableBits.push(`its integer-only columns (${Object.keys(data.integerColumns).join(", ")})`);
    }
    if (data.hideRowTitles) droppedTableBits.push("its hidden row titles");
    if (droppedTableBits.length) {
      issues.push({
        severity: "warning",
        message: `${displayName} has ${droppedTableBits.join("; ")} — not written to .pzfx; every value is written.`,
      });
    }
    // Line-break warnings are computed below, once the written titles
    // are known and the table is known not to be left out (sweep 136).
    // A date/elapsed X conversion has no .pzfx home: the values are written
    // as numbers (years since the first date, or converted elapsed
    // amounts), so the units/start date/day-first reading is lost. Name
    // whichever part is set instead of letting it vanish silently.
    if (tableType === "xy" && (data.xFormat === "date" || data.xFormat === "elapsed")) {
      const convBits: string[] = [];
      // Sweep 131: always name the format itself — a plain date X with
      // no conversion details used to drop silently (convBits empty).
      convBits.push(data.xFormat === "elapsed" ? "its elapsed-time format" : "its date X format");
      if (data.xConversion && data.xConversion.units !== "days") convBits.push(`its conversion units (${data.xConversion.units})`);
      if (data.xConversion?.startDate) convBits.push(`its conversion start date (${data.xConversion.startDate})`);
      if (data.xConversion?.dayFirst === true) convBits.push("its day-first reading");
      if (convBits.length) {
        issues.push({
          severity: "warning",
          message: `${displayName} has ${convBits.join("; ")} — the X conversion is not written to .pzfx; the X values are written as numbers.`,
        });
      }
    }
    const rowCount = data.rows.length;
    if (rowCount === 0) {
      // Re-import would drop it ("holds no data"), so don't write a table
      // that vanishes on the way back — say so instead.
      issues.push({ severity: "warning", message: `${displayName} holds no rows; it was left out.` });
      continue;
    }
    const rowTitles = data.rows.map((r) => (r ?? [])[0] ?? null);
    const hasRowTitles = rowTitles.some((v) => v !== null && v !== "");
    const cell = (r: number, ci: number): string | null => {
      const v = (data.rows[r] ?? [])[ci];
      return v == null ? null : typeof v === "string" ? v : String(v);
    };
    // Excluded cells, by data-column index (col 0 holds the row titles).
    const excludedByColumn = new Map<number, Set<number>>();
    for (const key of data.excluded ?? []) {
      const m = /^(\d+),(\d+)$/.exec(key);
      if (!m) continue;
      const rows = excludedByColumn.get(Number(m[2])) ?? new Set<number>();
      rows.add(Number(m[1]));
      excludedByColumn.set(Number(m[2]), rows);
    }
    const dElementsFor = (values: (string | null)[], ci: number): string =>
      Array.from({ length: rowCount }, (_, r) => {
        const value = values[r] ?? null;
        const excluded = excludedByColumn.get(ci)?.has(r) ?? false;
        if (value === null) return excluded ? `<d Excluded="1"/>` : `<d/>`;
        return excluded ? `<d Excluded="1">${escapeXml(value)}</d>` : `<d>${escapeXml(value)}</d>`;
      }).join("");
    const dElements = (ci: number): string =>
      dElementsFor(
        Array.from({ length: rowCount }, (_, r) => cell(r, ci)),
        ci,
      );

    // Columns after Title: X first for xy/survival, then Y columns.
    const allColumns: WriteColumn[] = data.columns.slice(1).map((colName, i) => ({
      name: colName,
      values: data.rows.map((_, r) => cell(r, i + 1)),
    }));
    const isXY = tableType === "xy" || tableType === "survival";
    const xColumn = isXY ? allColumns[0] : null;
    // For XY tables the columns right after X may be the X error series
    // ("<X> error") and/or the date series ("<X> (date)") — the importer's
    // own names for them. They are not Y datasets.
    let yStart = isXY ? 1 : 0;
    let xError: WriteColumn | null = null;
    let dateColumn: WriteColumn | null = null;
    if (xColumn) {
      if (allColumns[yStart]?.name === `${xColumn.name} error`) {
        xError = allColumns[yStart];
        yStart++;
      }
      if (allColumns[yStart]?.name === `${xColumn.name} (date)`) {
        dateColumn = allColumns[yStart];
        yStart++;
      }
    }
    const yColumns = isXY ? allColumns.slice(yStart) : allColumns;
    if (yColumns.length === 0) {
      issues.push({ severity: "warning", message: `${displayName} holds no Y values; it was left out.` });
      continue;
    }

    // Line breaks in a written title (the table name, the X title, a
    // dataset/group title, a row title) are written verbatim, but Prism
    // labels are single-line: reading the file back collapses each break
    // (and its surrounding whitespace) to one space (pzfx.ts cleanTitle).
    // Count the titles actually written — one per dataset/group, so a
    // grouped "A\nB:Y1"/"A\nB:Y2" pair is ONE break title and a break in
    // a subcolumn label alone ("A:Y\n1", regenerated as Y1 on read-back)
    // is none; counting every data column did both wrong (sweep 136).
    // A break-only table/X/dataset/group title reads back blank and the
    // reader substitutes its fallback name, while a break-only row title
    // reads back blank (null) — name each as it actually returns. Data
    // cells read through pzfxCellValue instead: interior breaks survive,
    // breaks at a cell's edges trim away, and a break-only cell reads
    // back blank. This runs after the no-rows / no-Y left-out checks, so
    // a dropped table gets no "written as-is" warning.
    {
      const hasBreak = (v: unknown) => typeof v === "string" && /[\r\n]/.test(v);
      const breakOnly = (v: unknown) => hasBreak(v) && (v as string).replace(/\s/g, "") === "";
      // Mirror the grouping the write below actually uses, declared
      // format included — a renamed summary subcolumn ("A:Average")
      // groups as one dataset there, so it must count as one title here.
      const declaredForTitles = summaryFormatOf(data);
      const datasetTitles =
        tableType === "grouped"
          ? groupRuns(yColumns.map((c) => c.name)).map((r) => r.name)
          : tableType === "contingency" || tableType === "survival"
            ? yColumns.map((c) => c.name)
            : groupYColumns(
                yColumns,
                declaredForTitles !== "replicates" ? declaredForTitles : undefined,
              ).map((set) => set.title);
      // The table titles actually emitted: an unsplit table keeps its
      // name, but a table split into one per Y format (column partitions,
      // or grouped mixed-format parts) is emitted under
      // "<name> (<label>)" titles. A break-only name that splits thus
      // yields titles with breaks but never blank read-backs — counting
      // the original name predicted a fallback that never happens
      // (CodeRabbit #359). Shape/partition rules mirror the branches
      // below exactly.
      const finalTableTitles: string[] = (() => {
        if (tableType === "grouped") {
          const groups = groupRuns(yColumns.map((c) => c.name));
          const shapeOf = (labels: string[]): string | null => {
            for (const [value, yF] of Object.entries(GROUPED_SUMMARY_YFORMAT) as [SummaryFormat, string][]) {
              const def = summaryFormatDef(value);
              if (labels.length === def.subcolumns.length && labels.every((l, k) => l === def.subcolumns[k])) return yF;
            }
            return null;
          };
          const declaredFormat = summaryFormatOf(data);
          const declaredDef = declaredFormat !== "replicates" ? summaryFormatDef(declaredFormat) : null;
          const declaredYFormat =
            declaredDef !== null ? GROUPED_SUMMARY_YFORMAT[declaredFormat as Exclude<SummaryFormat, "replicates">] : null;
          const shapes = groups.map((g) => {
            const labels = g.columns.map((ci) => {
              const n = yColumns[ci]!.name;
              return n.includes(":") ? n.slice(n.lastIndexOf(":") + 1) : n;
            });
            if (
              declaredYFormat !== null &&
              declaredDef !== null &&
              labels.length === declaredDef.subcolumns.length &&
              !labels.every((l, k) => l === `Y${k + 1}`)
            )
              return declaredYFormat;
            return shapeOf(labels) ?? "replicates";
          });
          const distinct = [...new Set(shapes)];
          return distinct.length > 1 ? distinct.map((l) => `${name} (${l})`) : [name];
        }
        if (tableType === "contingency" || tableType === "survival") return [name];
        const declaredElsewhere = summaryFormatOf(data);
        const parts = partitionSetsByFormat(
          groupYColumns(yColumns, declaredElsewhere !== "replicates" ? declaredElsewhere : undefined),
        );
        return parts.length > 1 ? parts.map((p) => `${name} (${p.label})`) : [name];
      })();
      // A split table re-emits its X title and row titles in every
      // part (the branches below write both per part), so they count
      // once per final title — counting each once undercounted the
      // break/fallback warning for exactly the split tables the
      // final-title count above was fixed for (sweep 140). Dataset
      // titles sit in one part each and count once.
      const partCount = finalTableTitles.length;
      const fallbackTitles = [
        ...finalTableTitles,
        ...(xColumn ? Array.from({ length: partCount }, () => xColumn.name) : []),
        ...datasetTitles,
      ];
      const titleValues = [
        ...fallbackTitles,
        ...Array.from({ length: partCount }, () => rowTitles).flat(),
      ];
      const cellValues = data.rows.flatMap((r) => (r ?? []).slice(1));
      const breakTitles = titleValues.filter(hasBreak).length;
      const blankRowTitles = rowTitles.filter(breakOnly).length * partCount;
      const fallbackCount = fallbackTitles.filter(breakOnly).length;
      const breakCells = cellValues.filter(hasBreak).length;
      const blankCells = cellValues.filter(breakOnly).length;
      if (breakTitles > 0) {
        issues.push({
          severity: "warning",
          message: `${displayName} has ${breakTitles} title${breakTitles === 1 ? "" : "s"} with a line break — Prism labels are single-line, so each break becomes one space when the file is read back; the breaks were written as-is.${blankRowTitles > 0 ? ` ${blankRowTitles} title${blankRowTitles === 1 ? "" : "s"} holding only line breaks read${blankRowTitles === 1 ? "s" : ""} back blank instead of a space.` : ""}${fallbackCount > 0 ? ` ${fallbackCount} title${fallbackCount === 1 ? "" : "s"} holding only line breaks take${fallbackCount === 1 ? "s" : ""} the reader's fallback name (“Imported table” for the table, “X” for the X column, “Group” for a group, “Y” for a data set) instead.` : ""}`,
        });
      }
      if (breakCells > 0) {
        issues.push({
          severity: "warning",
          message: `${displayName} has ${breakCells} data value${breakCells === 1 ? "" : "s"} with a line break — a break inside a value is kept, but breaks at a value's edges are trimmed when the file is read back; the breaks were written as-is.${blankCells > 0 ? ` ${blankCells} value${blankCells === 1 ? "" : "s"} holding only line breaks read${blankCells === 1 ? "s" : ""} back blank.` : ""}`,
        });
      }
    }

    let prismTableType: string;
    let xFormat: string;
    let yFormat: string | null = null;
    let replicates: number | undefined;
    let xAdvanced: string | null = null;
    // A converted X column's <d> elements, when the X subcolumn is written
    // from converted values instead of the raw cells (seq 332).
    let xOverride: string | null = null;
    let emitRowTitles = hasRowTitles;

    if (tableType === "grouped") {
      prismTableType = "TwoWay";
      xFormat = "none";
      // Regroup by the part before the first ":" (the importer's split);
      // the subcolumn label is the part after the last ":". Groups are RUNS
      // (src/lib/columns.ts `groupRuns`): two same-named groups
      // ("Group:Y1"… twice) are two groups, and merging them by name would
      // write one 20-replicate YColumn whose values shift columns on
      // read-back.
      const groups = groupRuns(yColumns.map((c) => c.name)).map((r) => ({ title: r.name, columns: r.columns }));
      const sublabel = (c: WriteColumn) =>
        c.name.includes(":") ? c.name.slice(c.name.lastIndexOf(":") + 1) : c.name;
      // Each group's format is the shape its subcolumn labels imply (the
      // importer's rule — a TwoWay summary table imports as Column, never
      // Grouped); a group whose labels match no summary shape is
      // replicates. Groups that disagree on shape are a mixed-format
      // table: it SPLITS into one TwoWay per shape (seq 163), never
      // silently rewritten as one shape or the other, and never a
      // whole-write refusal.
      const shapeOf = (labels: string[]): string | null => {
        for (const [value, yF] of Object.entries(GROUPED_SUMMARY_YFORMAT) as [SummaryFormat, string][]) {
          const def = summaryFormatDef(value);
          if (labels.length === def.subcolumns.length && labels.every((l, k) => l === def.subcolumns[k])) return yF;
        }
        return null;
      };
      const groupLabels = groups.map((g) => g.columns.map((ci) => sublabel(yColumns[ci])));
      // The model's format (stored, or a table of summaries' derived one)
      // is the identity; labels are display text (Med #55, seq804) — a
      // group at the declared width that is not canonical replicate names
      // holds the declared shape even when a subcolumn was renamed.
      const declaredFormat = summaryFormatOf(data);
      const declaredDef = declaredFormat !== "replicates" ? summaryFormatDef(declaredFormat) : null;
      const declaredYFormat =
        declaredDef !== null ? GROUPED_SUMMARY_YFORMAT[declaredFormat as Exclude<SummaryFormat, "replicates">] : null;
      const groupShapes = groupLabels.map((labels) => {
        if (
          declaredYFormat !== null &&
          declaredDef !== null &&
          labels.length === declaredDef.subcolumns.length &&
          !labels.every((l, k) => l === `Y${k + 1}`)
        )
          return declaredYFormat;
        return shapeOf(labels) ?? "replicates";
      });
      const partGroups: { label: string; groups: { title: string; columns: number[] }[] }[] = [];
      groupShapes.forEach((label, gi) => {
        let part = partGroups.find((p) => p.label === label);
        if (!part) {
          part = { label, groups: [] };
          partGroups.push(part);
        }
        part.groups.push(groups[gi]);
      });
      // A declared summary format the columns do not hold writes by the
      // shape the columns actually have — name the mismatch (mirroring
      // the .prism writer's grouped fallback warning).
      if (declaredYFormat !== null && !groupShapes.includes(declaredYFormat)) {
        issues.push({
          severity: "warning",
          message: `${displayName} declares the ${declaredFormat} summary format, but its columns do not hold that shape — it was written as ${groupShapes[0] ?? "replicates"} with all values preserved; the declared format itself is not carried.`,
        });
      }
      const splitTitles = partGroups.map((p) => `${name} (${p.label})`);
      if (partGroups.length > 1) {
        issues.push({
          severity: "warning",
          message: splitWarning(
            displayName,
            partGroups.map((p, i) => ({ label: p.label, title: splitTitles[i] })),
          ),
        });
      }
      // One TwoWay per shape, in first-appearance order. A single-shape
      // table emits exactly one table under its own title, as before.
      for (let pi = 0; pi < partGroups.length; pi++) {
        const part = partGroups[pi];
        const partTitle = partGroups.length > 1 ? splitTitles[pi] : name;
        const partDisplayName = `“${partTitle}”`;
        const isSummary = part.label !== "replicates";
        if (isSummary) {
          yFormat = part.label;
          replicates = undefined;
          issues.push({
            severity: "warning",
            message: `${partDisplayName} is a grouped summary table; .pzfx stores it as TwoWay with YFormat ${part.label}, which Titer reads back as a Grouped summary table — the values and the table type are preserved.`,
          });
        } else {
          yFormat = "replicates";
          const maxGroup = Math.max(...part.groups.map((g) => g.columns.length));
          replicates = Math.max(data.replicates ?? 0, maxGroup);
        }
        // One YColumn per group, in group order; replicate groups are padded
        // to `replicates` subcolumns with empty <d>s, as the importer pads
        // on read. A Y dataset at yColumns[j] sits at data-column index
        // yStart + j + 1 (data column 0 holds the row titles).
        const yXml = part.groups
          .map(({ title, columns: cols }) => {
            const subCols = [...cols];
            while (yFormat === "replicates" && subCols.length < (replicates ?? 0)) subCols.push(-1);
            const width = 89 * Math.max(1, subCols.length);
            const subs = subCols
              .map((ci) =>
                ci < 0
                  ? `<Subcolumn>${Array.from({ length: rowCount }, () => `<d/>`).join("")}</Subcolumn>`
                  : `<Subcolumn>${dElements(yStart + ci + 1)}</Subcolumn>`,
              )
              .join("");
            return `<YColumn Width="${width}" Decimals="0" Subcolumns="${subCols.length}"><Title>${escapeXml(title)}</Title>${subs}</YColumn>`;
          })
          .join("");
        const id = `Table${tableIds.length}`;
        tableIds.push(id);
        // A table past Prism's huge size writes as <HugeTable>, not <Table>.
        // (Merge fix: `groups` is an array of {title, columns} runs since
        // lane A — lane E's Map-era `.values()`/`.size` no longer typecheck.
        // Same shape as the sets call site below: count + max columns.)
        const maxSubcolumns =
          yFormat === "replicates"
            ? (replicates ?? 0)
            : Math.max(0, ...part.groups.map((g) => g.columns.length));
        const tag = tableTag(part.groups.length, maxSubcolumns);
        tableXml.push(
          `<${tag} ID="${id}" XFormat="${xFormat}"${yFormat ? ` YFormat="${yFormat}"` : ""}${replicates !== undefined && yFormat === "replicates" ? ` Replicates="${replicates}"` : ""} TableType="${prismTableType}" EVFormat="AsteriskAfterNumber"><Title>${escapeXml(partTitle)}</Title>${emitRowTitles ? `<RowTitlesColumn Width="39"><Subcolumn>${Array.from({ length: rowCount }, (_, r) => { const v = rowTitles[r]; return v === null ? `<d/>` : `<d>${escapeXml(v)}</d>`; }).join("")}</Subcolumn></RowTitlesColumn>` : ""}${yXml}</${tag}>`,
        );
        report.tables.push(partTitle);
        writtenTableIds.add(table.id);
      }
      continue;
    }

    // Column / XY / Survival / Contingency.
    const declaredElsewhere = summaryFormatOf(data);
    const sets = tableType === "contingency" || tableType === "survival"
      ? yColumns.map((c, i) => ({ title: c.name, columns: [i], yFormat: null }))
      : groupYColumns(yColumns, declaredElsewhere !== "replicates" ? declaredElsewhere : undefined);
    // A table whose datasets mix Y formats splits into one table per
    // format (seq 163) — a single-format table yields one partition and
    // keeps its own title, exactly as before.
    const partitions = partitionSetsByFormat(sets);
    if (partitions.length > 1) {
      issues.push({
        severity: "warning",
        message: splitWarning(
          displayName,
          partitions.map((p) => ({ label: p.label, title: `${name} (${p.label})` })),
        ),
      });
    }
    if (tableType === "xy") {
      prismTableType = "XY";
      // The new model (seq 332): an XY table whose X column is marked
      // date/elapsed carries its conversion in the table data, not in a
      // "(date)" side column. It wins over the legacy detection below — but
      // only when the X cells actually read as dates/elapsed times, so a
      // table imported from .pzfx (numeric years + a "(date)" column) keeps
      // its legacy shape instead of being rewritten from its X values.
      const xConv: XConversion = data.xConversion ?? { units: "days" };
      const xModelDate =
        data.xFormat === "date" &&
        xColumn !== null &&
        xColumn.values.some((v) => parseDateCell(v, xConv.dayFirst) !== null);
      const xModelElapsed =
        data.xFormat === "elapsed" && xColumn !== null && xColumn.values.some((v) => parseElapsedCell(v) !== null);
      if (xModelDate) {
        // Prism's own shape (the x_date fixture): the XColumn holds years
        // since the first date, and the XAdvancedColumn holds the date
        // strings in Prism's "16-Jan-2004" shape. The conversion's own
        // start date does NOT move the XColumn — Prism computes its display
        // from the first date.
        const firstDate = earliestDateMs(xColumn!.values, xConv);
        const years = xColumn!.values.map((v) => {
          const ms = parseDateCell(v, xConv.dayFirst);
          return ms === null || firstDate === null ? null : String((ms - firstDate) / 86400000 / 365.25);
        });
        const dateStrings = xColumn!.values.map((v) => {
          const ms = parseDateCell(v, xConv.dayFirst);
          return ms === null ? v : formatPrismDate(ms);
        });
        xFormat = "date";
        xOverride = dElementsFor(years, 1);
        xAdvanced = `<XAdvancedColumn Version="1" Width="114" Decimals="0" Subcolumns="1"><Title>${escapeXml(xColumn!.name)}</Title><Subcolumn>${dElementsFor(dateStrings, 1)}</Subcolumn></XAdvancedColumn>`;
      } else if (xModelElapsed) {
        // Elapsed X in .pzfx is plain numbers in the table's units — the
        // format flag doesn't survive here, only the converted values do.
        const converted = xColumn!.values.map((v) => {
          const n = convertXCell(v, "elapsed", xConv, null);
          return n === null ? null : String(n);
        });
        xFormat = "numbers";
        xOverride = dElementsFor(converted, 1);
      } else if (dateColumn) {
        xFormat = "date";
        const dateCi = allColumns.indexOf(dateColumn) + 1;
        xAdvanced = `<XAdvancedColumn Version="1" Width="114" Decimals="0" Subcolumns="1"><Title>${escapeXml(xColumn!.name)}</Title><Subcolumn>${dElements(dateCi)}</Subcolumn></XAdvancedColumn>`;
      } else if (hasRowTitles && rowTitles.every((v) => v === null || v === "" || DATE_SHAPE.test(v))) {
        xFormat = "date";
        xAdvanced = `<XAdvancedColumn Version="1" Width="114" Decimals="0" Subcolumns="1"><Title>${escapeXml(xColumn!.name)}</Title><Subcolumn>${Array.from({ length: rowCount }, (_, r) => { const v = rowTitles[r]; return v === null ? `<d/>` : `<d>${escapeXml(v)}</d>`; }).join("")}</Subcolumn></XAdvancedColumn>`;
        emitRowTitles = false;
      } else {
        xFormat = xError ? "error" : "numbers";
        if (xError) {
          // Nothing to restore — the X error rides in the XColumn.
        } else if (rowTitles.some((v) => v !== null && v !== "" && DATE_SHAPE.test(v))) {
          issues.push({
            severity: "warning",
            message: `${displayName}: some row titles look like dates, but not all of them do, so the X axis was written as numbers and the dates stayed as row titles.`,
          });
        }
      }
      // Replicates is per format partition, computed in the loop below.
    } else if (tableType === "survival") {
      prismTableType = "Survival";
      // XAdvancedColumn is a duplicate of X in Prism's own files and the
      // reader uses XColumn only — omit it, never fabricate it.
      xFormat = "numbers";
    } else if (tableType === "contingency") {
      prismTableType = "Contingency";
      xFormat = "none";
    } else if (tableType === "parts-of-whole") {
      // Prism's PartsOfWhole: no X, one Y column per data set (seq 197).
      // The YFormat comes from the sets, as for Column — single columns
      // write no YFormat, and read back as Parts of Whole either way.
      prismTableType = "PartsOfWhole";
      xFormat = "none";
      if (yFormat === "replicates") {
        replicates = Math.max(...sets.filter((s) => s.yFormat === "replicates").map((s) => s.columns.length));
      }
    } else {
      prismTableType = "OneWay";
      xFormat = "none";
    }

    // One table per format partition (usually one — the loop is the split).
    // One YColumn per dataset, in dataset order. A Y dataset at
    // yColumns[j] sits at data-column index yStart + j + 1.
    for (const part of partitions) {
      const partTitle = partitions.length > 1 ? `${name} (${part.label})` : name;
      yFormat = part.yFormat;
      replicates =
        part.yFormat === "replicates"
          ? Math.max(...part.sets.filter((s) => s.yFormat === "replicates").map((s) => s.columns.length))
          : undefined;
      const yXml = part.sets
        .map((set) => {
          const width = 89 * set.columns.length;
          const subs = set.columns
            .map((ci) => `<Subcolumn>${dElements(yStart + ci + 1)}</Subcolumn>`)
            .join("");
          return `<YColumn Width="${width}" Decimals="0" Subcolumns="${set.columns.length}"><Title>${escapeXml(set.title)}</Title>${subs}</YColumn>`;
        })
        .join("");
      const xXml =
        xColumn === null
          ? ""
          : `<XColumn Width="${xFormat === "date" ? 114 : 89}" Decimals="${xFormat === "date" ? 14 : 0}" Subcolumns="${xError ? 2 : 1}"><Title>${escapeXml(xColumn.name)}</Title><Subcolumn>${xOverride ?? dElements(1)}</Subcolumn>${xError ? `<Subcolumn>${dElements(allColumns.indexOf(xError) + 1)}</Subcolumn>` : ""}</XColumn>`;
      const id = `Table${tableIds.length}`;
      tableIds.push(id);
      // A table past Prism's huge size writes as <HugeTable>, not <Table>.
      const tag = tableTag(part.sets.length, Math.max(0, ...part.sets.map((s) => s.columns.length)));
      tableXml.push(
        `<${tag} ID="${id}" XFormat="${xFormat}"${yFormat ? ` YFormat="${yFormat}"` : ""}${replicates !== undefined ? ` Replicates="${replicates}"` : ""} TableType="${prismTableType}" EVFormat="AsteriskAfterNumber"><Title>${escapeXml(partTitle)}</Title>${emitRowTitles ? `<RowTitlesColumn Width="39"><Subcolumn>${Array.from({ length: rowCount }, (_, r) => { const v = rowTitles[r]; return v === null ? `<d/>` : `<d>${escapeXml(v)}</d>`; }).join("")}</Subcolumn></RowTitlesColumn>` : ""}${xXml}${xAdvanced ?? ""}${yXml}</${tag}>`,
      );
      report.tables.push(partTitle);
      writtenTableIds.add(table.id);
    }
  }

  if (report.tables.length === 0) {
    throw new Error("This project has no data tables Titer can write — nothing was written.");
  }

  // Analyses: a .pzfx file never contains them — Prism recomputes on open.
  // Name every analysis node present so none is silently dropped: the
  // tables' children first, then a sweep for analyses no table claims
  // (orphaned at the project root, parentId null), as prism-write does.
  const namedAnalysisIds = new Set<string>();
  const nameAnalysis = (node: (typeof project.nodes)[string]) => {
    if (namedAnalysisIds.has(node.id)) return;
    namedAnalysisIds.add(node.id);
    report.analysesNotWritten.push(
      `${node.name} (${node.pluginAnalysisId ?? node.analysisType} — .pzfx never contains analyses)`,
    );
  };
  for (const table of tables) {
    for (const childId of project.childOrder[table.id] ?? []) {
      const node = project.nodes[childId];
      if (node?.type === "analysis") nameAnalysis(node);
    }
  }
  for (const node of Object.values(project.nodes)) {
    if (node.type === "analysis") nameAnalysis(node);
  }
  const graphsWarning = graphsLayoutsWarning(
    report,
    "the .pzfx <Template> is empty (Titer writes no analyses, graphs or layouts).",
    unwrittenGraphNames(project),
  );
  if (graphsWarning) issues.push(graphsWarning);
  // Saved layout style presets are named once, by the structured
  // `savedLayoutsNotWritten` field the formatters/loss report render
  // (sweep 159, mirroring folders) — a writer issue here named every
  // preset twice.
  // Table folders are named once, by the structured
  // `foldersNotWritten` field the formatters/loss report render
  // (sweep 158) — a writer issue here named every folder twice.
  // Everything else a .pzfx write cannot carry, named the same way the
  // .prism writer names it: flow samples, project scripts, the template
  // block, the project name and forward-compat unknown keys.
  const sampleNames = Object.values(project.nodes)
    .filter((n) => n.type === "sample")
    .map((n) => n.name);
  if (sampleNames.length) {
    issues.push({
      severity: "warning",
      message: `Flow samples not written (${sampleNames.length}): ${sampleNames.join("; ")} — a .pzfx file carries no flow samples.`,
    });
  }
  if (project.scripts?.length) {
    issues.push({
      severity: "warning",
      message: `Project scripts not written (${project.scripts.length}): ${project.scripts.map((s) => s.name).join("; ")} — .pzfx does not carry Titer scripts.`,
    });
  }
  if (project.template) {
    issues.push({
      severity: "warning",
      message: `Template details not written: “${project.template.name ?? "(unnamed)"}” (${project.template.kind}) — a .pzfx file carries no template block, so the sheets were written as a plain project.`,
    });
  }
  if (project.projectName) {
    issues.push({
      severity: "warning",
      message: `Project name not written: “${project.projectName}” — a .pzfx file carries no project name in Titer's verified file corpus.`,
    });
  }
  const unknownKeys = [...Object.keys(project.fileUnknowns ?? {}), ...Object.keys(project.projectUnknowns ?? {})];
  if (unknownKeys.length) {
    issues.push({
      severity: "warning",
      message: `Unknown file/project keys not written (${unknownKeys.length}): ${unknownKeys.join(", ")} — future-version data a .pzfx file cannot carry.`,
    });
  }
  // Titer-local presentation on a sheet — the user's note, tags, Navigator
  // highlight, floating sticky notes — has no .pzfx home, on tables,
  // analyses and info sheets alike (mirroring .prism). Graphs, figures
  // and flow samples are named above/below, so they are excluded here.
  for (const node of Object.values(project.nodes)) {
    if (node.type === "graph" || node.type === "figure" || node.type === "sample") continue;
    const bits: string[] = [];
    if (node.notes) bits.push("its note");
    if (node.tags?.length) bits.push(`its tags (${node.tags.join(", ")})`);
    if (node.highlight) bits.push("its highlight");
    if (node.floatingNotes?.length) {
      bits.push(`${node.floatingNotes.length} floating note${node.floatingNotes.length === 1 ? "" : "s"}`);
    }
    if (bits.length) {
      issues.push({
        severity: "warning",
        message: `“${node.name}” has ${bits.join("; ")} — not written to .pzfx.`,
      });
    }
  }
  // Tables and info sheets the root-order loops never reached (missing
  // from rootOrder) are left out entirely — name them, like the .prism
  // writer does, instead of dropping them silently. Frozen written
  // sheets likewise lose their freeze state, which .pzfx cannot carry.
  const visitedTableIds = new Set(tables.map((t) => t.id));
  const infoNodesEarly = project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "info");
  const writtenInfoIdsEarly = new Set(infoNodesEarly.map((n) => n.id));
  for (const node of Object.values(project.nodes)) {
    if (node.type === "table" && !visitedTableIds.has(node.id)) {
      issues.push({
        severity: "warning",
        message: `“${node.name}” is missing from the project order — the table was left out and not written to .pzfx.`,
      });
    }
    if (node.type === "info" && !writtenInfoIdsEarly.has(node.id)) {
      issues.push({
        severity: "warning",
        message: `“${node.name}” is missing from the project order — the info sheet was left out and not written to .pzfx.`,
      });
    }
  }
  const frozenWritten: string[] = [];
  for (const t of tables) if (t.frozen && writtenTableIds.has(t.id)) frozenWritten.push(t.name);
  for (const infoNode of infoNodesEarly) if (infoNode.frozen) frozenWritten.push(infoNode.name);
  if (frozenWritten.length) {
    issues.push({
      severity: "warning",
      message: `Frozen sheets were written without their freeze state (${frozenWritten.length}): ${frozenWritten.join("; ")} — a .pzfx file does not carry Titer's freeze state, so these sheets are live again on open.`,
    });
  }

  // Info sheets: one <Info> per info node (title, notes, name/value
  // constants) + InfoSequence refs — the exact reverse of pzfx.ts:641–667.
  // A .pzfx file carries no table link for an info sheet, so a linked sheet
  // keeps its title, notes and constants but not the link.
  const infoNodes = project.rootOrder.map((id) => project.nodes[id]).filter((n) => n?.type === "info");
  const infoXml: string[] = [];
  const infoIds: string[] = [];
  let skippedBlankConstants = 0;
  for (const infoNode of infoNodes) {
    const id = `Info${infoIds.length}`;
    infoIds.push(id);
    const constants = (infoNode.info?.constants ?? []).filter((c) => {
      if (c.name.trim() === "") {
        skippedBlankConstants++;
        return false;
      }
      return true;
    });
    infoXml.push(
      `<Info ID="${id}"><Title>${escapeXml(infoNode.name)}</Title><Notes>${escapeXml(infoNode.info?.notes ?? "")}</Notes>${constants
        .map((c) => `<Constant><Name>${escapeXml(c.name)}</Name><Value>${escapeXml(c.value)}</Value></Constant>`)
        .join("")}</Info>`,
    );
    if (infoNode.info?.linkedTableId) {
      issues.push({
        severity: "warning",
        message: `“${infoNode.name}” is linked to a table, but .pzfx stores no table link for info sheets — the link was not written.`,
      });
    }
    // An info title reads back through cleanTitle like a table title
    // (pzfx.ts), so its breaks collapse the same way; a title holding
    // only breaks reads back blank and takes the fallback name.
    if (/[\r\n]/.test(infoNode.name)) {
      const onlyBreaks = infoNode.name.replace(/\s/g, "") === "";
      issues.push({
        severity: "warning",
        message: onlyBreaks
          ? `“${infoNode.name}” holds only line breaks in its title — the title was written as-is, but it reads back blank and takes the fallback name “Project info” instead.`
          : `“${infoNode.name}” has a line break in its title — Prism labels are single-line, so each break becomes one space when the file is read back; the breaks were written as-is.`,
      });
    }
    // A constant's own notes are not written (mirroring .prism): no
    // verified .pzfx file carries a notes field on an info constant.
    const notedConstants = (infoNode.info?.constants ?? []).filter((c) => c.notes);
    if (notedConstants.length) {
      issues.push({
        severity: "warning",
        message: `“${infoNode.name}” has notes on ${notedConstants.length} info constant${notedConstants.length === 1 ? "" : "s"} (${notedConstants.map((c) => c.name).join(", ")}) — constant notes are not written to .pzfx, so they stay in Titer; the constant names and values and the sheet notes are written.`,
      });
    }
    report.infoSheets.push(infoNode.name);
  }
  if (skippedBlankConstants > 0) {
    issues.push({
      severity: "warning",
      message: `${skippedBlankConstants} info constant(s) with no name were left out — Titer can't import a nameless constant either.`,
    });
  }

  const xml =
    `<?xml version="1.0" encoding="UTF-8"?><GraphPadPrismFile PrismXMLVersion="5.00">\n` +
    `<Created><OriginalVersion CreatedByProgram="Titer" CreatedByVersion="${escapeXml(appVersion)}" DateTime="${new Date().toISOString()}"/></Created>\n` +
    (infoIds.length
      ? `<InfoSequence>${infoIds.map((id, i) => `<Ref ID="${id}"${i === 0 ? ' Selected="1"' : ""}/>`).join("")}</InfoSequence>\n${infoXml.join("\n")}\n`
      : "") +
    `<TableSequence Selected="1">${tableIds.map((id, i) => `<Ref ID="${id}"${i === 0 ? ' Selected="1"' : ""}/>`).join("")}</TableSequence>\n` +
    `${tableXml.join("\n")}\n` +
    // BUG-21: an EMPTY <Template> element, last child of the root. Prism
    // 11.2.0 demands a <Template> element on any file not created by
    // GraphPad Prism, but never decodes an empty one — a canned or minimal
    // non-empty blob is worse (error dialog, no open) or leaks another
    // project's data. Exact bytes match the U1 ablation file.
    `<Template dt:dt="bin.base64" xmlns:dt="urn:schemas-microsoft-com:datatypes"></Template>\n</GraphPadPrismFile>\n`;

  return { bytes: new TextEncoder().encode(xml), report };
}

/** The transfer report as plain text, for the save dialog and the log. */
export function formatPzfxWriteReport(report: PrismWriteReport): string {
  const lines: string[] = [
    `Tables written: ${report.tables.length}${report.tables.length ? " — " + report.tables.join(", ") : ""}`,
    `Analyses written: ${report.analyses.length}`,
    ...(report.infoSheets.length
      ? [`Info sheets written: ${report.infoSheets.length} — ${report.infoSheets.join(", ")}`]
      : []),
  ];
  if (report.analysesNotWritten.length) {
    lines.push(`Analyses not written (.pzfx never contains analyses): ${report.analysesNotWritten.join("; ")}`);
  }
  if (report.graphsNotWritten?.length) {
    lines.push(`Graphs not written: ${report.graphsNotWritten.length} — ${report.graphsNotWritten.join(", ")}`);
  }
  if (report.layoutsNotWritten?.length) {
    lines.push(`Layouts not written: ${report.layoutsNotWritten.length} — ${report.layoutsNotWritten.join(", ")}`);
  }
  if (report.savedLayoutsNotWritten?.length) {
    lines.push(
      `Saved layout style presets not written: ${report.savedLayoutsNotWritten.length} — ${report.savedLayoutsNotWritten.join(", ")}`,
    );
  }
  if (report.foldersNotWritten?.length) {
    lines.push(
      `Table folders not written: ${report.foldersNotWritten.length} — ${report.foldersNotWritten.join(", ")} (the tables are written, ungrouped)`,
    );
  }
  for (const issue of report.issues) {
    // Sweep 158/159: folders and saved-layout presets are named by the
    // structured lines above; a legacy writer issue restating them
    // names each twice.
    if (report.foldersNotWritten?.length && issue.message.startsWith("Table folders not written")) continue;
    if (
      report.savedLayoutsNotWritten?.length &&
      issue.message.startsWith("Saved layout style presets not written")
    )
      continue;
    lines.push(`${issue.severity === "error" ? "Error" : "Warning"}: ${issue.message}`);
  }
  return lines.join("\n");
}
