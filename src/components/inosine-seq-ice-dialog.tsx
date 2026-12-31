import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIceAgRate, computeIceCyanoMix, computeIceEditQc, parseStrictFinite } from "../lib/inosine-seq-ice-calc";
type Tab = "ice-cyano-mix" | "ice-ag-rate" | "ice-edit-qc";
export function InosineSeqIceDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ice-cyano-mix");
  const [nSamp, setNSamp] = useState("4"); const [ov, setOv] = useState("1.1"); const [gReads, setGReads] = useState("72"); const [tot, setTot] = useState("200"); const [mk, setMk] = useState("36"); const [ce, setCe] = useState("8");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeIceCyanoMix({ nSamples: v, overage: parseStrictFinite(ov) ?? NaN }); }, [nSamp, ov]);
  const aRes = useMemo(() => { const v = parseStrictFinite(gReads); return v === null ? { ok: false as const, error: "Reads must be finite." } : computeIceAgRate({ gReads: v, totalReads: parseStrictFinite(tot) ?? NaN }); }, [gReads, tot]);
  const eRes = useMemo(() => { const v = parseStrictFinite(mk); return v === null ? { ok: false as const, error: "Mock % must be finite." } : computeIceEditQc({ mockAgPct: v, cePlusAgPct: parseStrictFinite(ce) ?? NaN }); }, [mk, ce]);
  const active = tab === "ice-cyano-mix" ? mRes : tab === "ice-ag-rate" ? aRes : eRes;
  return (<Dialog open={open} onClose={onClose} title="ICE-seq Inosine Calculator"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ice-cyano-mix", "Cyano Mix"], ["ice-ag-rate", "A>G Rate"], ["ice-edit-qc", "Edit QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ici-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ice-cyano-mix" && <input data-testid="ici-ov" value={ov} onChange={(e) => setOv(e.target.value)} placeholder="Overage (e.g. 1.1)" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "ice-cyano-mix" && <input data-testid="ici-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "ice-ag-rate" && <input data-testid="ici-tot" value={tot} onChange={(e) => setTot(e.target.value)} placeholder="Total reads" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "ice-ag-rate" && <input data-testid="ici-greads" value={gReads} onChange={(e) => setGReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "ice-edit-qc" && <input data-testid="ici-ce" value={ce} onChange={(e) => setCe(e.target.value)} placeholder="CE+ A>G %" className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}{tab === "ice-edit-qc" && <input data-testid="ici-mk" value={mk} onChange={(e) => setMk(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="ici-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ici-output">{tab === "ice-cyano-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "ice-ag-rate" && aRes.ok && `AG=${aRes.agPct.toFixed(2)}%`}{tab === "ice-edit-qc" && eRes.ok && `Delta=${eRes.deltaPct.toFixed(2)}%`}</div>{onCreateTable && <Button data-testid="ici-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
