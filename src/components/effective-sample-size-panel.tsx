// Effective Sample Size (Weights) Panel (Roadmap S2-257).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEffectiveSampleSize, parseWeightsText } from "../stats/column/effective-sample-size-weights";

const DEFAULT_INPUT = '3\n1\n1\n1';

export function EffectiveSampleSizePanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseWeightsText(text);
    return parsed.ok ? computeEffectiveSampleSize({ weights: parsed.weights }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Weights (one per line)</span><textarea data-testid="essw-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="essw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="essw-output">
            ESS={result.ess.toPrecision(4)} | DEFF={result.designEffect.toPrecision(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="essw-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
