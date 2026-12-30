// Ribo-seq Codon Periodicity Dialog (Roadmap D4-274).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeRiboseqFramePeriodicity,
  computeRiboseqPsiteCoverage,
  computeRiboseqTeRatio,
  parseStrictFinite,
} from "../lib/riboseq-codon-periodicity-calc";

type Tab = "riboseq-frame-periodicity" | "riboseq-psite-coverage" | "riboseq-te-ratio";

export function RiboseqCodonPeriodicityDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<Tab>("riboseq-frame-periodicity");
  const [f0, setF0] = useState("720");
  const [f1, setF1] = useState("150");
  const [f2, setF2] = useState("130");
  const [reads, setReads] = useState("12000");
  const [cdsKb, setCdsKb] = useState("3.0");
  const [rpfRpkm, setRpfRpkm] = useState("40");
  const [rnaRpkm, setRnaRpkm] = useState("10");

  const frRes = useMemo(() => {
    const a = parseStrictFinite(f0), b = parseStrictFinite(f1), c = parseStrictFinite(f2);
    return a === null || b === null || c === null
      ? { ok: false as const, error: "Frame counts must be finite." }
      : computeRiboseqFramePeriodicity({ frame0: a, frame1: b, frame2: c });
  }, [f0, f1, f2]);

  const covRes = useMemo(() => {
    const m = parseStrictFinite(reads), k = parseStrictFinite(cdsKb);
    return m === null || k === null
      ? { ok: false as const, error: "Coverage inputs must be finite." }
      : computeRiboseqPsiteCoverage({ mappedReads: m, cdsLengthKb: k });
  }, [reads, cdsKb]);

  const teRes = useMemo(() => {
    const r1 = parseStrictFinite(rpfRpkm), r2 = parseStrictFinite(rnaRpkm);
    return r1 === null || r2 === null
      ? { ok: false as const, error: "RPKM values must be finite." }
      : computeRiboseqTeRatio({ rpfRpkm: r1, rnaRpkm: r2 });
  }, [rpfRpkm, rnaRpkm]);

  const active = tab === "riboseq-frame-periodicity" ? frRes : tab === "riboseq-psite-coverage" ? covRes : teRes;

  return (
    <Dialog open={open} onClose={onClose} title="Ribo-seq Codon Periodicity QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([
            ["riboseq-frame-periodicity", "Periodicity"],
            ["riboseq-psite-coverage", "Coverage"],
            ["riboseq-te-ratio", "TE Ratio"],
          ] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`ribo-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>
              {label}
            </button>
          ))}
        </div>

        {tab === "riboseq-frame-periodicity" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Frame 0</span><input data-testid="ribo-f0" value={f0} onChange={(e) => setF0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Frame 1</span><input value={f1} onChange={(e) => setF1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Frame 2</span><input value={f2} onChange={(e) => setF2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "riboseq-psite-coverage" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Mapped Reads</span><input value={reads} onChange={(e) => setReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>CDS (kb)</span><input value={cdsKb} onChange={(e) => setCdsKb(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "riboseq-te-ratio" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>RPF RPKM</span><input value={rpfRpkm} onChange={(e) => setRpfRpkm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>RNA RPKM</span><input value={rnaRpkm} onChange={(e) => setRnaRpkm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}

        {!active.ok ? (
          <div role="alert" data-testid="ribo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ribo-output">
              {tab === "riboseq-frame-periodicity" && frRes.ok && `F0=${frRes.frame0Pct.toFixed(1)}% · ${frRes.qcStatus}`}
              {tab === "riboseq-psite-coverage" && covRes.ok && `RPK=${covRes.readsPerKb.toFixed(0)}`}
              {tab === "riboseq-te-ratio" && teRes.ok && `TE=${teRes.teRatio.toFixed(2)}`}
            </div>
            {onCreateTable && <Button data-testid="ribo-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
