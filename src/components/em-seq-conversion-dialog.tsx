import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeEmseqLambdaQc, computeEmseqMasterMix, computeEmseqPuc19Qc, parseStrictFinite } from "../lib/em-seq-conversion-calc";
type Tab = "emseq-master-mix" | "emseq-lambda-qc" | "emseq-puc19-qc";
export function EmSeqConversionDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("emseq-master-mix");
  const [n, setN] = useState("10"); const [lam, setLam] = useState("99.5"); const [puc, setPuc] = useState("97.2");
  const mRes = useMemo(() => { const v = parseStrictFinite(n); return v === null ? { ok: false as const, error: "Sample count must be finite." } : computeEmseqMasterMix({ nSamples: v }); }, [n]);
  const lRes = useMemo(() => { const v = parseStrictFinite(lam); return v === null ? { ok: false as const, error: "Lambda % must be finite." } : computeEmseqLambdaQc({ unmethConvertedPct: v }); }, [lam]);
  const pRes = useMemo(() => { const v = parseStrictFinite(puc); return v === null ? { ok: false as const, error: "pUC19 % must be finite." } : computeEmseqPuc19Qc({ methProtectedPct: v }); }, [puc]);
  const active = tab === "emseq-master-mix" ? mRes : tab === "emseq-lambda-qc" ? lRes : pRes;
  return (<Dialog open={open} onClose={onClose} title="EM-seq Conversion QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["emseq-master-mix", "Mix"], ["emseq-lambda-qc", "Lambda"], ["emseq-puc19-qc", "pUC19"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ems-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "emseq-master-mix" && <input data-testid="ems-n" value={n} onChange={(e) => setN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "emseq-lambda-qc" && <input data-testid="ems-lam" value={lam} onChange={(e) => setLam(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "emseq-puc19-qc" && <input data-testid="ems-puc" value={puc} onChange={(e) => setPuc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="ems-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ems-output">{tab === "emseq-master-mix" && mRes.ok && `TET2=${mRes.tet2Ul.toFixed(1)} µL`}{tab === "emseq-lambda-qc" && lRes.ok && `Lambda=${lRes.unmethConvertedPct.toFixed(1)}% ${lRes.pass ? "PASS" : "FAIL"}`}{tab === "emseq-puc19-qc" && pRes.ok && `pUC19=${pRes.methProtectedPct.toFixed(1)}% ${pRes.pass ? "PASS" : "FAIL"}`}</div>{onCreateTable && <Button data-testid="ems-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
