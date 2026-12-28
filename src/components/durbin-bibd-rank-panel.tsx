// Durbin BIBD Rank Test Panel (Roadmap S2-207).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDurbinBibdRank, parseDurbinBibdText } from "../stats/grouped/durbin-bibd-rank";

// Classic balanced BIBD: t=4, b=4, k=3, r=3, lambda=2
const DEFAULT_BIBD = "block,trt,value\nB1,A,2\nB1,B,5\nB1,C,8\nB2,A,3\nB2,B,6\nB2,D,9\nB3,A,1\nB3,C,7\nB3,D,10\nB4,B,4\nB4,C,6\nB4,D,11";

export function DurbinBibdRankPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_BIBD);
  const result = useMemo(() => {
    const p = parseDurbinBibdText(text);
    return p.ok ? computeDurbinBibdRank({ observations: p.observations }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>BIBD rows (block, treatment, value)</span><textarea data-testid="durbin-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="durbin-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="durbin-output">
            T₁={result.t1ChiSq.toFixed(2)} (p={result.pChiSq.toFixed(4)}) | T₂={result.t2F.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="durbin-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}