import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeKuderRichardson21, parseKr21SummaryText } from "../stats/column/kuder-richardson-kr21";
export function KuderRichardsonKr21Panel({ onCreateTable }: { onCreateTable?: (table: TableData) => void }) {
  const [raw, setRaw] = useState("10 5 10");
  const result = useMemo(() => { const p = parseKr21SummaryText(raw); return p.ok ? computeKuderRichardson21(p) : p; }, [raw]);
  return (<div className="flex flex-col gap-3 text-small">
    <label className="flex flex-col gap-1 text-secondary"><span>K items, Mean score, Total variance</span><input aria-label="K items mean score total variance" data-testid="kr21-input" value={raw} onChange={(e) => setRaw(e.target.value)} className="w-full rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
    {!result.ok ? <div role="alert" data-testid="kr21-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{result.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="kr21-output">KR21={result.kr21.toFixed(4)} · meanP={result.meanP.toFixed(4)}</div>{onCreateTable && <Button data-testid="kr21-insert-btn" onClick={() => onCreateTable(result.tableData)}>Insert Table</Button>}</>)}
  </div>);
}
