import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeM6amCapRatio, computeM6amDeltaQc, computeM6amFtoMix, parseStrictFinite } from "../lib/m6am-seq-calc";
type Tab = "m6am-fto-mix" | "m6am-cap-ratio" | "m6am-delta-qc";
export function M6amSeqDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("m6am-fto-mix");
  const [nSamp, setNSamp] = useState("4"); const [ov, setOv] = useState("1.1"); const [ftoSig, setFtoSig] = useState("20"); const [mockSig, setMockSig] = useState("80"); const [mk, setMk] = useState("40"); const [ft, setFt] = useState("12");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeM6amFtoMix({ nSamples: v, overage: parseStrictFinite(ov) ?? NaN }); }, [nSamp, ov]);
  const rRes = useMemo(() => { const v = parseStrictFinite(ftoSig); return v === null ? { ok: false as const, error: "Signal must be finite." } : computeM6amCapRatio({ ftoSignal: v, mockSignal: parseStrictFinite(mockSig) ?? NaN }); }, [ftoSig, mockSig]);
  const dRes = useMemo(() => { const v = parseStrictFinite(mk); return v === null ? { ok: false as const, error: "Mock % must be finite." } : computeM6amDeltaQc({ mockPct: v, ftoPct: parseStrictFinite(ft) ?? NaN }); }, [mk, ft]);
  const active = tab === "m6am-fto-mix" ? mRes : tab === "m6am-cap-ratio" ? rRes : dRes;
  return (<Dialog open={open} onClose={onClose} title="m6Am-seq FTO Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["m6am-fto-mix", "FTO Mix"], ["m6am-cap-ratio", "Cap Ratio"], ["m6am-delta-qc", "Delta QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`m6a-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "m6am-fto-mix" && <input data-testid="m6a-ov" value={ov} onChange={(e) => setOv(e.target.value)} placeholder="Overage (e.g. 1.1)" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "m6am-fto-mix" && <input data-testid="m6a-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "m6am-cap-ratio" && <input data-testid="m6a-mock" value={mockSig} onChange={(e) => setMockSig(e.target.value)} placeholder="Mock signal" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "m6am-cap-ratio" && <input data-testid="m6a-fto" value={ftoSig} onChange={(e) => setFtoSig(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "m6am-delta-qc" && <input data-testid="m6a-ft" value={ft} onChange={(e) => setFt(e.target.value)} placeholder="FTO %" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "m6am-delta-qc" && <input data-testid="m6a-mk" value={mk} onChange={(e) => setMk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="m6a-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="m6a-output">{tab === "m6am-fto-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "m6am-cap-ratio" && rRes.ok && `Ratio=${rRes.ratio.toFixed(3)}`}{tab === "m6am-delta-qc" && dRes.ok && `Drop=${dRes.dropPct.toFixed(1)}%`}</div>{onCreateTable && <Button data-testid="m6a-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
