import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHammingBinary, parseHammingBinaryText } from "../stats/column/hamming-binary-dist";
export function HammingBinaryDistPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("16 2 2 20");
  const result = useMemo(() => { const p = parseHammingBinaryText(raw); return p.ok ? computeHammingBinary(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>2x2 counts: a b c d</span><input aria-label="2x2 counts a b c d" data-testid="hbd-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="hbd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="hbd-output">dH={result.hammingDist.toFixed(4)} · S={result.matchSim.toFixed(4)} · mismatches={String(result.mismatches)}</div>{onCreateTable && <Button data-testid="hbd-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
