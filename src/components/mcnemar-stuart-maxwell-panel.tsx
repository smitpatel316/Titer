// Stuart-Maxwell & Bhapkar Marginal Homogeneity Panel (Roadmap S2-165).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeStuartMaxwell, parseSquareMatrixText } from "../stats/column/mcnemar-stuart-maxwell";

export function McnemarStuartMaxwellPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("20,5,1\n2,18,4\n0,3,22");
  const result = useMemo(() => {
    const p = parseSquareMatrixText(text);
    return p.ok ? computeStuartMaxwell({ matrix: p.matrix, labels: p.labels }) : p;
  }, [text]);
  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Square k×k paired count matrix</span>
        <textarea data-testid="sm-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? <div role="alert" data-testid="sm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sm-output">Q: {result.stuartMaxwellQ.toFixed(3)} (p={result.pValue.toFixed(4)}) | W: {result.bhapkarW.toFixed(3)}</div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="sm-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
