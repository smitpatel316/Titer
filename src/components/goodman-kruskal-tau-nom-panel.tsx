import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGoodmanKruskalTau, parseGkTauMatrixText } from "../stats/column/goodman-kruskal-tau-nom";

const DEFAULT_MAT = [
  "35 10 5",
  "8 30 12",
  "2 10 38",
].join("\n");

export function GoodmanKruskalTauNomPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState(DEFAULT_MAT);

  const result = useMemo(() => {
    const p = parseGkTauMatrixText(raw);
    return p.ok ? computeGoodmanKruskalTau(p) : p;
  }, [raw]);

  return (
    <div data-testid="goodman-kruskal-tau-nom-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>R x C contingency counts (one row per line)</span>
        <textarea rows={4} aria-label="Nominal contingency count matrix" data-testid="gkt-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="gkt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gkt-output">
            tau(Y|X)={result.tauColGivenRow === null ? "undefined" : result.tauColGivenRow.toFixed(4)} · tau(X|Y)={result.tauRowGivenCol === null ? "undefined" : result.tauRowGivenCol.toFixed(4)} · C(Y|X)={result.margolinLightCol === null ? "undefined" : result.margolinLightCol.toFixed(2)}
          </div>
          {onCreateTable && <Button data-testid="gkt-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
