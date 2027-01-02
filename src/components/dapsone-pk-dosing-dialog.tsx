import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDapG6pdGate, computeDapIndDose, computeDapMethbGate, parseStrictFinite } from "../lib/dapsone-pk-dosing-calc";
type Tab = "dap-ind-dose" | "dap-g6pd-gate" | "dap-methb-gate";
export function DapsonePkDosingDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dap-ind-dose");
  const [ind, setInd] = useState("pcp_ppx"); const [g6pd, setG6pd] = useState("normal"); const [mh, setMh] = useState("1.5");
  const dRes = useMemo(() => computeDapIndDose({ indication: ind }), [ind]);
  const gRes = useMemo(() => computeDapG6pdGate({ g6pdStatus: g6pd }), [g6pd]);
  const mRes = useMemo(() => { const v = parseStrictFinite(mh); return v === null ? { ok: false as const, error: "MetHb % must be finite." } : computeDapMethbGate({ metHbPct: v }); }, [mh]);
  const active = tab === "dap-ind-dose" ? dRes : tab === "dap-g6pd-gate" ? gRes : mRes;
  return (<Dialog open={open} onClose={onClose} title="Dapsone PK Dosing"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dap-ind-dose", "Indication"], ["dap-g6pd-gate", "G6PD Gate"], ["dap-methb-gate", "MetHb Gate"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dap-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dap-ind-dose" && <label className="flex flex-col gap-1 text-secondary"><span>Indication</span><select aria-label="Dapsone indication" data-testid="dap-ind" value={ind} onChange={(e) => setInd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="pcp_ppx">PCP Prophylaxis</option><option value="pcp_tx">PCP Treatment (+ TMP)</option></select></label>}
    {tab === "dap-g6pd-gate" && <label className="flex flex-col gap-1 text-secondary"><span>G6PD status</span><select aria-label="G6PD status" data-testid="dap-g6pd" value={g6pd} onChange={(e) => setG6pd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary"><option value="normal">Normal</option><option value="deficient">Deficient</option><option value="pending">Pending</option></select></label>}
    {tab === "dap-methb-gate" && <label className="flex flex-col gap-1 text-secondary"><span>Methemoglobin (%)</span><input aria-label="Methemoglobin percent" data-testid="dap-mh" value={mh} onChange={(e) => setMh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="dap-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dap-output">{tab === "dap-ind-dose" && dRes.ok && `Dose=${String(dRes.dailyMg)}mg/day · ${dRes.schedule}`}{tab === "dap-g6pd-gate" && gRes.ok && `G6PD=${gRes.g6pdStatus} · ${gRes.status}`}{tab === "dap-methb-gate" && mRes.ok && `MetHb=${mRes.metHbPct.toFixed(1)}% · ${mRes.status}`}</div>{onCreateTable && <Button data-testid="dap-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
