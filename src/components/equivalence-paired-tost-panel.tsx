// Paired Equivalence TOST Panel (Roadmap S2-181).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePairedTost, parsePairedTostText } from "../stats/column/equivalence-paired-tost";

export function EquivalencePairedTostPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [text, setText] = useState("ref,test\n10.0,10.2\n12.0,11.9\n15.0,15.3\n18.0,17.8\n20.0,20.2\n14.0,14.1");
  const [scale, setScale] = useState<"ratio" | "difference">("ratio");
  const result = useMemo(() => {
    const p = parsePairedTostText(text);
    return p.ok ? computePairedTost({ pairs: p.pairs, scale }) : p;
  }, [text, scale]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <label className="flex flex-col gap-1 text-secondary"><span>Scale</span>
        <select data-testid="ptost-scale" value={scale} onChange={(e) => setScale(e.target.value as "ratio" | "difference")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
          <option value="ratio">Log-ratio GMR (0.80 – 1.25)</option>
          <option value="difference">Paired difference (−1.0 – +1.0)</option>
        </select>
      </label>
      <label className="flex flex-col gap-1 text-secondary"><span>Paired rows (ref, test)</span>
        <textarea data-testid="ptost-input" rows={4} value={text} onChange={(e) => setText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />
      </label>
      {!result.ok ? (
        <div role="alert" data-testid="ptost-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ptost-output">
            Est: {result.estimate.toFixed(3)} [{result.ci90Lo.toFixed(3)}, {result.ci90Hi.toFixed(3)}] | {result.equivalent ? "Equivalent" : "Not equiv."}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="ptost-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
