// Time-Dependent IPCW ROC & AUC(t0) Panel (Roadmap S2-191).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTimeDependentRoc, parseStrictFinite, parseTimeDepMarkerRows } from "../stats/survival/time-dependent-roc";

const DEFAULT_TD = [
  "time,event,marker",
  "2,1,8.5", "4,1,7.2", "5,0,6.0", "6,1,6.8",
  "8,1,5.1", "11,0,3.2", "14,0,2.4", "18,0,1.9",
].join("\n");

export function TimeDependentRocPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_TD);
  const [horizon, setHorizon] = useState("10");

  const result = useMemo(() => {
    const p = parseTimeDepMarkerRows(text);
    const h = parseStrictFinite(horizon);
    if (!p.ok) return p;
    return h === null ? { ok: false as const, error: "Horizon must be finite." } : computeTimeDependentRoc({ rows: p.rows, horizon: h });
  }, [text, horizon]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Horizon t_0</span><input data-testid="tdr-horizon" value={horizon} onChange={(e) => setHorizon(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
      <label className="flex flex-col gap-1 text-secondary"><span>Rows (time, event 0/1, marker)</span>
        <textarea data-testid="tdr-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="tdr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tdr-output">
            AUC(t_0)={result.aucAtHorizon.toFixed(3)} | Cut={result.optimalCutoff.toFixed(1)} | J={result.youdenJ.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="tdr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
