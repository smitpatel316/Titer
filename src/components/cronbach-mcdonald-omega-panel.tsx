// McDonald's Omega & Reliability Suite Panel (Roadmap S2-183).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCronbachMcdonaldOmega, parseCronbachOmegaMatrix } from "../stats/column/cronbach-mcdonald-omega";

const DEFAULT_ITEMS = [
  "Q1,Q2,Q3,Q4",
  "4,4,5,4",
  "2,3,2,2",
  "5,4,5,5",
  "3,3,2,3",
  "4,5,4,4",
  "1,2,1,2",
  "3,4,3,3",
  "5,5,4,5",
].join("\n");

export function CronbachMcdonaldOmegaPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_ITEMS);
  const result = useMemo(() => {
    const p = parseCronbachOmegaMatrix(text);
    return p.ok ? computeCronbachMcdonaldOmega({ matrix: p.matrix, itemNames: p.itemNames }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Item-response matrix (CSV/TSV, rows = respondents, cols = items)</span>
        <textarea data-testid="omega-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="omega-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="omega-output">
            ω_t={result.mcdonaldOmegaTotal.toFixed(3)} | α={result.cronbachAlpha.toFixed(3)} [{result.alphaCiLo.toFixed(3)}, {result.alphaCiHi.toFixed(3)}] | SB={result.spearmanBrownSplitHalf.toFixed(3)} | λ_6={result.guttmanLambda6.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="omega-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
