// Mendelian Randomization (IVW, Egger, Weighted Median) Panel (Roadmap S2-230).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMendelianRandomization, parseMrVariantText } from "../stats/column/mendelian-randomization-ivw";

const DEFAULT_INPUT = '0.1,0.05,0.02\n0.2,0.1,0.03\n0.3,0.15,0.04\n0.15,0.075,0.025\n0.25,0.125,0.035';

export function MendelianRandomizationPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseMrVariantText(text);
    return parsed.ok ? computeMendelianRandomization({ variants: parsed.variants }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Variants (beta exposure, beta outcome, SE outcome)</span><textarea data-testid="mr-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="mr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mr-output">
            IVW={result.ivw.toFixed(3)} | Egger intercept={result.eggerIntercept.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="mr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
