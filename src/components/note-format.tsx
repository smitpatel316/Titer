// Seq 961: render a note's **bold** / *italic* / __underline__ runs and
// the B/I/U toolbar that wraps a textarea selection in those markers.
import * as React from "react";
import { parseNoteFormat, toggleNoteFormat, type NoteFormatKind } from "../lib/note-format";
import { formatShortcut } from "../lib/shortcuts-catalog";
import { isMac } from "../native";
import { cn } from "../ui/controls";

/** A note's text with its formatting runs rendered (never HTML). */
export function FormattedNoteText({ text }: { text: string }) {
  const segments = React.useMemo(() => parseNoteFormat(text), [text]);
  return (
    <>
      {segments.map((seg, i) => {
        let node: React.ReactNode = seg.text;
        if (seg.underline) node = <u>{node}</u>;
        if (seg.italic) node = <em>{node}</em>;
        if (seg.bold) node = <strong>{node}</strong>;
        return <React.Fragment key={i}>{node}</React.Fragment>;
      })}
    </>
  );
}

const BUTTONS: { kind: NoteFormatKind; label: string; className: string }[] = [
  { kind: "bold", label: "B", className: "font-bold" },
  { kind: "italic", label: "I", className: "italic" },
  { kind: "underline", label: "U", className: "underline" },
];

/** B/I/U buttons for a note textarea. `textarea` reads the live field so
 *  the selection is the user's; `onChange` receives the wrapped text and
 *  the selection is restored after the re-render. */
export function NoteFormatToolbar({
  textarea,
  value,
  onChange,
  className,
}: {
  textarea: () => HTMLTextAreaElement | null;
  value: string;
  onChange: (next: string) => void;
  className?: string;
}) {
  const apply = (kind: NoteFormatKind) => {
    const el = textarea();
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    const next = toggleNoteFormat(value, start, end, kind);
    onChange(next.text);
    requestAnimationFrame(() => {
      const field = textarea();
      field?.focus();
      field?.setSelectionRange(next.start, next.end);
    });
  };
  return (
    <span className={cn("flex items-center gap-0.5", className)} role="group" aria-label="Note formatting">
      {BUTTONS.map(({ kind, label, className: cls }) => (
        <button
          key={kind}
          type="button"
          aria-label={`${kind[0].toUpperCase()}${kind.slice(1)}`}
          title={`${kind[0].toUpperCase()}${kind.slice(1)} (${formatShortcut(`CmdOrCtrl+${label}`, isMac)})`}
          className={cn("rounded px-1.5 py-0.5 text-regular hover:bg-black/10", cls)}
          // Keep the textarea's selection: a mousedown would blur it.
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => apply(kind)}
        >
          {label}
        </button>
      ))}
    </span>
  );
}

/** CmdOrCtrl+B / I / U inside a note textarea. Returns true when handled. */
export function noteFormatKeyDown(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  value: string,
  onChange: (next: string) => void,
): boolean {
  if (!(e.metaKey || e.ctrlKey) || e.altKey) return false;
  const kind: NoteFormatKind | null =
    e.key.toLowerCase() === "b"
      ? "bold"
      : e.key.toLowerCase() === "i"
        ? "italic"
        : e.key.toLowerCase() === "u"
          ? "underline"
          : null;
  if (!kind) return false;
  e.preventDefault();
  e.stopPropagation();
  const el = e.currentTarget;
  const next = toggleNoteFormat(value, el.selectionStart ?? 0, el.selectionEnd ?? 0, kind);
  onChange(next.text);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(next.start, next.end);
  });
  return true;
}
