import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCsnCorrected, computeCsnGlucose, parseStrictFinite } from "../lib/corrected-sodium-glucose-check-calc";
type Tab = "csn-corrected" | "csn-glucose";
// Batch 220 hub calculator: every input carries a visible label.
export function CorrectedSodiumGlucoseCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("csn-corrected");
  const [measuredSodiumMeqL, setMeasuredSodiumMeqL] = useState("130");
  const [glucoseMgDl, setGlucoseMgDl] = useState("400");
  const [correctedSodiumMeqL, setCorrectedSodiumMeqL] = useState("134.8");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(measuredSodiumMeqL); const v1 = parseStrictFinite(glucoseMgDl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCsnCorrected({ measuredSodiumMeqL: v0, glucoseMgDl: v1 }); }, [measuredSodiumMeqL, glucoseMgDl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(correctedSodiumMeqL); const v1 = parseStrictFinite(measuredSodiumMeqL); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCsnGlucose({ correctedSodiumMeqL: v0, measuredSodiumMeqL: v1 }); }, [correctedSodiumMeqL, measuredSodiumMeqL]);
  const active = tab === "csn-corrected" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Corrected Sodium (Glucose)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([[ "csn-corrected", "Corrected Sodium"], ["csn-glucose", "Implied Glucose"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`csn-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "csn-corrected" && <><label className="flex flex-col gap-1 text-xs text-secondary">Measured sodium (mEq/L)<input data-testid="csn-measuredSodiumMeqL" aria-label="Measured sodium (mEq/L)" value={measuredSodiumMeqL} onChange={(e) => setMeasuredSodiumMeqL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Glucose (mg/dL)<input data-testid="csn-glucoseMgDl" aria-label="Glucose (mg/dL)" value={glucoseMgDl} onChange={(e) => setGlucoseMgDl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "csn-glucose" && <><label className="flex flex-col gap-1 text-xs text-secondary">Corrected sodium (mEq/L)<input data-testid="csn-correctedSodiumMeqL" aria-label="Corrected sodium (mEq/L)" value={correctedSodiumMeqL} onChange={(e) => setCorrectedSodiumMeqL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Measured sodium (mEq/L)<input data-testid="csn-measuredSodiumMeqL" aria-label="Measured sodium (mEq/L)" value={measuredSodiumMeqL} onChange={(e) => setMeasuredSodiumMeqL(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="csn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="csn-output">{tab === "csn-corrected" && r0.ok && `Corrected sodium (mEq/L)=${Number(r0.correctedSodiumMeqL.toPrecision(6))}`} {tab === "csn-glucose" && r1.ok && `Glucose (mg/dL)=${Number(r1.glucoseMgDl.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="csn-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
