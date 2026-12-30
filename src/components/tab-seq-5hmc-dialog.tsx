import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTabseqBetaGtMix, computeTabseqProtectionQc, computeTabseqTetOxMix, parseStrictFinite } from "../lib/tab-seq-5hmc-calc";
type Tab = "tabseq-beta-gt-mix" | "tabseq-tet-ox-mix" | "tabseq-protection-qc";
export function TabSeq5hmcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tabseq-beta-gt-mix");
  const [n, setN] = useState("10"); const [pct, setPct] = useState("92");
  const bRes = useMemo(() => { const v = parseStrictFinite(n); return v === null ? { ok: false as const, error: "Sample count must be finite." } : computeTabseqBetaGtMix({ nSamples: v }); }, [n]);
  const tRes = useMemo(() => { const v = parseStrictFinite(n); return v === null ? { ok: false as const, error: "Sample count must be finite." } : computeTabseqTetOxMix({ nSamples: v }); }, [n]);
  const qRes = useMemo(() => { const v = parseStrictFinite(pct); return v === null ? { ok: false as const, error: "Protection % must be finite." } : computeTabseqProtectionQc({ spike5hmcProtectedPct: v }); }, [pct]);
  const active = tab === "tabseq-beta-gt-mix" ? bRes : tab === "tabseq-tet-ox-mix" ? tRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="TAB-seq 5hmC Protection"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tabseq-beta-gt-mix", "β-GT"], ["tabseq-tet-ox-mix", "TET1"], ["tabseq-protection-qc", "QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tab-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab !== "tabseq-protection-qc" && <input data-testid="tab-n" value={n} onChange={(e) => setN(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "tabseq-protection-qc" && <input data-testid="tab-pct" value={pct} onChange={(e) => setPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="tab-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tab-output">{tab === "tabseq-beta-gt-mix" && bRes.ok && `BGT=${bRes.bgtUl.toFixed(1)} µL`}{tab === "tabseq-tet-ox-mix" && tRes.ok && `TET1=${tRes.tet1Ul.toFixed(1)} µL`}{tab === "tabseq-protection-qc" && qRes.ok && `QC=${qRes.pass ? "PASS" : "FAIL"}`}</div>{onCreateTable && <Button data-testid="tab-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
