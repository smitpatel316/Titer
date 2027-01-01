import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAbiIndex, computeAbiAnkle, parseStrictFinite } from "../lib/ankle-brachial-index-check-calc";
type Tab = "abi-index" | "abi-ankle";
// Batch 225 hub calculator: every input carries a visible label.
export function AnkleBrachialIndexCheckDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("abi-index");
  const [ankleSystolicMmHg, setAnkleSystolicMmHg] = useState("120");
  const [brachialSystolicMmHg, setBrachialSystolicMmHg] = useState("125");
  const [ankleBrachialIndex, setAnkleBrachialIndex] = useState("0.96");
  const r0 = useMemo(() => { const v0 = parseStrictFinite(ankleSystolicMmHg); const v1 = parseStrictFinite(brachialSystolicMmHg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeAbiIndex({ ankleSystolicMmHg: v0, brachialSystolicMmHg: v1 }); }, [ankleSystolicMmHg, brachialSystolicMmHg]);
  const r1 = useMemo(() => { const v0 = parseStrictFinite(ankleBrachialIndex); const v1 = parseStrictFinite(brachialSystolicMmHg); return v0 === null || v1 === null ? { ok: false as const, error: "All inputs must be finite numbers." } : computeAbiAnkle({ ankleBrachialIndex: v0, brachialSystolicMmHg: v1 }); }, [ankleBrachialIndex, brachialSystolicMmHg]);
  const active = tab === "abi-index" ? r0 : r1;
  return (<Dialog open={open} onClose={onClose} title="Ankle-Brachial Index"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["abi-index", "Ankle-brachial index"], ["abi-ankle", "Ankle systolic pressure (mmHg)"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`abi-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "abi-index" && <><label className="flex flex-col gap-1 text-xs text-secondary">Ankle systolic pressure (mmHg)<input data-testid="abi-ankleSystolicMmHg" aria-label="Ankle systolic pressure (mmHg)" value={ankleSystolicMmHg} onChange={(e) => setAnkleSystolicMmHg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Brachial systolic pressure (mmHg)<input data-testid="abi-brachialSystolicMmHg" aria-label="Brachial systolic pressure (mmHg)" value={brachialSystolicMmHg} onChange={(e) => setBrachialSystolicMmHg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {tab === "abi-ankle" && <><label className="flex flex-col gap-1 text-xs text-secondary">Ankle-brachial index<input data-testid="abi-ankleBrachialIndex" aria-label="Ankle-brachial index" value={ankleBrachialIndex} onChange={(e) => setAnkleBrachialIndex(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-xs text-secondary">Brachial systolic pressure (mmHg)<input data-testid="abi-brachialSystolicMmHg" aria-label="Brachial systolic pressure (mmHg)" value={brachialSystolicMmHg} onChange={(e) => setBrachialSystolicMmHg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></>}
    {!active.ok ? <div role="alert" data-testid="abi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="abi-output">{tab === "abi-index" && r0.ok && `Ankle-brachial index=${String(Number(r0.ankleBrachialIndex.toPrecision(6)))}`} {tab === "abi-ankle" && r1.ok && `Ankle systolic pressure (mmHg)=${String(Number(r1.ankleSystolicMmHg.toPrecision(6)))}`} </div>{onCreateTable && <Button data-testid="abi-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
