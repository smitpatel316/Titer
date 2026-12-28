// Escoufier RV & Modified RV2 Matrix Similarity Panel (Roadmap S2-205).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMantelProcrustesRv, parsePairedBlocksText } from "../stats/multiple/mantel-procrustes-rv";

const DEFAULT_BLOCKS = "1,2\n2,4\n3,6\n4,8\n5,9\n---\n1.1,0.5\n1.9,1.2\n3.1,1.8\n3.8,2.5\n5.2,3.1";

export function MantelProcrustesRvPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_BLOCKS);
  const result = useMemo(() => {
    const p = parsePairedBlocksText(text);
    return p.ok ? computeMantelProcrustesRv({ x: p.x, y: p.y }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Paired Blocks X / Y (separate with ---)</span><textarea data-testid="rv-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="rv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rv-output">
            RV={result.rv.toFixed(3)} | RV₂={result.rv2.toFixed(3)} | p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="rv-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}