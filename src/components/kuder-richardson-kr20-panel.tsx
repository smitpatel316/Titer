import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKuderRichardson20, parseKr20ProbsText } from "../stats/column/kuder-richardson-kr20";
export function KuderRichardsonKr20Panel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("0.5 0.5 0.5 0.5 0.5 0.5 0.5 0.5 0.5 0.5");
  const [varStr, setVarStr] = useState("10");
  const result = useMemo(() => {
    const p = parseKr20ProbsText(raw);
    if (!p.ok) return p;
    const totalVariance = varStr.trim() === "" ? Number.NaN : Number(varStr);
    return computeKuderRichardson20({ itemProbs: p.itemProbs, totalVariance });
  }, [raw, varStr]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>Item pass proportions (p_1 .. p_K)</span><input aria-label="Item pass proportions" data-testid="kr20-probs" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    <label className="flex flex-col gap-1 text-secondary"><span>Total score variance</span><input aria-label="Total score variance" data-testid="kr20-var" value={varStr} onChange={(e) => setVarStr(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="kr20-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="kr20-output">KR20={result.kr20.toFixed(4)} · K={String(result.kItems)} · sumPQ={result.sumPQ.toFixed(4)}</div>{onCreateTable && <Button data-testid="kr20-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
