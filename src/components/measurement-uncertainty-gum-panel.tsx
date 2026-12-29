// GUM Measurement Uncertainty Budget Panel (Roadmap S2-228).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGumBudget, parseUncertaintyText } from "../stats/column/measurement-uncertainty-gum";

const DEFAULT_INPUT = 'repeatability,0.3\ncalibration,0.4';

export function MeasurementUncertaintyGumPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseUncertaintyText(text);
    return parsed.ok ? computeGumBudget({ components: parsed.components }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Components (name, uncertainty[, sensitivity[, std|rect|tri]])</span><textarea data-testid="gum-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="gum-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gum-output">
            uc={result.combined.toFixed(2)} | U(k=2)={result.expandedK2.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="gum-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
