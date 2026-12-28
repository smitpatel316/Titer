// Hierarchical Win Ratio Panel (Roadmap S2-173).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWinRatioHierarchical, parseWinRatioText } from "../stats/survival/win-ratio-hierarchical";

export function WinRatioHierarchicalPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("arm,tier1Time,tier1Event,tier2Score\nT,24,0,8\nT,20,0,7\nT,9,1,6\nT,24,0,9\nC,10,1,4\nC,22,0,5\nC,16,0,3\nC,8,1,2");
  const result = useMemo(() => {
    const p = parseWinRatioText(text);
    return p.ok ? computeWinRatioHierarchical({ patients: p.patients }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Patients (arm T/C, tier1Time, tier1Event 0/1, tier2Score)</span>
        <textarea data-testid="wr-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="wr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wr-output">
            WR: {result.winRatio.toFixed(2)} [{result.ciLo.toFixed(2)}, {result.ciHi.toFixed(2)}] | Win Odds: {result.winOdds.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="wr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
