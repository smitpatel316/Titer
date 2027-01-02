import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeOneCleavageMix, computeOneLibraryQc, computeOneScoreQc, parseStrictFinite } from "../lib/one-seq-offtarget-qc-calc";

type Tab = "one-cleavage-mix" | "one-score-qc" | "one-library-qc";

export function OneSeqOfftargetQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("one-cleavage-mix");
  const [oligoNg, setOligoNg] = useState("30");
  const [rnpNm, setRnpNm] = useState("200");
  const [rxnVol, setRxnVol] = useState("50");
  const [replicates, setReplicates] = useState("3");
  const [overagePct, setOveragePct] = useState("10");

  const [onReads, setOnReads] = useState("50000");
  const [topOffReads, setTopOffReads] = useState("2500");
  const [sites001, setSites001] = useState("4");
  const [maxScore, setMaxScore] = useState("0.10");

  const [designed, setDesigned] = useState("10000");
  const [detected, setDetected] = useState("9850");
  const [p90, setP90] = useState("420");
  const [p10, setP10] = useState("140");
  const [maxSkew, setMaxSkew] = useState("5");

  const mixRes = useMemo(() => {
    const o = parseStrictFinite(oligoNg); const r = parseStrictFinite(rnpNm); const v = parseStrictFinite(rxnVol);
    const rp = parseStrictFinite(replicates); const ov = parseStrictFinite(overagePct);
    if (o === null || r === null || v === null || rp === null || ov === null) return { ok: false as const, error: "All cleavage mix fields must be finite numbers." };
    return computeOneCleavageMix({ oligoPoolNgPerRxn: o, rnpNmFinal: r, rxnVolUl: v, replicates: rp, overagePct: ov });
  }, [oligoNg, rnpNm, rxnVol, replicates, overagePct]);

  const scRes = useMemo(() => {
    const on = parseStrictFinite(onReads); const off = parseStrictFinite(topOffReads); const st = parseStrictFinite(sites001); const ms = parseStrictFinite(maxScore);
    if (on === null || off === null || st === null || ms === null) return { ok: false as const, error: "All ONE-score QC fields must be finite numbers." };
    return computeOneScoreQc({ onTargetCleavedReads: on, topOffTargetCleavedReads: off, totalCleavedOffTargetsAbove001: st, maxTopOneScore: ms });
  }, [onReads, topOffReads, sites001, maxScore]);

  const libRes = useMemo(() => {
    const ds = parseStrictFinite(designed); const dt = parseStrictFinite(detected); const hi = parseStrictFinite(p90); const lo = parseStrictFinite(p10); const sk = parseStrictFinite(maxSkew);
    if (ds === null || dt === null || hi === null || lo === null || sk === null) return { ok: false as const, error: "All library QC fields must be finite numbers." };
    return computeOneLibraryQc({ designedTargets: ds, detectedTargets: dt, p90Coverage: hi, p10Coverage: lo, maxFoldSkew: sk });
  }, [designed, detected, p90, p10, maxSkew]);

  const active = tab === "one-cleavage-mix" ? mixRes : tab === "one-score-qc" ? scRes : libRes;

  return (
    <Dialog open={open} onClose={onClose} title="ONE-seq Synthetic Library Off-Target QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["one-cleavage-mix", "Cleavage Mix"], ["one-score-qc", "ONE-Score QC"], ["one-library-qc", "Library QC"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`one-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "one-cleavage-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Oligo pool / rxn (ng)</span><input aria-label="Oligo pool per reaction (ng)" value={oligoNg} onChange={(e) => setOligoNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Final RNP conc (nM)</span><input aria-label="Final RNP concentration (nM)" value={rnpNm} onChange={(e) => setRnpNm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Reaction volume (uL)</span><input aria-label="Reaction volume (uL)" value={rxnVol} onChange={(e) => setRxnVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Replicates</span><input aria-label="Replicates" value={replicates} onChange={(e) => setReplicates(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={overagePct} onChange={(e) => setOveragePct(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "one-score-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>On-target cleaved reads</span><input aria-label="On-target cleaved reads" value={onReads} onChange={(e) => setOnReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Top off-target cleaved reads</span><input aria-label="Top off-target cleaved reads" value={topOffReads} onChange={(e) => setTopOffReads(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Off-target sites (&gt;=0.01)</span><input aria-label="Off-target sites above 0.01" value={sites001} onChange={(e) => setSites001(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Max top ONE-score</span><input aria-label="Max top ONE-score" value={maxScore} onChange={(e) => setMaxScore(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "one-library-qc" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Designed oligo targets</span><input aria-label="Designed oligo targets" value={designed} onChange={(e) => setDesigned(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Detected oligo targets</span><input aria-label="Detected oligo targets" value={detected} onChange={(e) => setDetected(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>P90 coverage depth</span><input aria-label="P90 coverage depth" value={p90} onChange={(e) => setP90(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>P10 coverage depth</span><input aria-label="P10 coverage depth" value={p10} onChange={(e) => setP10(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Max P90/P10 fold skew</span><input aria-label="Max P90 to P10 fold skew" value={maxSkew} onChange={(e) => setMaxSkew(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="one-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="one-output">
              {tab === "one-cleavage-mix" && mixRes.ok && `RNP=${mixRes.rnpFmolPerRxn.toFixed(0)}fmol · Oligo=${mixRes.totalOligoNg.toFixed(1)}ng · Reps=${String(mixRes.replicates)} · ${mixRes.verdict}`}
              {tab === "one-score-qc" && scRes.ok && `TopScore=${scRes.topOffTargetOneScore.toFixed(4)} · Sites=${String(scRes.sitesAbove001)} · ${scRes.verdict}`}
              {tab === "one-library-qc" && libRes.ok && `Recovery=${libRes.targetRecoveryPct.toFixed(1)}% · Skew=${libRes.p90ToP10Skew.toFixed(2)}x · ${libRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="one-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
