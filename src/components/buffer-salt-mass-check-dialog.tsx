import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeBsmMass, computeBsmVolume, parseStrictFinite } from "../lib/buffer-salt-mass-check-calc";
type Tab = "bsm-mass" | "bsm-volume";
// Batch 227 hub calculator: every input carries a visible label.
export function BufferSaltMassCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("bsm-mass");
  const [saltConcentrationMgPerMl, setSaltConcentrationMgPerMl] = useState("50");
  const [bufferVolumeMl, setBufferVolumeMl] = useState("100");
  const [saltMassMg, setSaltMassMg] = useState("5000");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(saltConcentrationMgPerMl); const v1 = parseStrictFinite(bufferVolumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBsmMass({ saltConcentrationMgPerMl: v0, bufferVolumeMl: v1 }); }, [saltConcentrationMgPerMl, bufferVolumeMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(saltMassMg); const v1 = parseStrictFinite(saltConcentrationMgPerMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeBsmVolume({ saltMassMg: v0, saltConcentrationMgPerMl: v1 }); }, [saltMassMg, saltConcentrationMgPerMl]);
  const active = tab === "bsm-mass" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Buffer Salt Mass"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["bsm-mass", "Salt mass (mg)"], ["bsm-volume", "Buffer volume (mL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`bsm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "bsm-mass" && <><label className="flex flex-col gap-1 text-xs text-secondary">Salt concentration (mg/mL)<input data-testid="bsm-saltConcentrationMgPerMl" aria-label="Salt concentration (mg/mL)" value={saltConcentrationMgPerMl} onChange={(e) => setSaltConcentrationMgPerMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Buffer volume (mL)<input data-testid="bsm-bufferVolumeMl" aria-label="Buffer volume (mL)" value={bufferVolumeMl} onChange={(e) => setBufferVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "bsm-volume" && <><label className="flex flex-col gap-1 text-xs text-secondary">Salt mass (mg)<input data-testid="bsm-saltMassMg" aria-label="Salt mass (mg)" value={saltMassMg} onChange={(e) => setSaltMassMg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Salt concentration (mg/mL)<input data-testid="bsm-saltConcentrationMgPerMl" aria-label="Salt concentration (mg/mL)" value={saltConcentrationMgPerMl} onChange={(e) => setSaltConcentrationMgPerMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="bsm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="bsm-output">{tab === "bsm-mass" && r0.ok && `Salt mass (mg)=${String(Number(r0.saltMassMg.toPrecision(6)))}`} {tab === "bsm-volume" && r1.ok && `Buffer volume (mL)=${String(Number(r1.bufferVolumeMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="bsm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
