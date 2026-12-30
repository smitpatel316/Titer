import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCaspofunginAdultDose, computeCaspofunginInfusion, computeCaspofunginPedsBsa, parseStrictFinite } from "../lib/caspofungin-pk-dosing-calc";
type Tab = "caspofungin-adult-dose" | "caspofungin-peds-bsa" | "caspofungin-infusion-rate";
export function CaspofunginPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("caspofungin-adult-dose");
  const [cp, setCp] = useState<"A" | "B" | "C">("A"); const [bsa, setBsa] = useState("0.8"); const [dose, setDose] = useState("50");
  const aRes = useMemo(() => computeCaspofunginAdultDose({ childPugh: cp }), [cp]);
  const pRes = useMemo(() => { const v = parseStrictFinite(bsa); return v === null ? { ok: false as const, error: "BSA must be finite." } : computeCaspofunginPedsBsa({ bsaM2: v }); }, [bsa]);
  const iRes = useMemo(() => { const v = parseStrictFinite(dose); return v === null ? { ok: false as const, error: "Dose must be finite." } : computeCaspofunginInfusion({ doseMg: v }); }, [dose]);
  const active = tab === "caspofungin-adult-dose" ? aRes : tab === "caspofungin-peds-bsa" ? pRes : iRes;
  return (<Dialog open={open} onClose={onClose} title="Caspofungin PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["caspofungin-adult-dose", "Adult"], ["caspofungin-peds-bsa", "Peds BSA"], ["caspofungin-infusion-rate", "Infusion"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`caspo-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "caspofungin-adult-dose" && <select data-testid="caspo-cp" value={cp} onChange={(e) => setCp(e.target.value as "A" | "B" | "C")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="A">Child-Pugh A (70/50)</option><option value="B">Child-Pugh B (70/35)</option><option value="C">Child-Pugh C (70/35 caution)</option></select>}
    {tab === "caspofungin-peds-bsa" && <input data-testid="caspo-bsa" value={bsa} onChange={(e) => setBsa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "caspofungin-infusion-rate" && <input data-testid="caspo-dose" value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="caspo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="caspo-output">{tab === "caspofungin-adult-dose" && aRes.ok && `Load=${aRes.loadMg} / Maint=${aRes.maintMg} mg`}{tab === "caspofungin-peds-bsa" && pRes.ok && `Maint=${pRes.maintMg.toFixed(1)} mg`}{tab === "caspofungin-infusion-rate" && iRes.ok && `Rate=${iRes.rateMlHr.toFixed(1)} mL/hr`}</div>{onCreateTable && <Button data-testid="caspo-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
