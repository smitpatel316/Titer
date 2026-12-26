// Import delimited text (CSV / TXT / DAT / PRN) and Excel (.xlsx) files into Titer tables
// (seq 155). Labs live in Excel/CSV; until now Titer could only take data by
// typing or pasting, which is an onboarding wall.
//
// What maps where:
//   CSV / TXT / DAT / PRN (delimited) → parsed with the same quoting rules Prism's
//     data.csv reader uses (quoted fields, embedded commas, CRLF/LF), with
//     the delimiter detected from the file (comma, tab, semicolon, pipe —
//     or, for a .dat/.prn file with no other delimiter, runs of
//     whitespace). A .prn export from Prism is tab-delimited; a .dat file
//     is a text table the same shape. Neither carries a delimiter in its
//     name, so tab is preferred for both and detection still finds the rest.
//   XLSX → read with JSZip + a small targeted scan of the sheet XML (no
//     dependency, so it runs in the app and in the tests alike): the first
//     sheet only, shared strings, inline strings, booleans, numbers, and
//     date-formatted cells (Excel serials → ISO dates, via styles.xml).
//   Rows → a new table: the first row becomes column names when it reads
//     like a header (all text, with numbers below it); the first column
//     becomes row titles when it holds text; a first data column headed
//     "X" makes an XY table, anything else a Column table. An import whose
//     shape matches the active table can be appended to it instead
//     (mergeIntoTable) — never silently: the caller asks first.
//
// The mapping is deliberately conservative: a file that looks ambiguous
// imports as a plain Column table with its values intact, and every
// judgement call is reported in `notes`, so the user can see what the
// importer assumed instead of discovering it in an analysis.
import JSZip from "jszip";
import { applyFlowJoToRows } from "./flowjo-table";
import { applyMultiGridPlateToRows, applyPlateToRows, detectAllPlateGrids } from "./plate-reader";
import { mergePlateWithMap, parsePlateMapGrid } from "./plate-map";
import { parseCell } from "./numeric";
import { decimalCommaToPoint as decimalCommaConverted } from "./decimal-format";
import { readZipEntryTextCapped, ZipEntryTooLargeError } from "./zip-capped";
import type { TableData, TableType } from "../store/types";

/** The data-file extensions Titer imports (File ▸ Import Data File…, or a drop). */
export const DATA_FILE_EXTENSIONS = ["csv", "tsv", "txt", "dat", "prn", "xlsx"] as const;

/** Whether `path` names a data file Titer imports. */
export const isDataFilePath = (path: string): boolean => {
  const lower = path.toLowerCase();
  return DATA_FILE_EXTENSIONS.some((ext) => lower.endsWith(`.${ext}`));
};

// ── Delimited text ───────────────────────────────────────────────────────

const DELIMITER_CANDIDATES = [",", "\t", ";", "|"] as const;

/** A cell written with a decimal comma ("1,5", "1.234,5") rather than a
 *  decimal point, as locale exports (and Titer's own comma-decimal CSV
 *  export) write it. `1,234` alone is left alone: three digits after the
 *  comma read as a thousands group ("1,234" = 1234), not a fraction.
 *  The detection itself lives in decimal-format.ts (seq 728), shared
 *  with the table grid's one-click convert so the guard can't drift. */

/** `cell` with its decimal comma read as a decimal point, or `cell`
 *  unchanged when it isn't a decimal-comma number. */
const decimalCommaToPoint = (cell: string): string => decimalCommaConverted(cell) ?? cell;

/** Rows with decimal-comma cells read as decimal points: the conversion
 *  `rowsToTable` applies on import, shared with linked-paste refresh so
 *  an unchanged source file re-reads to the same stored values instead
 *  of restoring comma text under the canonical point separator. */
export function normalizeDecimalCommaRows(rows: string[][]): string[][] {
  return rows.map((r) => r.map((c) => decimalCommaToPoint(c)));
}

/** Parse delimited text into rows of cell strings. Quoted fields may hold
 *  the delimiter, quotes (doubled) and line breaks; CRLF, LF and lone CR
 *  all end a row. A quote in the middle of an unquoted field stays literal.
 *  A leading byte-order mark is file encoding, not data.
 *  Trailing empty rows are dropped, unless `keepTrailingEmptyRows` — the
 *  importer keeps them so `rowsToTable` can count and note the drop (the
 *  linked-paste and import-choice callers keep the drop). An empty field
 *  is "" (the caller turns "" into null). When the delimiter is " " (whitespace separation,
 *  a .dat/.prn table), a run of spaces/tabs is ONE separator and a run at
 *  the start of a row is spacing, not an empty first field — a quoted
 *  field still keeps its spaces. */
export function parseDelimited(text: string, delimiter: string, keepTrailingEmptyRows = false): string[][] {
  return readDelimited(text, delimiter, undefined, keepTrailingEmptyRows);
}

function readDelimited(text: string, delimiter: string, sampleSize?: number, keepTrailingEmptyRows = false): string[][] {
  // Refuse an oversized file before parsing it into rows: the row/column
  // caps in rowsToTable only run after the whole text is parsed in memory,
  // so a multi-gigabyte file would freeze or OOM the webview first.
  if (text.length > MAX_IMPORT_CHARS)
    throw new Error(
      `This file is too large to import — over ${MAX_IMPORT_CHARS.toLocaleString()} characters. Split it or trim it, then try again.`,
    );
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  // Just closed a quoted field (fuzz/768, as in prism-csv): junk hard
  // against the closing quote (`"a"b`) would silently rewrite the value,
  // so a full parse refuses it. Junk after padding stays forgiving — the
  // import dialog's headings mode reads `"New York" 2.5` as one field
  // (import-429). A sampling parse (detectDelimiter) stays lenient, like
  // the unterminated-quote rule below.
  let afterQuote = false;
  let quoteFresh = false;
  let i = 0;
  const n = text.length;
  const endField = () => {
    row.push(field);
    field = "";
    afterQuote = false;
    quoteFresh = false;
  };
  const endRow = () => {
    endField();
    if (sampleSize === undefined || row.some((cell) => cell.trim() !== "")) rows.push(row);
    row = [];
  };
  while (i < n && (sampleSize === undefined || rows.length < sampleSize)) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 2;
        } else {
          quoted = false;
          afterQuote = true;
          quoteFresh = true;
          i++;
        }
      } else {
        field += c;
        i++;
      }
    } else if (c === '"' && (
      // After a closed quoted field a quote is junk-after-quote, not a
      // new field (sweep 129): an empty quoted field left
      // `field === ""`, so `""` + `"b"` silently merged into `b`. A
      // sampling parse stays lenient, like the refusal below.
      (field === "" && !(afterQuote && quoteFresh && sampleSize === undefined)) ||
      (sampleSize !== undefined && DELIMITER_CANDIDATES.some((candidate) => text[i - 1] === candidate))
    )) {
      // When sampling an unknown format, a quote may follow its real separator.
      quoted = true;
      i++;
    } else if (delimiter === " " && (c === " " || c === "\t")) {
      // Whitespace separation (a .dat/.prn table): a run of spaces/tabs
      // is one separator, and a run at the start of a row is spacing, not
      // an empty first field. A quoted field keeps its spaces (above).
      while (i < n && (text[i] === " " || text[i] === "\t")) i++;
      if (field !== "" || row.length > 0 || afterQuote) endField();
    } else if (c === delimiter) {
      endField();
      i++;
    } else if (c === "\r") {
      // CRLF or lone CR ends the row.
      if (text[i + 1] === "\n") i++;
      endRow();
      i++;
    } else if (c === "\n") {
      endRow();
      i++;
    } else if (
      afterQuote &&
      quoteFresh &&
      sampleSize === undefined &&
      c !== " " &&
      c !== "\t" &&
      !(delimiter === " " && (c === " " || c === "\t"))
    ) {
      throw new Error(
        "This file has characters after a closing quote — a quoted field must end at the separator or the line ending. Fix the quote, then try again.",
      );
    } else {
      if (afterQuote && (c === " " || c === "\t")) quoteFresh = false;
      field += c;
      i++;
    }
  }
  // A quote that never closes would silently merge every remaining row
  // into one cell — refuse the file instead (a sampling parse may end
  // mid-quote legitimately, so only a full parse at end-of-text throws).
  if (quoted && i === n && sampleSize === undefined)
    throw new Error(
      "This file has an unterminated quoted field — a quote opens and never closes, so the remaining rows would merge into one cell. Fix the quote, then try again.",
    );
  // Last row without a trailing newline.
  if (i === n && (field !== "" || row.length > 0)) endRow();
  // A trailing all-empty row is only ever the file's final newline —
  // dropped here, unless the caller asked to keep them so the drop can
  // be counted and noted downstream (rowsToTable does both).
  if (!keepTrailingEmptyRows) while (rows.length && rows[rows.length - 1].every((c) => c === "")) rows.pop();
  return rows;
}

/** Whether whitespace-split rows look like a data table: every body row
 *  (after a possible all-text header row) has ≥ 2 fields, and every field
 *  past the first is a number (the first may be a text row title). A file
 *  of two-word lines ("Sample A") fails this — its "columns" are words,
 *  not data — so it stays a single column instead of being shredded. */
const looksLikeNumericTable = (rows: string[][]): boolean => {
  if (rows.length === 0) return false;
  const body = rows[0].every((c) => parseCell(c) === null) ? rows.slice(1) : rows;
  if (body.length === 0) return false;
  return body.every((r) => r.length >= 2 && r.slice(1).every((c) => parseCell(c) !== null));
};

/** The delimiter a delimited file uses, read from its first lines: the one
 *  giving the most complete records the same field count (≥ 2 fields).
 *  On equal consistency, prefer more fields, then `preferred` — tab for a .txt/.tsv file, comma for a .csv one. A file
 *  with no delimiter at all is a single column (comma, by convention) —
 *  unless `allowWhitespace` and the lines read as a whitespace-separated
 *  numeric table (a .dat/.prn file), in which case runs of spaces/tabs
 *  separate the columns (" ", see parseDelimited). Whitespace is only a
 *  fallback: any consistent comma/tab/semicolon/pipe structure wins, so
 *  a tab-delimited file whose titles hold spaces never splits on them. */
export function detectDelimiter(text: string, preferred: "," | "\t" = ",", allowWhitespace = false): string {
  const ordered = [preferred, ...DELIMITER_CANDIDATES.filter((d) => d !== preferred)];
  let best: string = preferred;
  let bestCount = 0;
  let bestWidth = 0;
  for (const delimiter of ordered) {
    const rows = readDelimited(text, delimiter, 10);
    const frequencies = new Map<number, number>();
    for (const row of rows) frequencies.set(row.length, (frequencies.get(row.length) ?? 0) + 1);
    const modal = rows.reduce(
      (width, row) => (frequencies.get(row.length) ?? 0) > (frequencies.get(width) ?? 0) ? row.length : width,
      0,
    );
    const consistent = frequencies.get(modal) ?? 0;
    // A comma in a single-column tab file ("1,5" in a .tsv) is a decimal
    // comma, not a separator: splitting on it would widen every data row
    // past the one-field header. When the preferred delimiter reads every
    // sampled row as one field and the comma-split rows rejoin into
    // decimal-comma numbers, the comma is not a delimiter here — but only
    // with heading evidence: the first preferred row must be a one-field
    // text heading, not itself a decimal-comma number. Without that
    // evidence a headerless numeric comma file ("1,2\n3,4") is two comma
    // columns, not decimal commas, and must keep the comma delimiter.
    if (delimiter === "," && preferred !== "," && modal >= 2) {
      const preferredRows = readDelimited(text, preferred, 10);
      const singleColumn = preferredRows.length >= 2 && preferredRows.every((r) => r.length === 1);
      const firstCell = preferredRows[0]?.[0] ?? "";
      const headed =
        firstCell !== "" && parseCell(firstCell) === null && decimalCommaToPoint(firstCell) === firstCell;
      const decimalRows = rows.filter((r) => r.length === modal);
      if (
        singleColumn &&
        headed &&
        decimalRows.length > 0 &&
        decimalRows.every((r) => decimalCommaToPoint(r.join(",")) !== r.join(","))
      )
        continue;
    }
    if (modal >= 2 && (consistent > bestCount || (consistent === bestCount && modal > bestWidth))) {
      bestCount = consistent;
      bestWidth = modal;
      best = delimiter;
    }
  }
  if (allowWhitespace && bestCount === 0) {
    const rows = readDelimited(text, " ", 10).map((row) => row.filter((cell) => cell !== ""));
    if (rows.every((row) => row.length === rows[0]?.length) && looksLikeNumericTable(rows)) return " ";
  }
  return best;
}

// ── .xlsx ────────────────────────────────────────────────────────────────
// A workbook is a ZIP of XML parts. Only the parts an import needs are read:
// xl/workbook.xml (sheet names, in order), xl/workbook.xml.rels (each
// sheet's part), xl/sharedStrings.xml, xl/styles.xml (date formats) and the
// first worksheet's sheetData. The XML here is regular — attributes, text,
// no nesting inside a row — so small targeted scans do, with no DOM.

const decodeEntities = (s: string): string =>
  s.replace(/&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g, (m, body: string) => {
    if (body === "amp") return "&";
    if (body === "lt") return "<";
    if (body === "gt") return ">";
    if (body === "quot") return '"';
    if (body === "apos") return "'";
    const code = body.startsWith("#x") ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
    // String.fromCodePoint throws (RangeError) on out-of-range code
    // points and lone surrogates — a malformed entity such as
    // &#x110000; or &#xD800; must not crash the import, so the entity
    // is left as-is instead.
    if (!Number.isFinite(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return m;
    return String.fromCodePoint(code);
  });

/** Cell text with CDATA unwrapped (seq 769): a `<![CDATA[…]]>` section's
 *  content is literal — never entity-decoded — and becomes the cell text
 *  exactly as Excel shows it (`<![CDATA[a &amp; <b>]]>` reads "a &amp; <b>"),
 *  the same rule the .pzfx reader applies (Issue 55). Text outside CDATA
 *  still entity-decodes. An unterminated section is left to the entity
 *  decode (the surrounding scans refuse truncated parts themselves). */
const decodeXmlText = (s: string): string => {
  if (!s.includes("<![CDATA[")) return decodeEntities(s);
  let out = "";
  let i = 0;
  for (;;) {
    const start = s.indexOf("<![CDATA[", i);
    if (start < 0) return out + decodeEntities(s.slice(i));
    const end = s.indexOf("]]>", start + 9);
    if (end < 0) return out + decodeEntities(s.slice(i));
    out += decodeEntities(s.slice(i, start)) + s.slice(start + 9, end);
    i = end + 3;
  }
};

/** The value of attribute `name` in a tag's attribute text, if present.
 *  The name is anchored to the start of the text or to whitespace, so an
 *  attribute whose name merely ends in `name` (e.g. `spans="1:3"` when
 *  looking for `s`) never matches. The two patterns per name (double- and
 *  single-quoted) are compiled once and cached: `attrOf` runs per cell
 *  (`r`, `t`, sometimes `s`), so rebuilding them per call cost ~25% of a
 *  500k-row import. Names come only from this module's own call sites.
 *  Neither pattern has flags, so `exec` always scans from the start and
 *  reuse across calls is stateless. */
const attrPatterns = new Map<string, readonly [RegExp, RegExp]>();
const attrOf = (attrs: string, name: string): string | undefined => {
  let pair = attrPatterns.get(name);
  if (pair === undefined) {
    pair = [
      new RegExp(`(?:^|\\s)${name}\\s*=\\s*"([^"]*)"`),
      new RegExp(`(?:^|\\s)${name}\\s*=\\s*'([^']*)'`),
    ];
    attrPatterns.set(name, pair);
  }
  return pair[0].exec(attrs)?.[1] ?? pair[1].exec(attrs)?.[1];
};

/** A spreadsheet column letter ("A", "AA") as a 0-based index. */
const columnIndex = (letters: string): number => {
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
};

/** How many `<tag…` opens `xml` declares (self-closing ones included).
 *  Compared against how many the row/cell/string scans actually match:
 *  a truncated or corrupt part (a row or cell that opens and never
 *  closes) matches fewer than it declares, and the tail must refuse
 *  loudly instead of importing the matched prefix as if it were the
 *  whole sheet — the partial import used to claim success with rows
 *  silently missing (L5: a sheet cut at 60% imported 601 of 1,001
 *  rows with no note at all). The lookahead keeps `<col`/`<cols>`
 *  from counting as cells and `<sheetData>` from counting as strings. */
const countTags = (xml: string, re: RegExp): number => {
  let n = 0;
  for (const _ of xml.matchAll(re)) n++;
  return n;
};

/** One XML part with comments stripped and CDATA sections replaced by
 *  their entity-escaped text, so every scan below (matched and declared
 *  alike, see countTags) sees the same document. Tag-shaped text inside
 *  a comment or CDATA (`<t><![CDATA[<si>]]></t>`, `<!-- <row> -->`) is
 *  character data, not markup: counted raw it inflated the declared
 *  row/cell/string counts and a valid workbook hard-refused as
 *  "truncated or corrupt", while a comment holding a whole
 *  `<row>…</row>` imported as a phantom row. Escaping (not stripping)
 *  CDATA keeps its text: the `<t>` reads decode the entities back to
 *  the literal, fixing the garbled CDATA text too. One left-to-right
 *  pass, so a comment marker inside CDATA (or vice versa) stays text.
 *  Parts with nothing to sanitize (Excel-written files) pass through
 *  untouched — no copy of a large sheet.
 *
 *  Sweep 134: a processing instruction whose data holds markup
 *  (`<?p <row …> ?>`) is not character data either — copied verbatim,
 *  the row/cell scans read its contents as phantom rows, with matched
 *  and declared counts agreeing. Such a PI is stripped; a PI with no
 *  `<` in its data (the `<?xml …?>` declaration every part carries)
 *  cannot hold markup, so the common part still passes through with
 *  no copy.
 *
 *  Sweep 135: a markup declaration is the same hole one construct
 *  over. `<!DOCTYPE worksheet [ <!ENTITY x "<row>…</row>"> ]>` (or a
 *  `<![INCLUDE[…]]>` conditional section) passed verbatim and both
 *  scans read the entity value as a real row. Real Excel parts carry
 *  no declaration at all — in XML, `<!` opens only a comment, a CDATA
 *  section, or a declaration — so a declaration refuses the workbook
 *  by name. A declaration-shaped string inside a comment, CDATA
 *  section, or PI is that construct's text and is consumed with it,
 *  never refused.
 *
 *  Index-of scan, not a regex: a part full of unterminated markers
 *  must not make the sanitizer quadratic on crafted input. An
 *  unterminated comment/CDATA/PI refuses the workbook by name:
 *  leaving the rest raw (the previous behaviour) let the scans below
 *  read the trailing markup as real rows — a phantom row out of a
 *  comment the file never closed, with matched and declared counts
 *  agreeing because both scans saw the same unsanitized text. */
const sanitizeXmlPart = (xml: string): string => {
  let comment = xml.indexOf("<!--");
  let cdata = xml.indexOf("<![CDATA[");
  let pi = xml.indexOf("<?");
  let decl = xml.indexOf("<!");
  // Null until the first transformation: the common part (a plain
  // `<?xml …?>` and markup) returns untouched, with no copy.
  let parts: string[] | null = null;
  let i = 0;
  const transform = (at: number, replacement: string, end: number) => {
    if (parts === null) parts = [xml.slice(0, at), replacement];
    else parts.push(xml.slice(i, at), replacement);
    i = end;
  };
  const keep = (end: number) => {
    if (parts !== null) parts.push(xml.slice(i, end));
    i = end;
  };
  for (;;) {
    // The earliest construct wins; a comment/CDATA start ties with the
    // declaration scan at the same `<!`, so declarations are considered
    // last and only win when nothing else starts there.
    let at = -1;
    let kind: "comment" | "cdata" | "pi" | "decl" | null = null;
    for (const [candidate, name] of [
      [comment, "comment"],
      [cdata, "cdata"],
      [pi, "pi"],
      [decl, "decl"],
    ] as const) {
      if (candidate >= 0 && (at < 0 || candidate < at)) {
        at = candidate;
        kind = name;
      }
    }
    if (kind === null) break;
    if (kind === "pi") {
      const end = xml.indexOf("?>", at + 2);
      if (end < 0) throw new Error("This file isn't a valid .xlsx workbook — a processing instruction in one of its parts is unterminated.");
      // A PI is consumed whole: a comment marker in its data
      // (`<?p <!-- ?>`) is PI text, not a comment start — reading it
      // as one would strip through the next real comment's end and
      // delete the rows between. A PI holding markup is stripped,
      // not copied — its contents are not rows (sweep 134).
      if (xml.slice(at + 2, end).includes("<")) transform(at, "", end + 2);
      else keep(end + 2);
    } else if (kind === "comment") {
      const end = xml.indexOf("-->", at + 4);
      if (end < 0) throw new Error("This file isn't a valid .xlsx workbook — an XML comment in one of its parts is unterminated.");
      transform(at, "", end + 3);
    } else if (kind === "cdata") {
      const end = xml.indexOf("]]>", at + 9);
      if (end < 0) throw new Error("This file isn't a valid .xlsx workbook — a CDATA section in one of its parts is unterminated.");
      transform(
        at,
        xml
          .slice(at + 9, end)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;"),
        end + 3,
      );
    } else {
      const name = /^<!\[?([A-Za-z]+)/.exec(xml.slice(at, at + 24))?.[1] ?? "";
      throw new Error(
        `This file isn't a valid .xlsx workbook — one of its parts carries a markup declaration${name ? ` (<!${name} …>)` : ""}, which Excel parts never do.`,
      );
    }
    if (comment >= 0 && comment < i) comment = xml.indexOf("<!--", i);
    if (cdata >= 0 && cdata < i) cdata = xml.indexOf("<![CDATA[", i);
    if (pi >= 0 && pi < i) pi = xml.indexOf("<?", i);
    if (decl >= 0 && decl < i) decl = xml.indexOf("<!", i);
  }
  // Widened: TS narrows `parts` to null here because only the closures
  // above assign it.
  const readParts = (): string[] | null => parts;
  const out = readParts();
  return out === null ? xml : out.join("") + xml.slice(i);
};

/** "B3" → { col: 1, row: 2 } (0-based). Cell refs are uppercase in
 *  Excel-written files; lowercase ones (some generators) name the same
 *  column, so they are read at their column too instead of falling back
 *  to sequential placement. */
const cellRef = (ref: string): { col: number; row: number } | null => {
  const m = /^([A-Za-z]+)(\d+)$/.exec(ref);
  return m ? { col: columnIndex(m[1].toUpperCase()), row: parseInt(m[2], 10) - 1 } : null;
};

/** Excel's built-in date/time number-format ids (14–22, 27–36, 45–47). */
const DATE_BUILTIN_FMT_IDS = new Set([
  14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 45, 46, 47,
]);

/** Whether a custom format code is a date/time one: it carries date or time
 *  tokens (year, month, day, hour, minute, second) outside of literal
 *  text. Number formats never do — but a raw test sees the date letters
 *  hiding inside literals: the `d` in `[Red]`, the `m` in `"nM"` or
 *  `[$CHF]`, the `s` in `"mg/mL"`. So everything that is literal text,
 *  not a format token, is stripped first: quoted literals (`"nM"`),
 *  backslash escapes (`\m`), `_x` spacing and `*x` fill (each consumes
 *  the next character), and bracketed colour / currency / locale tokens
 *  (`[Red]`, `[$USD-409]`, `[DBNum1]`). Elapsed-time brackets (`[h]`,
 *  `[hh]`, `[m]`, `[mm]`, `[s]`, `[ss]`) ARE date/time tokens, so they
 *  stay, as the letters. The code arrives as written in styles.xml, so
 *  XML entities are decoded first: real Excel writes the quotes as
 *  `&quot;` (`formatCode="0.0 &quot;nM&quot;"`), and without decoding
 *  the quote-strip below sees nothing to strip. */
const isDateFormatCode = (code: string): boolean => {
  const stripped = decodeEntities(code)
    .replace(/"[^"]*"/g, "")
    .replace(/"[^"]*$/g, "")
    .replace(/\\./g, "")
    .replace(/_./g, "")
    .replace(/\*./g, "")
    .replace(/\[([hms]{1,2})\]/gi, "$1")
    .replace(/\[[^\]]*\]/g, "");
  return /y{1,4}|m{1,2}|d{1,2}|h{1,2}|s{1,2}/i.test(stripped);
};

/** An Excel date serial as an ISO date ("2026-01-09", or "2026-01-09 14:30"
 *  when it carries a time, with ":45" seconds when it carries those too —
 *  rounding to whole minutes used to drop up to 30 seconds). Keep the raw
 *  serial for Excel's fictitious February 29, 1900 and values outside the
 *  supported Date range. */
export function excelSerialToIso(serial: number, date1904 = false): string {
  const totalSeconds = Math.round(serial * 24 * 60 * 60);
  let epoch = Date.UTC(1899, 11, 30);
  if (date1904) {
    epoch = Date.UTC(1904, 0, 1);
  } else {
    const day = Math.floor(totalSeconds / (24 * 60 * 60));
    if (day === 60) return String(serial);
    if (day < 60) epoch = Date.UTC(1899, 11, 31);
  }
  const d = new Date(epoch + totalSeconds * 1000);
  if (!Number.isFinite(d.getTime())) return String(serial);
  const pad = (n: number) => String(n).padStart(2, "0");
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
  if (totalSeconds % (24 * 60 * 60) === 0) return date;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return d.getUTCSeconds() === 0 ? `${date} ${time}` : `${date} ${time}:${pad(d.getUTCSeconds())}`;
}

/** Whether `xml` holds a complete `<tag>…</tag>` (or a self-closing
 *  `<tag/>`): a part truncated inside an otherwise valid ZIP would
 *  otherwise import as a silently shorter sheet (fuzz/xlsx-roundtrip). */
const xmlPartComplete = (xml: string, tag: string): boolean =>
  new RegExp(`</${tag}\\s*>`).test(xml) || new RegExp(`<${tag}\\b[^>]*\\/>`).test(xml);

/** The largest decompressed size one ZIP entry may reach on import. A
 *  crafted .xlsx/.prism entry can decompress to gigabytes from a few KB
 *  compressed; reading it whole would OOM the webview mid-import. The cap
 *  is enforced by streaming (`readZipEntryTextCapped` in zip-capped.ts):
 *  the declared size is only a fast path — the stream refuses the moment
 *  the running decompressed byte count passes the cap, so a forged header
 *  cannot drive unbounded decompression (F3, seq 689). */
export const MAX_ZIP_ENTRY_BYTES = 256 * 1024 * 1024;

/** One ZIP part as text, or null when absent. Throws when the entry's
 *  declared (or actual, streamed) decompressed size passes `maxBytes`
 *  (default MAX_ZIP_ENTRY_BYTES). The `maxBytes` parameter exists for the
 *  tests, so a zip bomb can be proved refused without a 256 MiB fixture. */
export async function readZipPartText(
  zip: JSZip,
  path: string,
  maxBytes: number = MAX_ZIP_ENTRY_BYTES,
): Promise<string | null> {
  try {
    return await readZipEntryTextCapped(zip, path, maxBytes);
  } catch (err) {
    if (err instanceof ZipEntryTooLargeError)
      throw new Error(
        `This file holds a part (“${path}”) that expands past ${Math.round(maxBytes / (1024 * 1024))} MB — refusing to read it.`,
      );
    throw err;
  }
}

export interface XlsxSheet {
  /** The sheet's name, as the workbook lists it. */
  name: string;
  /** Its rows of cell strings ("" = empty), in file order. */
  rows: string[][];
}

/** A .xlsx file's first sheet, with the names of any further sheets (which
 *  are not imported — one file, one table). Throws when the bytes aren't a
 *  workbook Titer can read. */
interface XlsxWorkbookContext {
  sheets: { name: string; rid: string | undefined }[];
  date1904: boolean;
  readPart: (path: string) => Promise<string | null>;
  sheetPath: (index: number) => string | null;
  sharedStrings: string[];
  dateStyles: Set<number>;
}

async function loadXlsxWorkbook(bytes: Uint8Array, loadData = true): Promise<XlsxWorkbookContext> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(bytes);
  } catch {
    throw new Error("This file isn't a valid .xlsx workbook.");
  }
  // Every part is sanitized once, here, before any scan reads it
  // (completeness, matched and declared counts alike — see
  // sanitizeXmlPart). Attribute values cannot hold comments or CDATA,
  // so no part loses information the scans below use.
  const readPart = async (path: string): Promise<string | null> => {
    const text = await readZipPartText(zip, path);
    return text === null ? null : sanitizeXmlPart(text);
  };
  const workbook = await readPart("xl/workbook.xml");
  if (workbook === null) throw new Error("This file isn't a valid .xlsx workbook — it has no workbook.");
  if (/<workbook[\s>]/.test(workbook) && !xmlPartComplete(workbook, "workbook"))
    throw new Error("This file isn't a valid .xlsx workbook — its workbook part is truncated.");
  const properties = /<workbookPr\b([^>]*?)\/?>/.exec(workbook)?.[1] ?? "";
  const dateSystem = attrOf(properties, "date1904");
  const date1904 = dateSystem === "1" || dateSystem === "true";
  // Sheet names, in workbook order, with their relationship ids.
  const sheets: { name: string; rid: string | undefined }[] = [];
  for (const m of workbook.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const name = attrOf(m[1], "name");
    // Sheet names arrive entity-escaped (`A &amp; B`); decode them like
    // every other string this reader returns, or the name comes back
    // with its escapes still in it.
    if (name !== undefined) sheets.push({ name: decodeEntities(name), rid: attrOf(m[1], "r:id") });
  }
  if (sheets.length === 0) throw new Error("This .xlsx file has no sheets to import.");
  // Relationship id → part, from xl/workbook.xml.rels.
  const rels = await readPart("xl/_rels/workbook.xml.rels");
  const targets = new Map<string, string>();
  if (rels !== null) {
    for (const m of rels.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
      const id = attrOf(m[1], "Id");
      const target = attrOf(m[1], "Target");
      if (id !== undefined && target !== undefined) targets.set(id, target.replace(/^\//, ""));
    }
  }
  // The worksheet parts in the order the sheets list them (the rels map
  // first; a workbook without rels falls back to sheet1, sheet2…).
  const worksheetFiles = Object.keys(zip.files)
    .filter((p) => /^xl\/worksheets\/sheet\d+\.xml$/.test(p))
    .sort((a, b) => parseInt(a.match(/\d+/)![0], 10) - parseInt(b.match(/\d+/)![0], 10));
  const sheetPath = (index: number): string | null => {
    const rid = sheets[index].rid;
    if (rid !== undefined) {
      const target = targets.get(rid);
      if (target !== undefined) return target.startsWith("xl/") ? target : `xl/${target}`;
    }
    return worksheetFiles[index] ?? null;
  };

  const sharedStrings: string[] = [];
  const dateStyles = new Set<number>();
  if (!loadData) return { sheets, date1904, readPart, sheetPath, sharedStrings, dateStyles };

  // Shared strings: each <si>'s text is all its <t> runs joined.
  const shared = await readPart("xl/sharedStrings.xml");
  if (shared !== null && /<sst[\s>]/.test(shared) && !xmlPartComplete(shared, "sst"))
    throw new Error("This file isn't a valid .xlsx workbook — its shared strings part is truncated.");
  if (shared !== null) {
    for (const m of shared.matchAll(/<si(?:\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/si>)/g)) {
      const body = (m[1] ?? "").replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
      let text = "";
      for (const t of body.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) text += decodeXmlText(t[1] ?? "");
      sharedStrings.push(text);
    }
    const declaredStrings = countTags(shared, /<si(?=[\s/>])/g);
    if (declaredStrings !== sharedStrings.length)
      throw new Error(
        "This .xlsx file is truncated or corrupt — its shared strings end mid-string, so the text cells can't be read reliably. Re-save the workbook, then try again.",
      );
  }

  // Styles: each cellXfs <xf>'s numFmtId, and any custom numFmt's code —
  // together they say which style indexes are date formats.
  const styles = await readPart("xl/styles.xml");
  if (styles !== null && /<styleSheet[\s>]/.test(styles) && !xmlPartComplete(styles, "styleSheet"))
    throw new Error("This file isn't a valid .xlsx workbook — its styles part is truncated.");
  if (styles !== null) {
    const custom = new Map<number, string>();
    for (const m of styles.matchAll(/<numFmt\b([^>]*?)\/?>/g)) {
      const id = attrOf(m[1], "numFmtId");
      const code = attrOf(m[1], "formatCode");
      if (id !== undefined && code !== undefined) custom.set(parseInt(id, 10), code);
    }
    const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(styles)?.[1] ?? "";
    let index = 0;
    for (const m of xfs.matchAll(/<xf\b([^>]*?)\/?>/g)) {
      const fmtId = parseInt(attrOf(m[1], "numFmtId") ?? "0", 10);
      const customCode = custom.get(fmtId);
      if (DATE_BUILTIN_FMT_IDS.has(fmtId) || (customCode !== undefined && isDateFormatCode(customCode))) {
        dateStyles.add(index);
      }
      index++;
    }
  }

  return { sheets, date1904, readPart, sheetPath, sharedStrings, dateStyles };
}

async function readXlsxWorksheet(
  ctx: XlsxWorkbookContext,
  sheetIndex: number,
  label?: string,
): Promise<{ sheet: XlsxSheet; notes: string[] }> {
  const { sheets, date1904, readPart, sheetPath, sharedStrings, dateStyles } = ctx;
  const which = label ?? `sheet "${sheets[sheetIndex]!.name}"`;
  const path = sheetPath(sheetIndex);
  if (path === null) throw new Error(`This .xlsx file's ${which} couldn't be found.`);
  const sheetXml = await readPart(path);
  if (sheetXml === null) throw new Error(`This .xlsx file's ${which} couldn't be read.`);
  if (/<sheetData[\s>]/.test(sheetXml) && !xmlPartComplete(sheetXml, "sheetData"))
    throw new Error(`This file isn't a valid .xlsx workbook — its ${which} is truncated.`);

  // The sheet's rows. A cell's position comes from its `r` reference
  // ("B3"); one without it follows the previous cell. A missing row or
  // cell is blank, so sparse sheets read with their gaps intact. A
  // self-closing <row .../> is an empty row — it still occupies its
  // position, so the next row's cells don't shift up into it.
  const rows: string[][] = [];
  let errorCells = 0;
  let skippedRows = 0;
  let skippedCells = 0;
  let formulaCells = 0;
  let unresolvedStrings = 0;
  let duplicateRows = 0;
  let duplicateCells = 0;
  const seenRowIndexes = new Set<number>();
  let matchedRows = 0;
  let matchedCells = 0;
  for (const rowMatch of sheetXml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
    matchedRows++;
    const rowAttrs = rowMatch[1];
    const rowInner = rowMatch[2] ?? "";
    const rowRef = attrOf(rowAttrs, "r");
    // A row ref must be a positive integer (Excel rows start at 1). A
    // malformed one ("0", "abc", "") used to make `rows[rowIndex]`
    // undefined and throw TypeError on the first cell — fall back to the
    // next sequential row instead, so the cells survive in file order.
    // A ref at or past MAX_IMPORT_ROWS is skipped outright: expanding
    // `rows` out to it first would allocate unbounded arrays that
    // rowsToTable only truncates afterwards.
    const parsedRef =
      rowRef !== undefined && /^\d+$/.test(rowRef.trim()) ? parseInt(rowRef.trim(), 10) : NaN;
    const rowIndex = Number.isFinite(parsedRef) && parsedRef >= 1 ? parsedRef - 1 : rows.length;
    if (rowIndex >= MAX_IMPORT_ROWS) {
      // The row's cells are matched (counted for the truncation check
      // below) even though they are not imported — skipped is not lost.
      matchedCells += countTags(rowInner, /<c(?=[\s/>])/g);
      skippedRows++;
      continue;
    }
    while (rows.length <= rowIndex) rows.push([]);
    const row = rows[rowIndex];
    // A repeated row number writes into the row already read, merging
    // its cells over the earlier ones (cells it doesn't mention keep
    // the earlier values). The values stay as they fell out, but the
    // merge is named below instead of passing silently — every other
    // anomaly in this reader earns a note.
    if (seenRowIndexes.has(rowIndex)) duplicateRows++;
    else seenRowIndexes.add(rowIndex);
    const seenCols = new Set<number>();
    let nextCol = 0;
    for (const cellMatch of rowInner.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      matchedCells++;
      const cellAttrs = cellMatch[1];
      const inner = cellMatch[2] ?? "";
      const ref = attrOf(cellAttrs, "r");
      const at = ref !== undefined ? cellRef(ref) : null;
      const col = at !== null ? at.col : nextCol;
      nextCol = col + 1;
      // A cell ref at or past MAX_IMPORT_COLUMNS is skipped before the
      // row is padded out to it — the same unbounded-allocation hazard
      // as rows (e.g. XFD1048576 would pad the row to 16,384 cells).
      if (col >= MAX_IMPORT_COLUMNS) {
        skippedCells++;
        continue;
      }
      // A repeated cell reference in one row element overwrites the
      // earlier cell (last value kept, named below). Padding blanks
      // from `while` below are not writes, so only this set counts.
      if (seenCols.has(col)) duplicateCells++;
      else seenCols.add(col);
      while (row.length <= col) row.push("");
      const type = attrOf(cellAttrs, "t");
      const cached = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1];
      const value = cached ?? "";
      // A formula with no cached value (generators that write formulas
      // without calculating them) has nothing to import; count it so
      // the blank is named in the notes instead of passing silently.
      // An empty or whitespace-only <v></v> is the same missing cache
      // as no <v> at all — except t="str", where an empty <v> is a
      // legitimate cached empty string, and t="e", which already gets
      // the formula-error note.
      let formulaCounted = false;
      if (
        /<f[\s/>]/.test(inner) &&
        type !== "e" &&
        (cached === undefined || (cached.trim() === "" && type !== "str"))
      ) {
        formulaCells++;
        formulaCounted = true;
      }
      if (type === "s") {
        // The ref must be a plain decimal index (pretty-print padding
        // aside): parseInt alone would silently truncate spellings like
        // "2.9" or "2abc" to index 2 and import the wrong string.
        const ref = value.trim();
        const idx = /^\d+$/.test(ref) ? parseInt(ref, 10) : NaN;
        if (Number.isFinite(idx) && idx < sharedStrings.length) {
          row[col] = sharedStrings[idx];
        } else {
          row[col] = "";
          // A formula cell already counted above ("no cached value")
          // must not be named a second time as a bad string reference.
          if (!formulaCounted) unresolvedStrings++;
        }
      } else if (type === "inlineStr" || type === "str") {
        // <rPh> phonetic-guide runs are pronunciation, not the visible
        // string — strip them first, as the shared-strings parser does.
        const clean = inner.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
        let text = "";
        for (const t of clean.matchAll(/<t\b[^>]*?(?:\/>|>([\s\S]*?)<\/t>)/g)) text += decodeXmlText(t[1] ?? "");
        row[col] = text === "" ? decodeXmlText(value) : text;
      } else if (type === "b") {
        // Only the spellings OOXML writers emit (1/0, true/false) become
        // TRUE/FALSE; anything else (empty, garbage) stays blank rather
        // than inventing a FALSE the file never stated. Trim first, as
        // the numeric branch does: a pretty-printed <v>\n 1 \n</v> is
        // still the boolean 1, not a blank.
        const v = value.trim().toLowerCase();
        row[col] = v === "1" || v === "true" ? "TRUE" : v === "0" || v === "false" ? "FALSE" : "";
      } else if (type === "e") {
        // A formula error (#DIV/0!…) has no value to import.
        row[col] = "";
        errorCells++;
      } else {
        // A number — or a date serial, when its style says so.
        const style = attrOf(cellAttrs, "s");
        const serial = Number(value);
        row[col] =
          style !== undefined &&
          dateStyles.has(parseInt(style, 10)) &&
          value.trim() !== "" &&
          Number.isFinite(serial)
            ? excelSerialToIso(serial, date1904)
            : value.trim();
      }
    }
  }
  // Truncated/corrupt sheet: fewer rows (or cells) matched than the
  // sheet declares — a <row>/<c> opens and never closes. Importing the
  // matched prefix would silently drop the tail (see countTags). One
  // combined scan counts both (the row scan above already paid one).
  let declaredRows = 0;
  let declaredCells = 0;
  for (const m of sheetXml.matchAll(/<row(?=[\s/>])|<c(?=[\s/>])/g)) {
    if (m[0].length === 4) declaredRows++;
    else declaredCells++;
  }
  if (matchedRows !== declaredRows || matchedCells !== declaredCells)
    throw new Error(
      "This .xlsx file is truncated or corrupt — its sheet data ends mid-row, so the later rows can't be read. Re-save the workbook, then try again.",
    );
  const notes: string[] = [];
  if (skippedRows > 0)
    notes.push(
      `${skippedRows} row${skippedRows === 1 ? "" : "s"} past row ${MAX_IMPORT_ROWS.toLocaleString()} ${skippedRows === 1 ? "was" : "were"} not imported.`,
    );
  if (skippedCells > 0)
    notes.push(
      `${skippedCells} cell${skippedCells === 1 ? "" : "s"} past column ${MAX_IMPORT_COLUMNS} ${skippedCells === 1 ? "was" : "were"} not imported.`,
    );
  if (errorCells > 0)
    notes.push(
      `${errorCells} cell${errorCells === 1 ? "" : "s"} held a formula error and ${errorCells === 1 ? "was" : "were"} left blank.`,
    );
  if (formulaCells > 0)
    notes.push(
      `${formulaCells} cell${formulaCells === 1 ? "" : "s"} held a formula with no cached value and ${formulaCells === 1 ? "was" : "were"} left blank — the file was saved without calculated results (open and re-save it in a spreadsheet to embed them).`,
    );
  if (unresolvedStrings > 0)
    notes.push(
      `${unresolvedStrings} cell${unresolvedStrings === 1 ? "" : "s"} referenced a shared string that isn't in the file and ${unresolvedStrings === 1 ? "was" : "were"} left blank.`,
    );
  if (duplicateRows > 0)
    notes.push(
      `${duplicateRows} row${duplicateRows === 1 ? "" : "s"} repeated a row number that was already read — its cells were merged into the earlier row, with later values kept where both rows named the same cell.`,
    );
  if (duplicateCells > 0)
    notes.push(
      `${duplicateCells} cell${duplicateCells === 1 ? "" : "s"} repeated a cell reference already read in its row — the last value was kept.`,
    );
  return { sheet: { name: sheets[sheetIndex]!.name, rows }, notes };
}

/** A .xlsx file's first sheet, with the names of any further sheets (which
 *  are not imported — one file, one table). Throws when the bytes aren't a
 *  workbook Titer can read. */
export async function parseXlsx(bytes: Uint8Array): Promise<{
  sheet: XlsxSheet;
  otherSheets: string[];
  /** Notes about the read itself (formula errors left blank). */
  notes: string[];
}> {
  const ctx = await loadXlsxWorkbook(bytes, true);
  const { sheet, notes } = await readXlsxWorksheet(ctx, 0, "first sheet");
  return { sheet, otherSheets: ctx.sheets.slice(1).map((s) => s.name), notes };
}

/** List all decoded sheet names in an .xlsx workbook in workbook order. */
export async function listXlsxSheets(bytes: Uint8Array): Promise<string[]> {
  const ctx = await loadXlsxWorkbook(bytes, false);
  return ctx.sheets.map((s) => s.name);
}

/** Parse one specific sheet from an .xlsx workbook by exact name or 0-based index. */
export async function parseXlsxSheet(
  bytes: Uint8Array,
  selector: string | number,
): Promise<{
  sheet: XlsxSheet;
  allSheets: string[];
  notes: string[];
}> {
  const ctx = await loadXlsxWorkbook(bytes, true);
  const allSheets = ctx.sheets.map((s) => s.name);
  let index = -1;
  if (typeof selector === "number") {
    if (!Number.isInteger(selector) || selector < 0 || selector >= ctx.sheets.length) {
      throw new Error(
        `Sheet index ${selector} is out of range. Available sheets: ${allSheets.join(", ")}.`,
      );
    }
    index = selector;
  } else {
    index = ctx.sheets.findIndex((s) => s.name === selector);
    if (index < 0) {
      throw new Error(
        `Sheet "${selector}" was not found in this workbook. Available sheets: ${allSheets.join(", ")}.`,
      );
    }
  }
  const { sheet, notes } = await readXlsxWorksheet(ctx, index, index === 0 ? "first sheet" : undefined);
  return { sheet, allSheets, notes };
}

/** Parse multiple sheets (all, or a subset in workbook order) in one ZIP pass. */
export async function parseXlsxSheets(
  bytes: Uint8Array,
  selectedNames?: readonly string[],
): Promise<{
  sheets: XlsxSheet[];
  skipped: string[];
  notes: string[];
}> {
  // An empty selection is a caller error, not an empty success (sweep 173 B5).
  if (selectedNames !== undefined && selectedNames.length === 0) {
    throw new Error("No sheets were selected to parse.");
  }
  const ctx = await loadXlsxWorkbook(bytes, true);
  const available = new Set(ctx.sheets.map((s) => s.name));
  const wanted = selectedNames ? new Set(selectedNames) : available;
  const skipped = selectedNames
    ? [...new Set(selectedNames.filter((n) => !available.has(n)))]
    : [];
  const sheets: XlsxSheet[] = [];
  const notes: string[] = [];
  const dupSelected = selectedNames
    ? [...new Set(selectedNames.filter((n, i) => selectedNames.indexOf(n) !== i))]
    : [];
  if (dupSelected.length > 0)
    notes.push(`Sheet name(s) selected more than once, parsed once: ${dupSelected.join(", ")}.`);
  const dupWorkbook = [...available].filter(
    (n) => ctx.sheets.filter((sh) => sh.name === n).length > 1,
  );
  if (dupWorkbook.length > 0)
    notes.push(
      `Workbook holds duplicate sheet name(s) (${dupWorkbook.join(", ")}); every sheet with a selected name was parsed.`,
    );
  if (selectedNames && skipped.length > 0)
    notes.push(`Selected sheet(s) not in this workbook: ${skipped.join(", ")}.`);

  for (let i = 0; i < ctx.sheets.length; i++) {
    const name = ctx.sheets[i]!.name;
    if (!wanted.has(name)) continue;
    const res = await readXlsxWorksheet(ctx, i, i === 0 ? "first sheet" : undefined);
    sheets.push(res.sheet);
    for (const note of res.notes) notes.push(`[${name}] ${note}`);
  }
  if (selectedNames && sheets.length === 0) {
    throw new Error(
      `None of the selected sheets (${[...wanted].join(", ")}) exist in this workbook. Available sheets: ${ctx.sheets.map((sh) => sh.name).join(", ")}.`,
    );
  }
  return { sheets, skipped, notes };
}

// ── Rows → a table ───────────────────────────────────────────────────────

export interface TabularTable {
  tableType: TableType;
  data: TableData;
  /** What the importer assumed, in plain language — shown to the user. */
  notes: string[];
}

/** At most this many rows / columns come across. Prism documents up to
 *  2,048 dataset columns and a memory/disk-based row limit (Prism user
 *  guide, "Data table limits"); Titer matches the column limit exactly
 *  and guards rows at one million — large enough for any lab export,
 *  small enough that the grid never chokes on an unbounded file. Beyond
 *  either cap the file is truncated and the note says so (the UI notice
 *  and the MCP result both carry the notes), never silently. */
export const MAX_IMPORT_ROWS = 1_000_000;
export const MAX_IMPORT_COLUMNS = 2_048;
/** The largest delimited-text input parsed at all (characters): past this
 *  the file is refused before `parseDelimited` builds its rows in memory. */
export const MAX_IMPORT_CHARS = 64 * 1024 * 1024;

/** A column name as the grid can hold it: trimmed, no ":" (which would
 *  split it into a group), no line breaks. */
const cleanColumnName = (name: string): string => name.trim().replace(/:/g, "-").replace(/\s+/g, " ").slice(0, 100);

/** First-column headers that name a time axis (a kinetic read's time
 *  values, optionally with a unit: "Time (s)", "Seconds", "Min"). The
 *  importer reads such a column as the X values of an XY table (seq 606)
 *  — the unit in parens/brackets is stripped before matching. */
const TIME_COLUMN_HEADERS = new Set([
  "time",
  "times",
  "elapsed",
  "elapsed time",
  "timepoint",
  "timepoints",
  "time point",
  "time points",
  "second",
  "seconds",
  "sec",
  "secs",
  "minute",
  "minutes",
  "min",
  "mins",
  "hour",
  "hours",
  "hr",
  "hrs",
  "day",
  "days",
  "week",
  "weeks",
  "month",
  "months",
  "year",
  "years",
]);

/** Display labels for the table types, for the importer's notes. */
const TABLE_TYPE_LABELS: Record<TableType, string> = {
  column: "Column",
  xy: "XY",
  grouped: "Grouped",
  nested: "Nested",
  multiple: "Multiple variables",
  contingency: "Contingency",
  survival: "Survival",
  "parts-of-whole": "Parts of whole",
};

/** Rows of cell strings as a Titer table. Throws when there is nothing to
 *  import. `source` names the file in the error and the notes. `header`
 *  overrides the header-row reading: true reads the first row as column
 *  names, false reads it as data, undefined auto-detects (the Import
 *  dialog's "Column titles" choice, seq 429). `forcedTableType` overrides the
 *  table-type reading: the caller names the type (the MCP import's
 *  `table_type`), undefined auto-detects (a first column headed "X" makes
 *  an XY table — seq 606). `sniffTimeColumn` gates the time-column reading
 *  only: true (the Import dialog's default, seq 606) reads a first column
 *  headed "Time", "Seconds", … as the X values of an XY table; false (the
 *  MCP import, seq 612) leaves such a file a Column table — a time-course
 *  file needs a Column table for ANOVA as well as an XY table for
 *  regression, and the one-shot MCP import must not force the XY shape. */
export function rowsToTable(rows: string[][], source: string, header?: boolean, forcedTableType?: TableType, sniffTimeColumn = true): TabularTable {
  // Trailing empty rows and columns are the file's padding, not data.
  // Empty rows anywhere are dropped (a blank line in the file is not a
  // data row) — counted so the drop is reported in the notes below,
  // never silent: an interior empty row's position is lost either way.
  let grid = rows.filter((row) => row.some((c) => c !== ""));
  const droppedEmptyRows = rows.length - grid.length;
  while (grid.length && grid[grid.length - 1].every((c) => c === "")) grid.pop();
  if (grid.length === 0) throw new Error(`“${source}” has no data to import.`);
  // A plain loop, not Math.max(...lengths): spreading 200k rows onto the
  // call stack throws RangeError before the MAX_IMPORT_ROWS truncation
  // below ever runs.
  let width = 0;
  for (const r of grid) if (r.length > width) width = r.length;
  let lastCol = width - 1;
  while (lastCol > 0 && grid.every((r) => (r[lastCol] ?? "") === "")) lastCol--;
  width = lastCol + 1;
  if (width === 0) throw new Error(`“${source}” has no data to import.`);
  grid = grid.map((r) => r.slice(0, width));
  const notes: string[] = [];
  if (droppedEmptyRows > 0)
    notes.push(
      `${droppedEmptyRows} empty row${droppedEmptyRows === 1 ? "" : "s"} ${droppedEmptyRows === 1 ? "was" : "were"} skipped.`,
    );
  if (grid.length > MAX_IMPORT_ROWS) {
    notes.push(
      `Only the first ${MAX_IMPORT_ROWS.toLocaleString()} rows were imported — the file has ${grid.length.toLocaleString()}.`,
    );
    grid = grid.slice(0, MAX_IMPORT_ROWS);
  }
  if (width > MAX_IMPORT_COLUMNS) {
    notes.push(`Only the first ${MAX_IMPORT_COLUMNS.toLocaleString()} columns were imported — the file has ${width}.`);
    grid = grid.map((r) => r.slice(0, MAX_IMPORT_COLUMNS));
    width = MAX_IMPORT_COLUMNS;
  }

  // Decimal commas ("1,5" from a semicolon locale file, a tab file, or
  // Titer's own comma-decimal CSV export): read them as decimal points
  // before any judgement below, or the values stay text `parseCell`
  // rejects — the header row then reads as data and no column is numeric.
  // The conversion is named in the notes, like every other judgement call.
  // The source first row is captured before conversion: when that row is
  // read as headings (explicitly, via `header`), the names the table
  // stores — and its row-title heading — keep the file's own spelling
  // ("1,5"), while body cells still normalize below.
  const sourceFirstRow = grid[0].slice();
  let decimalCommaCells = 0;
  let firstRowConverted = 0;
  grid = grid.map((r, ri) =>
    r.map((c) => {
      const converted = decimalCommaToPoint(c);
      if (converted !== c) {
        decimalCommaCells++;
        if (ri === 0) firstRowConverted++;
      }
      return converted;
    }),
  );

  // A header row: every non-empty cell text (no numbers — a blank cell is
  // a trailing delimiter, not data) with at least one number below it. A
  // year ("2024") is a number, so a header of years is read as data
  // instead — the values stay intact, only the names differ. `header`
  // overrides the reading when the caller knows (the Import dialog).
  const firstRow = grid[0];
  const headerRow =
    header ??
    (firstRow.some((c) => c !== "") &&
      firstRow.every((c) => c === "" || parseCell(c) === null) &&
      grid.slice(1).some((r) => r.some((c) => parseCell(c) !== null)));
  const body = headerRow ? grid.slice(1) : grid;
  if (body.length === 0) throw new Error(`“${source}” has column names but no data rows to import.`);
  // Heading cells keep their source spelling (above), so they are not
  // counted as cells read as a decimal point.
  if (headerRow) decimalCommaCells -= firstRowConverted;
  if (decimalCommaCells > 0)
    notes.push(
      `${decimalCommaCells} cell${decimalCommaCells === 1 ? "" : "s"} used a decimal comma and ${decimalCommaCells === 1 ? "was" : "were"} read as a decimal point.`,
    );
  if (headerRow) notes.push("The first row was read as column names.");

  // Ragged rows are padded with blanks (and named, so a short row is
  // visible rather than silently shifted).
  const ragged = body.filter((r) => r.length < width).length;
  if (ragged > 0)
    notes.push(
      `${ragged} row${ragged === 1 ? "" : "s"} had fewer cells than the header and ${ragged === 1 ? "was" : "were"} padded with blanks.`,
    );

  // The first column is row titles when it holds text: with a header row
  // it always is (the header's first cell names it); without one, when
  // another column holds numbers. A first column of numbers is data, not
  // titles — even headed "X", which is an XY table's X column, not titles.
  const firstColValues = body.map((r) => r[0] ?? "");
  const firstColText = firstColValues.every((c) => c === "" || parseCell(c) === null);
  const titlesColumn =
    width > 1 && firstColText && (headerRow || body.some((r) => r.slice(1).some((c) => parseCell(c) !== null)));
  const titleNames = titlesColumn ? firstColValues : body.map(() => "");
  const dataColumns = titlesColumn ? width - 1 : width;
  if (dataColumns < 1) throw new Error(`“${source}” has no data columns to import.`);
  if (titlesColumn) notes.push("The first column was read as row titles.");

  // Column names: the header's, or the table's own (A, B… / X, Y1…).
  // Duplicates and blanks take the next free name, so no column ever
  // loses its name to another.
  const headerNames = headerRow ? sourceFirstRow.slice(titlesColumn ? 1 : 0) : [];
  const xyFirst = headerRow && headerNames[0] !== undefined && headerNames[0].trim().toLowerCase() === "x";
  const fallbackName = (c: number): string => {
    if (xyFirst) return c === 0 ? "X" : `Y${c}`;
    let s = "";
    for (let n = c; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s;
    return s;
  };
  const taken = new Set<string>();
  const names: string[] = [];
  let namesAdjusted = false;
  for (let c = 0; c < dataColumns; c++) {
    const base = cleanColumnName(headerNames[c] ?? "") || fallbackName(c);
    let candidate = base;
    let n = 2;
    while (taken.has(candidate)) candidate = `${base} ${n++}`;
    names.push(candidate);
    taken.add(candidate);
    // A fallback name for a blank header cell is not an adjustment;
    // any other difference from the file's own heading is, and the
    // notes say so (the module reports every judgement call).
    if (headerRow && (headerNames[c] ?? "") !== "" && candidate !== (headerNames[c] ?? "")) namesAdjusted = true;
  }
  if (namesAdjusted)
    notes.push(
      "Some column names were adjusted to fit — duplicates numbered, and names trimmed, shortened, or rewritten without colons.",
    );

  // An XY table: the first data column is the X values — headed "X" (the
  // Prism shape), or a time column (a kinetic read's time axis, when the
  // caller sniffs time — the Import dialog does, seq 606; the MCP import
  // does not, seq 612), and holding numbers. `tableType` (the MCP import's
  // explicit choice) wins over the reading.
  const firstData = body.map((r) => r[titlesColumn ? 1 : 0] ?? "");
  const firstDataNumeric = firstData.some((c) => parseCell(c) !== null);
  const firstHeader = headerRow && headerNames[0] !== undefined ? headerNames[0].trim() : "";
  // A trailing unit in parens/brackets is not part of the name ("Time (s)"
  // is a time column; "Time" on its own is too).
  const firstHeaderBase = firstHeader
    .replace(/\s*[([].*?[\])]\s*$/, "")
    .trim()
    .toLowerCase();
  const isXHeader = firstHeader.toLowerCase() === "x";
  const isTimeHeader = sniffTimeColumn && TIME_COLUMN_HEADERS.has(firstHeaderBase);
  const isXY = headerRow && firstDataNumeric && (isXHeader || isTimeHeader);
  const tableType: TableType = forcedTableType ?? (isXY ? "xy" : "column");
  if (forcedTableType !== undefined) {
    notes.push(`Imported as a ${TABLE_TYPE_LABELS[forcedTableType]} table, as requested.`);
  } else if (isXY) {
    notes.push(
      isTimeHeader
        ? `The “${firstHeader}” column was read as the X values, so this is an XY table.`
        : "The “X” column was read as the X values, so this is an XY table.",
    );
  }

  const rowTitleHeader = headerRow && titlesColumn ? sourceFirstRow[0]?.trim() : "";
  const data: TableData = {
    columns: ["Title", ...names],
    ...(rowTitleHeader && rowTitleHeader !== "Title" ? { rowTitleHeader } : {}),
    rows: body.map((r, i) => {
      const row: (string | null)[] = [titleNames[i] === "" ? null : titleNames[i]];
      for (let c = 0; c < dataColumns; c++) {
        const value = r[(titlesColumn ? 1 : 0) + c] ?? "";
        row.push(value === "" ? null : value);
      }
      return row;
    }),
  };
  return { tableType, data, notes };
}

// ── Appending to an existing table ───────────────────────────────────────

/** The imported table appended to `existing`'s rows: only when the shapes
 *  match — same table type and the same number of data columns. Null
 *  otherwise, so the caller creates a new table instead of mangling one. */
export function mergeIntoTable(existing: TableData, existingType: TableType, imported: TabularTable): TableData | null {
  if (imported.tableType !== existingType) return null;
  if (imported.data.columns.length !== existing.columns.length) return null;
  // Sweep 122: adopt the imported row-title heading when the existing
  // table has none, or appending loses it; a differing existing heading
  // stays (the table's own name for its row titles wins).
  const rowTitleHeader = existing.rowTitleHeader ?? imported.data.rowTitleHeader;
  return {
    ...existing,
    ...(rowTitleHeader ? { rowTitleHeader } : {}),
    rows: [...existing.rows, ...imported.data.rows],
  };
}

// ── One entry point ──────────────────────────────────────────────────────

/** Options for the B1 import entry points (sweep 173): the multi-sheet
 *  Excel picker, the multi-grid plate reader, and the plate-map merge —
 *  libraries that shipped tested but unwired. All optional; omitted, the
 *  import reads as it always did except that a multi-grid plate file now
 *  imports every read (one column per grid) instead of the first grid
 *  alone. */
export interface ImportTabularOptions {
  /** .xlsx sheet names to import, one table each (workbook order).
   *  Omitted: the first sheet only, as before. */
  sheets?: string[];
  /** Plate-map file text (CSV/TSV grid of well assignments). When set,
   *  the reader file is pivoted through the map into an XY (dose) or
   *  Grouped table. */
  plateMapText?: string;
  /** The plate map's file name, for notes/errors. */
  plateMapName?: string;
  /** Plate-map output shape; omitted: XY when the map carries
   *  concentrations, Grouped otherwise. */
  plateOutputType?: "xy" | "grouped";
  /** Subtract the mean Blank well (default: when blanks exist). */
  plateSubtractBlanks?: boolean;
  /** Which detected plate grid the map reads (0-based, default 0). */
  plateGridIndex?: number;
  /** Reference grid subtracted per well (e.g. OD570 from OD450), for
   *  both the map merge and the multi-grid table's Net columns. */
  plateSubtractGridIndex?: number;
  /** Import every plate grid as its own column (default true when the
   *  file holds more than one grid; false keeps the first grid only). */
  plateMultiGrid?: boolean;
}

/** One imported table plus the name its source suggests (the sheet name
 *  for a multi-sheet workbook). */
export interface ImportedTabularTable extends TabularTable {
  suggestedName?: string;
}

/** Rows through the plate machinery: a plate-map merge when a map is
 *  attached, the multi-grid wide table when several grids are present,
 *  the one-row-per-well mapping for a single grid, or null when the rows
 *  are not a plate export at all. Shared by the one-shot import below;
 *  the Import dialog runs the same choices through computeImport. */
export function plateRowsToTable(
  rows: string[][],
  source: string,
  tableType: TableType | undefined,
  sniffTimeColumn: boolean,
  options: ImportTabularOptions,
): TabularTable | null {
  const grids = detectAllPlateGrids(rows);
  if (options.plateMapText !== undefined) {
    if (grids.length === 0)
      throw new Error(`“${source}” holds no microplate grid, so the plate map has nothing to merge with.`);
    const mapName = options.plateMapName ?? "plate map";
    const delimiter = detectDelimiter(options.plateMapText, mapName.toLowerCase().endsWith(".tsv") ? "\t" : ",");
    let map;
    try {
      map = parsePlateMapGrid(parseDelimited(options.plateMapText, delimiter, true));
    } catch (err) {
      throw new Error(`Couldn't read the plate map “${mapName}”: ${err instanceof Error ? err.message : String(err)}`);
    }
    const merged = mergePlateWithMap(rows, map, {
      subtractBlanks: options.plateSubtractBlanks,
      gridIndex: options.plateGridIndex,
      subtractGridIndex: options.plateSubtractGridIndex,
      outputType: options.plateOutputType,
    });
    if (tableType !== undefined && tableType !== merged.tableType)
      throw new Error(
        `The plate-map merge makes a ${merged.tableType === "xy" ? "XY" : "Grouped"} table, not ${tableType} — drop table_type or pick the matching plate output.`,
      );
    return {
      tableType: merged.tableType,
      data: merged.data,
      notes: [`Merged “${source}” with plate map “${mapName}”.`, ...merged.notes],
    };
  }
  if (grids.length > 1 && options.plateMultiGrid !== false) {
    const multi = applyMultiGridPlateToRows(rows, { subtractGridIndex: options.plateSubtractGridIndex });
    const table = rowsToTable(multi.rows, source, undefined, tableType, sniffTimeColumn);
    return { ...table, notes: [...multi.notes, ...table.notes] };
  }
  const plate = applyPlateToRows(rows);
  if (!plate.detection.isPlate) return null;
  const table = rowsToTable(plate.rows, source, undefined, tableType, sniffTimeColumn);
  return { ...table, notes: [...plate.notes, ...table.notes] };
}

/** A file's contents as one or more tables: several when `options.sheets`
 *  names several workbook sheets (one table per sheet, workbook order),
 *  one otherwise. Throws a user-facing message when the file can't be
 *  read or holds no data. */
export async function importTabularFileMulti(
  name: string,
  content: string | Uint8Array,
  tableType?: TableType,
  sniffTimeColumn = false,
  options: ImportTabularOptions = {},
): Promise<{ tables: ImportedTabularTable[]; notes: string[] }> {
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ext === "xlsx") {
    if (typeof content === "string") throw new Error(`“${name}” couldn't be read as an .xlsx file.`);
    if (options.sheets !== undefined && options.sheets.length > 1 && options.plateMapText !== undefined)
      throw new Error("A plate map merges with one sheet at a time — select a single sheet, or drop the plate map.");
    // Sweep 175 A1: omitted sheets means the first sheet only (as the
    // option documents). parseXlsxSheets(undefined) parses every sheet,
    // which made the MCP one-shot create a table per sheet while the
    // note below claimed the others were not imported. parseXlsx reads
    // sheet 0 by index (duplicate-name safe) and names the rest.
    const firstOnly = options.sheets === undefined ? await parseXlsx(content) : null;
    const parsed = firstOnly
      ? { sheets: [firstOnly.sheet], skipped: [] as string[], notes: firstOnly.notes }
      : await parseXlsxSheets(content, options.sheets);
    const tables: ImportedTabularTable[] = [];
    const notes: string[] = [...parsed.notes];
    if (firstOnly) {
      const other = firstOnly.otherSheets;
      if (other.length > 0)
        notes.push(
          `Sheet “${parsed.sheets[0]!.name}” was imported; ${other.length} other sheet${other.length === 1 ? "" : "s"} (${other.map((s) => `“${s}”`).join(", ")}) ${other.length === 1 ? "was" : "were"} not imported — pass sheets to import them.`,
        );
    } else if (parsed.sheets.length > 1) {
      notes.push(`Imported ${parsed.sheets.length} sheets (${parsed.sheets.map((s) => `“${s.name}”`).join(", ")}), one table each.`);
    }
    for (const sheet of parsed.sheets) {
      const plate = plateRowsToTable(sheet.rows, name, tableType, sniffTimeColumn, options);
      const table = plate ?? rowsToTable(sheet.rows, name, undefined, tableType, sniffTimeColumn);
      tables.push({ ...table, suggestedName: parsed.sheets.length > 1 ? sheet.name : undefined });
    }
    return { tables, notes };
  }
  if (options.sheets !== undefined)
    throw new Error(`“${name}” is not an .xlsx workbook, so sheets does not apply.`);
  if (typeof content !== "string") throw new Error(`“${name}” couldn't be read as a text file.`);
  // The delimiter is detected even for .csv: a semicolon file (Excel in a
  // comma-decimal locale) still ends in .csv, and a comma file detects as
  // comma anyway. Tab is preferred for .txt/.tsv — and for .dat/.prn, which
  // are the same text-table shape (a Prism .prn export is tab-delimited).
  // A .dat/.prn file with no other delimiter falls back to whitespace
  // separation (detectDelimiter's third argument) — the common Prism .dat
  // shape — and the fallback is reported in the notes, like every other
  // judgement call in this file.
  const isDatPrn = ext === "dat" || ext === "prn";
  const delimiter = detectDelimiter(
    content,
    ext === "tsv" || ext === "txt" || isDatPrn ? "\t" : ",",
    isDatPrn,
  );
  // Keep trailing empty rows: rowsToTable drops and notes them (the
  // parser's own pop would swallow the drop silently).
  const parsedRows = parseDelimited(content, delimiter, true);
  // A FlowJo stats table (TITER-460) is detected and mapped here too —
  // the one-shot path (MCP import-data-file, which never prompts) takes
  // the auto-detected mapping, and the metadata header is reported in
  // the notes (the dialog path lands it in an info sheet instead). A
  // plate map outranks it: the caller named the mapping explicitly.
  if (options.plateMapText === undefined) {
    const fj = applyFlowJoToRows(parsedRows, { enabled: true, layout: "wide", columns: [] });
    if (fj.detection.isFlowJo) {
      const table = rowsToTable(fj.rows, name, undefined, tableType, sniffTimeColumn);
      return { tables: [{ ...table, notes: [...fj.notes, ...table.notes] }], notes: [] };
    }
  }
  const plate = plateRowsToTable(parsedRows, name, tableType, sniffTimeColumn, options);
  if (plate) return { tables: [plate], notes: [] };
  const table = rowsToTable(parsedRows, name, undefined, tableType, sniffTimeColumn);
  return {
    tables: [{
      ...table,
      notes:
        delimiter === " "
          ? [...table.notes, "Values were separated by whitespace (spaces or tabs)."]
          : table.notes,
    }],
    notes: [],
  };
}

/** A file's contents as a table. `name` is the file's name (its extension
 *  picks the parser); `content` is its text (CSV/TXT/DAT/PRN) or bytes (.xlsx).
 *  `tableType` names the table type outright (the MCP import's `table_type`);
 *  undefined lets the importer read it from the file (seq 606). `sniffTimeColumn`
 *  defaults to false here — this is the MCP entry point (seq 612), so a time
 *  first column stays a Column table unless the caller names "xy"; the Import
 *  dialog goes through `rowsToTable` directly, where the sniff defaults on.
 *  With several `options.sheets` this returns the first table and notes
 *  the rest — `importTabularFileMulti` is the multi-table entry point.
 *  Throws a user-facing message when the file can't be read or holds no data. */
export async function importTabularFile(
  name: string,
  content: string | Uint8Array,
  tableType?: TableType,
  sniffTimeColumn = false,
  options: ImportTabularOptions = {},
): Promise<TabularTable> {
  const { tables, notes } = await importTabularFileMulti(name, content, tableType, sniffTimeColumn, options);
  const first = tables[0]!;
  return { ...first, notes: [...notes, ...first.notes] };
}
