import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKelleyTrueScore, parseKelleyLineText } from "../stats/column/kelley-true-score";

export function KelleyTrueScorePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("118 100 15 0.88");
  const [conf, setConf] = useState<"0.90" | "0.95" | "0.99">("0.95");

  const result = useMemo(() => {
    const p = parseKelleyLineText(raw);
    if (!p.ok) return p;
    return computeKelleyTrueScore({ ...p, confidenceLevel: conf });
  }, [raw, conf]);

  return (
    <div data-testid="kelley-true-score-panel" className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Observed score, mean, SD, reliability: X mu SD r_xx</span>
        <input aria-label="Observed score mean SD reliability" data-testid="kts-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
      </label>
      <label className="flex flex-col gap-1 text-secondary">
        <span>Confidence level</span>
        <select aria-label="Confidence level" data-testid="kts-conf" value={conf} onChange={(e) => setConf(e.target.value as "0.90" | "0.95" | "0.99")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
          <option value="0.90">90%</option>
          <option value="0.95">95%</option>
          <option value="0.99">99%</option>
        </select>
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="kts-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="kts-output">
            T_hat={result.regressedTrueScore.toFixed(3)} · SEE={result.see.toFixed(3)} · SEM={result.sem.toFixed(3)} · CI=[{result.seeCiLow.toFixed(2)}, {result.seeCiHigh.toFixed(2)}]
          </div>
          {onCreateTable && <Button data-testid="kts-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}
        </>
      )}
    </div>
  );
}
