// "Saved Layouts…" (a graph's sidebar menu, and the graph view's Layouts
// button): the project's saved layouts (seq 459) for one graph — list
// them, apply one to this graph, save this graph's style as a new layout,
// rename one, re-capture one from this graph, or delete one. Layouts are
// per-project (never global) and travel with the file; deleting one never
// touches the graphs that used it, and applying one overwrites this
// graph's axis labels with the layout's — the specified behaviour (seq
// 459). Follows clone-graph-dialog.tsx (selector-gated `Dialog`).
import * as React from "react";
import { Button, Input } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { useProjectStore } from "../store/use-project-store";

export function SavedLayoutsDialog() {
  const { nodes, selector, closeSelector, savedLayouts, saveLayout, applyLayout, renameLayout, updateLayout, deleteLayout } =
    useProjectStore();
  const [saveName, setSaveName] = React.useState("");
  const [renamingId, setRenamingId] = React.useState<string | null>(null);
  const [renameDraft, setRenameDraft] = React.useState("");
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  const open = selector?.kind === "saved-layouts";
  const graph = open ? nodes[selector.graphId] : undefined;
  const layouts = savedLayouts ?? [];

  // A fresh dialog starts from the graph's name, and forgets any rename
  // or delete-confirm left over from the last open.
  React.useEffect(() => {
    if (open && graph) setSaveName(graph.name);
    setRenamingId(null);
    setConfirmDeleteId(null);
  }, [open, graph?.id]);

  if (!open) return null;
  if (!graph || graph.type !== "graph") return null;

  const save = () => {
    if (!saveName.trim()) return;
    saveLayout(graph.id, saveName.trim());
    setSaveName(graph.name);
  };
  const apply = (layoutId: string) => {
    applyLayout(layoutId, graph.id);
    closeSelector();
  };

  return (
    <Dialog
      open
      onClose={closeSelector}
      onReturn={save}
      title={`Saved Layouts — “${graph.name}”`}
      description="A layout is this project's saved copy of a graph's style — colours, fonts, axis labels, legend position and symbol/line styles. Apply one to this graph, or save this graph's style as a new one."
      footer={
        <Button variant="accent" onClick={save} disabled={!saveName.trim()}>
          Save Layout
        </Button>
      }
    >
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-regular">
          Save this graph's style as
          <Input value={saveName} onChange={(e) => setSaveName(e.target.value)} autoFocus placeholder="Layout name" />
        </label>
        {layouts.length === 0 ? (
          <p className="text-small text-secondary">
            No saved layouts in this project yet — save this graph's style as the first one.
          </p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {layouts.map((layout) => (
              <li key={layout.id} className="flex items-center gap-2 rounded-md bg-control px-2 py-1.5">
                {renamingId === layout.id ? (
                  <>
                    <Input
                      value={renameDraft}
                      onChange={(e) => setRenameDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key !== "Enter") return;
                        // Enter renames this layout — it must not bubble
                        // to the dialog and save a new layout instead.
                        e.stopPropagation();
                        if (!renameDraft.trim()) return;
                        renameLayout(layout.id, renameDraft.trim());
                        setRenamingId(null);
                      }}
                      autoFocus
                      aria-label="Layout name"
                    />
                    <Button
                      size="small"
                      variant="accent"
                      disabled={!renameDraft.trim()}
                      onClick={() => {
                        renameLayout(layout.id, renameDraft.trim());
                        setRenamingId(null);
                      }}
                    >
                      Save
                    </Button>
                    <Button size="small" onClick={() => setRenamingId(null)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <>
                    <span className="min-w-0 flex-1 truncate text-regular">{layout.name}</span>
                    <Button size="small" variant="accent" onClick={() => apply(layout.id)}>
                      Apply
                    </Button>
                    <Button size="small" title="Re-capture this layout from this graph's current style" onClick={() => updateLayout(layout.id, graph.id)}>
                      Re-capture
                    </Button>
                    <Button
                      size="small"
                      onClick={() => {
                        setRenamingId(layout.id);
                        setRenameDraft(layout.name);
                      }}
                    >
                      Rename
                    </Button>
                    {confirmDeleteId === layout.id ? (
                      <Button
                        size="small"
                        title="Delete this layout — the graphs that used it keep their style"
                        onClick={() => {
                          deleteLayout(layout.id);
                          setConfirmDeleteId(null);
                        }}
                      >
                        Confirm delete?
                      </Button>
                    ) : (
                      <Button size="small" onClick={() => setConfirmDeleteId(layout.id)}>
                        Delete
                      </Button>
                    )}
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-small text-secondary">
          Deleting a layout leaves the graphs that used it exactly as they were. Applying a layout overwrites this
          graph's axis labels with the layout's.
        </p>
      </div>
    </Dialog>
  );
}
