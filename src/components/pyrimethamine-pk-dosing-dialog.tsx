import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePyrCbcGate, computePyrLeucoCheck, computePyrWeightDose, parseStrictFinite } from "../lib/pyrimethamine-pk-dosing-calc";
type Tab = "pyr-weight-dose" | "pyr-leuco-check" | "pyr-cbc-gate";
export function PyrimethaminePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("pyr-weight-dose");
  const [wt, setWt] = useState("65"); const [lv, setLv] = useState("15"); const [anc, setAnc] = useState("2.6"); const [plt, setPlt] = useState("180");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computePyrWeightDose({ weightKg: v }); }, [wt]);
  const lRes = useMemo(() => { const v = parseStrictFinite(lv); return v === null ? { ok: false as const, error: "Leucovorin must be finite." } : computePyrLeucoCheck({ leucovorinMg: v }); }, [lv]);
  const cRes = useMemo(() => { const v = parseStrictFinite(anc); const pl = parseStrictFinite(plt); return v === null || pl === null ? { ok: false as const, error: "ANC and platelets must be finite." } : computePyrCbcGate({ ancKUl: v, pltKUl: pl }); }, [anc, plt]);
  const active = tab === "pyr-weight-dose" ? dRes : tab === "pyr-leuco-check" ? lRes : cRes;
  return (<Dialog open={open} onClose={onClose} title="Pyrimethamine PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["pyr-weight-dose", "Weight Dose"], ["pyr-leuco-check", "Leucovorin"], ["pyr-cbc-gate", "CBC Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pyr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "pyr-weight-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight in kg" data-testid="pyr-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "pyr-leuco-check" && <label className="flex flex-col gap-1 text-secondary"><span>Leucovorin dose (mg/day)</span><input aria-label="Leucovorin dose mg per day" data-testid="pyr-lv" value={lv} onChange={(e) => setLv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "pyr-cbc-gate" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>ANC (K/µL)</span><input aria-label="Absolute neutrophil count K per uL" data-testid="pyr-anc" value={anc} onChange={(e) => setAnc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Platelets (K/µL)</span><input aria-label="Platelet count K per uL" data-testid="pyr-plt" value={plt} onChange={(e) => setPlt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {!active.ok ? <div role="alert" data-testid="pyr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pyr-output">{tab === "pyr-weight-dose" && dRes.ok && `Maint=${String(dRes.maintMg)}mg/day · ${dRes.schedule}`}{tab === "pyr-leuco-check" && lRes.ok && `Leucovorin=${lRes.leucovorinMg.toFixed(0)}mg · ${lRes.status}`}{tab === "pyr-cbc-gate" && cRes.ok && `ANC=${cRes.ancKUl.toFixed(2)} · ${cRes.status}`}</div>{onCreateTable && <Button data-testid="pyr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
