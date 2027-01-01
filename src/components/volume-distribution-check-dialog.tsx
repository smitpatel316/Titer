import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeVodVolume, computeVodConcentration, parseStrictFinite } from "../lib/volume-distribution-check-calc";
type Tab = "vod-volume" | "vod-concentration";
// Batch 224 hub calculator: every input carries a visible label.
export function VolumeDistributionCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("vod-volume");
  const [doseMg, setDoseMg] = useState("500");
  const [concentrationMgPerL, setConcentrationMgPerL] = useState("10");
  const [volumeLiters, setVolumeLiters] = useState("50");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(doseMg); const v1 = parseStrictFinite(concentrationMgPerL); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeVodVolume({ doseMg: v0, concentrationMgPerL: v1 }); }, [doseMg, concentrationMgPerL]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(doseMg); const v1 = parseStrictFinite(volumeLiters); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeVodConcentration({ doseMg: v0, volumeLiters: v1 }); }, [doseMg, volumeLiters]);
  const active = tab === "vod-volume" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Volume of Distribution"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["vod-volume", "Volume of distribution (L)"], ["vod-concentration", "Concentration (mg/L)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`vod-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "vod-volume" && <><label className="flex flex-col gap-1 text-xs text-secondary">Dose (mg)<input data-testid="vod-doseMg" aria-label="Dose (mg)" value={doseMg} onChange={(e) => setDoseMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Concentration (mg/L)<input data-testid="vod-concentrationMgPerL" aria-label="Concentration (mg/L)" value={concentrationMgPerL} onChange={(e) => setConcentrationMgPerL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "vod-concentration" && <><label className="flex flex-col gap-1 text-xs text-secondary">Dose (mg)<input data-testid="vod-doseMg" aria-label="Dose (mg)" value={doseMg} onChange={(e) => setDoseMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume of distribution (L)<input data-testid="vod-volumeLiters" aria-label="Volume of distribution (L)" value={volumeLiters} onChange={(e) => setVolumeLiters(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="vod-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="vod-output">{tab === "vod-volume" && r0.ok && `Volume of distribution (L)=${String(Number(r0.volumeLiters.toPrecision(6)))}`} {tab === "vod-concentration" && r1.ok && `Concentration (mg/L)=${String(Number(r1.concentrationMgPerL.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="vod-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
