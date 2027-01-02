import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeT7e1DigestMix, computeT7e1IndelCalc, computeT7e1WtQc, parseStrictFinite } from "../lib/t7e1-mismatch-qc-calc";

type Tab = "t7e1-digest-mix" | "t7e1-indel-calc" | "t7e1-wt-qc";

export function T7e1MismatchQcDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<Tab>("t7e1-indel-calc");
  const [samples, setSamples] = useState("12");
  const [dnaNg, setDnaNg] = useState("200");
  const [rxnVol, setRxnVol] = useState("20");
  const [units, setUnits] = useState("5");
  const [ovg, setOvg] = useState("10");

  const [uncut, setUncut] = useState("6400");
  const [cut1, setCut1] = useState("2200");
  const [cut2, setCut2] = useState("1400");

  const [wtBg, setWtBg] = useState("1.5");
  const [ampBp, setAmpBp] = useState("600");
  const [cutBp, setCutBp] = useState("220");

  const mixRes = useMemo(() => {
    const s = parseStrictFinite(samples); const d = parseStrictFinite(dnaNg); const v = parseStrictFinite(rxnVol); const u = parseStrictFinite(units); const o = parseStrictFinite(ovg);
    if (s === null || d === null || v === null || u === null || o === null) return { ok: false as const, error: "All digest mix fields must be finite numbers." };
    return computeT7e1DigestMix({ sampleCount: s, ampliconNgPerRxn: d, rxnVolUl: v, t7e1UnitsPerRxn: u, overagePct: o });
  }, [samples, dnaNg, rxnVol, units, ovg]);

  const indRes = useMemo(() => {
    const a = parseStrictFinite(uncut); const b = parseStrictFinite(cut1); const c = parseStrictFinite(cut2);
    if (a === null || b === null || c === null) return { ok: false as const, error: "All band intensities must be finite numbers." };
    return computeT7e1IndelCalc({ uncutBandIntensity: a, cutBand1Intensity: b, cutBand2Intensity: c });
  }, [uncut, cut1, cut2]);

  const wtRes = useMemo(() => {
    const w = parseStrictFinite(wtBg); const ap = parseStrictFinite(ampBp); const cp = parseStrictFinite(cutBp);
    if (w === null || ap === null || cp === null) return { ok: false as const, error: "All WT/amplicon fields must be finite numbers." };
    return computeT7e1WtQc({ wtBackgroundCleavedPct: w, ampliconBp: ap, cutPosBp: cp });
  }, [wtBg, ampBp, cutBp]);

  const active = tab === "t7e1-digest-mix" ? mixRes : tab === "t7e1-indel-calc" ? indRes : wtRes;

  return (
    <Dialog open={open} onClose={onClose} title="T7E1 Mismatch Cleavage Assay QC">
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1">
          {([["t7e1-indel-calc", "Indel % Calc"], ["t7e1-digest-mix", "Digest Mix"], ["t7e1-wt-qc", "WT & Bands QC"]] as [Tab, string][]).map(([id, label]) => (
            <button key={id} type="button" data-testid={`t7e1-tab-${id}`} onClick={() => setTab(id)} className={`rounded border px-2 py-1 text-xs ${tab === id ? "border-accent bg-accent text-white" : "border-separator bg-control text-secondary"}`}>{label}</button>
          ))}
        </div>
        {tab === "t7e1-indel-calc" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Uncut band (a)</span><input aria-label="Uncut band intensity" value={uncut} onChange={(e) => setUncut(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cut band 1 (b)</span><input aria-label="Cut band 1 intensity" value={cut1} onChange={(e) => setCut1(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cut band 2 (c)</span><input aria-label="Cut band 2 intensity" value={cut2} onChange={(e) => setCut2(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "t7e1-digest-mix" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Sample count</span><input aria-label="Sample count" value={samples} onChange={(e) => setSamples(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Amplicon / rxn (ng)</span><input aria-label="Amplicon per reaction (ng)" value={dnaNg} onChange={(e) => setDnaNg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Reaction volume (uL)</span><input aria-label="Reaction volume (uL)" value={rxnVol} onChange={(e) => setRxnVol(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>T7E1 enzyme / rxn (U)</span><input aria-label="T7E1 enzyme per reaction (U)" value={units} onChange={(e) => setUnits(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Overage (%)</span><input aria-label="Overage (%)" value={ovg} onChange={(e) => setOvg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {tab === "t7e1-wt-qc" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>WT cleaved (%)</span><input aria-label="WT background cleaved (%)" value={wtBg} onChange={(e) => setWtBg(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Amplicon (bp)</span><input aria-label="Amplicon length (bp)" value={ampBp} onChange={(e) => setAmpBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Cut position (bp)</span><input aria-label="Cut position (bp)" value={cutBp} onChange={(e) => setCutBp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="t7e1-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <>
            <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="t7e1-output">
              {tab === "t7e1-indel-calc" && indRes.ok && `f_cut=${indRes.fractionCleaved.toFixed(4)} · Indel=${indRes.estimatedIndelPct.toFixed(2)}%`}
              {tab === "t7e1-digest-mix" && mixRes.ok && `Rxns=${String(mixRes.sampleCount)} · T7E1=${mixRes.totalT7e1Units.toFixed(1)}U · ${mixRes.verdict}`}
              {tab === "t7e1-wt-qc" && wtRes.ok && `Bands=${wtRes.fragment1Bp.toFixed(0)}/${wtRes.fragment2Bp.toFixed(0)}bp · ${wtRes.verdict}`}
            </div>
            {onCreateTable && <Button data-testid="t7e1-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button>}
          </>
        )}
      </div>
    </Dialog>
  );
}
