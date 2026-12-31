import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeExrRatio, computeExrOutlet, parseStrictFinite } from "../lib/extraction-ratio-check-calc";
type Tab = "exr-ratio" | "exr-outlet";
// Batch 220 hub calculator: every input carries a visible label.
export function ExtractionRatioCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("exr-ratio");
  const [inletConcentration, setInletConcentration] = useState("100");
  const [outletConcentration, setOutletConcentration] = useState("40");
  const [extractionRatio, setExtractionRatio] = useState("0.6");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(inletConcentration); const v1 = parseStrictFinite(outletConcentration); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeExrRatio({ inletConcentration: v0, outletConcentration: v1 }); }, [inletConcentration, outletConcentration]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(inletConcentration); const v1 = parseStrictFinite(extractionRatio); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeExrOutlet({ inletConcentration: v0, extractionRatio: v1 }); }, [inletConcentration, extractionRatio]);
  const active = tab === "exr-ratio" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Extraction Ratio"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "exr-ratio", "Extraction Ratio"], ["exr-outlet", "Outlet Concentration"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`exr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "exr-ratio" && <><label className="flex flex-col gap-1 text-xs text-secondary">Inlet concentration<input data-testid="exr-inletConcentration" aria-label="Inlet concentration" value={inletConcentration} onChange={(e) => setInletConcentration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Outlet concentration<input data-testid="exr-outletConcentration" aria-label="Outlet concentration" value={outletConcentration} onChange={(e) => setOutletConcentration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "exr-outlet" && <><label className="flex flex-col gap-1 text-xs text-secondary">Inlet concentration<input data-testid="exr-inletConcentration" aria-label="Inlet concentration" value={inletConcentration} onChange={(e) => setInletConcentration(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Extraction ratio (0-1)<input data-testid="exr-extractionRatio" aria-label="Extraction ratio (0-1)" value={extractionRatio} onChange={(e) => setExtractionRatio(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="exr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="exr-output">{tab === "exr-ratio" && r0.ok && `Extraction ratio=${Number(r0.extractionRatio.toPrecision(6))}`} {tab === "exr-outlet" && r1.ok && `Outlet concentration=${Number(r1.outletConcentration.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="exr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
