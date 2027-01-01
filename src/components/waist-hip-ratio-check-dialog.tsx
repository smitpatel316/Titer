import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWhrRatio, computeWhrWaist, parseStrictFinite } from "../lib/waist-hip-ratio-check-calc";
type Tab = "whr-ratio" | "whr-waist";
// Batch 225 hub calculator: every input carries a visible label.
export function WaistHipRatioCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("whr-ratio");
  const [waistCm, setWaistCm] = useState("84");
  const [hipCm, setHipCm] = useState("100");
  const [waistHipRatio, setWaistHipRatio] = useState("0.84");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(waistCm); const v1 = parseStrictFinite(hipCm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeWhrRatio({ waistCm: v0, hipCm: v1 }); }, [waistCm, hipCm]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(waistHipRatio); const v1 = parseStrictFinite(hipCm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeWhrWaist({ waistHipRatio: v0, hipCm: v1 }); }, [waistHipRatio, hipCm]);
  const active = tab === "whr-ratio" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Waist-Hip Ratio"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["whr-ratio", "Waist-hip ratio"], ["whr-waist", "Waist circumference (cm)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`whr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "whr-ratio" && <><label className="flex flex-col gap-1 text-xs text-secondary">Waist circumference (cm)<input data-testid="whr-waistCm" aria-label="Waist circumference (cm)" value={waistCm} onChange={(e) => setWaistCm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Hip circumference (cm)<input data-testid="whr-hipCm" aria-label="Hip circumference (cm)" value={hipCm} onChange={(e) => setHipCm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "whr-waist" && <><label className="flex flex-col gap-1 text-xs text-secondary">Waist-hip ratio<input data-testid="whr-waistHipRatio" aria-label="Waist-hip ratio" value={waistHipRatio} onChange={(e) => setWaistHipRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Hip circumference (cm)<input data-testid="whr-hipCm" aria-label="Hip circumference (cm)" value={hipCm} onChange={(e) => setHipCm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="whr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="whr-output">{tab === "whr-ratio" && r0.ok && `Waist-hip ratio=${String(Number(r0.waistHipRatio.toPrecision(6)))}`} {tab === "whr-waist" && r1.ok && `Waist circumference (cm)=${String(Number(r1.waistCm.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="whr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
