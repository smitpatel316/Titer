// DESeq Median-of-Ratios Size Factors Panel (Roadmap S2-236).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDeseqSizeFactors, parseCountMatrixText } from "../stats/column/deseq-median-ratio";

const DEFAULT_INPUT = '100,200\n50,100\n10,20\n1000,2000';

export function DeseqMedianRatioPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseCountMatrixText(text);
    return parsed.ok ? computeDeseqSizeFactors({ counts: parsed.counts }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Count matrix rows (one gene per row, samples as columns)</span><textarea data-testid="deseq-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="deseq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="deseq-output">
            Size factors={result.sizeFactors.map((v) => v.toFixed(2)).join(', ')}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="deseq-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
