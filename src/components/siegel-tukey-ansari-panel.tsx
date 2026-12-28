// Siegel-Tukey & Ansari-Bradley Dispersion Panel (Roadmap S2-195).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSiegelTukeyAnsari, parseTwoSampleListsText } from "../stats/column/siegel-tukey-ansari";

const DEFAULT_ST = "A: 9.8, 10.0, 10.1, 10.2, 9.9, 10.0\nB: 7.5, 12.8, 8.2, 11.9, 6.9, 13.1";

export function SiegelTukeyAnsariPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_ST);
  const result = useMemo(() => {
    const p = parseTwoSampleListsText(text);
    return p.ok ? computeSiegelTukeyAnsari({ x: p.x, y: p.y }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Two samples (2 lines: Name: v1, v2, ...)</span>
        <textarea data-testid="sta-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="sta-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sta-output">
            AB p={result.ansariP.toFixed(4)} | ST p={result.siegelTukeyP.toFixed(4)} | F={result.varianceRatioF.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="sta-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
