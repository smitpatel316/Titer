import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRbtCbcGate, computeRbtCypDose, computeRbtPeakTdm, parseStrictFinite } from "../lib/rifabutin-tb-pk-dosing-calc";
type Tab = "rbt-cyp-dose" | "rbt-cbc-gate" | "rbt-peak-tdm";
export function RifabutinTbPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rbt-cyp-dose");
  const [cyp, setCyp] = useState("none"); const [anc, setAnc] = useState("3000"); const [pk, setPk] = useState("0.6");
  const dRes = useMemo(() => computeRbtCypDose({ cypMode: cyp }), [cyp]);
  const cRes = useMemo(() => { const v = parseStrictFinite(anc); return v === null ? { ok: false as const, error: "ANC must be finite." } : computeRbtCbcGate({ ancCells: v }); }, [anc]);
  const tRes = useMemo(() => { const v = parseStrictFinite(pk); return v === null ? { ok: false as const, error: "Peak must be finite." } : computeRbtPeakTdm({ peakUgMl: v }); }, [pk]);
  const active = tab === "rbt-cyp-dose" ? dRes : tab === "rbt-cbc-gate" ? cRes : tRes;
  return (<Dialog open={open} onClose={onClose} title="Rifabutin TB PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rbt-cyp-dose", "CYP Dose"], ["rbt-cbc-gate", "CBC Gate"], ["rbt-peak-tdm", "Peak TDM"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rbt-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rbt-cyp-dose" && <select data-testid="rbt-cyp" value={cyp} onChange={(e) => setCyp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="none">None (300 mg)</option><option value="inhibitor">Inhibitor (150 mg)</option><option value="inducer">Inducer (450 mg)</option></select>}
    {tab === "rbt-cbc-gate" && <input data-testid="rbt-anc" value={anc} onChange={(e) => setAnc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "rbt-peak-tdm" && <input data-testid="rbt-pk" value={pk} onChange={(e) => setPk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="rbt-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rbt-output">{tab === "rbt-cyp-dose" && dRes.ok && `Dose=${dRes.doseMg}mg · ${dRes.guidance}`}{tab === "rbt-cbc-gate" && cRes.ok && `ANC=${cRes.ancCells.toFixed(0)} · ${cRes.status}`}{tab === "rbt-peak-tdm" && tRes.ok && `Peak=${tRes.peakUgMl.toFixed(2)} · ${tRes.status}`}</div>{onCreateTable && <Button data-testid="rbt-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
