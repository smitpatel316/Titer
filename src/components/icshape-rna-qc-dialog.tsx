import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIcsClickQc, computeIcsNaiMix, computeIcsRtStopQc, parseStrictFinite } from "../lib/icshape-rna-qc-calc";
type Tab = "ics-nai-mix" | "ics-click-qc" | "ics-rtstop-qc";
export function IcshapeRnaQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ics-nai-mix");
  const [nSamp, setNSamp] = useState("4"); const [cap, setCap] = useState("18"); const [snr, setSnr] = useState("3.4");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeIcsNaiMix({ nSamples: v }); }, [nSamp]);
  const cRes = useMemo(() => { const v = parseStrictFinite(cap); return v === null ? { ok: false as const, error: "Captured ng must be finite." } : computeIcsClickQc({ capturedNg: v }); }, [cap]);
  const rRes = useMemo(() => { const v = parseStrictFinite(snr); return v === null ? { ok: false as const, error: "SNR must be finite." } : computeIcsRtStopQc({ rtStopSnr: v }); }, [snr]);
  const active = tab === "ics-nai-mix" ? mRes : tab === "ics-click-qc" ? cRes : rRes;
  return (<Dialog open={open} onClose={onClose} title="icSHAPE RNA Structure Probing QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["ics-nai-mix", "NAI-N3 Mix"], ["ics-click-qc", "Click %"], ["ics-rtstop-qc", "RT-Stop SNR"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`ics-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "ics-nai-mix" && <input data-testid="ics-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "ics-click-qc" && <input data-testid="ics-cap" value={cap} onChange={(e) => setCap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "ics-rtstop-qc" && <input data-testid="ics-snr" value={snr} onChange={(e) => setSnr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="ics-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ics-output">{tab === "ics-nai-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "ics-click-qc" && cRes.ok && `Capture=${cRes.capturePct.toFixed(2)}% · ${cRes.status}`}{tab === "ics-rtstop-qc" && rRes.ok && `SNR=${rRes.rtStopSnr.toFixed(2)} · ${rRes.status}`}</div>{onCreateTable && <Button data-testid="ics-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
