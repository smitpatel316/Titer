import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDnamBgQc, computeDnamFoldEnrich, computeDnamIpMix, parseStrictFinite } from "../lib/dnam-mod-enrichment-calc";
type Tab = "dnam-ip-mix" | "dnam-fold-enrich" | "dnam-bg-qc";
export function DnamModEnrichmentDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dnam-ip-mix");
  const [nSamp, setNSamp] = useState("4"); const [ip, setIp] = useState("12"); const [bg, setBg] = useState("0.4"); const [ov, setOv] = useState("1.1"); const [inp, setInp] = useState("1.5");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeDnamIpMix({ nSamples: v, overage: parseStrictFinite(ov) ?? Number.NaN }); }, [nSamp, ov]);
  const fRes = useMemo(() => { const v = parseStrictFinite(ip); return v === null ? { ok: false as const, error: "IP % must be finite." } : computeDnamFoldEnrich({ ipPct: v, inputPct: parseStrictFinite(inp) ?? Number.NaN }); }, [ip, inp]);
  const qRes = useMemo(() => { const v = parseStrictFinite(bg); return v === null ? { ok: false as const, error: "Bg % must be finite." } : computeDnamBgQc({ bgPct: v }); }, [bg]);
  const active = tab === "dnam-ip-mix" ? mRes : tab === "dnam-fold-enrich" ? fRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="DNA 6mA/4mC IP Enrichment Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dnam-ip-mix", "IP Mix"], ["dnam-fold-enrich", "Fold Enrich"], ["dnam-bg-qc", "Bg QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dnm-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dnam-ip-mix" && <><input data-testid="dnm-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="dnm-ov" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "dnam-fold-enrich" && <><input data-testid="dnm-ip" value={ip} onChange={(e) => setIp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="dnm-inp" value={inp} onChange={(e) => setInp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "dnam-bg-qc" && <input data-testid="dnm-bg" value={bg} onChange={(e) => setBg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="dnm-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dnm-output">{tab === "dnam-ip-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "dnam-fold-enrich" && fRes.ok && `Fold=${fRes.foldEnrich.toFixed(2)}x`}{tab === "dnam-bg-qc" && qRes.ok && `Bg=${qRes.bgPct.toFixed(2)}%`}</div>{onCreateTable && <Button data-testid="dnm-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
