import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBrennanPhiDependability, parseBrennanGStudyText } from "../stats/column/brennan-phi-dependability";

export function BrennanPhiDependabilityPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("2.4 0.8 3.6 10 0.5");

  const result = useMemo(() => {
    const p = parseBrennanGStudyText(raw);
    return p.ok ? computeBrennanPhiDependability(p) : p;
  }, [raw]);

  return (
    <div data-testid="brennan-phi-dependability-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>G/D-study params: varPerson varItem varResidual dStudyItems cutOffset</span>
        <input aria-label="G and D study parameters" data-testid="bpd-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="bpd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bpd-output">
            n&apos;={String(result.dStudyItems)} · E*rho^2={result.gCoeffErho2.toFixed(4)} · Phi={result.phiDependability.toFixed(4)} · Phi(lam)={result.phiLambda.toFixed(4)}
          </div>
          {onCreateTable && <Button data-testid="bpd-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
