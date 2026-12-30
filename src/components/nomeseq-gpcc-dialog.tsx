import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeNomeBsConv, computeNomeGchWcg, computeNomeMcvipiMix, parseStrictFinite } from "../lib/nomeseq-gpcc-calc";
type Tab = "nome-mcvipi-mix" | "nome-bs-conv" | "nome-gch-wcg";
export function NomeseqGpccDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("nome-mcvipi-mix");
  const [nSamp, setNSamp] = useState("4"); const [unc, setUnc] = useState("15"); const [gch, setGch] = useState("45");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeNomeMcvipiMix({ nSamples: v }); }, [nSamp]);
  const bRes = useMemo(() => { const v = parseStrictFinite(unc); return v === null ? { ok: false as const, error: "Unconverted C must be finite." } : computeNomeBsConv({ unconvC: v }); }, [unc]);
  const rRes = useMemo(() => { const v = parseStrictFinite(gch); return v === null ? { ok: false as const, error: "GCH % must be finite." } : computeNomeGchWcg({ gchPct: v }); }, [gch]);
  const active = tab === "nome-mcvipi-mix" ? mRes : tab === "nome-bs-conv" ? bRes : rRes;
  return (<Dialog open={open} onClose={onClose} title="NOMe-seq GpC Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["nome-mcvipi-mix", "M.CviPI Mix"], ["nome-bs-conv", "BS Conv"], ["nome-gch-wcg", "GCH/WCG"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`nom-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "nome-mcvipi-mix" && <input data-testid="nom-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "nome-bs-conv" && <input data-testid="nom-unc" value={unc} onChange={(e) => setUnc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "nome-gch-wcg" && <input data-testid="nom-gch" value={gch} onChange={(e) => setGch(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="nom-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="nom-output">{tab === "nome-mcvipi-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "nome-bs-conv" && bRes.ok && `Conv=${bRes.conversionPct.toFixed(2)}%`}{tab === "nome-gch-wcg" && rRes.ok && `Ratio=${rRes.ratio.toFixed(3)}`}</div>{onCreateTable && <Button data-testid="nom-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
