// Brier / IPA, Logistic Recalibration & ECE Panel (Roadmap S2-166).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCalibrationRecalibration, parseCalibrationPairsText } from "../stats/column/brier-net-benefit-dca";

const DEFAULT_PAIRS = `0.1,0
0.2,0
0.25,0
0.3,1
0.4,0
0.55,1
0.65,1
0.7,0
0.8,1
0.9,1`;

export function BrierNetBenefitDcaPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_PAIRS);
  const result = useMemo(() => {
    const p = parseCalibrationPairsText(text);
    return p.ok ? computeCalibrationRecalibration({ pairs: p.pairs }) : p;
  }, [text]);
  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Pairs (predicted prob, outcome 0/1)</span>
        <textarea data-testid="brier-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? <div role="alert" data-testid="brier-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="brier-output">Brier: {result.brier.toFixed(3)} | IPA: {result.ipaPct.toFixed(1)}% | Slope: {result.calibSlope.toFixed(2)} | ECE: {result.ece.toFixed(3)}</div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="brier-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
