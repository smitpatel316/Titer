import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTverskySim, parseTverskyText } from "../stats/column/tversky-binary-sim";
export function TverskyBinarySimPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("18 2 2");
  const [alpha, setAlpha] = useState("0.5");
  const [beta, setBeta] = useState("0.5");
  const result = useMemo(() => {
    const p = parseTverskyText(raw);
    if (!p.ok) return p;
    const aNum = alpha.trim() === "" ? Number.NaN : Number(alpha);
    const bNum = beta.trim() === "" ? Number.NaN : Number(beta);
    return computeTverskySim({ ...p, alpha: aNum, beta: bNum });
  }, [raw, alpha, beta]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Counts: a b c</span><input aria-label="Binary counts a b c" data-testid="tvs-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    <div className="grid grid-cols-2 gap-2">
      <label className="flex flex-col gap-1 text-secondary"><span>Alpha weight</span><input aria-label="Alpha weight" data-testid="tvs-alpha" value={alpha} onChange={(e) => setAlpha(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
      <label className="flex flex-col gap-1 text-secondary"><span>Beta weight</span><input aria-label="Beta weight" data-testid="tvs-beta" value={beta} onChange={(e) => setBeta(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    </div>
    {!result.ok ? <div role="alert" data-testid="tvs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tvs-output">T={result.tversky.toFixed(4)} · alpha={result.alpha.toFixed(2)} · beta={result.beta.toFixed(2)}</div>{onCreateTable && <Button data-testid="tvs-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
