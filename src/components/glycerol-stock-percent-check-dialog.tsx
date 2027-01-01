import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGspVolume, computeGspPercent, parseStrictFinite } from "../lib/glycerol-stock-percent-check-calc";
type Tab = "gsp-volume" | "gsp-percent";
// Batch 222 hub calculator: every input carries a visible label.
export function GlycerolStockPercentCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("gsp-volume");
  const [finalVolumeMl, setFinalvolumeml] = useState("10");
  const [glycerolPercent, setGlycerolpercent] = useState("15");
  const [glycerolVolumeMl, setGlycerolvolumeml] = useState("1.5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(finalVolumeMl); const v1 = parseStrictFinite(glycerolPercent); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGspVolume({ finalVolumeMl: v0, glycerolPercent: v1 }); }, [finalVolumeMl, glycerolPercent]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(glycerolVolumeMl); const v1 = parseStrictFinite(finalVolumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGspPercent({ glycerolVolumeMl: v0, finalVolumeMl: v1 }); }, [glycerolVolumeMl, finalVolumeMl]);
  const active = tab === "gsp-volume" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Glycerol Stock Percent (v/v)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["gsp-volume", "Volume"], ["gsp-percent", "Percent"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`gsp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "gsp-volume" && <><label className="flex flex-col gap-1 text-xs text-secondary">Final volume (mL)<input data-testid="gsp-finalVolumeMl" aria-label="Final volume (mL)" value={finalVolumeMl} onChange={(e) => setFinalvolumeml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Glycerol (% v/v of final)<input data-testid="gsp-glycerolPercent" aria-label="Glycerol (% v/v of final)" value={glycerolPercent} onChange={(e) => setGlycerolpercent(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "gsp-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Glycerol volume (mL)<input data-testid="gsp-glycerolVolumeMl" aria-label="Glycerol volume (mL)" value={glycerolVolumeMl} onChange={(e) => setGlycerolvolumeml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Final volume (mL)<input data-testid="gsp-finalVolumeMl" aria-label="Final volume (mL)" value={finalVolumeMl} onChange={(e) => setFinalvolumeml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="gsp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gsp-output">{tab === "gsp-volume" && r0.ok && `Glycerol volume (mL)=${String(Number(r0.glycerolVolumeMl.toPrecision(6)))}`} {tab === "gsp-percent" && r1.ok && `Glycerol (% v/v)=${String(Number(r1.glycerolPercent.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="gsp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
