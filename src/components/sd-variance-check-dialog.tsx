import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSdvVariance, computeSdvSd, parseStrictFinite } from "../lib/sd-variance-check-calc";
type Tab = "sdv-variance" | "sdv-sd";
// Batch 223 hub calculator: every input carries a visible label.
export function SdVarianceCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("sdv-variance");
  const [standardDeviation, setStandardDeviation] = useState("3");
  const [variance, setVariance] = useState("9");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(standardDeviation); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSdvVariance({ standardDeviation: v0 }); }, [standardDeviation]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(variance); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeSdvSd({ variance: v0 }); }, [variance]);
  const active = tab === "sdv-variance" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="SD / Variance"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["sdv-variance", "Variance"], ["sdv-sd", "Standard deviation"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`sdv-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "sdv-variance" && <><label className="flex flex-col gap-1 text-xs text-secondary">Standard deviation<input data-testid="sdv-standardDeviation" aria-label="Standard deviation" value={standardDeviation} onChange={(e) => setStandardDeviation(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "sdv-sd" && <><label className="flex flex-col gap-1 text-xs text-secondary">Variance<input data-testid="sdv-variance" aria-label="Variance" value={variance} onChange={(e) => setVariance(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="sdv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="sdv-output">{tab === "sdv-variance" && r0.ok && `Variance=${String(Number(r0.variance.toPrecision(6)))}`} {tab === "sdv-sd" && r1.ok && `Standard deviation=${String(Number(r1.standardDeviation.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="sdv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
