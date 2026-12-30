import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeRrbsBsQc, computeRrbsMspiDigest, computeRrbsSizeWindow, parseStrictFinite } from "../lib/rrbs-seq-digest-calc";
type Tab = "rrbs-mspi-digest" | "rrbs-size-window" | "rrbs-bs-qc";
export function RrbsSeqDigestDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("rrbs-mspi-digest");
  const [ng, setNg] = useState("1000"); const [lo, setLo] = useState("150"); const [hi, setHi] = useState("400"); const [qc, setQc] = useState("99.4");
  const mRes = useMemo(() => { const v = parseStrictFinite(ng); return v === null ? { ok: false as const, error: "DNA ng must be finite." } : computeRrbsMspiDigest({ dnaNg: v }); }, [ng]);
  const sRes = useMemo(() => { const a = parseStrictFinite(lo), b = parseStrictFinite(hi); return a === null || b === null ? { ok: false as const, error: "Bounds must be finite." } : computeRrbsSizeWindow({ lowerBp: a, upperBp: b }); }, [lo, hi]);
  const qRes = useMemo(() => { const v = parseStrictFinite(qc); return v === null ? { ok: false as const, error: "Conversion % must be finite." } : computeRrbsBsQc({ unmethConvertedPct: v }); }, [qc]);
  const active = tab === "rrbs-mspi-digest" ? mRes : tab === "rrbs-size-window" ? sRes : qRes;
  return (<Dialog open={open} onClose={onClose} title="RRBS MspI Digest & QC"><div className="flex flex-col gap-3 text-small">
    <div className="flex gap-1">{([["rrbs-mspi-digest", "MspI"], ["rrbs-size-window", "Size"], ["rrbs-bs-qc", "BS QC"]] as [Tab, string][]).map(([id, label]) => (<button key={id} type="button" data-testid={`rrbs-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>))}</div>
    {tab === "rrbs-mspi-digest" && <input data-testid="rrbs-ng" value={ng} onChange={(e) => setNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {tab === "rrbs-size-window" && <div className="grid grid-cols-2 gap-2"><input value={lo} onChange={(e) => setLo(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /><input value={hi} onChange={(e) => setHi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></div>}
    {tab === "rrbs-bs-qc" && <input data-testid="rrbs-qc" value={qc} onChange={(e) => setQc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />}
    {!active.ok ? <div role="alert" data-testid="rrbs-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div> : (<><div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rrbs-output">{tab === "rrbs-mspi-digest" && mRes.ok && `MspI=${mRes.enzymeUl.toFixed(1)} µL`}{tab === "rrbs-size-window" && sRes.ok && `Lib=${sRes.minLibBp}-${sRes.maxLibBp} bp`}{tab === "rrbs-bs-qc" && qRes.ok && `BS=${qRes.pass ? "PASS" : "FAIL"}`}</div>{onCreateTable && <Button data-testid="rrbs-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}</>)}
  </div></Dialog>);
}
