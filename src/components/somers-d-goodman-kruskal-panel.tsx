// Somers' D, Goodman-Kruskal Gamma & Tau-b/c Panel (Roadmap S2-198).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSomersDGoodmanKruskal, parseOrderedContingencyText } from "../stats/contingency/somers-d-goodman-kruskal";

const DEFAULT_SD = "18,6,2\n5,16,7\n1,5,20";

export function SomersDGoodmanKruskalPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_SD);
  const result = useMemo(() => {
    const p = parseOrderedContingencyText(text);
    return p.ok ? computeSomersDGoodmanKruskal({ table: p.table }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Ordered r×c counts (one row per line)</span>
        <textarea data-testid="sdg-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="sdg-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sdg-output">
            γ={result.gamma.toFixed(3)} | D(Y|X)={result.somersDYx.toFixed(3)} | τ_b={result.tauB.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="sdg-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
