// Copy-Number Log2 Ratio Segments Panel (Roadmap S2-242).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCopyNumberLog2, parseCnSegmentText } from "../stats/column/copy-number-log2ratio";

const DEFAULT_INPUT = '1.4,500\n0.05,2000\n-1.2,300\n0.4,800';

export function CopyNumberLog2Panel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseCnSegmentText(text);
    return parsed.ok ? computeCopyNumberLog2({ segments: parsed.segments }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Segments (log2 ratio, length kb)</span><textarea data-testid="cnlog2-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="cnlog2-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cnlog2-output">
            weighted log2={result.weightedMeanLog2.toFixed(3)} | altered={result.fractionAltered.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="cnlog2-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
