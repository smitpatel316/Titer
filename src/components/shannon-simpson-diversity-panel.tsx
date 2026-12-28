// Shannon, Simpson, Pielou & Chao1 Alpha Diversity Panel (Roadmap S2-211).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeShannonSimpsonDiversity, parseTaxonCountsText } from "../stats/contingency/shannon-simpson-diversity";

const DEFAULT_TAXA = "taxon,count\nBacteroides,45\nFaecalibacterium,32\nRoseburia,18\nBlautia,12\nAkkermansia,2\nPrevotella,1\nRuminococcus,1";

export function ShannonSimpsonDiversityPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_TAXA);
  const result = useMemo(() => {
    const p = parseTaxonCountsText(text);
    return p.ok ? computeShannonSimpsonDiversity({ counts: p.counts }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Taxon counts ([name,] count)</span><textarea data-testid="div-input" rows={5} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="div-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="div-output">
            H&apos;={result.shannonH.toFixed(3)} | 1−D={result.simpsonOneMinusD.toFixed(3)} | Chao1={result.chao1.toFixed(1)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="div-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}