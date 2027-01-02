import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCfxNtmDose, computeCfxRenalGate, computeCfxSafetyGate, parseStrictFinite } from "../lib/cefoxitin-ntm-pk-dosing-calc";
type Tab = "cfx-ntm-dose" | "cfx-renal-gate" | "cfx-safety-gate";
export function CefoxitinNtmPkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cfx-ntm-dose");
  const [wt, setWt] = useState("60"); const [crcl, setCrcl] = useState("80"); const [anc, setAnc] = useState("2.8");
  const dRes = useMemo(() => { const v = parseStrictFinite(wt); return v === null ? { ok: false as const, error: "Weight must be finite." } : computeCfxNtmDose({ weightKg: v }); }, [wt]);
  const rRes = useMemo(() => { const v = parseStrictFinite(crcl); return v === null ? { ok: false as const, error: "CrCl must be finite." } : computeCfxRenalGate({ crClMlMin: v }); }, [crcl]);
  const sRes = useMemo(() => { const v = parseStrictFinite(anc); return v === null ? { ok: false as const, error: "ANC must be finite." } : computeCfxSafetyGate({ ancKUl: v }); }, [anc]);
  const active = tab === "cfx-ntm-dose" ? dRes : tab === "cfx-renal-gate" ? rRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="Cefoxitin NTM PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cfx-ntm-dose", "NTM Dose"], ["cfx-renal-gate", "Renal Gate"], ["cfx-safety-gate", "CBC/LFT"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cfx-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cfx-ntm-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Weight (kg)</span><input aria-label="Weight in kg" data-testid="cfx-wt" value={wt} onChange={(e) => setWt(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "cfx-renal-gate" && <label className="flex flex-col gap-1 text-secondary"><span>CrCl (mL/min)</span><input aria-label="Creatinine clearance mL per min" data-testid="cfx-crcl" value={crcl} onChange={(e) => setCrcl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "cfx-safety-gate" && <label className="flex flex-col gap-1 text-secondary"><span>ANC (K/µL)</span><input aria-label="Absolute neutrophil count K per uL" data-testid="cfx-anc" value={anc} onChange={(e) => setAnc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="cfx-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cfx-output">{tab === "cfx-ntm-dose" && dRes.ok && `Daily=${String(dRes.dailyMg)}mg (${String(dRes.perDoseMg)}mg ${dRes.divider})`}{tab === "cfx-renal-gate" && rRes.ok && `CrCl=${rRes.crClMlMin.toFixed(0)} · ${rRes.schedule}`}{tab === "cfx-safety-gate" && sRes.ok && `ANC=${sRes.ancKUl.toFixed(2)} · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="cfx-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
