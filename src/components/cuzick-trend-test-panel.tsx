// Cuzick Trend Test (Ordered Groups) Panel (Roadmap S2-221).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCuzickTrend, parseCuzickText } from "../stats/grouped/cuzick-trend-test";

const DEFAULT_INPUT = '0: 1,2,3\n1: 4,5,6\n2: 7,8,9';

export function CuzickTrendTestPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseCuzickText(text);
    return parsed.ok ? computeCuzickTrend({ groups: parsed.groups }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Ordered groups (score: values, one row per group)</span><textarea data-testid="cuzick-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="cuzick-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cuzick-output">
            z={result.z.toFixed(2)} | p={result.pTwoSided.toExponential(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="cuzick-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
