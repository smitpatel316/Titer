// Bray-Curtis, Jaccard & Morisita-Horn Similarity Panel (Roadmap S2-223).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDissimilarity, parseAbundancePairText } from "../stats/column/bray-curtis-jaccard-dissimilarity";

const DEFAULT_INPUT = 'A: 10,0,5\nB: 5,5,5';

export function BrayCurtisJaccardPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseAbundancePairText(text);
    return parsed.ok ? computeDissimilarity({ a: parsed.a, b: parsed.b }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Abundance rows (A: counts, B: counts)</span><textarea data-testid="braycurtis-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="braycurtis-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="braycurtis-output">
            Bray-Curtis={result.brayCurtis.toFixed(3)} | Morisita-Horn={result.morisitaHorn.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="braycurtis-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
