// RNA-seq TPM/FPKM/CPM, DESeq2 Size Factors & Depth Targeting Dialog (Roadmap D4-99).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeMedianRatioSizeFactors,
  computeRnaSeqDepthTarget,
  computeTpmFpkmCpm,
  parseGeneCountsText,
  parseStrictFinite,
  parseTwoSampleCountsText,
} from "../lib/rna-seq-tpm-fpkm-calc";

export function RnaSeqTpmFpkmDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"tpm-fpkm" | "size-factors" | "library-depth">("tpm-fpkm");
  const [genesText, setGenesText] = useState("Gene,Counts,Length\nG1,1000,2000\nG2,500,1000\nG3,250,500");
  const [pairsText, setPairsText] = useState("Gene,A,B\nG1,100,200\nG2,50,100\nG3,20,40");
  const [readsM, setReadsM] = useState("30");
  const [mappedPct, setMappedPct] = useState("85");
  const [tpm, setTpm] = useState("10");

  const tpmRes = useMemo(() => {
    const p = parseGeneCountsText(genesText);
    return p.ok ? computeTpmFpkmCpm({ genes: p.genes }) : p;
  }, [genesText]);

  const sfRes = useMemo(() => {
    const p = parseTwoSampleCountsText(pairsText);
    return p.ok ? computeMedianRatioSizeFactors({ pairs: p.pairs }) : p;
  }, [pairsText]);

  const depRes = useMemo(() => {
    const vals = [readsM, mappedPct, tpm].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "Depth parameters must be finite." };
    const [r, m, t] = vals as number[];
    return computeRnaSeqDepthTarget({ readsMillion: r, mappedPct: m, targetGeneTpm: t });
  }, [readsM, mappedPct, tpm]);

  const activeResult = tab === "tpm-fpkm" ? tpmRes : tab === "size-factors" ? sfRes : depRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog open={open} onClose={onClose} title="RNA-seq TPM/FPKM/CPM, Size Factors & Depth" size="wide" dismissLabel="Close"
      footer={onCreateTable && activeTable ? <Button variant="accent" data-testid="rnaseq-insert-btn" onClick={() => onCreateTable(activeTable)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="RNA-seq calculators">
          {([["tpm-fpkm", "TPM / FPKM / CPM"], ["size-factors", "DESeq2 Size Factors"], ["library-depth", "Depth Target"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`rnaseq-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>

        {tab === "tpm-fpkm" && <textarea data-testid="rnaseq-genes" rows={4} value={genesText} onChange={(e) => setGenesText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />}
        {tab === "size-factors" && <textarea rows={4} value={pairsText} onChange={(e) => setPairsText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />}
        {tab === "library-depth" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Reads (M)</span><input value={readsM} onChange={(e) => setReadsM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Mapped (%)</span><input value={mappedPct} onChange={(e) => setMappedPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Target TPM</span><input value={tpm} onChange={(e) => setTpm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="rnaseq-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{activeResult.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="rnaseq-output">
            {tab === "tpm-fpkm" && tpmRes.ok && <span>Total counts: {tpmRes.totalCounts} | TPM sum: 1e6</span>}
            {tab === "size-factors" && sfRes.ok && <span>SF_A: {sfRes.sizeFactorA.toFixed(3)} | SF_B: {sfRes.sizeFactorB.toFixed(3)}</span>}
            {tab === "library-depth" && depRes.ok && <span>Expected: {depRes.expectedTargetReads.toFixed(0)} reads (CV {depRes.poissonCvPct.toFixed(1)}%)</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
