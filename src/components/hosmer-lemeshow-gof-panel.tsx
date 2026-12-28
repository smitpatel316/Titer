// Hosmer-Lemeshow GOF & Calibration Panel (Roadmap S2-193).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHosmerLemeshowGof, parseHosmerLemeshowRows } from "../stats/contingency/hosmer-lemeshow-gof";

const DEFAULT_HL = [
  "y,prob",
  "0,0.08", "0,0.12", "0,0.18", "0,0.22", "0,0.31",
  "1,0.42", "0,0.48", "1,0.61", "1,0.72", "1,0.85",
  "1,0.88", "1,0.92",
].join("\n");

export function HosmerLemeshowGofPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_HL);
  const result = useMemo(() => {
    const p = parseHosmerLemeshowRows(text);
    return p.ok ? computeHosmerLemeshowGof({ rows: p.rows, groups: 4 }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Rows (observed 0/1, predicted prob)</span>
        <textarea data-testid="hl-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="hl-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hl-output">
            χ²={result.chi2.toFixed(2)} (df={result.df}, p={result.pValue.toFixed(4)}) | {result.goodFit ? "PASS" : "MISFIT"} | Brier={result.brierScore.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="hl-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
