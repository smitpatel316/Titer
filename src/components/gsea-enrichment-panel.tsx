// GSEA Enrichment Score & Leading Edge Panel (Roadmap S2-235).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGseaEnrichment, parseRankedSetText } from "../stats/column/gsea-enrichment-score";

const DEFAULT_INPUT = '5,1\n4,1\n3,1\n2,0\n1,0\n0.5,0\n0,0\n-1,0\n-2,0\n-3,0';

export function GseaEnrichmentPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_INPUT);
  const result = useMemo(() => {
    const parsed = parseRankedSetText(text);
    return parsed.ok ? computeGseaEnrichment({ genes: parsed.genes }) : parsed;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Ranked genes (score, in gene set 1/0)</span><textarea data-testid="gsea-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="gsea-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gsea-output">
            ES={result.enrichmentScore.toFixed(2)} | leading edge={result.leadingEdge}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="gsea-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
