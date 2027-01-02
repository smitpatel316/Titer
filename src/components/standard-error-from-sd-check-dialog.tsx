import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSesSe, computeSesSd, parseStrictFinite } from "../lib/standard-error-from-sd-check-calc";
type Tab = "ses-se" | "ses-sd";
// Batch 227 hub calculator: every input carries a visible label.
export function StandardErrorFromSdCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ses-se");
  const [standardDeviation, setStandardDeviation] = useState("12");
  const [sampleCount, setSampleCount] = useState("36");
  const [standardError, setStandardError] = useState("2");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(standardDeviation); const v1 = parseStrictFinite(sampleCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSesSe({ standardDeviation: v0, sampleCount: v1 }); }, [standardDeviation, sampleCount]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(standardError); const v1 = parseStrictFinite(sampleCount); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSesSd({ standardError: v0, sampleCount: v1 }); }, [standardError, sampleCount]);
  const active = tab === "ses-se" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Standard Error from SD"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ses-se", "Standard error"], ["ses-sd", "Standard deviation"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ses-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ses-se" && <><label className="flex flex-col gap-1 text-xs text-secondary">Standard deviation<input data-testid="ses-standardDeviation" aria-label="Standard deviation" value={standardDeviation} onChange={(e) => setStandardDeviation(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sample count<input data-testid="ses-sampleCount" aria-label="Sample count" value={sampleCount} onChange={(e) => setSampleCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ses-sd" && <><label className="flex flex-col gap-1 text-xs text-secondary">Standard error<input data-testid="ses-standardError" aria-label="Standard error" value={standardError} onChange={(e) => setStandardError(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Sample count<input data-testid="ses-sampleCount" aria-label="Sample count" value={sampleCount} onChange={(e) => setSampleCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ses-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ses-output">{tab === "ses-se" && r0.ok && `Standard error=${String(Number(r0.standardError.toPrecision(6)))}`} {tab === "ses-sd" && r1.ok && `Standard deviation=${String(Number(r1.standardDeviation.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="ses-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
