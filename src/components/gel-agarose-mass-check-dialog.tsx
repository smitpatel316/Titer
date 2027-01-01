import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGamMass, computeGamPercent, parseStrictFinite } from "../lib/gel-agarose-mass-check-calc";
type Tab = "gam-mass" | "gam-percent";
// Batch 221 hub calculator: every input carries a visible label.
export function GelAgaroseMassCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("gam-mass");
  const [percentWv, setPercentWv] = useState("1");
  const [volumeMl, setVolumeMl] = useState("100");
  const [agaroseG, setAgaroseG] = useState("1");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(percentWv); const v1 = parseStrictFinite(volumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGamMass({ percentWv: v0, volumeMl: v1 }); }, [percentWv, volumeMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(agaroseG); const v1 = parseStrictFinite(volumeMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeGamPercent({ agaroseG: v0, volumeMl: v1 }); }, [agaroseG, volumeMl]);
  const active = tab === "gam-mass" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Agarose Gel Mass"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["gam-mass", "Mass"], ["gam-percent", "Percent"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`gam-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "gam-mass" && <><label className="flex flex-col gap-1 text-xs text-secondary">Agarose (% w/v)<input data-testid="gam-percentWv" aria-label="Agarose (% w/v)" value={percentWv} onChange={(e) => setPercentWv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Gel volume (mL)<input data-testid="gam-volumeMl" aria-label="Gel volume (mL)" value={volumeMl} onChange={(e) => setVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "gam-percent" && <><label className="flex flex-col gap-1 text-xs text-secondary">Agarose (g)<input data-testid="gam-agaroseG" aria-label="Agarose (g)" value={agaroseG} onChange={(e) => setAgaroseG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Gel volume (mL)<input data-testid="gam-volumeMl" aria-label="Gel volume (mL)" value={volumeMl} onChange={(e) => setVolumeMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="gam-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gam-output">{tab === "gam-mass" && r0.ok && `Agarose (g)=${Number(r0.agaroseG.toPrecision(6))}`} {tab === "gam-percent" && r1.ok && `Agarose (% w/v)=${Number(r1.percentWv.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="gam-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
