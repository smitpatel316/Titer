// Mardia Multivariate Skewness & Kurtosis Panel (Roadmap S2-202).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMultivariateMardiaSkew, parseMardiaMatrixText } from "../stats/column/multivariate-mardia-skew";

const DEFAULT_MARDIA = "X,Y\n1.0,2.1\n2.1,3.9\n2.8,6.2\n4.2,7.9\n5.0,10.1\n3.5,6.8\n1.8,3.4\n4.6,9.2";

export function MultivariateMardiaSkewPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_MARDIA);
  const result = useMemo(() => {
    const p = parseMardiaMatrixText(text);
    return p.ok ? computeMultivariateMardiaSkew({ matrix: p.matrix }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Multivariate rows (p &gt;= 2, n &gt;= p + 4)</span><textarea data-testid="mrd-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="mrd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mrd-output">
            b₁={result.b1pSkew.toFixed(3)} (p={result.skewP.toFixed(3)}) | b₂={result.b2pKurt.toFixed(2)} | Out={result.outlierCount}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="mrd-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
