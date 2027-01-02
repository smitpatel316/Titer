import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEurUnits, computeEurActivity, parseStrictFinite } from "../lib/enzyme-units-per-reaction-check-calc";
type Tab = "eur-units" | "eur-activity";
// Batch 226 hub calculator: every input carries a visible label.
export function EnzymeUnitsPerReactionCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("eur-units");
  const [enzymeActivityUnitsPerUl, setEnzymeActivityUnitsPerUl] = useState("5");
  const [enzymeVolumeUl, setEnzymeVolumeUl] = useState("2");
  const [enzymeUnits, setEnzymeUnits] = useState("10");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(enzymeActivityUnitsPerUl); const v1 = parseStrictFinite(enzymeVolumeUl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeEurUnits({ enzymeActivityUnitsPerUl: v0, enzymeVolumeUl: v1 }); }, [enzymeActivityUnitsPerUl, enzymeVolumeUl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(enzymeUnits); const v1 = parseStrictFinite(enzymeVolumeUl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeEurActivity({ enzymeUnits: v0, enzymeVolumeUl: v1 }); }, [enzymeUnits, enzymeVolumeUl]);
  const active = tab === "eur-units" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Enzyme Units per Reaction"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["eur-units", "Enzyme units per reaction"], ["eur-activity", "Enzyme activity (units/uL)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`eur-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "eur-units" && <><label className="flex flex-col gap-1 text-xs text-secondary">Enzyme activity (units/uL)<input data-testid="eur-enzymeActivityUnitsPerUl" aria-label="Enzyme activity (units/uL)" value={enzymeActivityUnitsPerUl} onChange={(e) => setEnzymeActivityUnitsPerUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Enzyme volume (uL)<input data-testid="eur-enzymeVolumeUl" aria-label="Enzyme volume (uL)" value={enzymeVolumeUl} onChange={(e) => setEnzymeVolumeUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "eur-activity" && <><label className="flex flex-col gap-1 text-xs text-secondary">Enzyme units per reaction<input data-testid="eur-enzymeUnits" aria-label="Enzyme units per reaction" value={enzymeUnits} onChange={(e) => setEnzymeUnits(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Enzyme volume (uL)<input data-testid="eur-enzymeVolumeUl" aria-label="Enzyme volume (uL)" value={enzymeVolumeUl} onChange={(e) => setEnzymeVolumeUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="eur-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="eur-output">{tab === "eur-units" && r0.ok && `Enzyme units per reaction=${(Number.isInteger(r0.enzymeUnits) ? String(r0.enzymeUnits) : String(Number(r0.enzymeUnits.toPrecision(6))))}`} {tab === "eur-activity" && r1.ok && `Enzyme activity (units/uL)=${(Number.isInteger(r1.enzymeActivityUnitsPerUl) ? String(r1.enzymeActivityUnitsPerUl) : String(Number(r1.enzymeActivityUnitsPerUl.toPrecision(6))))}`} </div>{onCreateTable && <Button data-testid="eur-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
