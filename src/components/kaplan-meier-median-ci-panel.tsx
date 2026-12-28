// Kaplan-Meier Median & Quartile CI Panel (Roadmap S2-184).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKaplanMeierMedianCi, parseKmMedianRows } from "../stats/survival/kaplan-meier-median-ci";

const DEFAULT_KM = [
  "time,event,group",
  "2,1,Control",
  "4,1,Control",
  "5,0,Control",
  "7,1,Control",
  "9,1,Control",
  "12,1,Control",
  "4,1,Treated",
  "8,0,Treated",
  "10,1,Treated",
  "14,0,Treated",
  "18,1,Treated",
  "22,0,Treated",
].join("\n");

export function KaplanMeierMedianCiPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_KM);
  const result = useMemo(() => {
    const p = parseKmMedianRows(text);
    return p.ok ? computeKaplanMeierMedianCi({ rows: p.rows }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Survival rows (time, event 0/1[, group])</span>
        <textarea data-testid="kmmed-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="kmmed-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="kmmed-output">
            {result.groups.map((g) => (
              <div key={g.group}>
                {g.group}: n={g.n} (ev={g.events}) | Median={g.median.estimate === null ? "Not reached" : g.median.estimate.toFixed(1)} [{g.median.ciLo === null ? "Not reached" : g.median.ciLo.toFixed(1)}, {g.median.ciHi === null ? "Not reached" : g.median.ciHi.toFixed(1)}]
              </div>
            ))}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="kmmed-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
