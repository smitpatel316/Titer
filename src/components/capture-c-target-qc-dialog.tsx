import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeCaptureCDupQc, computeCaptureCOligoMix, computeCaptureCOnTarget, parseStrictFinite } from "../lib/capture-c-target-qc-calc";

type Tab = "cc-oligo-mix" | "cc-ontarget-qc" | "cc-dup-qc";

export function CaptureCTargetQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("cc-oligo-mix");
  const [vpCount, setVpCount] = useState("40");
  const [probesVp, setProbesVp] = useState("2");
  const [libCount, setLibCount] = useState("6");
  const [libUg, setLibUg] = useState("2");
  const [ovg, setOvg] = useState("10");

  const [mapped, setMapped] = useState("20000000");
  const [onTarget, setOnTarget] = useState("9000000");
  const [cisRep, setCisRep] = useState("1200000");
  const [transRep, setTransRep] = useState("200000");

  const [dupPct, setDupPct] = useState("38");
  const [uninfPct, setUninfPct] = useState("15");
  const [foldE, setFoldE] = useState("8500");
  const [minFoldE, setMinFoldE] = useState("1000");

  const mixRes = useMemo(() => {
    const vp = parseStrictFinite(vpCount); const pp = parseStrictFinite(probesVp); const lc = parseStrictFinite(libCount); const lu = parseStrictFinite(libUg); const o = parseStrictFinite(ovg);
    if (vp === null || pp === null || lc === null || lu === null || o === null) return { ok: false as const, error: "All oligo mix fields must be finite numbers." };
    return computeCaptureCOligoMix({ viewpointCount: vp, probesPerViewpoint: pp, libraryCount: lc, libUgPerHyb: lu, overagePct: o });
  }, [vpCount, probesVp, libCount, libUg, ovg]);

  const otRes = useMemo(() => {
    const mp = parseStrictFinite(mapped); const ot = parseStrictFinite(onTarget); const cr = parseStrictFinite(cisRep); const tr = parseStrictFinite(transRep); const vp = parseStrictFinite(vpCount);
    if (mp === null || ot === null || cr === null || tr === null || vp === null) return { ok: false as const, error: "All on-target QC fields must be finite numbers." };
    return computeCaptureCOnTarget({ mappedPairsTotal: mp, onTargetCapturePairs: ot, cisReporterPairs: cr, transReporterPairs: tr, viewpointCount: vp });
  }, [mapped, onTarget, cisRep, transRep, vpCount]);

  const dupRes = useMemo(() => {
    const dp = parseStrictFinite(dupPct); const up = parseStrictFinite(uninfPct); const fe = parseStrictFinite(foldE); const mf = parseStrictFinite(minFoldE);
    if (dp === null || up === null || fe === null || mf === null) return { ok: false as const, error: "All enrichment/dup fields must be finite numbers." };
    return computeCaptureCDupQc({ pcrDupPct: dp, uninformativePct: up, foldEnrichment: fe, minFoldEnrichment: mf });
  }, [dupPct, uninfPct, foldE, minFoldE]);

  const active = tab === "cc-oligo-mix" ? mixRes : tab === "cc-ontarget-qc" ? otRes : dupRes;

  return (
    <Dialog open={open} onClose={onClose} title="Capture-C Targeted 3C Oligo Hyb QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["cc-oligo-mix", "Oligo Hyb Mix"], ["cc-ontarget-qc", "On-Target QC"], ["cc-dup-qc", "Enrichment / Dup"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`cc-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "cc-oligo-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Viewpoint count</span><input aria-label="Viewpoint count" value={vpCount} onChange={(e) => setVpCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Probes / viewpoint</span><input aria-label="Probes per viewpoint" value={probesVp} onChange={(e) => setProbesVp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>3C libraries</span><input aria-label="3C libraries" value={libCount} onChange={(e) => setLibCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Library mass / hyb (ug)</span><input aria-label="Library mass per hyb (ug)" value={libUg} onChange={(e) => setLibUg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={ovg} onChange={(e) => setOvg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "cc-ontarget-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Mapped read pairs</span><input aria-label="Mapped read pairs" value={mapped} onChange={(e) => setMapped(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>On-target capture pairs</span><input aria-label="On-target capture pairs" value={onTarget} onChange={(e) => setOnTarget(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cis reporter pairs</span><input aria-label="Cis reporter pairs" value={cisRep} onChange={(e) => setCisRep(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Trans reporter pairs</span><input aria-label="Trans reporter pairs" value={transRep} onChange={(e) => setTransRep(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Viewpoint count</span><input aria-label="Viewpoint count" value={vpCount} onChange={(e) => setVpCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "cc-dup-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>PCR duplication (%)</span><input aria-label="PCR duplication (%)" value={dupPct} onChange={(e) => setDupPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Uninformative reads (%)</span><input aria-label="Uninformative reads (%)" value={uninfPct} onChange={(e) => setUninfPct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Target fold-enrichment</span><input aria-label="Target fold-enrichment" value={foldE} onChange={(e) => setFoldE(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Min fold-enrichment</span><input aria-label="Min fold-enrichment" value={minFoldE} onChange={(e) => setMinFoldE(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="cc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="cc-output">
              {tab === "cc-oligo-mix" && mixRes.ok && `Probes=${String(mixRes.totalProbes)} · Pool=${mixRes.probePoolFmolPerHyb.toFixed(1)}fmol · ${mixRes.verdict}`}
              {tab === "cc-ontarget-qc" && otRes.ok && `OnTarget=${otRes.onTargetPct.toFixed(1)}% · Cis=${otRes.cisFractionPct.toFixed(1)}% · ${otRes.verdict}`}
              {tab === "cc-dup-qc" && dupRes.ok && `Enrich=${dupRes.foldEnrichment.toFixed(0)}x · Dup=${dupRes.pcrDupPct.toFixed(1)}% · ${dupRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="cc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
