import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDigCleaveMix, computeDigDepthQc, computeDigScoreQc, parseStrictFinite } from "../lib/digenome-seq-qc-calc";
type Tab = "dig-cleave-mix" | "dig-depth-qc" | "dig-score-qc";
export function DigenomeSeqQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dig-cleave-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [depth, setDepth] = useState("40"); const [score, setScore] = useState("12.5");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeDigCleaveMix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const dRes = useMemo(() => { const v = parseStrictFinite(depth); return v === null ? { ok: false as const, error: "Depth must be finite." } : computeDigDepthQc({ wgsDepthX: v }); }, [depth]);
  const sRes = useMemo(() => { const v = parseStrictFinite(score); return v === null ? { ok: false as const, error: "Score must be finite." } : computeDigScoreQc({ cleavageScore: v }); }, [score]);
  const active = tab === "dig-cleave-mix" ? mRes : tab === "dig-depth-qc" ? dRes : sRes;
  return (<Dialog open={open} onClose={onClose} title="Digenome-seq Off-Target QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dig-cleave-mix", "Digest Mix"], ["dig-depth-qc", "WGS Depth"], ["dig-score-qc", "Cleavage Score"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dig-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dig-cleave-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="dig-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="dig-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "dig-depth-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Mean WGS depth (x)</span><input aria-label="Mean WGS depth x" data-testid="dig-depth" value={depth} onChange={(e) => setDepth(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "dig-score-qc" && <label className="flex flex-col gap-1 text-secondary"><span>DNA cleavage score</span><input aria-label="DNA cleavage score" data-testid="dig-score" value={score} onChange={(e) => setScore(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="dig-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dig-output">{tab === "dig-cleave-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "dig-depth-qc" && dRes.ok && `Depth=${dRes.wgsDepthX.toFixed(1)}x · ${dRes.status}`}{tab === "dig-score-qc" && sRes.ok && `Score=${sRes.cleavageScore.toFixed(2)} · ${sRes.status}`}</div>{onCreateTable && <Button data-testid="dig-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
