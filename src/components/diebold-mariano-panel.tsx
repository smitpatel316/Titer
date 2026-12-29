// Diebold-Mariano Forecast Comparison Panel (Roadmap S2-241).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDieboldMariano, parseLossDiffText } from "../stats/column/diebold-mariano-forecast";

const DEFAULT_INPUT = '0.21 0.18 0.25 0.12 0.3 0.16 0.22 0.19 0.27 0.14 0.24 0.2 0.17 0.26 0.13 0.23 0.21 0.15 0.28 0.18';

export function DieboldMarianoPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseLossDiffText(text);
    return parsed.ok ? computeDieboldMariano({ values: parsed.values }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Loss differentials d = L(model 1) - L(model 2)</span><textarea data-testid="dm-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="dm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dm-output">
            DM={result.dm.toFixed(2)} (p={result.p.toFixed(3)})
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="dm-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
