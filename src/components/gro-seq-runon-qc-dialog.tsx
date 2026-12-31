import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeGroBrduQc, computeGroRunonMix, computeGroStrandQc, parseStrictFinite } from "../lib/gro-seq-runon-qc-calc";
type Tab = "gro-runon-mix" | "gro-brdu-qc" | "gro-strand-qc";
export function GroSeqRunonQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("gro-runon-mix");
  const [nSamp, setNSamp] = useState("4"); const [fold, setFold] = useState("24"); const [sense, setSense] = useState("92"); const [ov, setOv] = useState("1.1"); const [tot, setTot] = useState("100");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const o = parseStrictFinite(ov); return v === null || o === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeGroRunonMix({ nSamples: v, overage: o }); }, [nSamp, ov]);
  const bRes = useMemo(() => { const v = parseStrictFinite(fold); return v === null ? { ok: false as const, error: "Fold must be finite." } : computeGroBrduQc({ enrichedFold: v }); }, [fold]);
  const sRes = useMemo(() => { const v = parseStrictFinite(sense); const t = parseStrictFinite(tot); return v === null || t === null ? { ok: false as const, error: "Sense and total reads must be finite." } : computeGroStrandQc({ senseReads: v, totalReads: t }); }, [sense, tot]);
  const active = tab === "gro-runon-mix" ? mRes : tab === "gro-brdu-qc" ? bRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="GRO-seq Run-on & Strand QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["gro-runon-mix", "Run-on Mix"], ["gro-brdu-qc", "BrdU IP QC"], ["gro-strand-qc", "Strandness"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`gro-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "gro-runon-mix" && <><input data-testid="gro-nsamp" aria-label="Samples" placeholder="Samples" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="gro-ov" aria-label="Overage factor (1.1 = +10%)" placeholder="Overage factor (1.1 = +10%)" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "gro-brdu-qc" && <input data-testid="gro-fold" value={fold} onChange={(e) => setFold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "gro-strand-qc" && <><input data-testid="gro-sense" aria-label="Sense reads" placeholder="Sense reads" value={sense} onChange={(e) => setSense(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="gro-tot" aria-label="Total reads" placeholder="Total reads" value={tot} onChange={(e) => setTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {!active.ok ? <div role="alert" data-testid="gro-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="gro-output">{tab === "gro-runon-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "gro-brdu-qc" && bRes.ok && `Fold=${bRes.enrichedFold.toFixed(1)}x · ${bRes.status}`}{tab === "gro-strand-qc" && sRes.ok && `Sense=${sRes.sensePct.toFixed(2)}% · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="gro-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
