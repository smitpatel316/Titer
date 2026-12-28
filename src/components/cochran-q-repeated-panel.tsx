// Cochran's Q Test for Repeated Binary Outcomes Panel (Roadmap S2-190).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCochranQRepeated, parseCochranQMatrixText } from "../stats/contingency/cochran-q-repeated";

const DEFAULT_CQ = [
  "Base,Wk4,Wk8",
  "0,1,1",
  "0,0,1",
  "1,1,1",
  "0,1,1",
  "0,0,1",
  "0,1,0",
  "0,1,1",
  "0,0,1",
].join("\n");

export function CochranQRepeatedPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_CQ);
  const result = useMemo(() => {
    const p = parseCochranQMatrixText(text);
    return p.ok ? computeCochranQRepeated({ matrix: p.matrix, condNames: p.condNames }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Binary matrix (0/1, rows = subjects, cols = conditions &gt;= 3)</span>
        <textarea data-testid="cq-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="cq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cq-output">
            Q={result.qStat.toFixed(2)} (df={result.df}, p={result.pValue.toFixed(4)}) | η_Q²={result.etaQ2.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="cq-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
