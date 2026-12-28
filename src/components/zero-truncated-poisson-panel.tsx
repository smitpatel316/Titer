// Zero-Truncated Poisson & Chao1/Zelterman Panel (Roadmap S2-180).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeZeroTruncatedPoisson, parsePositiveCountsText } from "../stats/column/zero-truncated-poisson";

export function ZeroTruncatedPoissonPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("1, 1, 1, 2, 2, 3, 1, 2, 4, 1, 2, 3");
  const result = useMemo(() => {
    const p = parsePositiveCountsText(text);
    return p.ok ? computeZeroTruncatedPoisson({ counts: p.counts }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Positive integer capture counts (≥ 1)</span>
        <textarea data-testid="ztp-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ztp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ztp-output">
            λ̂: {result.lambdaMle.toFixed(3)} | N̂(HT): {result.nTotalHt.toFixed(1)} | Chao1: {result.chao1Total.toFixed(1)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="ztp-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
