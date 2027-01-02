import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRajuBeta, parseRajuNumbersText } from "../stats/column/raju-beta-rel";
export function RajuBetaRelPanel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [lenStr, setLenStr] = useState("10 20 30");
  const [varStr, setVarStr] = useState("2 6 10");
  const [totStr, setTotStr] = useState("40");
  const result = useMemo(() => {
    const lp = parseRajuNumbersText(lenStr);
    if (!lp.ok) return lp;
    const vp = parseRajuNumbersText(varStr);
    if (!vp.ok) return vp;
    const varTotal = totStr.trim() === "" ? Number.NaN : Number(totStr);
    return computeRajuBeta({ subtestLengths: lp.values, subtestVariances: vp.values, varTotal });
  }, [lenStr, varStr, totStr]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Subtest item counts (n_1 .. n_k)</span><input aria-label="Subtest item counts" data-testid="rbr-lens" value={lenStr} onChange={(e) => setLenStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    <label className="flex flex-col gap-1 text-secondary"><span>Subtest variances (Var_1 .. Var_k)</span><input aria-label="Subtest variances" data-testid="rbr-vars" value={varStr} onChange={(e) => setVarStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    <label className="flex flex-col gap-1 text-secondary"><span>Total-score variance Var(T)</span><input aria-label="Total score variance" data-testid="rbr-tot" value={totStr} onChange={(e) => setTotStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="rbr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rbr-output">beta={result.rajuBeta.toFixed(4)} · N={result.totalItems === null ? "undefined (overflow)" : String(result.totalItems)}</div>{onCreateTable && <Button data-testid="rbr-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
