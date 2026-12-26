// Accessible flow cytometry compensation matrix editor with live QC audit (Roadmap D4-1b).
import { useEffect, useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import { auditSpilloverMatrix, type SpilloverQcReport } from "./comp-qc";

export interface FlowCompDialogProps {
  open: boolean;
  onClose: () => void;
  channels: readonly string[];
  initialMatrix: readonly (readonly number[])[];
  onApply: (matrix: number[][], report: SpilloverQcReport) => void;
}

export function FlowCompDialog({
  open,
  onClose,
  channels,
  initialMatrix,
  onApply,
}: FlowCompDialogProps) {
  const [matrix, setMatrix] = useState<number[][]>(() => initialMatrix.map((row) => row.slice()));

  // Sweep 175 A4: reset when (re)opened with a new matrix/channels —
  // useState's initializer runs once, so a second open showed (and
  // could apply) the previous file's edited matrix.
  const propsSignature = JSON.stringify([channels, initialMatrix]);
  useEffect(() => {
    if (open) setMatrix(initialMatrix.map((row) => row.slice()));
    // Content signature, not identity: an inline-literal matrix from
    // the parent must not reset the user's edits on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, propsSignature]);

  const report = useMemo(() => auditSpilloverMatrix(channels, matrix), [channels, matrix]);
  const hasError = report.issues.some((issue) => issue.severity === "error");

  const updateCell = (r: number, c: number, raw: string) => {
    const val = raw.trim() === "" ? 0 : Number(raw);
    setMatrix((prev) =>
      prev.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? val : v)) : row)),
    );
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Compensation Matrix & Spillover QC"
      size="wide"
      footer={
        <Button
          variant="accent"
          disabled={!report.invertible || hasError}
          onClick={() =>
            report.invertible && !hasError && onApply(matrix.map((r) => r.slice()), report)
          }
        >
          Apply Compensation
        </Button>
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex flex-wrap gap-3 text-secondary">
          <span>Invertible: {report.invertible ? "Yes" : "No"}</span>
          <span>Determinant: {report.determinant.toFixed(4)}</span>
          <span>Max off-diagonal: {(report.maxOffDiagonal * 100).toFixed(1)}%</span>
        </div>

        <div className="overflow-auto rounded border border-separator">
          <table className="w-full border-collapse text-left font-mono text-small">
            <thead className="bg-control">
              <tr>
                <th className="border-b border-separator px-2 py-1">From \ Into</th>
                {channels.map((ch) => (
                  <th key={ch} className="border-b border-separator px-2 py-1">
                    {ch}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {channels.map((rowCh, r) => (
                <tr key={rowCh}>
                  <th className="border-b border-separator/50 bg-control/40 px-2 py-1 font-medium">
                    {rowCh}
                  </th>
                  {channels.map((colCh, c) => (
                    <td key={colCh} className="border-b border-separator/50 px-1 py-1">
                      <input
                        type="number"
                        step="0.01"
                        disabled={r === c}
                        aria-label={`${rowCh} into ${colCh}`}
                        value={Number.isFinite(matrix[r]?.[c]) ? String(matrix[r]![c]) : ""}
                        onChange={(e) => updateCell(r, c, e.target.value)}
                        className="h-7 w-20 rounded border border-separator bg-surface px-1.5 disabled:bg-control disabled:text-secondary"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {report.issues.length > 0 && (
          <ul role="alert" className="flex flex-col gap-1 rounded border border-separator bg-control/40 p-2">
            {report.issues.map((issue, idx) => (
              <li
                key={idx}
                className={issue.severity === "error" ? "text-support-red font-medium" : "text-secondary"}
              >
                [{issue.severity.toUpperCase()}] {issue.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Dialog>
  );
}
