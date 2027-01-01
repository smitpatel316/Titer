import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCucUgPerMl, computeCucMgPerMl, parseStrictFinite } from "../lib/mgml-ugml-concentration-check-calc";
type Tab = "cuc-ug" | "cuc-mg";
// Batch 222 hub calculator: every input carries a visible label.
export function MgmlUgmlConcentrationCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cuc-ug");
  const [mgPerMl, setMgperml] = useState("1.5");
  const [ugPerMl, setUgperml] = useState("1500");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(mgPerMl); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCucUgPerMl({ mgPerMl: v0 }); }, [mgPerMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(ugPerMl); return v0 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeCucMgPerMl({ ugPerMl: v0 }); }, [ugPerMl]);
  const active = tab === "cuc-ug" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Concentration mg/mL to ug/mL"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["cuc-ug", "To ug/mL"], ["cuc-mg", "To mg/mL"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`cuc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "cuc-ug" && <><label className="flex flex-col gap-1 text-xs text-secondary">Concentration (mg/mL)<input data-testid="cuc-mgPerMl" aria-label="Concentration (mg/mL)" value={mgPerMl} onChange={(e) => setMgperml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "cuc-mg" && <><label className="flex flex-col gap-1 text-xs text-secondary">Concentration (ug/mL)<input data-testid="cuc-ugPerMl" aria-label="Concentration (ug/mL)" value={ugPerMl} onChange={(e) => setUgperml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="cuc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cuc-output">{tab === "cuc-ug" && r0.ok && `Concentration (ug/mL)=${String(Number(r0.ugPerMl.toPrecision(6)))}`} {tab === "cuc-mg" && r1.ok && `Concentration (mg/mL)=${String(Number(r1.mgPerMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="cuc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
