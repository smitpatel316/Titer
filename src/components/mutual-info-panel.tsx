// Mutual Information (Contingency) Panel (Roadmap S2-255).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMutualInformation, parseCountMatrixText } from "../stats/grouped/mutual-information-contingency";

const DEFAULT_INPUT = '10,0\n0,10';

export function MutualInfoPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseCountMatrixText(text);
    return parsed.ok ? computeMutualInformation({ counts: parsed.counts }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Count table (one row per line)</span><textarea data-testid="mutinfo-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="mutinfo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mutinfo-output">
            MI={result.miBits.toPrecision(4)} bits | NMI={result.normalizedMi.toPrecision(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="mutinfo-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
