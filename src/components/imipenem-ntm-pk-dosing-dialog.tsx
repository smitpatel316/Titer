import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIpmCnsGate, computeIpmNtmDose, computeIpmRenalGate, parseStrictFinite } from "../lib/imipenem-ntm-pk-dosing-calc";
type Tab = "ipm-ntm-dose" | "ipm-renal-gate" | "ipm-cns-gate";
export function ImipenemNtmPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ipm-ntm-dose");
  const [lvl, setLvl] = useState("1000mg_q12h"); const [crcl, setCrcl] = useState("80"); const [rf, setRf] = useState("none");
  const dRes = useMemo(() => computeIpmNtmDose({ doseLevel: lvl }), [lvl]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeIpmRenalGate({ crClMlMin: v }); }, [crcl]);
  const cRes = useMemo(() => computeIpmCnsGate({ riskFactor: rf }), [rf]);
  const active = tab === "ipm-ntm-dose" ? dRes : tab === "ipm-renal-gate" ? rRes : cRes;
  return (<Dialog open={open} onClose={onClose} title="Imipenem NTM PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ipm-ntm-dose", "NTM Dose"], ["ipm-renal-gate", "Renal Gate"], ["ipm-cns-gate", "CNS/Seizure"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ipm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ipm-ntm-dose" && <select aria-label="Dose level" data-testid="ipm-lvl" value={lvl} onChange={(e) => setLvl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="1000mg_q12h">1000 mg q12h (2000 mg/day)</option><option value="500mg_q12h">500 mg q12h (1000 mg/day)</option></select>}
    {tab === "ipm-renal-gate" && <input aria-label="CrCl (mL/min)" data-testid="ipm-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "ipm-cns-gate" && <select aria-label="Seizure risk factor" data-testid="ipm-rf" value={rf} onChange={(e) => setRf(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary"><option value="none">No CNS / Valproate Risk</option><option value="cns_lesion">CNS Lesion / Epilepsy</option><option value="valproate">Concurrent Valproate</option></select>}
    {!active.ok ? <div role="alert" data-testid="ipm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ipm-output">{tab === "ipm-ntm-dose" && dRes.ok && `Daily=${dRes.dailyMg}mg · ${dRes.schedule}`}{tab === "ipm-renal-gate" && rRes.ok && `CrCl=${rRes.crClMlMin} · ${rRes.adjustment}`}{tab === "ipm-cns-gate" && cRes.ok && `CNS=${cRes.status}`}</div>{onCreateTable && <Button data-testid="ipm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
