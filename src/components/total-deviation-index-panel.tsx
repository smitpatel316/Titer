// Total Deviation Index & Coverage Probability Panel (Roadmap S2-227).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTotalDeviationIndex, parsePairedDeltaText } from "../stats/grouped/total-deviation-index";

const DEFAULT_INPUT = 'delta,2\n10,10.5\n20,19\n30,31.5\n40,39.5\n50,52\n60,58\n70,71\n80,78.5\n90,90\n100,103';

export function TotalDeviationIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parsePairedDeltaText(text);
    return parsed.ok ? computeTotalDeviationIndex({ x: parsed.x, y: parsed.y, delta: parsed.delta }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Optional 'delta, value' row, then paired rows (A, B)</span><textarea data-testid="tdi-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="tdi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tdi-output">
            TDI90={result.tdi90.toFixed(2)} | Coverage={result.coverage.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="tdi-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
