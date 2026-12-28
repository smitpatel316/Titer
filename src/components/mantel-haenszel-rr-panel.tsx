// Stratified Mantel-Haenszel Risk Ratio & Risk Difference Panel (Roadmap S2-196).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMantelHaenszelRr, parseMantelStrataText } from "../stats/contingency/mantel-haenszel-rr";

const DEFAULT_MH = "name,a,b,c,d\nSite1,12,38,20,30\nSite2,8,42,15,35\nSite3,15,35,24,26";

export function MantelHaenszelRrPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_MH);
  const result = useMemo(() => {
    const p = parseMantelStrataText(text);
    return p.ok ? computeMantelHaenszelRr({ strata: p.strata }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Strata ([name,] a, b, c, d)</span>
        <textarea data-testid="mhrr-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="mhrr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mhrr-output">
            RR={result.rrMh.toFixed(2)} [{result.rrCiLo.toFixed(2)}, {result.rrCiHi.toFixed(2)}] | I²={result.i2Pct.toFixed(0)}%
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="mhrr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
