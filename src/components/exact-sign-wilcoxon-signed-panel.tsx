// Exact Paired Nonparametric Suite Panel (Roadmap S2-172).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeExactPairedNonparam, parsePairedValuesText } from "../stats/column/exact-sign-wilcoxon-signed";

export function ExactSignWilcoxonSignedPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("pre,post\n10,13\n12,15\n9,14\n11,12\n14,19\n8,12\n13,18\n10,16");
  const result = useMemo(() => {
    const p = parsePairedValuesText(text);
    return p.ok ? computeExactPairedNonparam({ pairs: p.pairs }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Paired rows (pre, post)</span>
        <textarea data-testid="wilcox-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="wilcox-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wilcox-output">
            W: {result.wStat.toFixed(1)} (p={result.wilcoxonPValue.toFixed(4)}, {result.method}) | HL: {result.pseudomedian.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="wilcox-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
