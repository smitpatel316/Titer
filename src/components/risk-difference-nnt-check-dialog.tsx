import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRdnRd, computeRdnNnt, parseStrictFinite } from "../lib/risk-difference-nnt-check-calc";
type Tab = "rdn-rd" | "rdn-nnt";
// Batch 219 hub calculator: every input carries a visible label.
export function RiskDifferenceNntCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rdn-rd");
  const [controlPct, setControlpct] = useState("20"); const [treatmentPct, setTreatmentpct] = useState("10"); const [arrPct, setArrpct] = useState("10");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(controlPct); const v1 = parseStrictFinite(treatmentPct); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRdnRd({ controlPct: v0, treatmentPct: v1 }); }, [controlPct, treatmentPct]); const r1 = useMemo(() => { const v0 = parseStrictFinite(arrPct); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRdnNnt({ arrPct: v0 }); }, [arrPct]);
  const active = tab === "rdn-rd" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Risk Difference, ARR & NNT"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rdn-rd", "ARR & NNT"], ["rdn-nnt", "NNT from ARR"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rdn-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rdn-rd" && <><label className="flex flex-col gap-1 text-xs text-secondary">Control event rate (%)<input data-testid="rdn-controlPct" aria-label="Control event rate (%)" value={controlPct} onChange={(e) => setControlpct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Treatment event rate (%)<input data-testid="rdn-treatmentPct" aria-label="Treatment event rate (%)" value={treatmentPct} onChange={(e) => setTreatmentpct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>} {tab === "rdn-nnt" && <><label className="flex flex-col gap-1 text-xs text-secondary">Absolute risk reduction (%)<input data-testid="rdn-arrPct" aria-label="Absolute risk reduction (%)" value={arrPct} onChange={(e) => setArrpct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="rdn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rdn-output">{tab === "rdn-rd" && r0.ok && (r0.nnt === null ? "NNT/NNH=no finite value (no difference)" : `${r0.direction.includes("harm") ? "NNH" : "NNT"}=${r0.nnt.toFixed(1)}`)} {tab === "rdn-nnt" && r1.ok && `NNT=${r1.nnt.toFixed(1)}`} </div>{onCreateTable && <Button data-testid="rdn-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
