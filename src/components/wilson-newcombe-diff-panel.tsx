// Wilson-Newcombe Score CI Difference Panel (Roadmap S2-204).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWilsonNewcombeDiff, parseStrictFinite } from "../stats/contingency/wilson-newcombe-diff";

export function WilsonNewcombeDiffPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [x1, setX1] = useState("42");
  const [n1, setN1] = useState("60");
  const [x2, setX2] = useState("28");
  const [n2, setN2] = useState("60");
  const result = useMemo(() => {
    const a = parseStrictFinite(x1); const b = parseStrictFinite(n1);
    const c = parseStrictFinite(x2); const d = parseStrictFinite(n2);
    return a === null || b === null || c === null || d === null
      ? { ok: false as const, error: "All counts must be finite." }
      : computeWilsonNewcombeDiff({ x1: a, n1: b, x2: c, n2: d });
  }, [x1, n1, x2, n2]);

  return (
    <div className="flex flex-col gap-3 text-small">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary"><span>Group 1 (x1 / n1)</span><div className="flex gap-1"><input data-testid="wn-x1" value={x1} onChange={(e) => setX1(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={n1} onChange={(e) => setN1(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
        <label className="flex flex-col gap-1 text-secondary"><span>Group 2 (x2 / n2)</span><div className="flex gap-1"><input value={x2} onChange={(e) => setX2(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /><input value={n2} onChange={(e) => setN2(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 text-primary" /></div></label>
      </div>
      {!result.ok ? (
        <div role="alert" data-testid="wn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div>
      ) : (
        <>
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wn-output">
            Δ={result.diff.toFixed(3)} [{result.newcombeCiLo.toFixed(3)}, {result.newcombeCiHi.toFixed(3)}] | p={result.pValue.toFixed(4)}
          </div>
          {onCreateTable && <div className="flex justify-end"><Button variant="accent" data-testid="wn-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button></div>}
        </>
      )}
    </div>
  );
}
