// KMO Factorability, Bartlett's Sphericity & Scree Panel (Roadmap S2-189).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHarmanBartlettKmo, parseKmoMatrixText } from "../stats/column/harman-bartlett-kmo";

const DEFAULT_KMO = [
  "X1,X2,X3,X4",
  "10,12,21,20",
  "14,15,29,31",
  "11,10,23,21",
  "18,20,35,38",
  "15,17,30,32",
  "9,8,18,17",
  "21,22,40,42",
  "13,14,25,27",
].join("\n");

export function HarmanBartlettKmoPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_KMO);
  const result = useMemo(() => {
    const p = parseKmoMatrixText(text);
    return p.ok ? computeHarmanBartlettKmo({ matrix: p.matrix, varNames: p.varNames }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary">
        <span>Data matrix (rows = subjects, cols = variables, n &gt; p + 2)</span>
        <textarea data-testid="kmo-input" rows={6} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="kmo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="kmo-output">
            KMO={result.overallKmo.toFixed(3)} ({result.kaiserRating}) | χ²={result.bartlettChi2.toFixed(1)} | Kaiser={result.kaiserCount}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="kmo-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
