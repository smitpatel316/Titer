// Page's L Ordered Trend Test Panel (Roadmap S2-197).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePageTrendRepeated, parsePageTrendMatrixText } from "../stats/column/page-trend-repeated";

const DEFAULT_PT = "D0,D1,D2,D3\n1,2,3,4\n1,3,2,4\n2,2,3,5\n1,2,4,5\n2,3,4,6";

export function PageTrendRepeatedPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_PT);
  const result = useMemo(() => {
    const p = parsePageTrendMatrixText(text);
    return p.ok ? computePageTrendRepeated({ matrix: p.matrix, condNames: p.condNames }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Blocks × ordered conditions (rows = blocks)</span>
        <textarea data-testid="pt-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="pt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pt-output">
            L={result.lStat.toFixed(0)} | Z={result.zStat.toFixed(2)} | p={result.pOneSided.toFixed(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="pt-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
