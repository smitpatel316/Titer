// Peto Rare-Event Meta-Analysis Panel (Roadmap S2-203).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePetoOddsMetaRare, parsePetoStudiesText } from "../stats/contingency/peto-odds-meta-rare";

const DEFAULT_PETO = "study,e1,n1,e0,n0\nTrialA,2,100,6,100\nTrialB,0,80,3,80\nTrialC,1,120,5,120";

export function PetoOddsMetaRarePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_PETO);
  const result = useMemo(() => {
    const p = parsePetoStudiesText(text);
    return p.ok ? computePetoOddsMetaRare({ studies: p.studies }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Studies ([name,] e1, n1, e0, n0)</span><textarea data-testid="peto-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="peto-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="peto-output">
            OR={result.petoOr.toFixed(2)} [{result.ciLo.toFixed(2)}, {result.ciHi.toFixed(2)}] | I²={result.i2Pct.toFixed(0)}%
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="peto-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
