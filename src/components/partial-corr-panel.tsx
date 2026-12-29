// Partial Correlation from r Panel (Roadmap S2-259).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePartialCorrelationFromR, parsePartialCorrText } from "../stats/xy/partial-correlation";

const DEFAULT_INPUT = '0.5,0,0,103';

export function PartialCorrPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parsePartialCorrText(text);
    return parsed.ok ? computePartialCorrelationFromR(parsed) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Row: rxy, rxz, ryz, n</span><textarea data-testid="partcorr-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="partcorr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="partcorr-output">
            partial r={result.partialR.toPrecision(4)} | CI {result.ciLo.toPrecision(3)} to {result.ciHi.toPrecision(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="partcorr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
