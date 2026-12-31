import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeWhtRatio, computeWhtMax, parseStrictFinite } from "../lib/waist-height-ratio-check-calc";
type Tab = "wht-ratio" | "wht-max";
// Batch 219 hub calculator: every input carries a visible label.
export function WaistHeightRatioCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("wht-ratio");
  const [waistCm, setWaistcm] = useState("80"); const [heightCm, setHeightcm] = useState("175");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(waistCm); const v1 = parseStrictFinite(heightCm); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeWhtRatio({ waistCm: v0, heightCm: v1 }); }, [waistCm, heightCm]); const r1 = useMemo(() => { const v0 = parseStrictFinite(heightCm); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeWhtMax({ heightCm: v0 }); }, [heightCm]);
  const active = tab === "wht-ratio" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Waist-to-Height Ratio"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["wht-ratio", "Ratio"], ["wht-max", "Max Waist"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`wht-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "wht-ratio" && <><label className="flex flex-col gap-1 text-xs text-secondary">Waist (cm)<input data-testid="wht-waistCm" aria-label="Waist (cm)" value={waistCm} onChange={(e) => setWaistcm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Height (cm)<input data-testid="wht-heightCm" aria-label="Height (cm)" value={heightCm} onChange={(e) => setHeightcm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>} {tab === "wht-max" && <><label className="flex flex-col gap-1 text-xs text-secondary">Height (cm)<input data-testid="wht-heightCm" aria-label="Height (cm)" value={heightCm} onChange={(e) => setHeightcm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="wht-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="wht-output">{tab === "wht-ratio" && r0.ok && `WHtR=${r0.ratio.toFixed(3)}`} {tab === "wht-max" && r1.ok && `MaxWaist=${r1.maxWaistCm.toFixed(1)}cm`} </div>{onCreateTable && <Button data-testid="wht-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
