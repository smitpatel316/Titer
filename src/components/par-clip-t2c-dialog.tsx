import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeParclip4suPulse, computeParclipT2cQc, computeParclipUv365, parseStrictFinite } from "../lib/par-clip-t2c-calc";
type Tab = "parclip-4su-pulse" | "parclip-uv-365" | "parclip-t2c-qc";
export function ParClipT2cDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("parclip-4su-pulse");
  const [ml, setMl] = useState("10"); const [dose, setDose] = useState("150"); const [pct, setPct] = useState("82");
  const pRes = useMemo(() => { const v = parseStrictFinite(ml); return v === null ? { ok: false as const, error: "Volume must be finite." } : computeParclip4suPulse({ cultureMl: v }); }, [ml]);
  const uRes = useMemo(() => { const v = parseStrictFinite(dose); return v === null ? { ok: false as const, error: "Dose must be finite." } : computeParclipUv365({ targetMjCm2: v }); }, [dose]);
  const qRes = useMemo(() => { const v = parseStrictFinite(pct); return v === null ? { ok: false as const, error: "T>C rate must be finite." } : computeParclipT2cQc({ t2cRatePct: v }); }, [pct]);
  const active = tab === "parclip-4su-pulse" ? pRes : tab === "parclip-uv-365" ? uRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="PAR-CLIP 4sU & T>C QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["parclip-4su-pulse", "4sU"], ["parclip-uv-365", "UV 365"], ["parclip-t2c-qc", "T>C QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`pc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "parclip-4su-pulse" && <input data-testid="pc-ml" value={ml} onChange={(e) => setMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "parclip-uv-365" && <input data-testid="pc-dose" value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "parclip-t2c-qc" && <input data-testid="pc-pct" value={pct} onChange={(e) => setPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="pc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pc-output">{tab === "parclip-4su-pulse" && pRes.ok && `4sU=${pRes.volumeUl.toFixed(1)} µL`}{tab === "parclip-uv-365" && uRes.ok && `Time=${uRes.seconds.toFixed(0)} s`}{tab === "parclip-t2c-qc" && qRes.ok && `QC=${qRes.pass ? "PASS" : "FAIL"}`}</div>{onCreateTable && <Button data-testid="pc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
