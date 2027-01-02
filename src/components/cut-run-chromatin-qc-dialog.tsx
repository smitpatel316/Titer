import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCutRunDigestMix, computeCutRunFragQc, computeCutRunSpikeQc, parseStrictFinite } from "../lib/cut-run-chromatin-qc-calc";

type Tab = "cr-digest-mix" | "cr-frag-qc" | "cr-spike-qc";

export function CutRunChromatinQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cr-digest-mix");
  const [samples, setSamples] = useState("10");
  const [cells, setCells] = useState("250000");
  const [mnase, setMnase] = useState("2.5");
  const [cacl2, setCacl2] = useState("2");
  const [ovg, setOvg] = useState("10");

  const [tfR, setTfR] = useState("1200000");
  const [monoR, setMonoR] = useState("2400000");
  const [longR, setLongR] = useState("400000");
  const [inPeaks, setInPeaks] = useState("1400000");
  const [totMap, setTotMap] = useState("4000000");

  const [tgtMap, setTgtMap] = useState("4000000");
  const [spkMap, setSpkMap] = useState("20000");
  const [iggMap, setIggMap] = useState("400000");
  const [scaleC, setScaleC] = useState("10000");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(samples); const c = parseStrictFinite(cells); const m = parseStrictFinite(mnase); const ca = parseStrictFinite(cacl2); const o = parseStrictFinite(ovg);
    if (s === null || c === null || m === null || ca === null || o === null) return { ok: false as const, error: "All digestion mix fields must be finite numbers." };
    return computeCutRunDigestMix({ sampleCount: s, cellsPerRxn: c, pagMnaseUlPerRxn: m, cacl2VolUlPerRxn: ca, overagePct: o });
  }, [samples, cells, mnase, cacl2, ovg]);

  const frgRes = useMemo(() => {
    const tf = parseStrictFinite(tfR); const mo = parseStrictFinite(monoR); const lo = parseStrictFinite(longR); const pk = parseStrictFinite(inPeaks); const tm = parseStrictFinite(totMap);
    if (tf === null || mo === null || lo === null || pk === null || tm === null) return { ok: false as const, error: "All fragment/FRiP fields must be finite numbers." };
    return computeCutRunFragQc({ shortTfFragments: tf, mononucleosomeFragments: mo, longFragments: lo, readsInPeaks: pk, totalMappedReads: tm });
  }, [tfR, monoR, longR, inPeaks, totMap]);

  const spkRes = useMemo(() => {
    const t = parseStrictFinite(tgtMap); const sp = parseStrictFinite(spkMap); const ig = parseStrictFinite(iggMap); const sc = parseStrictFinite(scaleC);
    if (t === null || sp === null || ig === null || sc === null) return { ok: false as const, error: "All spike-in fields must be finite numbers." };
    return computeCutRunSpikeQc({ targetMappedReads: t, spikeInMappedReads: sp, iggMappedReads: ig, scaleConstant: sc });
  }, [tgtMap, spkMap, iggMap, scaleC]);

  const active = tab === "cr-digest-mix" ? mixRes : tab === "cr-frag-qc" ? frgRes : spkRes;

  return (
    <Dialog open={open} onClose={onClose} title="CUT&amp;RUN pAG-MNase Chromatin Profiling QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["cr-digest-mix", "pAG-MNase Mix"], ["cr-frag-qc", "Fragment / FRiP"], ["cr-spike-qc", "Spike-In / IgG"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`cr-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "cr-digest-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Sample count</span><input aria-label="Sample count" value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cells / reaction</span><input aria-label="Cells per reaction" value={cells} onChange={(e) => setCells(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>pAG-MNase / rxn (uL)</span><input aria-label="pAG-MNase per reaction (uL)" value={mnase} onChange={(e) => setMnase(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>100 mM CaCl2 / rxn (uL)</span><input aria-label="100 mM CaCl2 per reaction (uL)" value={cacl2} onChange={(e) => setCacl2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={ovg} onChange={(e) => setOvg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "cr-frag-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Short TF fragments (&lt;120 bp)</span><input aria-label="Short TF fragments" value={tfR} onChange={(e) => setTfR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Mononucleosome (150-250 bp)</span><input aria-label="Mononucleosome fragments" value={monoR} onChange={(e) => setMonoR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Long fragments (&gt;250 bp)</span><input aria-label="Long fragments" value={longR} onChange={(e) => setLongR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Reads in peaks</span><input aria-label="Reads in peaks" value={inPeaks} onChange={(e) => setInPeaks(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Total mapped reads</span><input aria-label="Total mapped reads" value={totMap} onChange={(e) => setTotMap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "cr-spike-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Target mapped reads</span><input aria-label="Target mapped reads" value={tgtMap} onChange={(e) => setTgtMap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Spike-in mapped reads</span><input aria-label="Spike-in mapped reads" value={spkMap} onChange={(e) => setSpkMap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>IgG control mapped reads</span><input aria-label="IgG control mapped reads" value={iggMap} onChange={(e) => setIggMap(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Scale constant (C)</span><input aria-label="Scale constant C" value={scaleC} onChange={(e) => setScaleC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="cr-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cr-output">
              {tab === "cr-digest-mix" && mixRes.ok && `Samples=${String(mixRes.sampleCount)} · MNase=${mixRes.totalPagMnaseUl.toFixed(1)}uL · CaCl2=${mixRes.totalCaCl2Ul.toFixed(1)}uL · ${mixRes.verdict}`}
              {tab === "cr-frag-qc" && frgRes.ok && `TF=${frgRes.shortTfSharePct.toFixed(1)}% · Mono=${frgRes.mononucleosomeSharePct.toFixed(1)}% · FRiP=${frgRes.fripPct.toFixed(1)}% · ${frgRes.verdict}`}
              {tab === "cr-spike-qc" && spkRes.ok && `Scale=${spkRes.calibrationScaleFactor.toFixed(4)} · Tgt/IgG=${spkRes.targetToIggRatio.toFixed(1)}x · ${spkRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="cr-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
