// Chow Structural-Break Test Panel (Roadmap S2-239).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChowBreak, parseChowText } from "../stats/column/chow-structural-break";

const DEFAULT_INPUT = '1,2.1,0\n2,3.9,0\n3,6.2,0\n4,7.8,0\n5,10.1,0\n1,5.2,1\n2,7.1,1\n3,8.9,1\n4,11.2,1\n5,12.8,1';

export function ChowBreakPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseChowText(text);
    return parsed.ok ? computeChowBreak({ points: parsed.points }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Points (x, y, regime 0/1)</span><textarea data-testid="chow-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="chow-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="chow-output">
            F={result.f.toFixed(2)} (p={result.p.toFixed(3)})
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="chow-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
