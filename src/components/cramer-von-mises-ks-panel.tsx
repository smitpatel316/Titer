// Cramer-von Mises & Kuiper Two-Sample Panel (Roadmap S2-210).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCramerVonMisesKs, parseTwoSampleListsText } from "../stats/column/cramer-von-mises-ks";

const DEFAULT_TWO = "A: 1.1, 1.4, 1.9, 2.1, 2.4, 2.8\nB: 2.3, 2.7, 3.1, 3.6, 4.0, 4.5";

export function CramerVonMisesKsPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState(DEFAULT_TWO);
  const result = useMemo(() => {
    const p = parseTwoSampleListsText(text);
    return p.ok ? computeCramerVonMisesKs({ a: p.a, b: p.b }) : p;
  }, [text]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Two samples (one per line)</span><textarea data-testid="cvm-input" rows={3} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" /></label>
      {!result.ok ? (
        <div role="alert" data-testid="cvm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cvm-output">
            T={result.cvmT.toFixed(3)} (p={result.cvmP.toFixed(4)}) | V={result.kuiperV.toFixed(3)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="cvm-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}