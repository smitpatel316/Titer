// Seahorse OCR Bioenergetics Panel (Roadmap S2-254).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSeahorseOcr, parseOcrPhasesText } from "../stats/column/seahorse-ocr-bioenergetics";

const DEFAULT_INPUT = '100\n40\n180\n10';

export function SeahorseOcrPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseOcrPhasesText(text);
    return parsed.ok ? computeSeahorseOcr({ phases: parsed.phases }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Phase OCR (basal, oligomycin, FCCP, rotenone+antimycin)</span><textarea data-testid="seahorse-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="seahorse-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="seahorse-output">
            basal={result.basalRespiration.toPrecision(4)} | spare={result.spareCapacity.toPrecision(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="seahorse-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
