// Lin's Concordance Correlation Coefficient Panel (Roadmap S2-209).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLinConcordanceCcc, parsePairedXyText } from "../stats/xy/lin-concordance-ccc";

const DEFAULT_XY = "ref,test\n10.0,10.2\n15.0,14.8\n20.0,20.5\n25.0,24.9\n30.0,30.4\n35.0,34.7";

export function LinConcordanceCccPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_XY);
  const result = useMemo(() => {
    const p = parsePairedXyText(text);
    return p.ok ? computeLinConcordanceCcc({ x: p.x, y: p.y }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Paired values (x, y)</span><textarea data-testid="ccc-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="ccc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ccc-output">
            CCC={result.ccc.toFixed(4)} [{result.ciLo.toFixed(3)}, {result.ciHi.toFixed(3)}] ({result.rating})
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="ccc-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}