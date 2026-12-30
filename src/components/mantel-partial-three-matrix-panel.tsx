// Smouse-Long-Sokal Partial Mantel Panel (Roadmap S2-279).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeMantelPartialThreeMatrix,
  parseThreeMatricesText,
} from "../stats/multiple/mantel-partial-three-matrix";

const DEFAULT_MATRICES = [
  "0 1 2 3 4",
  "1 0 1 2 3",
  "2 1 0 1 2",
  "3 2 1 0 1",
  "4 3 2 1 0",
  "",
  "0 1.2 2.1 2.9 4.3",
  "1.2 0 0.8 2.2 3.1",
  "2.1 0.8 0 1.1 1.9",
  "2.9 2.2 1.1 0 0.9",
  "4.3 3.1 1.9 0.9 0",
  "",
  "0 3 1 4 2",
  "3 0 2 1 3",
  "1 2 0 3 1",
  "4 1 3 0 2",
  "2 3 1 2 0",
].join("\n");

export function MantelPartialThreeMatrixPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [raw, setRaw] = useState(DEFAULT_MATRICES);
  const result = useMemo(() => {
    const parsed = parseThreeMatricesText(raw);
    return parsed.ok ? computeMantelPartialThreeMatrix(parsed) : parsed;
  }, [raw]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Three Symmetric Distance Matrices (A, B, C separated by blank lines)</span>
        <textarea
          data-testid="pmantel-input"
          rows={8}
          value={raw}
          onChange={(e) => setRaw(e.target.value)}
          className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary"
        />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="pmantel-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {result.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pmantel-output">
            r(A,B·C)={result.rPartial.toFixed(4)} · r(A,B)={result.rAb.toFixed(3)} · p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && (
            <Button data-testid="pmantel-insert-btn" onClick={() => onCreateTable(result.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
