// The status bar (seq 240 remainder O4): Prism's bottom toolbar carries a
// Link button that drops down the sheets linked to the current sheet, so a
// jump is one click from anywhere. The bar itself shows the active sheet;
// the button is disabled when the sheet has no links (a figure, or a table
// with nothing under it yet), and the dropdown lists the linked sheets by
// name — the same order Go to Linked Sheet (Cmd+L) cycles them.
import * as React from "react";
import { LinkIcon, TerminalIcon } from "@phosphor-icons/react";
import { Button } from "../ui/controls";
import { linkedSheetIds } from "../lib/sheet-navigation";
import { popupMenu } from "../native";
import { useProjectStore } from "../store/use-project-store";
import { useLayout } from "../store/use-layout";
import { NODE_NAMES } from "../store/types";
import { getUpdateStatus, subscribeUpdateStatus } from "../lib/update-status";

export function StatusBar() {
  const { activeNode, nodes, childOrder, setActiveNode } = useProjectStore();
  const { terminal, setLayout } = useLayout();
  // Seq 692: the in-place update's download runs under this
  // non-modal status instead of minutes of silence after Update Now.
  const updateStatus = React.useSyncExternalStore(
    subscribeUpdateStatus,
    getUpdateStatus,
    getUpdateStatus,
  );
  const linked = activeNode ? linkedSheetIds(activeNode, nodes, childOrder) : [];
  const openLinked = (e: React.MouseEvent) => {
    if (!activeNode || linked.length === 0) return;
    void popupMenu(
      linked.map((id) => ({
        text: nodes[id]?.name ?? id,
        action: () => setActiveNode(id),
      })),
      { clientX: e.clientX, clientY: e.clientY },
    );
  };
  return (
    <footer
      data-testid="status-bar"
      className="flex h-7 shrink-0 items-center gap-3 border-t border-separator bg-surface px-3 text-small text-secondary print:hidden"
    >
      <span className="truncate">
        {activeNode ? `${NODE_NAMES[activeNode.type]} — ${activeNode.name}` : "No sheet open"}
      </span>
      {updateStatus && (
        <span role="status" className="truncate">
          {updateStatus}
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
        title="Terminal (Ctrl+`)"
      >
        <TerminalIcon className="size-4" />
        Terminal
      </Button>
      <Button
        variant="ghost"
        size="small"
        disabled={linked.length === 0}
        onClick={openLinked}
        title={
          linked.length === 0
            ? "No linked sheets"
            : `Go to a linked sheet (${linked.length})`
        }
        aria-label="Go to a linked sheet"
      >
        <LinkIcon className="size-4" />
        Linked sheets ({linked.length})
      </Button>
    </footer>
  );
}
