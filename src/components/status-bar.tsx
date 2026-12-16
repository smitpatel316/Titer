// The status bar (seq 240 remainder O4): Prism's bottom toolbar carries a
// Link button that drops down the sheets linked to the current sheet, so a
// jump is one click from anywhere. The bar itself shows the active sheet,
// while the active tab's saves are failing, that failure (seq 694), and
// while the tab's project carries load warnings, their count (seq 728 —
// click for the full list, dismissible there), and while undo history
// was shortened by a memory budget, that notice (L8);
// the button is disabled when the sheet has no links (a figure, or a table
// with nothing under it yet), and the dropdown lists the linked sheets by
// name — the same order Go to Linked Sheet (Cmd+L) cycles them.
import * as React from "react";
import { LinkIcon, TerminalIcon, WarningIcon } from "@phosphor-icons/react";
import { Button } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { linkedSheetIds } from "../lib/sheet-navigation";
import { popupMenu } from "../native";
import { useProjectStore } from "../store/use-project-store";
import { useLayout } from "../store/use-layout";
import { NODE_NAMES } from "../store/types";
import { getUpdateStatus, subscribeUpdateStatus } from "../lib/update-status";
import { getOpeningStatus, subscribeOpeningStatus } from "../lib/open-status";
import { saveFailureFor, subscribeSaveFailures } from "../lib/save-status";
import {
  dismissLoadWarnings,
  loadWarningsFor,
  loadWarningsNoteFor,
  subscribeLoadWarnings,
} from "../lib/load-warnings";

export function StatusBar() {
  const { activeNode, activeTabId, nodes, childOrder, setActiveNode, undoNotice } = useProjectStore();
  // Seq 694: the active tab's save failure, shown persistently (not as a
  // repeating modal) until a save succeeds.
  const saveFailure = React.useSyncExternalStore(
    subscribeSaveFailures,
    () => saveFailureFor(activeTabId),
    () => saveFailureFor(activeTabId),
  );
  // Seq 728: the active tab's load warnings, persistent until dismissed
  // (they replace the one-shot modal alert on open).
  const loadWarnings = React.useSyncExternalStore(
    subscribeLoadWarnings,
    () => loadWarningsFor(activeTabId),
    () => loadWarningsFor(activeTabId),
  );
  const loadWarningsNote = React.useSyncExternalStore(
    subscribeLoadWarnings,
    () => loadWarningsNoteFor(activeTabId),
    () => loadWarningsNoteFor(activeTabId),
  );
  // Sweep 118: the open state is keyed to the tab it was opened for and
  // reset when the warnings go away or the tab changes — a bare boolean
  // survived an external clear and popped the dialog unprompted when
  // new warnings later arrived (or swapped contents on a tab switch).
  const [warningsOpenFor, setWarningsOpenFor] = React.useState<string | null>(null);
  const warningsOpen = warningsOpenFor === activeTabId && loadWarnings.length > 0;
  React.useEffect(() => {
    if (warningsOpenFor !== null && !warningsOpen) setWarningsOpenFor(null);
  }, [warningsOpenFor, warningsOpen]);
  const { terminal, setLayout } = useLayout();
  // Seq 692: the in-place update's download runs under this
  // non-modal status instead of minutes of silence after Update Now.
  const updateStatus = React.useSyncExternalStore(
    subscribeUpdateStatus,
    getUpdateStatus,
    getUpdateStatus,
  );
  const openingStatus = React.useSyncExternalStore(
    subscribeOpeningStatus,
    getOpeningStatus,
    getOpeningStatus,
  );
  const linked = activeNode ? linkedSheetIds(activeNode, nodes, childOrder) : [];
  // aria-expanded clears on the popup's DISMISSAL signal (Low#134), not
  // when the popupMenu promise merely settles — the two are the same point
  // today (the native command blocks until the menu closes, the fallback
  // resolves at close), but the expanded state now hangs off the named
  // signal in native.ts, so it cannot go false while a menu is visible
  // if the settle semantics ever move.
  const [linkedOpen, setLinkedOpen] = React.useState(false);
  const openLinked = async (e: React.MouseEvent) => {
    if (!activeNode || linked.length === 0) return;
    setLinkedOpen(true);
    try {
      await popupMenu(
        linked.map((id) => ({
          text: nodes[id]?.name ?? id,
          action: () => setActiveNode(id),
        })),
        { clientX: e.clientX, clientY: e.clientY },
        () => setLinkedOpen(false),
      );
    } finally {
      // Belt-and-braces (sweep 132): onDismiss is the dismissal
      // signal, but a popupMenu rejection must not leave
      // aria-expanded stuck true either.
      setLinkedOpen(false);
    }
  };
  // Live regions stay mounted (sr-only while empty): a region created
  // together with its content is not announced by several screen
  // readers. The save failure is role="alert" (assertive, and it never
  // auto-dismisses — clearing happens on the next successful save);
  // sheet, warnings count, and update progress are polite role="status".
  return (
    <footer
      data-testid="status-bar"
      className="flex min-h-7 shrink-0 flex-wrap items-center gap-3 border-t border-separator bg-surface px-3 text-small text-secondary print:hidden"
    >
      <span role="status" data-testid="active-sheet" className="truncate">
        {activeNode ? `${NODE_NAMES[activeNode.type]} — ${activeNode.name}` : "No sheet open"}
      </span>
      <span
        role="alert"
        data-testid="save-failure"
        title={saveFailure ?? undefined}
        className={
          saveFailure
            ? "flex min-w-0 items-center gap-1 text-red-700 dark:text-red-400"
            : "sr-only"
        }
      >
        {saveFailure && (
          <>
            <WarningIcon aria-hidden="true" className="size-4 shrink-0" />
            <span className="min-w-0 break-words">{"Couldn't save — "}{saveFailure}</span>
          </>
        )}
      </span>
      <span role="status" data-testid="warnings-announcement" className="sr-only">
        {loadWarnings.length > 0
          ? `${loadWarnings.length} load warning${loadWarnings.length === 1 ? "" : "s"} — details in the status bar.`
          : ""}
      </span>
      {loadWarnings.length > 0 && (
        <Button
          variant="ghost"
          size="small"
          data-testid="load-warnings"
          onClick={() => setWarningsOpenFor(activeTabId)}
          title="What in this project couldn't be read as it was"
          aria-label={`${loadWarnings.length} load warning${loadWarnings.length === 1 ? "" : "s"} — show them`}
          className="shrink-0 text-amber-700 dark:text-amber-400"
        >
          <WarningIcon aria-hidden="true" className="size-4" />
          {loadWarnings.length} warning{loadWarnings.length === 1 ? "" : "s"}
        </Button>
      )}
      {/* Seq 782: always mounted (empty when idle), like update-status
          below — a region created together with its content is not
          announced by several screen readers. */}
      <span
        role="status"
        data-testid="opening-status"
        className={openingStatus ? "truncate" : "sr-only"}
      >
        {openingStatus ?? ""}
      </span>
      <span
        role="status"
        data-testid="update-status"
        className={updateStatus ? "min-w-0 break-words" : "sr-only"}
      >
        {updateStatus ?? ""}
      </span>
      {/* L8: undo history was shortened by a memory budget — said here,
          persistently, because the Edit menu only shows how far Undo
          reaches now, not that it used to reach further. */}
      {undoNotice && (
        <span
          role="status"
          data-testid="undo-notice"
          title={undoNotice}
          className="flex min-w-0 items-center gap-1 text-amber-700 dark:text-amber-400"
        >
          <WarningIcon className="size-4 shrink-0" />
          <span className="truncate">{undoNotice}</span>
        </span>
      )}
      <span className="flex-1" />
      {/* 2.0.22: the in-app terminal dock — the computer's CLI inside
          Titer. Closing it only hides the panel; the shell keeps running. */}
      <Button
        variant="ghost"
        size="small"
        aria-label="Toggle terminal"
        aria-pressed={terminal}
        onClick={() => setLayout({ terminal: !terminal })}
        title="Terminal (Ctrl+` or Cmd+`)"
      >
        <TerminalIcon aria-hidden="true" className="size-4" />
        Terminal
      </Button>
      <Button
        variant="ghost"
        size="small"
        disabled={linked.length === 0}
        aria-haspopup="menu"
        aria-expanded={linkedOpen}
        onClick={openLinked}
        title={
          linked.length === 0
            ? "No linked sheets"
            : `Go to a linked sheet (${linked.length})`
        }
        aria-label="Go to a linked sheet"
      >
        <LinkIcon aria-hidden="true" className="size-4" />
        Linked sheets ({linked.length})
      </Button>
      {/* Seq 728: the full load-warning list behind the status-bar count.
          OK keeps the indicator; Dismiss warnings clears it. */}
      <Dialog
        open={warningsOpen}
        onClose={() => setWarningsOpenFor(null)}
        onReturn={() => setWarningsOpenFor(null)}
        dismissLabel="OK"
        title={`Opened with ${loadWarnings.length} Warning${loadWarnings.length === 1 ? "" : "s"}`}
        description="What in this project couldn't be read as it was. The count stays in the status bar until you dismiss it."
        footer={
          <Button
            onClick={() => {
              dismissLoadWarnings(activeTabId);
              setWarningsOpenFor(null);
            }}
          >
            Dismiss warnings
          </Button>
        }
      >
        {/* Sweep 118: render at most 100 — issue count scales with
            node count, and the pre-728 modal's cap was dropped, not
            moved. The title keeps the true count; the save
            instruction is the uncounted note below the list. */}
        <ul className="max-h-64 list-disc space-y-1 overflow-auto pl-5 text-regular">
          {loadWarnings.slice(0, 100).map((warning, i) => (
            <li key={i}>{warning}</li>
          ))}
          {loadWarnings.length > 100 && <li>…and {loadWarnings.length - 100} more.</li>}
        </ul>
        {loadWarningsNote && <p className="mt-2 text-regular">{loadWarningsNote}</p>}
      </Dialog>
    </footer>
  );
}
