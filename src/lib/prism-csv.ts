// A small CSV reader: quoted fields, embedded commas, CRLF or LF endings.
// Prism's data.csv files are plain comma-separated values; row titles can
// contain commas, so a naive split would break. No dependency.

/** Parse CSV text into rows of cell strings. A quote mid-field stays literal.
 *  A trailing empty line is dropped;
 *  an empty field is "" (the caller turns "" into null). A leading byte-order
 *  mark is file encoding, not data — it is stripped, so the first cell of
 *  the first row never carries a stray "\uFEFF". */
export function parseCsv(text: string): string[][] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  // Just closed a quoted field: a separator, line ending, EOF, or padding
  // spaces/tabs may follow. Junk hard against the closing quote (`"a"b`)
  // is malformed — appending it would silently rewrite the value
  // (fuzz/768). Junk after padding space stays forgiving, as the import
  // dialog's headings mode relies on (`"New York" 2.5` is one field).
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
    rows.push(row);
    row = [];
  };
  while (i < n) {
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
    } else if (c === '"' && field === "" && !afterQuote) {
      // A quote opens a quoted field only at its start; mid-field it is
      // literal text (`6",5`, `a"b`) — entering quoted mode there would
      // swallow the rest of the file into one cell. After a closed
      // quoted field a quote is junk-after-quote, never a new field
      // (sweep 129; the tabular twin merged `"" "b"` into `b` under a
      // whitespace delimiter) — refuse below instead of reopening.
      quoted = true;
      i++;
    } else if (c === ",") {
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
    } else if (afterQuote && quoteFresh && c !== " " && c !== "\t") {
      throw new Error(
        "This file has characters after a closing quote — a quoted field must end at the comma or the line ending. Fix the quote, then try again.",
      );
    } else {
      if (afterQuote && (c === " " || c === "\t")) quoteFresh = false;
      field += c;
      i++;
    }
  }
  // A quote that never closes would silently merge every remaining row
  // into one cell — refuse the file instead (the same rule as the
  // delimited-text importer in tabular-import.ts).
  if (quoted)
    throw new Error(
      "This file has an unterminated quoted field — a quote opens and never closes, so the remaining rows would merge into one cell.",
    );
  // Last row without a trailing newline.
  if (field !== "" || row.length > 0) endRow();
  // No rows are dropped here: a trailing all-empty row is real data (or a
  // file's trailing newline, which the caller trims against content.json's
  // numberOfRows). The parser stays dumb; the converter decides.
  return rows;
}
