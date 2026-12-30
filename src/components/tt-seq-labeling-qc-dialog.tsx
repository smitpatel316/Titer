import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTts4suMix, computeTtsCaptureQc, computeTtsIntronQc, parseStrictFinite } from "../lib/tt-seq-labeling-qc-calc";
type Tab = "tts-4su-mix" | "tts-capture-qc" | "tts-intron-qc";
export function TtSeqLabelingQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("tts-4su-mix");
  const [nSamp, setNSamp] = useState("4"); const [cap, setCap] = useState("4"); const [intr, setIntr] = useState("60");
  const mRes = useMemo(() => { const v = parseStrictFinite(nSamp); return v === null ? { ok: false as const, error: "Samples must be finite." } : computeTts4suMix({ nSamples: v }); }, [nSamp]);
  const cRes = useMemo(() => { const v = parseStrictFinite(cap); return v === null ? { ok: false as const, error: "Captured ng must be finite." } : computeTtsCaptureQc({ capturedNg: v }); }, [cap]);
  const iRes = useMemo(() => { const v = parseStrictFinite(intr); return v === null ? { ok: false as const, error: "Intron reads must be finite." } : computeTtsIntronQc({ intronReads: v }); }, [intr]);
  const active = tab === "tts-4su-mix" ? mRes : tab === "tts-capture-qc" ? cRes : iRes;
  return (<Dialog open={open} onClose={onClose} title="TT-seq 4sU Labeling & Nascent QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["tts-4su-mix", "4sU Mix"], ["tts-capture-qc", "Capture %"], ["tts-intron-qc", "Intron/Exon"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`tts-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "tts-4su-mix" && <input data-testid="tts-nsamp" value={nSamp} onChange={(e) => setNSamp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "tts-capture-qc" && <input data-testid="tts-cap" value={cap} onChange={(e) => setCap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "tts-intron-qc" && <input data-testid="tts-intr" value={intr} onChange={(e) => setIntr(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="tts-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="tts-output">{tab === "tts-4su-mix" && mRes.ok && `Total=${mRes.totalUl.toFixed(1)}uL`}{tab === "tts-capture-qc" && cRes.ok && `Capture=${cRes.capturePct.toFixed(2)}% · ${cRes.status}`}{tab === "tts-intron-qc" && iRes.ok && `I/E=${iRes.intronExonRatio.toFixed(2)} · ${iRes.status}`}</div>{onCreateTable && <Button data-testid="tts-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
