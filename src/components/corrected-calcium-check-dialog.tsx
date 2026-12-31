import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCcaCorrected, computeCcaMeasured, parseStrictFinite } from "../lib/corrected-calcium-check-calc";
type Tab = "cca-corrected" | "cca-measured";
// Batch 220 hub calculator: every input carries a visible label.
export function CorrectedCalciumCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cca-corrected");
  const [measuredCalciumMgDl, setMeasuredCalciumMgDl] = useState("8.5");
  const [albuminGDl, setAlbuminGDl] = useState("2.5");
  const [correctedCalciumMgDl, setCorrectedCalciumMgDl] = useState("9.7");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(measuredCalciumMgDl); const v1 = parseStrictFinite(albuminGDl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCcaCorrected({ measuredCalciumMgDl: v0, albuminGDl: v1 }); }, [measuredCalciumMgDl, albuminGDl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(correctedCalciumMgDl); const v1 = parseStrictFinite(albuminGDl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCcaMeasured({ correctedCalciumMgDl: v0, albuminGDl: v1 }); }, [correctedCalciumMgDl, albuminGDl]);
  const active = tab === "cca-corrected" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Corrected Calcium (Albumin)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "cca-corrected", "Corrected Calcium"], ["cca-measured", "Measured Calcium"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cca-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cca-corrected" && <><label className="flex flex-col gap-1 text-xs text-secondary">Measured calcium (mg/dL)<input data-testid="cca-measuredCalciumMgDl" aria-label="Measured calcium (mg/dL)" value={measuredCalciumMgDl} onChange={(e) => setMeasuredCalciumMgDl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Albumin (g/dL)<input data-testid="cca-albuminGDl" aria-label="Albumin (g/dL)" value={albuminGDl} onChange={(e) => setAlbuminGDl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "cca-measured" && <><label className="flex flex-col gap-1 text-xs text-secondary">Corrected calcium (mg/dL)<input data-testid="cca-correctedCalciumMgDl" aria-label="Corrected calcium (mg/dL)" value={correctedCalciumMgDl} onChange={(e) => setCorrectedCalciumMgDl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Albumin (g/dL)<input data-testid="cca-albuminGDl" aria-label="Albumin (g/dL)" value={albuminGDl} onChange={(e) => setAlbuminGDl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="cca-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cca-output">{tab === "cca-corrected" && r0.ok && `Corrected calcium (mg/dL)=${Number(r0.correctedCalciumMgDl.toPrecision(6))}`} {tab === "cca-measured" && r1.ok && `Measured calcium (mg/dL)=${Number(r1.measuredCalciumMgDl.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="cca-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
