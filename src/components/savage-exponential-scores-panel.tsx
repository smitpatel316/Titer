// Savage Exponential-Scores Two-Sample Panel (Roadmap S2-271).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSavageExponentialScores, parseTwoSampleListsText } from "../stats/column/savage-exponential-scores";

const DEFAULT_SAVAGE = "A: 1.2, 2.4, 3.1, 4.5, 5.2\nB: 4.8, 6.9, 8.3, 11.2, 15.7";

export function SavageExponentialScoresPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_SAVAGE);
  const result = useMemo(() => {
    const p = parseTwoSampleListsText(text);
    return p.ok ? computeSavageExponentialScores({ a: p.a, b: p.b }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Two samples (one per line)</span><textarea data-testid="sav-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="sav-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sav-output">
            Z={result.zStat.toFixed(3)} | p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="sav-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
