// Siegel Repeated-Median Regression Panel (Roadmap S2-222).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRepeatedMedian, parseXyRowsText } from "../stats/xy/repeated-median-regression";

const DEFAULT_INPUT = '1,3\n2,5\n3,7\n4,9\n5,100';

export function RepeatedMedianRegressionPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseXyRowsText(text);
    return parsed.ok ? computeRepeatedMedian({ x: parsed.x, y: parsed.y }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Rows (x, y)</span><textarea data-testid="repmed-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="repmed-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="repmed-output">
            slope={result.slope.toFixed(2)} | intercept={result.intercept.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="repmed-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
