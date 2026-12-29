// Theil-Sen Robust Slope Panel (Roadmap S2-245).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTheilSen, parseXyText } from "../stats/column/theil-sen-slope";

const DEFAULT_INPUT = '0,1\n1,3\n2,5\n3,7\n4,20';

export function TheilSenPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseXyText(text);
    return parsed.ok ? computeTheilSen({ points: parsed.points }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Points (x, y per line)</span><textarea data-testid="theilsen-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="theilsen-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="theilsen-output">
            slope={result.slope.toPrecision(4)} | intercept={result.intercept.toPrecision(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="theilsen-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
