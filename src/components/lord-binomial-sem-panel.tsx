import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeLordBinomialSem, parseLordBinomialText } from "../stats/column/lord-binomial-sem";

export function LordBinomialSemPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("38 50");
  const [conf, setConf] = useState<"0.90" | "0.95" | "0.99">("0.95");

  const result = useMemo(() => {
    const p = parseLordBinomialText(raw);
    if (!p.ok) return p;
    return computeLordBinomialSem({ ...p, confidenceLevel: conf });
  }, [raw, conf]);

  return (
    <div data-testid="lord-binomial-sem-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Raw score and item count: X n (e.g. 38 50)</span>
        <input aria-label="Raw score and item count" data-testid="lbs-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Confidence level</span>
        <select aria-label="Confidence level" data-testid="lbs-conf" value={conf} onChange={(e) => setConf(e.target.value as "0.90" | "0.95" | "0.99")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
          <option value="0.90">90%</option>
          <option value="0.95">95%</option>
          <option value="0.99">99%</option>
        </select>
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="lbs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="lbs-output">
            n={String(result.itemCount)} · SEM(X)={result.conditionalSem.toFixed(4)} · Ratio={result.relativeSemRatio.toFixed(3)} · Band=[{result.bandLow.toFixed(2)}, {result.bandHigh.toFixed(2)}]
          </div>
          {onCreateTable && <Button data-testid="lbs-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
