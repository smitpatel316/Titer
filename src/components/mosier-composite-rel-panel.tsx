import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMosierComposite, parseMosierListText } from "../stats/column/mosier-composite-rel";
export function MosierCompositeRelPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [wStr, setWStr] = useState("1 1");
  const [vStr, setVStr] = useState("4 4");
  const [rStr, setRStr] = useState("0.8 0.8");
  const [cStr, setCStr] = useState("16");
  const result = useMemo(() => {
    const wp = parseMosierListText(wStr); if (!wp.ok) return wp;
    const vp = parseMosierListText(vStr); if (!vp.ok) return vp;
    const rp = parseMosierListText(rStr); if (!rp.ok) return rp;
    const compositeVariance = cStr.trim() === "" ? Number.NaN : Number(cStr);
    return computeMosierComposite({ weights: wp.values, variances: vp.values, reliabilities: rp.values, compositeVariance });
  }, [wStr, vStr, rStr, cStr]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Weights (w_1 .. w_k)</span><input aria-label="Component weights" data-testid="mcr-w" value={wStr} onChange={(e) => setWStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    <label className="flex flex-col gap-1 text-secondary"><span>Component variances (Var_1 .. Var_k)</span><input aria-label="Component variances" data-testid="mcr-v" value={vStr} onChange={(e) => setVStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    <label className="flex flex-col gap-1 text-secondary"><span>Component reliabilities (r_1 .. r_k)</span><input aria-label="Component reliabilities" data-testid="mcr-r" value={rStr} onChange={(e) => setRStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    <label className="flex flex-col gap-1 text-secondary"><span>Composite variance Var(Y)</span><input aria-label="Composite score variance" data-testid="mcr-c" value={cStr} onChange={(e) => setCStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="mcr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mcr-output">r_c={result.mosierRel.toFixed(4)} · K={String(result.kParts)}</div>{onCreateTable && <Button data-testid="mcr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
