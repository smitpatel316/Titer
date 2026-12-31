import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computePswMgMl, computePswGrams, parseStrictFinite } from "../lib/percent-solution-wv-check-calc";
type Tab = "psw-mgml" | "psw-grams";
// Batch 219 hub calculator: every input carries a visible label.
export function PercentSolutionWvCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("psw-mgml");
  const [percentWv, setPercentwv] = useState("5"); const [volumeMl, setVolumeml] = useState("200");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(percentWv); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePswMgMl({ percentWv: v0 }); }, [percentWv]); const r1 = useMemo(() => { const v0 = parseStrictFinite(percentWv); const v1 = parseStrictFinite(volumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computePswGrams({ percentWv: v0, volumeMl: v1 }); }, [percentWv, volumeMl]);
  const active = tab === "psw-mgml" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Percent Solution (% w/v)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["psw-mgml", "% to mg/mL"], ["psw-grams", "Grams Needed"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`psw-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "psw-mgml" && <><label className="flex flex-col gap-1 text-xs text-secondary">Percent w/v (%)<input data-testid="psw-percentWv" aria-label="Percent w/v (%)" value={percentWv} onChange={(e) => setPercentwv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>} {tab === "psw-grams" && <><label className="flex flex-col gap-1 text-xs text-secondary">Percent w/v (%)<input data-testid="psw-percentWv" aria-label="Percent w/v (%)" value={percentWv} onChange={(e) => setPercentwv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Volume (mL)<input data-testid="psw-volumeMl" aria-label="Volume (mL)" value={volumeMl} onChange={(e) => setVolumeml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="psw-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="psw-output">{tab === "psw-mgml" && r0.ok && `${r0.mgPerMl.toFixed(1)}mg/mL`} {tab === "psw-grams" && r1.ok && `Grams=${r1.grams.toFixed(2)}g`} </div>{onCreateTable && <Button data-testid="psw-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
