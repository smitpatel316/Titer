// Van Elteren Stratified Wilcoxon Test Panel (Roadmap S2-219).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeVanElteren, parseStratifiedWilcoxonText } from "../stats/grouped/van-elteren-stratified-wilcoxon";

const DEFAULT_INPUT = 'A: 5.1,5.4,5.2,5.6\nB: 6.1,6.4,6.2,6.6\nA: 7.0,7.3,7.1\nB: 8.0,8.2,8.4';

export function VanElterenStratifiedWilcoxonPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseStratifiedWilcoxonText(text);
    return parsed.ok ? computeVanElteren({ strata: parsed.strata }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Strata (A row then B row per stratum)</span><textarea data-testid="velteren-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="velteren-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="velteren-output">
            z={result.z.toFixed(2)} | p={result.pTwoSided.toExponential(2)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="velteren-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
