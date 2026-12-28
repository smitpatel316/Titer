// Wald-Wolfowitz Runs, Turning Points & Von Neumann Ratio Panel (Roadmap S2-200).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNelsonRunsWaldWolfowitz, parseSequenceValuesText } from "../stats/column/nelson-runs-wald-wolfowitz";

const DEFAULT_RUNS = "10.1, 9.8, 10.4, 9.6, 10.2, 9.9, 10.5, 9.7, 10.3, 9.5, 10.6, 9.8";

export function NelsonRunsWaldWolfowitzPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_RUNS);
  const result = useMemo(() => {
    const p = parseSequenceValuesText(text);
    return p.ok ? computeNelsonRunsWaldWolfowitz({ values: p.values }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Ordered numeric sequence (&gt;= 6)</span><textarea data-testid="runs-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="runs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="runs-output">
            R={result.runs} (p={result.runsP.toFixed(4)}) | T={result.turningPoints} | η={result.vonNeumannEta.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="runs-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
