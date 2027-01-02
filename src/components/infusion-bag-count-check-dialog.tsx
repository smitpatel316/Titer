import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIbcCount, computeIbcTotal, parseStrictFinite } from "../lib/infusion-bag-count-check-calc";
type Tab = "ibc-count" | "ibc-total";
// Batch 226 hub calculator: every input carries a visible label.
export function InfusionBagCountCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ibc-count");
  const [totalInfusionVolumeMl, setTotalInfusionVolumeMl] = useState("3000");
  const [volumePerBagMl, setVolumePerBagMl] = useState("1000");
  const [bagCount, setBagCount] = useState("3");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(totalInfusionVolumeMl); const v1 = parseStrictFinite(volumePerBagMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeIbcCount({ totalInfusionVolumeMl: v0, volumePerBagMl: v1 }); }, [totalInfusionVolumeMl, volumePerBagMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(bagCount); const v1 = parseStrictFinite(volumePerBagMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeIbcTotal({ bagCount: v0, volumePerBagMl: v1 }); }, [bagCount, volumePerBagMl]);
  const active = tab === "ibc-count" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Infusion Bag Count"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ibc-count", "Bag count"], ["ibc-total", "Total infusion volume (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ibc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ibc-count" && <><label className="flex flex-col gap-1 text-xs text-secondary">Total infusion volume (mL)<input data-testid="ibc-totalInfusionVolumeMl" aria-label="Total infusion volume (mL)" value={totalInfusionVolumeMl} onChange={(e) => setTotalInfusionVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume per bag (mL)<input data-testid="ibc-volumePerBagMl" aria-label="Volume per bag (mL)" value={volumePerBagMl} onChange={(e) => setVolumePerBagMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ibc-total" && <><label className="flex flex-col gap-1 text-xs text-secondary">Bag count<input data-testid="ibc-bagCount" aria-label="Bag count" value={bagCount} onChange={(e) => setBagCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume per bag (mL)<input data-testid="ibc-volumePerBagMl" aria-label="Volume per bag (mL)" value={volumePerBagMl} onChange={(e) => setVolumePerBagMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ibc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ibc-output">{tab === "ibc-count" && r0.ok && `Bag count=${String(r0.bagCount)}`} {tab === "ibc-total" && r1.ok && `Total infusion volume (mL)=${(Number.isInteger(r1.totalInfusionVolumeMl) ? String(r1.totalInfusionVolumeMl) : String(Number(r1.totalInfusionVolumeMl.toPrecision(6))))}`} </div>{onCreateTable && <Button data-testid="ibc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
