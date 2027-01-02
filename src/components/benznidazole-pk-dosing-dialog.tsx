import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBnzEtohGate, computeBnzToxGate, computeBnzWtDose, parseStrictFinite } from "../lib/benznidazole-pk-dosing-calc";
type Tab = "bnz-wt-dose" | "bnz-tox-gate" | "bnz-etoh-gate";
export function BenznidazolePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bnz-wt-dose");
  const [wt, setWt] = useState("60"); const [mgKg, setMgKg] = useState("5"); const [tox, setTox] = useState("none"); const [etoh, setEtoh] = useState("no");
  const wRes = useMemo(() => {
    const w = parseStrictFinite(wt); const m = parseStrictFinite(mgKg);
    if (w === null || m === null) return { ok: false as const, error: "Weight and mg/kg/day must be finite." };
    return computeBnzWtDose({ weightKg: w, mgPerKgDay: m });
  }, [wt, mgKg]);
  const tRes = useMemo(() => computeBnzToxGate({ toxGrade: tox }), [tox]);
  const eRes = useMemo(() => computeBnzEtohGate({ alcoholOrDisulfiram: etoh }), [etoh]);
  const active = tab === "bnz-wt-dose" ? wRes : tab === "bnz-tox-gate" ? tRes : eRes;
  return (<Dialog open={open} onClose={onClose} title="Benznidazole PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bnz-wt-dose", "Weight Dose"], ["bnz-tox-gate", "Toxicity Gate"], ["bnz-etoh-gate", "Alcohol/Disulfiram"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bnz-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bnz-wt-dose" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight in kg" data-testid="bnz-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Target (5-8 mg/kg/day)</span><input aria-label="Target dose mg per kg per day" data-testid="bnz-mgkg" value={mgKg} onChange={(e) => setMgKg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "bnz-tox-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Dermatologic / neuropathy status</span><select aria-label="Dermatologic or neuropathy status" data-testid="bnz-tox" value={tox} onChange={(e) => setTox(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="none">None</option><option value="mild_rash">Mild localized rash</option><option value="severe_rash_or_neuropathy">Severe rash / DRESS / Neuropathy</option></select></label>}
    {tab === "bnz-etoh-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Alcohol or disulfiram within 2 wks</span><select aria-label="Alcohol or recent disulfiram exposure" data-testid="bnz-etoh" value={etoh} onChange={(e) => setEtoh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no">No</option><option value="yes">Yes</option></select></label>}
    {!active.ok ? <div role="alert" data-testid="bnz-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bnz-output">{tab === "bnz-wt-dose" && wRes.ok && `BID=${wRes.bidMg.toFixed(0)}mg (${wRes.dailyMg.toFixed(0)}mg/day${wRes.capHit ? ", capped" : ""})`}{tab === "bnz-tox-gate" && tRes.ok && `Tox=${tRes.toxGrade} · ${tRes.status}`}{tab === "bnz-etoh-gate" && eRes.ok && `EtOH=${eRes.alcoholOrDisulfiram} · ${eRes.status}`}</div>{onCreateTable && <Button data-testid="bnz-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
