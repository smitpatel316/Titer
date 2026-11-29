// The status bar (seq 240 remainder O4): Prism's bottom toolbar carries a
// Link button that drops down the sheets linked to the current sheet, so a
// jump is one click from anywhere. The bar itself shows the active sheet;
// the button is disabled when the sheet has no links (a figure, or a table
// with nothing under it yet), and the dropdown lists the linked sheets by
// name — the same order Go to Linked Sheet (Cmd+L) cycles them.
import * as React from "react";
import { LinkIcon } from "@phosphor-icons/react";
import { linkedSheetIds } from "../lib/sheet-navigation";
import { popupMenu } from "../native";
import { useProjectStore } from "../store/use-project-store";
import { NODE_NAMES } from "../store/types";

export function StatusBar() {
  const { activeNode, nodes, childOrder, setActiveNode } = useProjectStore();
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
      <span className="flex-1" />
      <button
        type="button"
        disabled={linked.length === 0}
        onClick={openLinked}
        title={
          linked.length === 0
            ? "No linked sheets"
            : `Go to a linked sheet (${linked.length})`
        }
        aria-label="Go to a linked sheet"
        className="flex items-center gap-1 rounded-md px-1.5 py-0.5 outline-none hover:bg-control focus:bg-control disabled:opacity-40"
      >
        <LinkIcon className="size-4" />
        Linked sheets ({linked.length})
      </button>
    </footer>
  );
}
