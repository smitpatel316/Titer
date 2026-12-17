// Convert Imported Nested Table (Plane seq 305): a Prism nested table
// imported as Column — its subcolumns flattened into "Group_1",
// "Group_2"… names — regroups into a real Nested table, the stem becoming
// the group, the numeric suffix the subgroup, the rows the replicates.
// Nothing to choose: the shape comes from the importer's naming, so the
// sheet only confirms what will happen, then converts. A table that
// doesn't match the shape shows the plain-language reason instead, and
// the generic Table ▸ Convert to Nested… still applies to it.
//
// Seq 397/429: a plain fixed overlay, NOT the shared Dialog component —
// the native dialog element takes no pointer events on Mac WebKit, so this
// sheet is normal DOM buttons, which take clicks everywhere else in the
// app. The overlay sits above the app's own layers (z-50; the app's
// highest is z-30) and the backdrop eats clicks behind it, so the page
// behind stays inert while the sheet stands.
import * as React from "react";
import { Button } from "../ui/controls";
import { returnFocusTarget } from "../ui/dialog";
import { useProjectStore } from "../store/use-project-store";
import { nestedImportShape } from "../views/tables/table-data";

export function ConvertNestedImportDialog() {
  const { selector, closeSelector, nodes, convertNestedImportToNested } = useProjectStore();
  const tableId = selector?.kind === "convert-nested-import" ? selector.tableId : null;
  const table = tableId ? nodes[tableId] : undefined;
  const [error, setError] = React.useState<string | null>(null);
  const panelRef = React.useRef<HTMLDivElement>(null);

  // Fresh error state whenever the sheet opens on a (different) table.
  React.useEffect(() => {
    if (!tableId) return;
    setError(null);
  }, [tableId]);

  // Focus the panel when the sheet opens, so Escape/Return work at once.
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
      if (e.key === "Escape") {
        e.preventDefault();
        keyActionRef.current.closeSelector();
        return;
      }
      if (e.key === "Enter" && !(e.target instanceof HTMLButtonElement) && panel?.contains(e.target as Node)) {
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
  const shape = nestedImportShape(table.data.columns);
  const rows = table.data.rows.length;
  const problem = table.frozen
    ? `Table “${table.name}” is frozen — unfreeze it before converting it.`
    : "error" in shape
      ? shape.error
      : rows === 0
        ? "The table has no rows to convert."
        : null;
  const groups = "error" in shape ? [] : shape.groups;
  const subgroups = "error" in shape ? [] : shape.subgroups;

  const convert = () => {
    if (problem) return;
    setError(null);
    try {
      convertNestedImportToNested(tableId);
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
        aria-labelledby="convert-nested-import-title"
        className="max-w-[calc(100vw_-_2rem)] max-h-[calc(100dvh_-_2rem)] overflow-y-auto w-[520px] rounded-xl bg-surface p-5 text-primary shadow-2xl ring-1 ring-separator outline-none"
      >
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <h2 id="convert-nested-import-title" className="text-large-strong">
              Convert Imported Nested Table
            </h2>
            <p className="text-regular text-secondary">
              {error ?? problem ?? (
                <>
                  This looks like a Prism nested table imported as Column: {groups.length} groups (
                  {groups.join(", ")}) × {subgroups.length} subgroups ({subgroups.join(", ")}) × {rows} replicates.
                  Each “Group_1” subcolumn becomes subgroup 1 of its group, and the {rows} rows become the{" "}
                  {rows === 1 ? "replicate" : "replicates"} — every value stays where Prism put it.
                </>
              )}
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <Button onClick={closeSelector}>Cancel</Button>
            <Button variant="accent" disabled={!!problem} onClick={convert}>
              Convert
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
