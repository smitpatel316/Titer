// DNA Methylation Beta & M-Values Panel (Roadmap S2-238).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMethylationBetaM, parseMethylationText } from "../stats/column/dna-methylation-beta-mvalue";

const DEFAULT_INPUT = '0.8,0.2\n0.75,0.25\n0.3,0.32\n0.1,0.6';

export function DnaMethylationPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseMethylationText(text);
    return parsed.ok ? computeMethylationBetaM({ sites: parsed.sites }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>CpG sites (case beta, control beta)</span><textarea data-testid="methyl-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="methyl-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="methyl-output">
            delta-beta={result.meanDeltaBeta.toFixed(3)} | delta-M={result.meanDeltaM.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="methyl-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
