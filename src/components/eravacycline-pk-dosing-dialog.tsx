import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEravaCypGate, computeEravaDose, computeEravaInfusion, parseStrictFinite } from "../lib/eravacycline-pk-dosing-calc";
type Tab = "erava-dose" | "erava-cyp-gate" | "erava-infusion-rate";
export function EravacyclinePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("erava-dose");
  const [wt, setWt] = useState("70"); const [ind, setInd] = useState<"none" | "strong">("none"); const [bag, setBag] = useState("250"); const [dur, setDur] = useState("60");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeEravaDose({ weightKg: v, strongCyp3a4Inducer: ind === "strong" }); }, [wt, ind]);
  const cRes = useMemo(() => computeEravaCypGate({ inducer: ind }), [ind]);
  const iRes = useMemo(() => { const v = parseStrictFinite(bag); return v === null ? { ok: false as const, error: "Bag mL must be finite." } : computeEravaInfusion({ bagMl: v, durationMin: parseStrictFinite(dur) ?? NaN }); }, [bag, dur]);
  const active = tab === "erava-dose" ? dRes : tab === "erava-cyp-gate" ? cRes : iRes;
  return (<Dialog open={open} onClose={onClose} title="Eravacycline PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["erava-dose", "Dose"], ["erava-cyp-gate", "CYP3A4"], ["erava-infusion-rate", "Infusion"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`era-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "erava-dose" && <select aria-label="Inducer status" data-testid="era-ind-dose" value={ind} onChange={(e) => setInd(e.target.value as "none" | "strong")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="none">Standard (1 mg/kg)</option><option value="strong">Strong inducer (1.5 mg/kg)</option></select>}{tab === "erava-dose" && <input aria-label="Weight (kg)" data-testid="era-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "erava-cyp-gate" && <select aria-label="Inducer status" data-testid="era-ind" value={ind} onChange={(e) => setInd(e.target.value as "none" | "strong")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="none">Standard (1 mg/kg)</option><option value="strong">Strong inducer (1.5 mg/kg)</option></select>}
    {tab === "erava-infusion-rate" && <input aria-label="Duration (min)" data-testid="era-dur" value={dur} onChange={(e) => setDur(e.target.value)} placeholder="Duration min (>=60)" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "erava-infusion-rate" && <input aria-label="Bag (mL)" data-testid="era-bag" value={bag} onChange={(e) => setBag(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="era-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="era-output">{tab === "erava-dose" && dRes.ok && `Dose=${dRes.doseMg.toFixed(1)} mg`}{tab === "erava-cyp-gate" && cRes.ok && `${cRes.mgPerKg} mg/kg`}{tab === "erava-infusion-rate" && iRes.ok && `Rate=${iRes.rateMlHr.toFixed(1)} mL/h`}</div>{onCreateTable && <Button data-testid="era-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
