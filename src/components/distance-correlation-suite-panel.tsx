// Distance Correlation (Nonlinear Dependence) Panel (Roadmap S2-217).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDistanceCorrelation, parsePairedDistanceText } from "../stats/xy/distance-correlation-suite";

const DEFAULT_INPUT = '-3,9\n-2,4\n-1,1\n0,0\n1,1\n2,4\n3,9';

export function DistanceCorrelationSuitePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parsePairedDistanceText(text);
    return parsed.ok ? computeDistanceCorrelation({ x: parsed.x, y: parsed.y }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Paired values (x, y per row)</span><textarea data-testid="dcor-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="dcor-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dcor-output">
            dCor={result.distanceCorrelation.toFixed(3)} | r={result.pearsonR.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="dcor-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
