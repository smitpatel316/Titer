import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDipBgQc, computeDipEnrichRatio, computeDipLabelMix, parseStrictFinite } from "../lib/dip-seq-5hmc-calc";
type Tab = "dip-label-mix" | "dip-enrich-ratio" | "dip-bg-qc";
export function DipSeq5hmcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("dip-label-mix");
  const [nSamp, setNSamp] = useState("4"); const [ip, setIp] = useState("15"); const [bg, setBg] = useState("0.3"); const [ov, setOv] = useState("1.1"); const [inp, setInp] = useState("1.5");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeDipLabelMix({ nSamples: v, overage: parseStrictFinite(ov) ?? Number.NaN }); }, [nSamp, ov]);
  const rRes = useMemo(() => { const v = parseStrictFinite(ip); return v === null ? { ok: false as const, error: "IP % must be finite." } : computeDipEnrichRatio({ ipPct: v, inputPct: parseStrictFinite(inp) ?? Number.NaN }); }, [ip, inp]);
  const qRes = useMemo(() => { const v = parseStrictFinite(bg); return v === null ? { ok: false as const, error: "Bg % must be finite." } : computeDipBgQc({ bgPct: v }); }, [bg]);
  const active = tab === "dip-label-mix" ? mRes : tab === "dip-enrich-ratio" ? rRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="5hmC Pull-Down QC Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["dip-label-mix", "Label Mix"], ["dip-enrich-ratio", "Enrich Ratio"], ["dip-bg-qc", "Bg QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`dip-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "dip-label-mix" && <><input data-testid="dip-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="dip-ov" value={ov} onChange={(e) => setOv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "dip-enrich-ratio" && <><input data-testid="dip-ip" value={ip} onChange={(e) => setIp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input data-testid="dip-inp" value={inp} onChange={(e) => setInp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></>}
    {tab === "dip-bg-qc" && <input data-testid="dip-bg" value={bg} onChange={(e) => setBg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="dip-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dip-output">{tab === "dip-label-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "dip-enrich-ratio" && rRes.ok && `Ratio=${rRes.ratio.toFixed(2)}x`}{tab === "dip-bg-qc" && qRes.ok && `Bg=${qRes.bgPct.toFixed(2)}%`}</div>{onCreateTable && <Button data-testid="dip-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
