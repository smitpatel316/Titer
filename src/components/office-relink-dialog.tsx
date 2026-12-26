// Inspector & batch updater dialog for Word/PowerPoint embedded-.hlx graphs (Roadmap P1-4b).
import { useEffect, useMemo, useRef, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { OfficeDocumentInspection } from "../lib/office-relink";
import {
  planOfficeRelink,
  type LocalGraphCandidate,
  type OfficeRelinkRow,
  type OfficeRelinkRowStatus,
} from "../lib/office-relink-plan";

const STATUS_META: Record<OfficeRelinkRowStatus, { label: string; cls: string }> = {
  matched: { label: "Matched", cls: "bg-control text-secondary" },
  changed: { label: "Update available", cls: "bg-accent/15 text-accent" },
  "hash-mismatch": { label: "Hash mismatch", cls: "bg-support-red/15 text-support-red" },
  unmatched: { label: "Unmatched", cls: "bg-control text-tertiary" },
};

export function OfficeRelinkDialog({
  open,
  onClose,
  inspection,
  localGraphs,
  onExtractProject,
  onRelinkSelected,
  busy = false,
  error,
}: {
  open: boolean;
  onClose: () => void;
  inspection: OfficeDocumentInspection;
  localGraphs: readonly LocalGraphCandidate[];
  onExtractProject?: () => void;
  onRelinkSelected?: (rows: OfficeRelinkRow[]) => void;
  busy?: boolean;
  error?: string | null;
}) {
  const plan = useMemo(
    () => planOfficeRelink(inspection, localGraphs),
    [inspection, localGraphs],
  );

  const [selectedPaths, setSelectedPaths] = useState<Set<string>>(() => new Set());

  // Sweep 176 C12: preselect only rows with an available update, and
  // only when the plan's content actually changes — an equivalent
  // recompute (parent recreating arrays) must not reset the user's
  // checkbox choices while the dialog is open.
  const planSignature = plan.rows
    .map((r) => `${r.mediaPath}:${r.status}:${r.selectable ? 1 : 0}`)
    .join("\u0000");
  const appliedSignatureRef = useRef<string | null>(null);
  useEffect(() => {
    if (!open) {
      appliedSignatureRef.current = null;
      return;
    }
    if (appliedSignatureRef.current === planSignature) return;
    appliedSignatureRef.current = planSignature;
    setSelectedPaths(
      new Set(plan.rows.filter((r) => r.selectable && r.status === "changed").map((r) => r.mediaPath)),
    );
    // plan.rows is read through its content signature above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, planSignature]);

  const selectedRows = useMemo(
    () => plan.rows.filter((r) => r.selectable && selectedPaths.has(r.mediaPath)),
    [plan.rows, selectedPaths],
  );

  const toggleRow = (row: OfficeRelinkRow) => {
    if (!row.selectable) return;
    setSelectedPaths((prev) => {
      const next = new Set(prev);
      if (next.has(row.mediaPath)) next.delete(row.mediaPath);
      else next.add(row.mediaPath);
      return next;
    });
  };

  // "Select all" means all rows with an update available — matched
  // (unchanged) graphs are never swept into the update (sweep 176 C12).
  const selectAll = () => {
    setSelectedPaths(
      new Set(
        plan.rows
          .filter((r) => r.selectable && r.status === "changed")
          .map((r) => r.mediaPath),
      ),
    );
  };

  const clearAll = () => setSelectedPaths(new Set());

  const formatLabel = plan.format === "docx" ? "DOCX" : "PPTX";

  return (
    <Dialog
      open={open}
      onClose={busy ? undefined : onClose}
      title="Office Document Re-Link Inspector"
      size="wide"
      dismissLabel="Close"
      footer={
        <>
          <Button
            data-testid="office-relink-extract"
            disabled={!plan.hasEmbeddedProject || busy || !onExtractProject}
            onClick={() => onExtractProject?.()}
          >
            Extract embedded .hlx
          </Button>
          <Button
            variant="accent"
            data-testid="office-relink-apply"
            disabled={selectedRows.length === 0 || busy || !onRelinkSelected}
            onClick={() => onRelinkSelected?.(selectedRows)}
          >
            {`Update ${selectedRows.length} graph${selectedRows.length === 1 ? "" : "s"} in document`}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span
              data-testid="office-relink-format"
              className="rounded bg-control px-2 py-0.5 font-mono text-small-strong text-primary"
            >
              {formatLabel}
            </span>
            <span
              data-testid="office-relink-project-status"
              className="text-small text-secondary"
            >
              {plan.hasEmbeddedProject
                ? "Embedded .hlx project snapshot found"
                : "No embedded .hlx project snapshot"}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="small"
              data-testid="office-relink-select-all"
              disabled={plan.selectableCount === 0 || busy}
              onClick={selectAll}
            >
              Select all updates
            </Button>
            <Button
              size="small"
              data-testid="office-relink-clear"
              disabled={selectedPaths.size === 0 || busy}
              onClick={clearAll}
            >
              Clear
            </Button>
          </div>
        </div>

        {(plan.manifestError || inspection.hashMismatches.length > 0 || error) && (
          <div
            role="alert"
            data-testid="office-relink-warning"
            className="rounded-md border border-support-red/40 bg-support-red/10 p-2.5 text-small text-support-red"
          >
            {error && <p>{error}</p>}
            {plan.manifestError && <p>Manifest error: {plan.manifestError}</p>}
            {inspection.hashMismatches.length > 0 && (
              <p>
                Hash mismatch detected for {inspection.hashMismatches.length} item(s):{" "}
                {inspection.hashMismatches.join(", ")}. Modified images are locked from batch overwrite.
              </p>
            )}
          </div>
        )}

        <div className="overflow-x-auto rounded-md border border-separator">
          <table className="w-full border-collapse text-left text-small">
            <thead className="bg-control text-secondary">
              <tr>
                <th className="w-9 px-2 py-1.5">
                  <span className="sr-only">Select</span>
                </th>
                <th className="px-2 py-1.5">Slot</th>
                <th className="px-2 py-1.5">Embedded graph</th>
                <th className="px-2 py-1.5">Local match</th>
                <th className="px-2 py-1.5">Status</th>
              </tr>
            </thead>
            <tbody>
              {plan.rows.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-4 text-center text-secondary">
                    No PNG graph slots found in this document.
                  </td>
                </tr>
              ) : (
                plan.rows.map((row) => {
                  const meta = STATUS_META[row.status];
                  const checked = row.selectable && selectedPaths.has(row.mediaPath);
                  return (
                    <tr
                      key={row.mediaPath}
                      data-testid={`office-relink-row-${row.imageIndex}`}
                      className="border-t border-separator"
                    >
                      <td className="px-2 py-1.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${row.embeddedTitle}`}
                          data-testid={`office-relink-check-${row.imageIndex}`}
                          checked={checked}
                          disabled={!row.selectable || busy}
                          onChange={() => toggleRow(row)}
                        />
                      </td>
                      <td className="px-2 py-1.5 font-mono text-secondary">image{row.imageIndex}.png</td>
                      <td className="px-2 py-1.5 text-primary">{row.embeddedTitle}</td>
                      <td className="px-2 py-1.5 text-secondary">
                        {row.localTitle ?? "—"}
                      </td>
                      <td className="px-2 py-1.5">
                        <span
                          title={row.reason}
                          className={`inline-block rounded px-1.5 py-0.5 text-small-strong ${meta.cls}`}
                        >
                          {meta.label}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </Dialog>
  );
}
