import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeFbnNet, computeFbnIntake, parseStrictFinite } from "../lib/fluid-balance-net-check-calc";
type Tab = "fbn-net" | "fbn-intake";
// Batch 222 hub calculator: every input carries a visible label.
export function FluidBalanceNetCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("fbn-net");
  const [intakeMl, setIntakeml] = useState("2500");
  const [outputMl, setOutputml] = useState("2000");
  const [netMl, setNetml] = useState("500");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(intakeMl); const v1 = parseStrictFinite(outputMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeFbnNet({ intakeMl: v0, outputMl: v1 }); }, [intakeMl, outputMl]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(netMl); const v1 = parseStrictFinite(outputMl); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeFbnIntake({ netMl: v0, outputMl: v1 }); }, [netMl, outputMl]);
  const active = tab === "fbn-net" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Fluid Balance (Net)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["fbn-net", "Net"], ["fbn-intake", "Intake"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`fbn-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "fbn-net" && <><label className="flex flex-col gap-1 text-xs text-secondary">Intake (mL)<input data-testid="fbn-intakeMl" aria-label="Intake (mL)" value={intakeMl} onChange={(e) => setIntakeml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Output (mL)<input data-testid="fbn-outputMl" aria-label="Output (mL)" value={outputMl} onChange={(e) => setOutputml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "fbn-intake" && <><label className="flex flex-col gap-1 text-xs text-secondary">Net balance (mL, signed)<input data-testid="fbn-netMl" aria-label="Net balance (mL, signed)" value={netMl} onChange={(e) => setNetml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Output (mL)<input data-testid="fbn-outputMl" aria-label="Output (mL)" value={outputMl} onChange={(e) => setOutputml(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="fbn-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fbn-output">{tab === "fbn-net" && r0.ok && `Net balance (mL, intake - output)=${String(Number(r0.netMl.toPrecision(6)))}`} {tab === "fbn-intake" && r1.ok && `Intake (mL)=${String(Number(r1.intakeMl.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="fbn-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
