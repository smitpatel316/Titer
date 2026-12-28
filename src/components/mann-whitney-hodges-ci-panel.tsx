// Tie-Corrected Mann-Whitney U & Hodges-Lehmann Shift Panel (Roadmap S2-163).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMannWhitneyHodges, parseTwoGroupText } from "../stats/column/mann-whitney-hodges-ci";

export function MannWhitneyHodgesCiPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("A: 12.1, 13.4, 14.0, 13.4, 15.2\nB: 9.8, 10.2, 11.0, 10.5, 9.9");
  const result = useMemo(() => {
    const p = parseTwoGroupText(text);
    return p.ok ? computeMannWhitneyHodges({ groupA: p.groupA, groupB: p.groupB }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Two groups (line 1 = A, line 2 = B)</span>
        <textarea data-testid="mw-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="mw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mw-output">
            HL Shift: {result.hodgesLehmannShift.toFixed(2)} | A₁₂: {result.varghaDelaneyA12.toFixed(2)} | p: {result.pValue.toFixed(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="mw-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
