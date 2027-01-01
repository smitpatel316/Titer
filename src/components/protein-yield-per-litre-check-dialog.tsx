import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePylPerLitre, computePylTotal, parseStrictFinite } from "../lib/protein-yield-per-litre-check-calc";
type Tab = "pyl-per-litre" | "pyl-total";
// Batch 225 hub calculator: every input carries a visible label.
export function ProteinYieldPerLitreCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pyl-per-litre");
  const [totalProteinMg, setTotalProteinMg] = useState("250");
  const [cultureVolumeL, setCultureVolumeL] = useState("0.5");
  const [yieldMgPerL, setYieldMgPerL] = useState("500");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalProteinMg); const v1 = parseStrictFinite(cultureVolumeL); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePylPerLitre({ totalProteinMg: v0, cultureVolumeL: v1 }); }, [totalProteinMg, cultureVolumeL]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(yieldMgPerL); const v1 = parseStrictFinite(cultureVolumeL); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePylTotal({ yieldMgPerL: v0, cultureVolumeL: v1 }); }, [yieldMgPerL, cultureVolumeL]);
  const active = tab === "pyl-per-litre" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Protein Yield per Litre"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pyl-per-litre", "Protein yield (mg/L)"], ["pyl-total", "Total protein (mg)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pyl-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pyl-per-litre" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total protein (mg)<input data-testid="pyl-totalProteinMg" aria-label="Total protein (mg)" value={totalProteinMg} onChange={(e) => setTotalProteinMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Culture volume (L)<input data-testid="pyl-cultureVolumeL" aria-label="Culture volume (L)" value={cultureVolumeL} onChange={(e) => setCultureVolumeL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "pyl-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Protein yield (mg/L)<input data-testid="pyl-yieldMgPerL" aria-label="Protein yield (mg/L)" value={yieldMgPerL} onChange={(e) => setYieldMgPerL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Culture volume (L)<input data-testid="pyl-cultureVolumeL" aria-label="Culture volume (L)" value={cultureVolumeL} onChange={(e) => setCultureVolumeL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="pyl-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pyl-output">{tab === "pyl-per-litre" && r0.ok && `Protein yield (mg/L)=${String(Number(r0.yieldMgPerL.toPrecision(6)))}`} {tab === "pyl-total" && r1.ok && `Total protein (mg)=${String(Number(r1.totalProteinMg.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="pyl-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
