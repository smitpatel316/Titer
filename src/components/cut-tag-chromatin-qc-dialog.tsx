import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCutTagFripQc, computeCutTagMix, computeCutTagSpikeQc, parseStrictFinite } from "../lib/cut-tag-chromatin-qc-calc";

type Tab = "ct-mix" | "ct-frip-qc" | "ct-spike-qc";

export function CutTagChromatinQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ct-mix");
  const [samples, setSamples] = useState("12");
  const [cells, setCells] = useState("100000");
  const [beadsUl, setBeadsUl] = useState("10");
  const [tn5Ul, setTn5Ul] = useState("100");
  const [ovg, setOvg] = useState("10");

  const [inPeaks, setInPeaks] = useState("1800000");
  const [mapped, setMapped] = useState("5000000");
  const [sigT, setSigT] = useState("85");
  const [sigIgg, setSigIgg] = useState("6");
  const [minFrip, setMinFrip] = useState("20");

  const [tgtR, setTgtR] = useState("5000000");
  const [ecoR, setEcoR] = useState("12500");
  const [scaleC, setScaleC] = useState("10000");
  const [dupPct, setDupPct] = useState("18");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(samples); const c = parseStrictFinite(cells); const b = parseStrictFinite(beadsUl); const t = parseStrictFinite(tn5Ul); const o = parseStrictFinite(ovg);
    if (s === null || c === null || b === null || t === null || o === null) return { ok: false as const, error: "All mix fields must be finite numbers." };
    return computeCutTagMix({ sampleCount: s, cellsPerRxn: c, conABeadsUlPerRxn: b, paTn5MixUlPerRxn: t, overagePct: o });
  }, [samples, cells, beadsUl, tn5Ul, ovg]);

  const fripRes = useMemo(() => {
    const p = parseStrictFinite(inPeaks); const m = parseStrictFinite(mapped); const st = parseStrictFinite(sigT); const si = parseStrictFinite(sigIgg); const mf = parseStrictFinite(minFrip);
    if (p === null || m === null || st === null || si === null || mf === null) return { ok: false as const, error: "All FRiP/IgG fields must be finite numbers." };
    return computeCutTagFripQc({ readsInPeaks: p, mappedReads: m, targetPeakSignal: st, iggControlSignal: si, minFripPct: mf });
  }, [inPeaks, mapped, sigT, sigIgg, minFrip]);

  const spkRes = useMemo(() => {
    const tr = parseStrictFinite(tgtR); const er = parseStrictFinite(ecoR); const sc = parseStrictFinite(scaleC); const dp = parseStrictFinite(dupPct);
    if (tr === null || er === null || sc === null || dp === null) return { ok: false as const, error: "All spike-in fields must be finite numbers." };
    return computeCutTagSpikeQc({ targetAlignedReads: tr, ecoliSpikeInReads: er, scaleConstant: sc, duplicateReadsPct: dp });
  }, [tgtR, ecoR, scaleC, dupPct]);

  const active = tab === "ct-mix" ? mixRes : tab === "ct-frip-qc" ? fripRes : spkRes;

  return (
    <Dialog open={open} onClose={onClose} title="CUT&amp;Tag pA-Tn5 Chromatin Profiling QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["ct-mix", "pA-Tn5 Mix"], ["ct-frip-qc", "FRiP / IgG QC"], ["ct-spike-qc", "E. coli Spike-In"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`ct-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "ct-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Sample count</span><input aria-label="Sample count" value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cells / reaction</span><input aria-label="Cells per reaction" value={cells} onChange={(e) => setCells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>ConA beads / rxn (uL)</span><input aria-label="ConA beads per reaction (uL)" value={beadsUl} onChange={(e) => setBeadsUl(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>pA-Tn5 mix / rxn (uL)</span><input aria-label="pA-Tn5 mix per reaction (uL)" value={tn5Ul} onChange={(e) => setTn5Ul(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={ovg} onChange={(e) => setOvg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "ct-frip-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Reads in peaks</span><input aria-label="Reads in peaks" value={inPeaks} onChange={(e) => setInPeaks(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Total mapped reads</span><input aria-label="Total mapped reads" value={mapped} onChange={(e) => setMapped(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Target peak signal</span><input aria-label="Target peak signal" value={sigT} onChange={(e) => setSigT(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>IgG control signal</span><input aria-label="IgG control signal" value={sigIgg} onChange={(e) => setSigIgg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minimum FRiP (%)</span><input aria-label="Minimum FRiP (%)" value={minFrip} onChange={(e) => setMinFrip(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "ct-spike-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Target genome aligned reads</span><input aria-label="Target genome aligned reads" value={tgtR} onChange={(e) => setTgtR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>E. coli spike-in reads</span><input aria-label="E. coli spike-in reads" value={ecoR} onChange={(e) => setEcoR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Scale constant (C)</span><input aria-label="Scale constant C" value={scaleC} onChange={(e) => setScaleC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>PCR duplication (%)</span><input aria-label="PCR duplication (%)" value={dupPct} onChange={(e) => setDupPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ct-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ct-output">
              {tab === "ct-mix" && mixRes.ok && `Samples=${String(mixRes.sampleCount)} · Beads=${mixRes.totalConABeadsUl.toFixed(1)}uL · pA-Tn5=${mixRes.totalPaTn5MixUl.toFixed(0)}uL · ${mixRes.verdict}`}
              {tab === "ct-frip-qc" && fripRes.ok && `FRiP=${fripRes.fripPct.toFixed(1)}% · IgG-Fold=${fripRes.iggFoldEnrichment.toFixed(1)}x · ${fripRes.verdict}`}
              {tab === "ct-spike-qc" && spkRes.ok && `Scale=${spkRes.spikeInScaleFactor.toFixed(4)} · E.coli=${spkRes.spikeInFractionPct.toFixed(3)}% · ${spkRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="ct-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
