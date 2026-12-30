import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeSlam4suMix, computeSlamIaaAlkylation, computeSlamT2cHalflife, parseStrictFinite } from "../lib/slam-seq-t2c-calc";
type Tab = "slam-4su-mix" | "slam-iaa-alkylation" | "slam-t2c-halflife";
export function SlamSeqT2cDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("slam-4su-mix");
  const [ml, setMl] = useState("10"); const [rxn, setRxn] = useState("50"); const [start, setStart] = useState("4.0"); const [end, setEnd] = useState("1.0"); const [chase, setChase] = useState("6");
  const mRes = useMemo(() => { const v = parseStrictFinite(ml); return v === null ? { ok: false as const, error: "Volume must be finite." } : computeSlam4suMix({ cultureMl: v }); }, [ml]);
  const iRes = useMemo(() => { const v = parseStrictFinite(rxn); return v === null ? { ok: false as const, error: "Rxn volume must be finite." } : computeSlamIaaAlkylation({ rxnVolumeUl: v }); }, [rxn]);
  const hRes = useMemo(() => { const a = parseStrictFinite(start), b = parseStrictFinite(end), c = parseStrictFinite(chase); return a === null || b === null || c === null ? { ok: false as const, error: "Inputs must be finite." } : computeSlamT2cHalflife({ t2cStartPct: a, t2cEndPct: b, chaseHr: c }); }, [start, end, chase]);
  const active = tab === "slam-4su-mix" ? mRes : tab === "slam-iaa-alkylation" ? iRes : hRes;
  return (<Dialog open={open} onClose={onClose} title="SLAM-seq T>C Kinetics"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["slam-4su-mix", "4sU Mix"], ["slam-iaa-alkylation", "IAA"], ["slam-t2c-halflife", "Half-Life"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`slam-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "slam-4su-mix" && <input data-testid="slam-ml" value={ml} onChange={(e) => setMl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "slam-iaa-alkylation" && <input data-testid="slam-rxn" value={rxn} onChange={(e) => setRxn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "slam-t2c-halflife" && <div className="grid grid-cols-3 gap-2"><input value={start} onChange={(e) => setStart(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={end} onChange={(e) => setEnd(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={chase} onChange={(e) => setChase(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {!active.ok ? <div role="alert" data-testid="slam-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="slam-output">{tab === "slam-4su-mix" && mRes.ok && `4sU=${mRes.volumeUl.toFixed(1)} µL`}{tab === "slam-iaa-alkylation" && iRes.ok && `IAA=${iRes.iaaUl.toFixed(1)} µL`}{tab === "slam-t2c-halflife" && hRes.ok && `t1/2=${hRes.halfLifeHr.toFixed(2)} hr`}</div>{onCreateTable && <Button data-testid="slam-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
