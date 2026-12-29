// Antibody Titration Stain Index Panel (Roadmap S2-252).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTitrationStainIndex, parseTitrationText } from "../stats/column/antibody-titration-stain-index";

const DEFAULT_INPUT = '1,1000,100,50\n0.5,600,90,30\n0.25,300,85,25';

export function StainIndexPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseTitrationText(text);
    return parsed.ok ? computeTitrationStainIndex({ points: parsed.points }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Points (concentration, MFI+, MFI-, SD-)</span><textarea data-testid="stainidx-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="stainidx-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="stainidx-output">
            optimal={result.optimalConcentration} | SI={result.maxStainIndex.toPrecision(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="stainidx-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
