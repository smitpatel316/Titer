import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeIdlvClisQc, computeIdlvLampcrQc, computeIdlvTransduction, parseStrictFinite } from "../lib/idlv-capture-qc-calc";

type Tab = "idlv-transduction" | "idlv-clis-qc" | "idlv-lampcr-qc";

export function IdlvCaptureQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("idlv-transduction");
  const [cellCount, setCellCount] = useState("200000");
  const [targetMoi, setTargetMoi] = useState("10");
  const [stockTiter, setStockTiter] = useState("50000000");
  const [rxnVol, setRxnVol] = useState("500");
  const [replicates, setReplicates] = useState("3");
  const [overagePct, setOveragePct] = useState("10");

  const [onReads, setOnReads] = useState("18500");
  const [offReads, setOffReads] = useState("1500");
  const [bgSingletons, setBgSingletons] = useState("2500");
  const [clisLoci, setClisLoci] = useState("12");
  const [minSpecPct, setMinSpecPct] = useState("85");

  const [totalJunc, setTotalJunc] = useState("120000");
  const [mappedJunc, setMappedJunc] = useState("96000");
  const [uniqueShear, setUniqueShear] = useState("24000");
  const [minCompPct, setMinCompPct] = useState("15");

  const transRes = useMemo(() => {
    const c = parseStrictFinite(cellCount); const m = parseStrictFinite(targetMoi); const t = parseStrictFinite(stockTiter);
    const v = parseStrictFinite(rxnVol); const r = parseStrictFinite(replicates); const o = parseStrictFinite(overagePct);
    if (c === null || m === null || t === null || v === null || r === null || o === null) return { ok: false as const, error: "All transduction fields must be finite numbers." };
    return computeIdlvTransduction({ cellCount: c, targetMoi: m, stockTiterTuPerMl: t, reactionVolUl: v, replicates: r, overagePct: o });
  }, [cellCount, targetMoi, stockTiter, rxnVol, replicates, overagePct]);

  const clisRes = useMemo(() => {
    const on = parseStrictFinite(onReads); const off = parseStrictFinite(offReads); const bg = parseStrictFinite(bgSingletons);
    const loci = parseStrictFinite(clisLoci); const ms = parseStrictFinite(minSpecPct);
    if (on === null || off === null || bg === null || loci === null || ms === null) return { ok: false as const, error: "All CLIS QC fields must be finite numbers." };
    return computeIdlvClisQc({ onTargetClisReads: on, offTargetClisReads: off, backgroundSingletons: bg, clisLociCount: loci, minSpecPct: ms });
  }, [onReads, offReads, bgSingletons, clisLoci, minSpecPct]);

  const lamRes = useMemo(() => {
    const tot = parseStrictFinite(totalJunc); const map = parseStrictFinite(mappedJunc); const uniq = parseStrictFinite(uniqueShear); const mc = parseStrictFinite(minCompPct);
    if (tot === null || map === null || uniq === null || mc === null) return { ok: false as const, error: "All LAM-PCR QC fields must be finite numbers." };
    return computeIdlvLampcrQc({ totalJunctionReads: tot, mappedJunctionReads: map, uniqueShearSites: uniq, minComplexityPct: mc });
  }, [totalJunc, mappedJunc, uniqueShear, minCompPct]);

  const active = tab === "idlv-transduction" ? transRes : tab === "idlv-clis-qc" ? clisRes : lamRes;

  return (
    <Dialog open={open} onClose={onClose} title="IDLV Capture Off-Target Assay QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["idlv-transduction", "Co-Transduction"], ["idlv-clis-qc", "CLIS Specificity"], ["idlv-lampcr-qc", "LAM-PCR"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`idlv-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "idlv-transduction" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Cell count per well</span><input aria-label="Cell count per well" value={cellCount} onChange={(e) => setCellCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Target IDLV MOI</span><input aria-label="Target IDLV MOI" value={targetMoi} onChange={(e) => setTargetMoi(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>IDLV stock titer (TU/mL)</span><input aria-label="IDLV stock titer (TU/mL)" value={stockTiter} onChange={(e) => setStockTiter(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Reaction volume (uL)</span><input aria-label="Reaction volume (uL)" value={rxnVol} onChange={(e) => setRxnVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Replicates</span><input aria-label="Replicates" value={replicates} onChange={(e) => setReplicates(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={overagePct} onChange={(e) => setOveragePct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "idlv-clis-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>On-target CLIS reads</span><input aria-label="On-target CLIS reads" value={onReads} onChange={(e) => setOnReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Off-target CLIS reads</span><input aria-label="Off-target CLIS reads" value={offReads} onChange={(e) => setOffReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Background singletons</span><input aria-label="Background singletons" value={bgSingletons} onChange={(e) => setBgSingletons(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>CLIS loci count</span><input aria-label="CLIS loci count" value={clisLoci} onChange={(e) => setClisLoci(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minimum specificity (%)</span><input aria-label="Minimum specificity (%)" value={minSpecPct} onChange={(e) => setMinSpecPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "idlv-lampcr-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Total junction reads</span><input aria-label="Total junction reads" value={totalJunc} onChange={(e) => setTotalJunc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Mapped junction reads</span><input aria-label="Mapped junction reads" value={mappedJunc} onChange={(e) => setMappedJunc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Unique shear sites</span><input aria-label="Unique shear sites" value={uniqueShear} onChange={(e) => setUniqueShear(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minimum shear complexity (%)</span><input aria-label="Minimum shear complexity (%)" value={minCompPct} onChange={(e) => setMinCompPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="idlv-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="idlv-output">
              {tab === "idlv-transduction" && transRes.ok && `Vec=${transRes.vectorVolPerWellUl.toFixed(2)}uL · Total=${transRes.totalVectorVolUl.toFixed(2)}uL · Reps=${String(transRes.replicates)} · ${transRes.verdict}`}
              {tab === "idlv-clis-qc" && clisRes.ok && `Spec=${clisRes.onTargetSpecPct.toFixed(2)}% · Ratio=${clisRes.clisToBackgroundRatio.toFixed(2)}x · Loci=${String(clisRes.clisLociCount)} · ${clisRes.verdict}`}
              {tab === "idlv-lampcr-qc" && lamRes.ok && `Complexity=${lamRes.shearComplexityPct.toFixed(2)}% · Unique=${String(lamRes.uniqueShearSites)} · Dup=${lamRes.pcrDuplicationFold.toFixed(2)}x · ${lamRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="idlv-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
