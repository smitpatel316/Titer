import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDapPmol, computeDapNg, parseStrictFinite } from "../lib/dna-amount-pmol-check-calc";
type Tab = "dap-pmol" | "dap-ng";
// Batch 221 hub calculator: every input carries a visible label.
export function DnaAmountPmolCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dap-pmol");
  const [massNg, setMassNg] = useState("100");
  const [lengthBp, setLengthBp] = useState("1000");
  const [amountPmol, setAmountPmol] = useState("0.15");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(massNg); const v1 = parseStrictFinite(lengthBp); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDapPmol({ massNg: v0, lengthBp: v1 }); }, [massNg, lengthBp]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(amountPmol); const v1 = parseStrictFinite(lengthBp); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeDapNg({ amountPmol: v0, lengthBp: v1 }); }, [amountPmol, lengthBp]);
  const active = tab === "dap-pmol" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="DNA Amount (pmol)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dap-pmol", "Amount (pmol)"], ["dap-ng", "Mass (ng)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dap-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dap-pmol" && <><label className="flex flex-col gap-1 text-xs text-secondary">DNA mass (ng)<input data-testid="dap-massNg" aria-label="DNA mass (ng)" value={massNg} onChange={(e) => setMassNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Length (bp)<input data-testid="dap-lengthBp" aria-label="Length (bp)" value={lengthBp} onChange={(e) => setLengthBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "dap-ng" && <><label className="flex flex-col gap-1 text-xs text-secondary">Amount (pmol)<input data-testid="dap-amountPmol" aria-label="Amount (pmol)" value={amountPmol} onChange={(e) => setAmountPmol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Length (bp)<input data-testid="dap-lengthBp" aria-label="Length (bp)" value={lengthBp} onChange={(e) => setLengthBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="dap-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dap-output">{tab === "dap-pmol" && r0.ok && `Amount (pmol)=${Number(r0.amountPmol.toPrecision(6))}`} {tab === "dap-ng" && r1.ok && `DNA mass (ng)=${Number(r1.massNg.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="dap-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
