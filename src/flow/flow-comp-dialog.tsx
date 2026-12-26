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
  // Sweep 176 C15: the matrix is normalized to the channel count on
  // the way in — extra rows/columns are never hidden-but-applied, and
  // missing cells are created (1 on the diagonal, 0 elsewhere) instead
  // of rendering blank and uneditable.
  const dimensionMismatch =
    initialMatrix.length !== channels.length ||
    initialMatrix.some((row) => row.length !== channels.length);
  const normalize = (): number[][] =>
    channels.map((_, r) =>
      channels.map((_, c) => {
        const v = initialMatrix[r]?.[c];
        return typeof v === "number" && Number.isFinite(v) ? v : r === c ? 1 : 0;
      }),
    );
  const [matrix, setMatrix] = useState<number[][]>(normalize);
  // Cell text is kept verbatim while typing (sweep 176 C15): clearing
  // a cell or typing a decimal/negative must not be fought by
  // reformatting the parsed number back into the input.
  const [cellText, setCellText] = useState<string[][]>(() =>
    normalize().map((row) => row.map((v) => String(v))),
  );

  // Sweep 175 A4: reset when (re)opened with a new matrix/channels —
  // useState's initializer runs once, so a second open showed (and
  // could apply) the previous file's edited matrix.
  const propsSignature = JSON.stringify([channels, initialMatrix]);
  useEffect(() => {
    if (open) {
      const next = normalize();
      setMatrix(next);
      setCellText(next.map((row) => row.map((v) => String(v))));
    }
    // Content signature, not identity: an inline-literal matrix from
    // the parent must not reset the user's edits on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, propsSignature]);

  const report = useMemo(() => auditSpilloverMatrix(channels, matrix), [channels, matrix]);
  const hasError = report.issues.some((issue) => issue.severity === "error");
  const hasInvalidCell = cellText.some((row) =>
    row.some((t) => t.trim() === "" || !Number.isFinite(Number(t))),
  );

  const updateCell = (r: number, c: number, raw: string) => {
    setCellText((prev) =>
      prev.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? raw : v)) : row)),
    );
    const val = Number(raw);
    if (raw.trim() !== "" && Number.isFinite(val)) {
      setMatrix((prev) =>
        prev.map((row, ri) => (ri === r ? row.map((v, ci) => (ci === c ? val : v)) : row)),
      );
    }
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
          disabled={!report.invertible || hasError || hasInvalidCell}
          onClick={() =>
            report.invertible &&
            !hasError &&
            !hasInvalidCell &&
            onApply(matrix.map((r) => r.slice()), report)
          }
        >
          Apply Compensation
        </Button>
      }
    >
      <div className="flex flex-col gap-3 text-small">
        {dimensionMismatch && (
          <p
            role="alert"
            data-testid="flow-comp-dimension-warning"
            className="rounded border border-support-red/40 bg-support-red/10 p-2 text-support-red"
          >
            The supplied matrix did not match the {channels.length} channels — it was resized to{" "}
            {channels.length}×{channels.length} (missing cells filled, extra rows/columns dropped).
            Check every value before applying.
          </p>
        )}
        {hasInvalidCell && (
          <p role="alert" className="text-support-red">
            Every cell needs a number before the matrix can be applied.
          </p>
        )}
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
                        aria-label={`${rowCh} into ${colCh}`}
                        value={cellText[r]?.[c] ?? ""}
                        onChange={(e) => updateCell(r, c, e.target.value)}
                        className="h-7 w-20 rounded border border-separator bg-surface px-1.5"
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
