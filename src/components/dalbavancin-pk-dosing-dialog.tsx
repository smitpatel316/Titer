import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDalbaInfusion, computeDalbaRegimen, computeDalbaRenalGate, parseStrictFinite } from "../lib/dalbavancin-pk-dosing-calc";
type Tab = "dalba-regimen" | "dalba-renal-gate" | "dalba-infusion-rate";
export function DalbavancinPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dalba-regimen");
  const [reg, setReg] = useState<"single_dose" | "two_dose">("single_dose"); const [crcl, setCrcl] = useState("25"); const [hd, setHd] = useState(false); const [bag, setBag] = useState("500");
  const rRes = useMemo(() => computeDalbaRegimen({ regimen: reg }), [reg]);
  const gRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeDalbaRenalGate({ crclMlMin: v, onHemodialysis: hd }); }, [crcl, hd]);
  const iRes = useMemo(() => { const v = parseStrictFinite(bag); return v === null ? { ok: false as const, error: "Bag mL must be finite." } : computeDalbaInfusion({ bagMl: v }); }, [bag]);
  const active = tab === "dalba-regimen" ? rRes : tab === "dalba-renal-gate" ? gRes : iRes;
  return (<Dialog open={open} onClose={onClose} title="Dalbavancin PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dalba-regimen", "Regimen"], ["dalba-renal-gate", "Renal Gate"], ["dalba-infusion-rate", "Infusion"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dal-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dalba-regimen" && <select aria-label="Regimen" data-testid="dal-reg" value={reg} onChange={(e) => setReg(e.target.value as "single_dose" | "two_dose")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="single_dose">Single 1500 mg</option><option value="two_dose">1000 + 500 mg</option></select>}
    {tab === "dalba-renal-gate" && <div className="grid grid-cols-2 gap-2"><input aria-label="CrCl (mL/min)" data-testid="dal-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><select aria-label="Hemodialysis" data-testid="dal-hd" value={hd ? "hd" : "no_hd"} onChange={(e) => setHd(e.target.value === "hd")} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="no_hd">Not on hemodialysis</option><option value="hd">On regular hemodialysis</option></select></div>}
    {tab === "dalba-infusion-rate" && <input aria-label="Bag (mL)" data-testid="dal-bag" value={bag} onChange={(e) => setBag(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="dal-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dal-output">{tab === "dalba-regimen" && rRes.ok && `Total=${rRes.totalMg} mg`}{tab === "dalba-renal-gate" && gRes.ok && `Single=${gRes.adjustedSingleMg} mg${hd ? " (HD: no reduction)" : ""}`}{tab === "dalba-infusion-rate" && iRes.ok && `Rate=${iRes.rateMlHr.toFixed(1)} mL/h`}</div>{onCreateTable && <Button data-testid="dal-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
