/** Seq 961 remainder: bold/italic/underline runs in notes. The markup
 *  lives inside the existing plain-string fields (`**bold**`, `*italic*`,
 *  `__underline__`), so old files and every plain-text consumer keep
 *  working; rendering parses it into styled segments. No HTML ever:
 *  segments are text, and the renderer emits React nodes. A backslash
 *  escapes a marker (`\*`, `\_`, `\\`); unmatched markers stay literal. */

export interface NoteSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

type Style = { bold: boolean; italic: boolean; underline: boolean };

const MARKERS: { marker: string; key: keyof Style }[] = [
  { marker: "**", key: "bold" },
  { marker: "__", key: "underline" },
  { marker: "*", key: "italic" },
];

function parseInto(text: string, style: Style, out: NoteSegment[]): void {
  let i = 0;
  let buf = "";
  const flush = () => {
    if (buf) out.push({ text: buf, ...styleFlags(style) });
    buf = "";
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === "\\" && i + 1 < text.length && "*_\\".includes(text[i + 1])) {
      buf += text[i + 1];
      i += 2;
      continue;
    }
    const hit = MARKERS.find((m) => text.startsWith(m.marker, i));
    if (hit) {
      const close = findClose(text, i + hit.marker.length, hit.marker);
      if (close > i + hit.marker.length) {
        flush();
        parseInto(
          text.slice(i + hit.marker.length, close),
          { ...style, [hit.key]: true },
          out,
        );
        i = close + hit.marker.length;
        continue;
      }
    }
    buf += ch;
    i += 1;
  }
  flush();
}

function styleFlags(style: Style): Partial<NoteSegment> {
  const flags: Partial<NoteSegment> = {};
  if (style.bold) flags.bold = true;
  if (style.italic) flags.italic = true;
  if (style.underline) flags.underline = true;
  return flags;
}

/** The closing marker's index, skipping escaped markers; -1 if none.
 *  Recursion is depth-bounded (≤3, one level per marker kind): a span
 *  ends at its marker's first closing occurrence, so the same marker
 *  cannot nest inside itself — only the other two kinds can. */
function findClose(text: string, from: number, marker: string): number {
  let i = from;
  while (i < text.length) {
    if (text[i] === "\\") {
      i += 2;
      continue;
    }
    if (marker === "*" && text.startsWith("**", i)) {
      // Sweep 158: "*italic **both***" — a bold span inside the
      // italic. Skip it whole: its closing "**" is the first two
      // stars of a closing triple, leaving the last to close the
      // italic; a plain "**" close is skipped and the scan goes on.
      // A bold opener that never closes is not a span: its first
      // star closes the italic instead.
      let j = i + 2;
      let boldClose = -1;
      while (j < text.length) {
        if (text[j] === "\\") {
          j += 2;
          continue;
        }
        if (text.startsWith("**", j)) {
          boldClose = j;
          break;
        }
        j += 1;
      }
      if (boldClose === -1) return i;
      if (text[boldClose + 2] === "*" && text[boldClose + 3] !== "*") return boldClose + 2;
      i = boldClose + 2;
      continue;
    }
    if (text.startsWith(marker, i)) {
      // "**bold *both***": the closing bold marker is the last two
      // stars of the triple, leaving the first to close the italic.
      if (marker === "**" && text[i + 2] === "*" && text[i + 3] !== "*") return i + 1;
      return i;
    }
    i += 1;
  }
  return -1;
}

export function parseNoteFormat(text: string): NoteSegment[] {
  const out: NoteSegment[] = [];
  parseInto(text, { bold: false, italic: false, underline: false }, out);
  // Merge neighbours with identical styling (nested markers can split).
  const merged: NoteSegment[] = [];
  for (const seg of out) {
    const last = merged[merged.length - 1];
    if (
      last &&
      !!last.bold === !!seg.bold &&
      !!last.italic === !!seg.italic &&
      !!last.underline === !!seg.underline
    )
      last.text += seg.text;
    else merged.push({ ...seg });
  }
  return merged;
}

/** The note as plain text: markup removed, escapes resolved. For
 *  summaries, search and reports, where markers would be noise. */
export function stripNoteFormat(text: string): string {
  return parseNoteFormat(text)
    .map((s) => s.text)
    .join("");
}

export type NoteFormatKind = "bold" | "italic" | "underline";

export const NOTE_MARKERS: Record<NoteFormatKind, string> = {
  bold: "**",
  italic: "*",
  underline: "__",
};

/** Wrap (or unwrap, when already wrapped) the selection in a marker.
 *  Returns the new text and the selection to restore. With no selection,
 *  inserts an empty pair and puts the caret between the markers. */
export function toggleNoteFormat(
  text: string,
  start: number,
  end: number,
  kind: NoteFormatKind,
): { text: string; start: number; end: number } {
  const marker = NOTE_MARKERS[kind];
  const selected = text.slice(start, end);
  if (
    selected.length >= marker.length * 2 &&
    selected.startsWith(marker) &&
    selected.endsWith(marker) &&
    // `**x**` toggled as italic must not strip one star each side;
    // `***x***` (bold+italic) strips exactly one, leaving `**x**`.
    !(kind === "italic" && selected.startsWith("**") && !selected.startsWith("***"))
  ) {
    const inner = selected.slice(marker.length, -marker.length);
    return {
      text: text.slice(0, start) + inner + text.slice(end),
      start,
      end: start + inner.length,
    };
  }
  if (
    start >= marker.length &&
    text.slice(start - marker.length, start) === marker &&
    text.slice(end, end + marker.length) === marker &&
    // As above: `**x**` wraps to `***x***`, but a selection inside
    // `***x***` unwraps one star each side to `**x**`.
    !(
      kind === "italic" &&
      text.slice(start - 2, start) === "**" &&
      text.slice(start - 3, start) !== "***"
    )
  ) {
    return {
      text: text.slice(0, start - marker.length) + selected + text.slice(end + marker.length),
      start: start - marker.length,
      end: end - marker.length,
    };
  }
  return {
    text: text.slice(0, start) + marker + selected + marker + text.slice(end),
    start: start + marker.length,
    end: end + marker.length,
  };
}
