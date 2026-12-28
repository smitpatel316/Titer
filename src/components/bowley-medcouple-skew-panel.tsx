// Bowley & Medcouple Robust Skewness Panel (Roadmap S2-213).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBowleyMedcoupleSkew, parseSkewValuesText } from "../stats/column/bowley-medcouple-skew";

const DEFAULT_INPUT = '1.2, 1.5, 1.7, 1.9, 2.1, 2.4, 2.9, 3.8, 5.6, 9.2';

export function BowleyMedcoupleSkewPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseSkewValuesText(text);
    return parsed.ok ? computeBowleyMedcoupleSkew({ values: parsed.values }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Values (comma or space separated)</span><textarea data-testid="skew-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="skew-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="skew-output">
            Bowley={result.bowley.toFixed(3)} | MC={result.medcouple.toFixed(3)} | outliers={result.outlierCount}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="skew-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
