// Additive Interaction: RERI, AP & Synergy Index Panel (Roadmap S2-226).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeReri, parseReriText } from "../stats/contingency/additive-interaction-reri";

const DEFAULT_INPUT = '00,10,1000\n10,30,1000\n01,40,1000\n11,100,1000';

export function AdditiveInteractionReriPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseReriText(text);
    return parsed.ok ? computeReri({ groups: parsed.groups }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Rows (group 00/10/01/11, cases, total)</span><textarea data-testid="reri-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="reri-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="reri-output">
            RERI={result.reri.toFixed(2)} | AP={result.attributableProportion.toFixed(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="reri-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
