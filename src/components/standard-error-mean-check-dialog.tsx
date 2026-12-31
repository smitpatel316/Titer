import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSemSem, computeSemSd, parseStrictFinite } from "../lib/standard-error-mean-check-calc";
type Tab = "sem-sem" | "sem-sd";
// Batch 220 hub calculator: every input carries a visible label.
export function StandardErrorMeanCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("sem-sem");
  const [standardDeviation, setStandardDeviation] = useState("15");
  const [sampleSize, setSampleSize] = useState("25");
  const [standardError, setStandardError] = useState("3");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(standardDeviation); const v1 = parseStrictFinite(sampleSize); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSemSem({ standardDeviation: v0, sampleSize: v1 }); }, [standardDeviation, sampleSize]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(standardError); const v1 = parseStrictFinite(sampleSize); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSemSd({ standardError: v0, sampleSize: v1 }); }, [standardError, sampleSize]);
  const active = tab === "sem-sem" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Standard Error of the Mean"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "sem-sem", "SEM"], ["sem-sd", "SD from SEM"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`sem-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "sem-sem" && <><label className="flex flex-col gap-1 text-xs text-secondary">Standard deviation<input data-testid="sem-standardDeviation" aria-label="Standard deviation" value={standardDeviation} onChange={(e) => setStandardDeviation(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sample size (n)<input data-testid="sem-sampleSize" aria-label="Sample size (n)" value={sampleSize} onChange={(e) => setSampleSize(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "sem-sd" && <><label className="flex flex-col gap-1 text-xs text-secondary">Standard error<input data-testid="sem-standardError" aria-label="Standard error" value={standardError} onChange={(e) => setStandardError(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sample size (n)<input data-testid="sem-sampleSize" aria-label="Sample size (n)" value={sampleSize} onChange={(e) => setSampleSize(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="sem-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sem-output">{tab === "sem-sem" && r0.ok && `Standard error=${Number(r0.standardError.toPrecision(6))}`} {tab === "sem-sd" && r1.ok && `Standard deviation=${Number(r1.standardDeviation.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="sem-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
