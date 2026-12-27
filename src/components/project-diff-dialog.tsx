// File ▸ Compare with Project File… (sweep 173 B1): diff this project
// against another `.hlx` file sheet by sheet and cell by cell, choose
// which changes to take, and apply them as one undo step. The diff and
// selective-merge engines are lib/project-diff.ts; this dialog is only
// the choosing. Added/modified sheets start accepted, removals start
// rejected — deleting local work is always an explicit opt-in.
import * as React from "react";
import { Button, Checkbox, Input } from "../ui/controls";
import { Dialog } from "../ui/dialog";
import { useProjectActions, useProjectStore } from "../store/use-project-store";
import { isNative, pickProjectFile, readText } from "../native";
import { fileName } from "../lib/paths";
import {
  applySelectiveMerge,
  diffProjects,
  FOLDER_DECISION_ID,
  type ProjectDiffReport,
  type SelectiveMergeDecision,
} from "../lib/project-diff";
import {
  defaultMergeDecisions,
  describeNodeDiff,
  parseIncomingProject,
  type ProjectSnapshot,
} from "../lib/repro-wiring";

const KIND_LABEL = { added: "Added", removed: "Removed", modified: "Modified" } as const;

export function ProjectDiffDialog() {
  const { selector, closeSelector, nodes, rootOrder, childOrder, activeNodeId, tableFolders } =
    useProjectStore();
  const { mergeProject } = useProjectActions();
  const [path, setPath] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [warnings, setWarnings] = React.useState<string[]>([]);
  const [incoming, setIncoming] = React.useState<ProjectSnapshot | null>(null);
  // The base the report was computed against, and the path it came
  // from: apply must use this snapshot, not whatever the store holds
  // by then (sweep 175 D12).
  const [baseSnapshot, setBaseSnapshot] = React.useState<{
    nodes: typeof nodes;
    rootOrder: typeof rootOrder;
    childOrder: typeof childOrder;
    tableFolders: typeof tableFolders;
  } | null>(null);
  const [comparedPath, setComparedPath] = React.useState<string | null>(null);
  const [report, setReport] = React.useState<ProjectDiffReport | null>(null);
  const [decisions, setDecisions] = React.useState<SelectiveMergeDecision>({});
  const [done, setDone] = React.useState<string | null>(null);
  const pathId = React.useId();
  const open = selector?.kind === "project-diff";

  // A fresh dialog every time it opens.
  React.useEffect(() => {
    if (!open) return;
    setPath("");
    setBusy(false);
    setError(null);
    setWarnings([]);
    setIncoming(null);
    setBaseSnapshot(null);
    setComparedPath(null);
    setReport(null);
    setDecisions({});
    setDone(null);
  }, [open]);

  if (!open) return null;

  const compare = async (target: string) => {
    const trimmed = target.trim();
    if (!trimmed || busy) return;
    if (!/\.hlx$/i.test(trimmed)) {
      setError(
        `“${fileName(trimmed)}” is not a .hlx project file — compare works sheet by sheet between Titer projects; use File ▸ Merge… to append a Prism file's sheets.`,
      );
      return;
    }
    setBusy(true);
    setError(null);
    setDone(null);
    try {
      const text = await readText(trimmed);
      const parsed = parseIncomingProject(text, fileName(trimmed));
      // Sweep 179 A1: folders are part of the base, or every incoming
      // folder reads as an addition and folder removals never show.
      const base = { nodes, rootOrder, childOrder, tableFolders };
      const next = diffProjects(base, parsed.incoming);
      setBaseSnapshot(base);
      setComparedPath(trimmed);
      setIncoming(parsed.incoming);
      setWarnings(parsed.warnings);
      setReport(next);
      setDecisions(defaultMergeDecisions(next));
    } catch (err) {
      // Sweep 176 C18: nothing from the previous compare may stand
      // beside the new error.
      setIncoming(null);
      setReport(null);
      setWarnings([]);
      setDecisions({});
      setBaseSnapshot(null);
      setComparedPath(null);
      setError(
        err instanceof Error
          ? err.message
          : `“${fileName(trimmed)}” couldn't be read. It may be missing or damaged.`,
      );
    } finally {
      setBusy(false);
    }
  };

  const browse = async () => {
    try {
      const picked = await pickProjectFile("Compare with Project File");
      if (picked !== null) {
        setPath(picked);
        void compare(picked);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't open the file picker.");
    }
  };

  const changed = report?.nodes.filter((node) => node.kind !== "unchanged") ?? [];
  const folderChanges = report?.folderChanges;
  const acceptedCount =
    changed.filter((node) => decisions[node.id] === "accept").length +
    (folderChanges && decisions[FOLDER_DECISION_ID] === "accept" ? 1 : 0);

  const apply = () => {
    if (!report || !incoming || !baseSnapshot || acceptedCount === 0) return;
    // The project changed since the compare: merging the snapshot
    // would silently overwrite those edits. Compare again instead.
    if (
      nodes !== baseSnapshot.nodes ||
      rootOrder !== baseSnapshot.rootOrder ||
      childOrder !== baseSnapshot.childOrder ||
      tableFolders !== baseSnapshot.tableFolders
    ) {
      setError("This project changed since the comparison — compare again before applying.");
      setReport(null);
      setIncoming(null);
      setBaseSnapshot(null);
      setComparedPath(null);
      return;
    }
    const result = applySelectiveMerge(baseSnapshot, incoming, decisions);
    mergeProject({
      nodes: result.merged.nodes,
      rootOrder: result.merged.rootOrder,
      childOrder: result.merged.childOrder,
      activeNodeId:
        activeNodeId && result.merged.nodes[activeNodeId]
          ? activeNodeId
          : (result.merged.rootOrder[0] ?? null),
      // Sweep 179 A1: the merged folders (accepted folder decision, or
      // folders riding on accepted sheets), not the pre-compare ones.
      tableFolders: result.merged.tableFolders ?? tableFolders,
    });
    const reparented =
      result.reparentedIds.length > 0
        ? ` ${result.reparentedIds.length} sheet(s) whose parent was not taken moved to the top level.`
        : "";
    const dropped =
      result.droppedRefs.length > 0
        ? ` ${result.droppedRefs.length} link(s) to sheets that were not taken were dropped.`
        : "";
    setDone(
      `Applied ${result.appliedIds.length} change(s) from “${fileName(comparedPath ?? path.trim())}” as one undo step.${reparented}${dropped}`,
    );
    setReport(null);
    setIncoming(null);
    setBaseSnapshot(null);
    setComparedPath(null);
  };

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : closeSelector}
      dismissLabel={done ? "Close" : undefined}
      title="Compare with Project File"
      size="wide"
      description="Compare this project with another .hlx file, then choose which changes to take. Nothing changes until you apply, and applying is one undo step."
      footer={
        report && (changed.length > 0 || folderChanges) ? (
          <Button variant="accent" disabled={busy || acceptedCount === 0} onClick={apply}>
            Apply {acceptedCount} Selected Change{acceptedCount === 1 ? "" : "s"}
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor={pathId} className="text-regular">
            Other project file (.hlx)
          </label>
          <div className="flex gap-2">
            <Input
              id={pathId}
              value={path}
              placeholder="Choose or enter a .hlx path"
              onChange={(e) => {
                setPath(e.target.value);
                setError(null);
                setDone(null);
                // Editing the path invalidates the report on screen —
                // it described a different file (sweep 175 D12).
                if (comparedPath !== null && e.target.value.trim() !== comparedPath) {
                  setReport(null);
                  setIncoming(null);
                  setBaseSnapshot(null);
                  setComparedPath(null);
                  setDecisions({});
                  setWarnings([]);
                }
              }}
            />
            {isNative && (
              <Button disabled={busy} onClick={() => void browse()}>
                Browse…
              </Button>
            )}
            <Button disabled={busy || path.trim() === ""} onClick={() => void compare(path)}>
              {busy ? "Comparing…" : "Compare"}
            </Button>
          </div>
        </div>
        {error && (
          <p role="alert" className="text-regular text-support-red">
            {error}
          </p>
        )}
        {warnings.map((warning) => (
          <p key={warning} className="text-regular text-secondary">
            {warning}
          </p>
        ))}
        {done && (
          <p role="status" className="text-regular">
            {done}
          </p>
        )}
        {report && (
          <>
            <p role="status" className="text-regular">
              {report.summary.added} added, {report.summary.removed} removed,{" "}
              {report.summary.modified} modified, {report.summary.unchanged} unchanged
              {report.orderChanged ? "; sheet order changed (order is not applied)" : ""}.
            </p>
            {changed.length === 0 && !folderChanges ? (
              <p className="text-regular text-secondary">No differences found.</p>
            ) : (
              <ul className="flex max-h-80 flex-col gap-2 overflow-auto">
                {changed.map((node) => {
                  const bits = describeNodeDiff(node);
                  return (
                    <li key={node.id} className="flex items-start gap-2">
                      <Checkbox
                        checked={decisions[node.id] === "accept"}
                        aria-label={`Take the ${node.kind} sheet ${node.name} from the other file`}
                        onChange={(checked) =>
                          setDecisions((prev) => ({
                            ...prev,
                            [node.id]: checked ? "accept" : "reject",
                          }))
                        }
                      />
                      <div className="flex flex-col">
                        <span className="text-regular">
                          <strong>{KIND_LABEL[node.kind as keyof typeof KIND_LABEL]}</strong>{" "}
                          {node.nodeType} “{node.name}”
                          {bits.length > 0 ? ` — ${bits.join("; ")}` : ""}
                        </span>
                        {node.cellDiffs && node.cellDiffs.length > 0 && (
                          <details>
                            <summary className="cursor-pointer text-small text-secondary">
                              Show cell changes
                            </summary>
                            <ul className="mt-1 max-h-36 overflow-auto text-small text-secondary">
                              {node.cellDiffs.slice(0, 100).map((cell) => (
                                <li key={`${cell.row}-${cell.col}`}>
                                  {cell.columnName} row {cell.row + 1}:{" "}
                                  {cell.before === null ? "(empty)" : `“${cell.before}”`} →{" "}
                                  {cell.after === null ? "(empty)" : `“${cell.after}”`}
                                </li>
                              ))}
                              {node.cellDiffs.length > 100 && (
                                <li>
                                  …and {node.cellDiffs.length - 100} more cell changes not shown here
                                </li>
                              )}
                            </ul>
                          </details>
                        )}
                      </div>
                    </li>
                  );
                })}
                {folderChanges && (
                  <li className="flex items-start gap-2">
                    <Checkbox
                      checked={decisions[FOLDER_DECISION_ID] === "accept"}
                      aria-label="Take the table folder changes from the other file"
                      onChange={(checked) =>
                        setDecisions((prev) => ({
                          ...prev,
                          [FOLDER_DECISION_ID]: checked ? "accept" : "reject",
                        }))
                      }
                    />
                    <span className="text-regular">
                      <strong>Table folders</strong> —{" "}
                      {[
                        folderChanges.added.length
                          ? `${folderChanges.added.length} added`
                          : "",
                        folderChanges.removed.length
                          ? `${folderChanges.removed.length} removed`
                          : "",
                        folderChanges.modified.length
                          ? `${folderChanges.modified.length} renamed/changed`
                          : "",
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </span>
                  </li>
                )}
              </ul>
            )}
            {changed.some((node) => node.kind === "removed") && (
              <p className="text-regular text-secondary">
                Removed sheets start unchecked: tick one only if you want it deleted from this
                project.
              </p>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
