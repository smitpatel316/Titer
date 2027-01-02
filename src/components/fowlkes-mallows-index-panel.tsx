import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFowlkesMallows, parseClusterMatrixText } from "../stats/column/fowlkes-mallows-index";

const DEFAULT_MATRIX = "42, 3, 1\n2, 38, 4\n1, 5, 44";

export function FowlkesMallowsIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [matrixText, setMatrixText] = useState(DEFAULT_MATRIX);

  const res = useMemo(() => {
    const parsed = parseClusterMatrixText(matrixText);
    if (!parsed.ok) return parsed;
    return computeFowlkesMallows({ counts: parsed.counts });
  }, [matrixText]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Clustering contingency matrix (rows = reference, cols = predicted)</span>
        <textarea
          aria-label="Clustering contingency matrix"
          rows={5}
          value={matrixText}
          onChange={(e) => setMatrixText(e.target.value)}
          className="rounded border border-separator bg-control p-2 font-mono text-primary"
        />
      </label>
      {!res.ok ? (
        <div role="alert" data-testid="fm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
          {res.error}
        </div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fm-output">
            N={res.totalN === null ? "undefined (overflow)" : String(res.totalN)} · FM={res.fowlkesMallows.toFixed(4)} · ARI={res.adjustedRandIndex.toFixed(4)} · RI={res.randIndex.toFixed(4)} · {res.band}
          </div>
          {onCreateTable && (
            <Button data-testid="fm-insert-btn" onClick={() => onCreateTable(res.tableData)}>
              Insert Table
            </Button>
          )}
        </>
      )}
    </div>
  );
}
