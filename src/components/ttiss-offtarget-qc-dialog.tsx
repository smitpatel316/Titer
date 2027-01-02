import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeTtissBalanceQc, computeTtissGuideSpec, computeTtissPoolMix, parseStrictFinite } from "../lib/ttiss-offtarget-qc-calc";

type Tab = "ttiss-pool-mix" | "ttiss-guide-spec" | "ttiss-balance-qc";

export function TtissOfftargetQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("ttiss-pool-mix");
  const [guideCount, setGuideCount] = useState("24");
  const [ngPerGuide, setNgPerGuide] = useState("50");
  const [cas9Ng, setCas9Ng] = useState("1500");
  const [dsodnPmol, setDsodnPmol] = useState("25");
  const [replicates, setReplicates] = useState("3");
  const [overagePct, setOveragePct] = useState("10");

  const [onReads, setOnReads] = useState("18000");
  const [offReads, setOffReads] = useState("2000");
  const [topOff, setTopOff] = useState("900");
  const [minSpec, setMinSpec] = useState("85");

  const [gExp, setGExp] = useState("24");
  const [gDet, setGDet] = useState("23");
  const [gMax, setGMax] = useState("45000");
  const [gMin, setGMin] = useState("9000");
  const [maxFold, setMaxFold] = useState("10");

  const mixRes = useMemo(() => {
    const gc = parseStrictFinite(guideCount); const ng = parseStrictFinite(ngPerGuide); const cn = parseStrictFinite(cas9Ng);
    const ds = parseStrictFinite(dsodnPmol); const rp = parseStrictFinite(replicates); const ov = parseStrictFinite(overagePct);
    if (gc === null || ng === null || cn === null || ds === null || rp === null || ov === null) return { ok: false as const, error: "All pool mix fields must be finite numbers." };
    return computeTtissPoolMix({ guideCount: gc, ngPerGuidePlasmid: ng, cas9PlasmidNg: cn, dsodnPmol: ds, replicates: rp, overagePct: ov });
  }, [guideCount, ngPerGuide, cas9Ng, dsodnPmol, replicates, overagePct]);

  const spRes = useMemo(() => {
    const on = parseStrictFinite(onReads); const off = parseStrictFinite(offReads); const top = parseStrictFinite(topOff); const ms = parseStrictFinite(minSpec);
    if (on === null || off === null || top === null || ms === null) return { ok: false as const, error: "All specificity fields must be finite numbers." };
    return computeTtissGuideSpec({ onTargetReads: on, offTargetReads: off, topOffTargetReads: top, minSpecPct: ms });
  }, [onReads, offReads, topOff, minSpec]);

  const balRes = useMemo(() => {
    const ge = parseStrictFinite(gExp); const gd = parseStrictFinite(gDet); const hi = parseStrictFinite(gMax); const lo = parseStrictFinite(gMin); const mf = parseStrictFinite(maxFold);
    if (ge === null || gd === null || hi === null || lo === null || mf === null) return { ok: false as const, error: "All balance fields must be finite numbers." };
    return computeTtissBalanceQc({ guidesExpected: ge, guidesDetected: gd, maxGuideReads: hi, minGuideReads: lo, maxFoldSpread: mf });
  }, [gExp, gDet, gMax, gMin, maxFold]);

  const active = tab === "ttiss-pool-mix" ? mixRes : tab === "ttiss-guide-spec" ? spRes : balRes;

  return (
    <Dialog open={open} onClose={onClose} title="TTISS Multiplexed Off-Target Assay QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["ttiss-pool-mix", "sgRNA Pool Mix"], ["ttiss-guide-spec", "Guide Specificity"], ["ttiss-balance-qc", "Pool Balance"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`ttiss-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "ttiss-pool-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Multiplexed guide count</span><input aria-label="Multiplexed guide count" value={guideCount} onChange={(e) => setGuideCount(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Plasmid ng per guide</span><input aria-label="Plasmid ng per guide" value={ngPerGuide} onChange={(e) => setNgPerGuide(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cas9 plasmid per rxn (ng)</span><input aria-label="Cas9 plasmid per reaction (ng)" value={cas9Ng} onChange={(e) => setCas9Ng(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>dsODN tag per rxn (pmol)</span><input aria-label="dsODN tag per reaction (pmol)" value={dsodnPmol} onChange={(e) => setDsodnPmol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Replicates</span><input aria-label="Replicates" value={replicates} onChange={(e) => setReplicates(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={overagePct} onChange={(e) => setOveragePct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "ttiss-guide-spec" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>On-target reads</span><input aria-label="On-target reads" value={onReads} onChange={(e) => setOnReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Total off-target reads</span><input aria-label="Total off-target reads" value={offReads} onChange={(e) => setOffReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Top off-target reads</span><input aria-label="Top off-target reads" value={topOff} onChange={(e) => setTopOff(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Minimum specificity (%)</span><input aria-label="Minimum specificity (%)" value={minSpec} onChange={(e) => setMinSpec(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "ttiss-balance-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Expected guides in pool</span><input aria-label="Expected guides in pool" value={gExp} onChange={(e) => setGExp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Detected guides in pool</span><input aria-label="Detected guides in pool" value={gDet} onChange={(e) => setGDet(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Max guide read count</span><input aria-label="Max guide read count" value={gMax} onChange={(e) => setGMax(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Min guide read count</span><input aria-label="Min guide read count" value={gMin} onChange={(e) => setGMin(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Max allowed fold spread</span><input aria-label="Max allowed fold spread" value={maxFold} onChange={(e) => setMaxFold(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ttiss-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ttiss-output">
              {tab === "ttiss-pool-mix" && mixRes.ok && `Guides=${String(mixRes.guideCount)} · DNA=${mixRes.totalDnaNgPerRxn.toFixed(0)}ng · Reps=${String(mixRes.replicates)} · ${mixRes.verdict}`}
              {tab === "ttiss-guide-spec" && spRes.ok && `Spec=${spRes.specificityIndexPct.toFixed(2)}% · TopOff=${spRes.topOffTargetSharePct.toFixed(2)}% · ${spRes.verdict}`}
              {tab === "ttiss-balance-qc" && balRes.ok && `Det=${String(balRes.guidesDetected)} · Spread=${balRes.maxToMinFoldSpread.toFixed(2)}x · ${balRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="ttiss-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
