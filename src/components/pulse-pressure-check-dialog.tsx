import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePprPulse, computePprSystolic, parseStrictFinite } from "../lib/pulse-pressure-check-calc";
type Tab = "ppr-pulse" | "ppr-systolic";
// Batch 224 hub calculator: every input carries a visible label.
export function PulsePressureCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ppr-pulse");
  const [systolicMmHg, setSystolicMmHg] = useState("120");
  const [diastolicMmHg, setDiastolicMmHg] = useState("80");
  const [pulsePressureMmHg, setPulsePressureMmHg] = useState("40");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(systolicMmHg); const v1 = parseStrictFinite(diastolicMmHg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePprPulse({ systolicMmHg: v0, diastolicMmHg: v1 }); }, [systolicMmHg, diastolicMmHg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(diastolicMmHg); const v1 = parseStrictFinite(pulsePressureMmHg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePprSystolic({ diastolicMmHg: v0, pulsePressureMmHg: v1 }); }, [diastolicMmHg, pulsePressureMmHg]);
  const active = tab === "ppr-pulse" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Pulse Pressure"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ppr-pulse", "Pulse pressure (mmHg)"], ["ppr-systolic", "Systolic pressure (mmHg)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ppr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ppr-pulse" && <><label className="flex flex-col gap-1 text-xs text-secondary">Systolic pressure (mmHg)<input data-testid="ppr-systolicMmHg" aria-label="Systolic pressure (mmHg)" value={systolicMmHg} onChange={(e) => setSystolicMmHg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Diastolic pressure (mmHg)<input data-testid="ppr-diastolicMmHg" aria-label="Diastolic pressure (mmHg)" value={diastolicMmHg} onChange={(e) => setDiastolicMmHg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "ppr-systolic" && <><label className="flex flex-col gap-1 text-xs text-secondary">Diastolic pressure (mmHg)<input data-testid="ppr-diastolicMmHg" aria-label="Diastolic pressure (mmHg)" value={diastolicMmHg} onChange={(e) => setDiastolicMmHg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Pulse pressure (mmHg)<input data-testid="ppr-pulsePressureMmHg" aria-label="Pulse pressure (mmHg)" value={pulsePressureMmHg} onChange={(e) => setPulsePressureMmHg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="ppr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ppr-output">{tab === "ppr-pulse" && r0.ok && `Pulse pressure (mmHg)=${String(Number(r0.pulsePressureMmHg.toPrecision(6)))}`} {tab === "ppr-systolic" && r1.ok && `Systolic pressure (mmHg)=${String(Number(r1.systolicMmHg.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="ppr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
