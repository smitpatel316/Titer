// Convert to Nested (Plane seq 450): a Column table becomes a Nested one —
// each Column dataset becomes a group, and its rows split into equal
// subgroups in order (row 1 of a dataset lands in the first subgroup's
// first replicate, and so on). A Column table carries no subgroup
// boundaries, so the factorization is the user's call: how many subgroups
// per group, and what each subgroup is called. The rows must tile into
// subgroups × replicates exactly — nothing is dropped or invented.
//
// Seq 397/429: a plain fixed overlay, NOT the shared Dialog component —
// the native dialog element takes no pointer events on Mac WebKit, so this
// sheet is normal DOM buttons, which take clicks everywhere else in the
// app. The overlay sits above the app's own layers (z-50; the app's
// highest is z-30) and the backdrop eats clicks behind it, so the page
// behind stays inert while the sheet stands.
import * as React from "react";
import { Button, Field, Input, NumberInput } from "../ui/controls";
import { returnFocusTarget } from "../ui/dialog";
import { useProjectStore } from "../store/use-project-store";
import {
  MAX_NESTED_SUBGROUPS,
  nestedLabelAllocation,
  nestedSubgroupCountProblem,
} from "../lib/convert-to-nested";

/** Default subgroup labels for a count: S1, S2… — as in `newNestedTable`. */
const defaultLabels = (subgroups: number) => Array.from({ length: subgroups }, (_, s) => `S${s + 1}`);

/** What a keypress on the convert sheet does. The sheet carries text
 *  fields (subgroup names, the subgroup count), so it takes the same
 *  guards the import sheet uses: an IME composition keystroke (the
 *  Escape that cancels composition, the Enter that confirms a candidate)
 *  is never a sheet command, a key another handler already consumed is
 *  left alone, and Enter confirms only off a field/button — plain Escape
 *  still cancels from anywhere, plain Enter on the panel converts. */
export function convertToNestedKeyAction(e: {
  key: string;
  isComposing: boolean;
  defaultPrevented: boolean;
  targetIsButton: boolean;
  targetIsField: boolean;
  inPanel: boolean;
}): "cancel" | "convert" | null {
  if (e.isComposing || e.defaultPrevented) return null;
  if (e.key === "Escape") return "cancel";
  if (e.key === "Enter" && !e.targetIsField && !e.targetIsButton && e.inPanel) return "convert";
  return null;
}

/** The largest subgroup count ≤ 4 that tiles the rows, else 1 subgroup. */
const defaultSubgroups = (rows: number) => [4, 3, 2].find((n) => rows % n === 0) ?? 1;

/** What a keypress on the sheet does. Escape closes and Enter converts
 *  (unless focus is on a button, which takes Enter itself) — but never
 *  while an IME composition is in flight: the Enter that commits a
 *  composition must not convert the table, and the Escape that cancels
 *  the composition must not close the sheet and discard the labels. */
export function convertSheetKeyAction(event: {
  key: string;
  isComposing: boolean;
  targetIsButton: boolean;
}): "close" | "convert" | null {
  if (event.isComposing) return null;
  if (event.key === "Escape") return "close";
  if (event.key === "Enter" && !event.targetIsButton) return "convert";
  return null;
}

export function ConvertToNestedDialog() {
  const { selector, closeSelector, nodes, convertTableToNested } = useProjectStore();
  const tableId = selector?.kind === "convert-to-nested" ? selector.tableId : null;
  const table = tableId ? nodes[tableId] : undefined;
  const rows = table?.type === "table" ? (table.data?.rows.length ?? 0) : 0;
  const [subgroups, setSubgroups] = React.useState<number | null>(null);
  const [labels, setLabels] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);

  // Fresh defaults whenever the sheet opens on a (different) table.
  React.useEffect(() => {
    if (!tableId || rows === 0) return;
    const pick = defaultSubgroups(rows);
    setSubgroups(pick);
    setLabels(defaultLabels(pick));
    setError(null);
  }, [tableId, rows]);

  const keyActionRef = React.useRef({ closeSelector, convert: () => {} });

  // Focus the panel when the sheet opens, so Escape/Return work at once.
  // Tab is trapped inside the sheet and focus returns to the invoker on
  // close (the backup-recovery sheet's contract): without the trap, Tab
  // walks into the page behind and a keyboard user is stranded there
  // while the sheet still stands.
  React.useEffect(() => {
    if (!tableId) return;
    const previous = returnFocusTarget() ?? document.activeElement;
    const panel = panelRef.current;
    panel?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      // A native modal dialog opened over this sheet (Help > Send Feedback)
      // owns the keyboard: its keystrokes must never reach this listener —
      // Enter in its textarea used to convert the table behind it.
      if (document.querySelector("dialog[open]")) return;
      const target = e.target;
      const action = convertToNestedKeyAction({
        key: e.key,
        isComposing: e.isComposing,
        defaultPrevented: e.defaultPrevented,
        targetIsButton:
          target instanceof HTMLButtonElement ||
          (target instanceof Element &&
            target.closest('a[href], summary, [role="button"], [role="link"], [contenteditable]:not([contenteditable="false"])') !== null),
        targetIsField:
          target instanceof HTMLInputElement ||
          target instanceof HTMLTextAreaElement ||
          target instanceof HTMLSelectElement,
        inPanel: panel ? panel.contains(target as Node) : false,
      });
      if (action === "cancel") {
        e.preventDefault();
        keyActionRef.current.closeSelector();
        return;
      }
      if (action === "convert") {
        e.preventDefault();
        keyActionRef.current.convert();
        return;
      }
      if (e.key !== "Tab" || !panel) return;
      const focusable = Array.from(
        panel.querySelectorAll("button, input, select, textarea, a[href], [tabindex]:not([tabindex='-1'])"),
      ).filter((el) => !(el as HTMLButtonElement).disabled) as HTMLElement[];
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (!focusable.includes(document.activeElement as HTMLElement) && document.activeElement !== panel) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus();
    };
  }, [tableId]);

  if (!tableId || !table || table.type !== "table" || table.tableType !== "column" || !table.data) return null;
  const datasets = table.data.columns.slice(1);
  const replicates = subgroups !== null && subgroups >= 1 ? rows / subgroups : NaN;
  const tiles = Number.isInteger(replicates) && replicates >= 1;
  // Sweep 135: the count rules (including the subgroup cap that
  // keeps a tiling 100000 from rendering 100k label fields) live in
  // lib/convert-to-nested, pinned as behaviour.
  const countProblem = nestedSubgroupCountProblem(rows, subgroups);
  const problem =
    table.frozen
      ? `Table “${table.name}” is frozen — unfreeze it before converting it.`
      : countProblem !== null
        ? countProblem
        : labels.length !== subgroups
          ? `Needs ${subgroups} subgroup labels, one per subgroup.`
          : labels.some((l) => !l.trim())
            ? "A subgroup label must not be empty."
            : labels.some((l) => l.includes(":"))
              ? "A subgroup label must not contain “:” — a nested column name uses “:” to separate group, subgroup and replicate."
              : new Set(labels.map((l) => l.trim())).size !== labels.length
                ? "The subgroups of a group need distinct labels."
                : null;

  const changeSubgroups = (n: number | null) => {
    setSubgroups(n);
    setError(null);
    if (n !== null && n >= 1) {
      // Sweep 134: cap the allocation — a typed 999999999 allocated a
      // billion-entry labels array and froze the sheet. Sweep 135:
      // the cap is also MAX_NESTED_SUBGROUPS, so a tiling count on a
      // huge table cannot allocate (or render) 100k labels either;
      // the problem message still names the real count.
      const alloc = nestedLabelAllocation(rows, n);
      setLabels((prev) => Array.from({ length: alloc }, (_, s) => prev[s] ?? `S${s + 1}`));
    }
  };

  const convert = () => {
    if (problem || subgroups === null || !tiles) return;
    setError(null);
    try {
      convertTableToNested(tableId, {
        subgroups,
        replicates,
        subgroupLabels: labels.map((l) => l.trim()),
      });
      closeSelector();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };
  keyActionRef.current = { closeSelector, convert };

  return (
    <div
      role="presentation"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) closeSelector();
      }}
    >
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="convert-to-nested-title"
        className="max-w-[calc(100vw_-_2rem)] max-h-[calc(100dvh_-_2rem)] overflow-y-auto w-[520px] rounded-xl bg-surface p-5 text-primary shadow-2xl ring-1 ring-separator outline-none"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="convert-to-nested-title" className="text-large-strong">
              Convert to Nested
            </h2>
            <p className="text-regular text-secondary">
              {error ?? problem ?? (
                <>
                  Each dataset ({datasets.join(", ")}) becomes a group, and its {rows} rows split into {subgroups}{" "}
                  subgroups of {replicates} replicates each, in order. The converted table has {datasets.length} groups,{" "}
                  {subgroups} subgroups and {replicates} replicates.
                </>
              )}
            </p>
          </div>
          <Field label="Subgroups per group">
            <NumberInput value={subgroups} onChange={changeSubgroups} />
          </Field>
          {tiles && subgroups !== null && subgroups <= MAX_NESTED_SUBGROUPS && (
            <div className="grid grid-cols-2 gap-2">
              {labels.map((label, s) => (
                <Field key={s} label={`Subgroup ${s + 1} name`}>
                  <Input
                    value={label}
                    onChange={(e) =>
                      setLabels((prev) => prev.map((l, i) => (i === s ? e.target.value : l)))
                    }
                  />
                </Field>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button onClick={closeSelector}>Cancel</Button>
            <Button variant="accent" disabled={!!problem || subgroups === null} onClick={convert}>
              Convert
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
