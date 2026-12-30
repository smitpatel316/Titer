import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeChipFripPct, computeChipIpMix, computeChipNscRscQc, parseStrictFinite } from "../lib/chip-seq-peak-qc-calc";
type Tab = "chip-ip-mix" | "chip-frip-pct" | "chip-nsc-rsc-qc";
export function ChipSeqPeakQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("chip-ip-mix");
  const [nSamp, setNSamp] = useState("4"); const [pk, setPk] = useState("15"); const [nsc, setNsc] = useState("1.3");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeChipIpMix({ nSamples: v }); }, [nSamp]);
  const fRes = useMemo(() => { const v = parseStrictFinite(pk); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeChipFripPct({ peakReads: v }); }, [pk]);
  const qRes = useMemo(() => { const v = parseStrictFinite(nsc); return v === null ? { ok: false as const, error: "NSC must be finite." } : computeChipNscRscQc({ nsc: v }); }, [nsc]);
  const active = tab === "chip-ip-mix" ? mRes : tab === "chip-frip-pct" ? fRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="ChIP-seq Peak QC Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["chip-ip-mix", "IP Mix"], ["chip-frip-pct", "FRiP %"], ["chip-nsc-rsc-qc", "NSC/RSC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`chp-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "chip-ip-mix" && <input data-testid="chp-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "chip-frip-pct" && <input data-testid="chp-pk" value={pk} onChange={(e) => setPk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "chip-nsc-rsc-qc" && <input data-testid="chp-nsc" value={nsc} onChange={(e) => setNsc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="chp-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="chp-output">{tab === "chip-ip-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "chip-frip-pct" && fRes.ok && `FRiP=${fRes.fripPct.toFixed(2)}%`}{tab === "chip-nsc-rsc-qc" && qRes.ok && `NSC=${qRes.nsc.toFixed(2)} · ${qRes.status}`}</div>{onCreateTable && <Button data-testid="chp-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
