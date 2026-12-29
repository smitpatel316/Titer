// Rubin Multiple-Imputation Pooling Panel (Roadmap S2-231).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRubinPooling, parseImputationText } from "../stats/column/rubin-mi-pooling";

const DEFAULT_INPUT = '1.0,0.2\n1.2,0.2\n0.8,0.2\n1.1,0.2\n0.9,0.2';

export function RubinMiPoolingPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseImputationText(text);
    return parsed.ok ? computeRubinPooling({ imputations: parsed.imputations }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Imputations (estimate, standard error)</span><textarea data-testid="rubin-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="rubin-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rubin-output">
            Pooled={result.pooled.toFixed(3)} (SE {result.se.toFixed(3)})
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="rubin-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
