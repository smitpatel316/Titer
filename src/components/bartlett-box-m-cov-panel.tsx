// Box's M Covariance Homogeneity Panel (Roadmap S2-276).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBartlettBoxMCov, parseGroupedMatrixText } from "../stats/multiple/bartlett-box-m-cov";

const DEFAULT_BOXM = "grp,x1,x2\nA,1.0,2.1\nA,2.1,3.9\nA,3.0,6.2\nA,4.2,7.8\nA,2.5,5.0\nB,1.2,2.4\nB,2.0,4.2\nB,3.1,5.9\nB,4.0,8.1\nB,2.8,5.5";

export function BartlettBoxMCovPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_BOXM);
  const result = useMemo(() => {
    const p = parseGroupedMatrixText(text);
    return p.ok ? computeBartlettBoxMCov({ groups: p.groups }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Grouped matrix (group, x1, x2, ...)</span><textarea data-testid="boxm-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="boxm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="boxm-output">
            M={result.boxM.toFixed(2)} | χ²={result.chiSq.toFixed(2)} | p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="boxm-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
