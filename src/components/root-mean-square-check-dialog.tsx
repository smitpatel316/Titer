import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRmsValue, computeRmsValue2, parseStrictFinite } from "../lib/root-mean-square-check-calc";
type Tab = "rms-value" | "rms-value2";
// Batch 221 hub calculator: every input carries a visible label.
export function RootMeanSquareCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rms-value");
  const [value1, setValue1] = useState("3");
  const [value2, setValue2] = useState("4");
  const [rootMeanSquare, setRootMeanSquare] = useState("5");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(value1); const v1 = parseStrictFinite(value2); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRmsValue({ value1: v0, value2: v1 }); }, [value1, value2]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(rootMeanSquare); const v1 = parseStrictFinite(value1); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeRmsValue2({ rootMeanSquare: v0, value1: v1 }); }, [rootMeanSquare, value1]);
  const active = tab === "rms-value" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Root Mean Square (Two Values)"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rms-value", "RMS"], ["rms-value2", "Value 2"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rms-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rms-value" && <><label className="flex flex-col gap-1 text-xs text-secondary">Value 1<input data-testid="rms-value1" aria-label="Value 1" value={value1} onChange={(e) => setValue1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Value 2<input data-testid="rms-value2" aria-label="Value 2" value={value2} onChange={(e) => setValue2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "rms-value2" && <><label className="flex flex-col gap-1 text-xs text-secondary">Root mean square<input data-testid="rms-rootMeanSquare" aria-label="Root mean square" value={rootMeanSquare} onChange={(e) => setRootMeanSquare(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Value 1<input data-testid="rms-value1" aria-label="Value 1" value={value1} onChange={(e) => setValue1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="rms-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rms-output">{tab === "rms-value" && r0.ok && `Root mean square=${Number(r0.rootMeanSquare.toPrecision(6))}`} {tab === "rms-value2" && r1.ok && `Value 2 (positive root)=${Number(r1.value2.toPrecision(6))}`} </div>{onCreateTable && <Button data-testid="rms-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
