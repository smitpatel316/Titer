// Gini, Atkinson, Theil & Palma Inequality Panel (Roadmap S2-216).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGiniInequality, parseInequalityValuesText } from "../stats/column/gini-inequality-suite";

const DEFAULT_INPUT = '12, 18, 22, 25, 30, 38, 45, 60, 85, 140';

export function GiniInequalitySuitePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseInequalityValuesText(text);
    return parsed.ok ? computeGiniInequality({ values: parsed.values }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Non-negative values</span><textarea data-testid="gini-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="gini-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gini-output">
            Gini={result.gini.toFixed(3)} | Theil T={result.theilT.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="gini-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
