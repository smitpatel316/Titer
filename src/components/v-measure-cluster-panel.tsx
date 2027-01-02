import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeVMeasure, parseVMeasureMatrixText } from "../stats/column/v-measure-cluster";

const DEFAULT_MATRIX = "40, 2, 0\n1, 35, 3\n0, 2, 42";

export function VMeasureClusterPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [matrixText, setMatrixText] = useState(DEFAULT_MATRIX);
  const [betaStr, setBetaStr] = useState("1");

  const res = useMemo(() => {
    const parsed = parseVMeasureMatrixText(matrixText);
    if (!parsed.ok) return parsed;
    const t = betaStr.trim();
    const beta = t ? Number(t) : Number.NaN;
    if (!Number.isFinite(beta)) return { ok: false as const, error: "Beta must be a finite positive number." };
    return computeVMeasure({ counts: parsed.counts, beta });
  }, [matrixText, betaStr]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>True-class vs predicted-cluster matrix (rows = classes, cols = clusters)</span>
        <textarea
          aria-label="True-class vs predicted-cluster matrix"
          rows={5}
          value={matrixText}
          onChange={(e) => setMatrixText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-primary"
        />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Beta weight (&gt;1 favors completeness, &lt;1 favors homogeneity)</span>
        <input
          aria-label="Beta weight"
          value={betaStr}
          onChange={(e) => setBetaStr(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
        />
      </label>
      {!res.ok ? (
        <div role="alert" data-testid="vm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {res.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vm-output">
            V={res.vMeasure.toFixed(4)} · h={res.homogeneity.toFixed(4)} · c={res.completeness.toFixed(4)} · NMI={res.nmiArithmetic.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="vm-insert-btn" onClick={() => onCreateTable(res.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
