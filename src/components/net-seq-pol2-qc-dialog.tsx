import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNetIpMix, computeNetLinkerQc, computeNetSpliceQc, parseStrictFinite } from "../lib/net-seq-pol2-qc-calc";
type Tab = "net-ip-mix" | "net-linker-qc" | "net-splice-qc";
export function NetSeqPol2QcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("net-ip-mix");
  const [nSamp, setNSamp] = useState("4"); const [lig, setLig] = useState("82"); const [sp, setSp] = useState("14"); const [ov, setOv] = useState("1.1"); const [tot, setTot] = useState("100");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const o = parseStrictFinite(ov); return v === null || o === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeNetIpMix({ nSamples: v, overage: o }); }, [nSamp, ov]);
  const lRes = useMemo(() => { const v = parseStrictFinite(lig); const t = parseStrictFinite(tot); return v === null || t === null ? { ok: false as const, error: "Ligated and total reads must be finite." } : computeNetLinkerQc({ ligatedReads: v, totalReads: t }); }, [lig, tot]);
  const sRes = useMemo(() => { const v = parseStrictFinite(sp); return v === null ? { ok: false as const, error: "Splice % must be finite." } : computeNetSpliceQc({ splicingIntermPct: v }); }, [sp]);
  const active = tab === "net-ip-mix" ? mRes : tab === "net-linker-qc" ? lRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="NET-seq Pol II & Splicing QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["net-ip-mix", "Pol II IP Mix"], ["net-linker-qc", "Linker %"], ["net-splice-qc", "Splice QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`net-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "net-ip-mix" && <><input data-testid="net-nsamp" aria-label="Samples" placeholder="Samples" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="net-ov" aria-label="Overage factor (1.1 = +10%)" placeholder="Overage factor (1.1 = +10%)" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "net-linker-qc" && <><input data-testid="net-lig" aria-label="Ligated reads" placeholder="Ligated reads" value={lig} onChange={(e) => setLig(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="net-tot" aria-label="Total reads" placeholder="Total reads" value={tot} onChange={(e) => setTot(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "net-splice-qc" && <input aria-label="Splicing intermediate %" data-testid="net-sp" value={sp} onChange={(e) => setSp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="net-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="net-output">{tab === "net-ip-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "net-linker-qc" && lRes.ok && `Ligation=${lRes.ligationPct.toFixed(2)}% · ${lRes.status}`}{tab === "net-splice-qc" && sRes.ok && `Splice=${sRes.splicingIntermPct.toFixed(1)}% · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="net-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
