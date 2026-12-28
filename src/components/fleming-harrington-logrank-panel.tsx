// Fleming-Harrington Weighted Log-Rank Panel (Roadmap S2-187).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFlemingHarringtonLogrank, parseFlemingHarringtonRows } from "../stats/survival/fleming-harrington-logrank";

const DEFAULT_FH = [
  "time,event,group",
  "2,1,Ctrl", "4,1,Ctrl", "6,1,Ctrl", "8,1,Ctrl", "10,1,Ctrl", "12,1,Ctrl",
  "3,1,IO", "5,1,IO", "9,0,IO", "14,0,IO", "18,0,IO", "22,1,IO",
].join("\n");

export function FlemingHarringtonLogrankPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_FH);
  const result = useMemo(() => {
    const p = parseFlemingHarringtonRows(text);
    return p.ok ? computeFlemingHarringtonLogrank({ rows: p.rows, rho: 0, gamma: 1 }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Survival rows (time, event 0/1, group)</span>
        <textarea data-testid="fh-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="fh-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fh-output">
            G(0,1) Z={result.custom.zStat.toFixed(2)} p={result.custom.pValue.toFixed(4)} | MaxCombo={result.maxComboAbsZ.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="fh-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
