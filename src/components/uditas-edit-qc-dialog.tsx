import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeUdiSvQc, computeUdiTn5Mix, computeUdiUmiQc, parseStrictFinite } from "../lib/uditas-edit-qc-calc";
type Tab = "udi-tn5-mix" | "udi-sv-qc" | "udi-umi-qc";
export function UditasEditQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("udi-tn5-mix");
  const [nSamp, setNSamp] = useState("4"); const [overage, setOverage] = useState("1.1"); const [sv, setSv] = useState("14"); const [umi, setUmi] = useState("48");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); const ov = parseStrictFinite(overage); return v === null || ov === null ? { ok: false as const, error: "Samples and overage must be finite." } : computeUdiTn5Mix({ nSamples: v, overage: ov }); }, [nSamp, overage]);
  const sRes = useMemo(() => { const v = parseStrictFinite(sv); return v === null ? { ok: false as const, error: "SV % must be finite." } : computeUdiSvQc({ svJunctionPct: v }); }, [sv]);
  const uRes = useMemo(() => { const v = parseStrictFinite(umi); return v === null ? { ok: false as const, error: "UMI % must be finite." } : computeUdiUmiQc({ umiUniquePct: v }); }, [umi]);
  const active = tab === "udi-tn5-mix" ? mRes : tab === "udi-sv-qc" ? sRes : uRes;
  return (<Dialog open={open} onClose={onClose} title="UDiTaS Structural-Variant QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["udi-tn5-mix", "Tn5 Mix"], ["udi-sv-qc", "SV Junctions"], ["udi-umi-qc", "UMI Collapse"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`udi-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "udi-tn5-mix" && (<div className="grid grid-cols-2 gap-2"><label className="flex flex-col gap-1 text-secondary"><span>Number of samples</span><input aria-label="Number of samples" data-testid="udi-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label><label className="flex flex-col gap-1 text-secondary"><span>Overage factor</span><input aria-label="Overage factor" data-testid="udi-overage" value={overage} onChange={(e) => setOverage(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label></div>)}
    {tab === "udi-sv-qc" && <label className="flex flex-col gap-1 text-secondary"><span>SV junction share (%)</span><input aria-label="Structural variant junction share percent" data-testid="udi-sv" value={sv} onChange={(e) => setSv(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {tab === "udi-umi-qc" && <label className="flex flex-col gap-1 text-secondary"><span>Unique collapsed UMIs (%)</span><input aria-label="Unique collapsed UMIs percent" data-testid="udi-umi" value={umi} onChange={(e) => setUmi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>}
    {!active.ok ? <div role="alert" data-testid="udi-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="udi-output">{tab === "udi-tn5-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "udi-sv-qc" && sRes.ok && `SV=${sRes.svJunctionPct.toFixed(2)}% · ${sRes.status}`}{tab === "udi-umi-qc" && uRes.ok && `UMI=${uRes.umiUniquePct.toFixed(1)}% · ${uRes.status}`}</div>{onCreateTable && <Button data-testid="udi-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
