// Eta / Omega Squared from F Panel (Roadmap S2-263).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEtaOmega, parseEtaText } from "../stats/grouped/eta-omega-squared";

const DEFAULT_INPUT = '4,2,57';

export function EtaOmegaPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseEtaText(text);
    return parsed.ok ? computeEtaOmega(parsed) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Row: F, df1, df2</span><textarea data-testid="etaomega-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="etaomega-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="etaomega-output">
            partial eta2={result.partialEtaSq.toPrecision(4)} | omega2={result.omegaSq.toPrecision(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="etaomega-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
