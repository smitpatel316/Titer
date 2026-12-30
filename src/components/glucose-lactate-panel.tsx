// Glucose-Lactate Flux Panel (Roadmap S2-268).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGlucoseLactateFlux, parseFluxText } from "../stats/column/glucose-lactate-flux";

const DEFAULT_INPUT = '5,8';

export function GlucoseLactatePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseFluxText(text);
    return parsed.ok ? computeGlucoseLactateFlux(parsed) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Rows: glucose consumed mM, lactate produced mM</span><textarea data-testid="gluclactate-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="gluclactate-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gluclactate-output">
            yield={result.meanYield.toPrecision(4)} mol/mol | {result.pctTheoreticalMax.toPrecision(3)}% of max
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="gluclactate-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
