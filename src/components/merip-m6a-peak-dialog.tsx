import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeMeripEnrichQc, computeMeripFragMix, computeMeripIpSplit, parseStrictFinite } from "../lib/merip-m6a-peak-calc";
type Tab = "merip-frag-mix" | "merip-ip-split" | "merip-enrich-qc";
export function MeripM6aPeakDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("merip-frag-mix");
  const [nSamp, setNSamp] = useState("4"); const [rna, setRna] = useState("10"); const [ipSig, setIpSig] = useState("80");
  const fRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeMeripFragMix({ nSamples: v }); }, [nSamp]);
  const sRes = useMemo(() => { const v = parseStrictFinite(rna); return v === null ? { ok: false as const, error: "RNA ug must be finite." } : computeMeripIpSplit({ totalRnaUg: v }); }, [rna]);
  const eRes = useMemo(() => { const v = parseStrictFinite(ipSig); return v === null ? { ok: false as const, error: "IP signal must be finite." } : computeMeripEnrichQc({ ipSignal: v }); }, [ipSig]);
  const active = tab === "merip-frag-mix" ? fRes : tab === "merip-ip-split" ? sRes : eRes;
  return (<Dialog open={open} onClose={onClose} title="MeRIP-seq m6A Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["merip-frag-mix", "Frag Mix"], ["merip-ip-split", "IP Split"], ["merip-enrich-qc", "Enrich QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`mer-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "merip-frag-mix" && <input data-testid="mer-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "merip-ip-split" && <input data-testid="mer-rna" value={rna} onChange={(e) => setRna(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "merip-enrich-qc" && <input data-testid="mer-ip" value={ipSig} onChange={(e) => setIpSig(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="mer-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="mer-output">{tab === "merip-frag-mix" && fRes.ok && `Total=${fRes.totalUl.toFixed(1)}uL`}{tab === "merip-ip-split" && sRes.ok && `IP=${sRes.ipUg.toFixed(2)}ug`}{tab === "merip-enrich-qc" && eRes.ok && `FC=${eRes.foldEnrich.toFixed(2)}x`}</div>{onCreateTable && <Button data-testid="mer-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
