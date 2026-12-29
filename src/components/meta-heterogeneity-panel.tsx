// Meta-Analysis Heterogeneity (I2) Panel (Roadmap S2-251).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMetaHeterogeneity, parseEffectsText } from "../stats/column/meta-heterogeneity-i2";

const DEFAULT_INPUT = '0.2,0.1\n0.5,0.15\n0.1,0.2';

export function MetaHeterogeneityPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseEffectsText(text);
    return parsed.ok ? computeMetaHeterogeneity({ studies: parsed.studies }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Studies (effect, SE)</span><textarea data-testid="metai2-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="metai2-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="metai2-output">
            I2={result.i2Pct.toPrecision(4)}% | Q={result.q.toPrecision(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="metai2-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
