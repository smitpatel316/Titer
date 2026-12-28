// Van der Waerden Normal-Scores ANOVA Panel (Roadmap S2-201).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeVanDerWaerdenRank, parseVdwGroupsText } from "../stats/column/van-der-waerden-rank";

const DEFAULT_VDW = "Ctrl: 10, 11, 12, 9, 11\nLow: 14, 15, 13, 16, 15\nHigh: 21, 24, 22, 20, 23";

export function VanDerWaerdenRankPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_VDW);
  const result = useMemo(() => {
    const p = parseVdwGroupsText(text);
    return p.ok ? computeVanDerWaerdenRank({ groups: p.groups }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Groups (Name: v1, v2, ...)</span><textarea data-testid="vdw-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="vdw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vdw-output">
            T₁={result.t1Stat.toFixed(2)} | p={result.pValue.toFixed(4)} | ε²={result.epsilon2.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="vdw-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
