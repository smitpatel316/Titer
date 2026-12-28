// Fluorescence Quantum Yield, Stern-Volmer Quenching & Inner-Filter Dialog (Roadmap D4-114).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeInnerFilter, computeQuantumYield, computeSternVolmer, parseSternVolmerText, parseStrictFinite } from "../lib/spectroscopy-circular-fluo-calc";

export function SpectroscopyCircularFluoDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"quantum-yield" | "stern-volmer" | "inner-filter">("quantum-yield");
  const [phiRef, setPhiRef] = useState("0.54");
  const [areaS, setAreaS] = useState("1200");
  const [areaR, setAreaR] = useState("1000");
  const [svText, setSvText] = useState("qM,f0OverF\n0,1.0\n0.01,1.5\n0.02,2.0\n0.03,2.5");
  const [aEx, setAEx] = useState("0.15");
  const [aEm, setAEm] = useState("0.05");

  const qyRes = useMemo(() => {
    const v = [phiRef, areaS, areaR].map(parseStrictFinite);
    if (v.some((x) => x === null)) return { ok: false as const, error: "All fields must be finite." };
    const [pr, as, ar] = v as number[];
    return computeQuantumYield({ phiRef: pr, areaSample: as, areaRef: ar, absSample: 0.05, absRef: 0.05 });
  }, [phiRef, areaS, areaR]);
  const svRes = useMemo(() => {
    const p = parseSternVolmerText(svText);
    return p.ok ? computeSternVolmer({ points: p.points }) : p;
  }, [svText]);
  const ifRes = useMemo(() => {
    const ex = parseStrictFinite(aEx); const em = parseStrictFinite(aEm);
    return ex === null || em === null ? { ok: false as const, error: "Absorbances must be finite." } : computeInnerFilter({ fObs: 1000, aEx: ex, aEm: em });
  }, [aEx, aEm]);

  const active = tab === "quantum-yield" ? qyRes : tab === "stern-volmer" ? svRes : ifRes;

  return (
    <Dialog open={open} onClose={onClose} title="Fluorescence Quantum Yield, Stern–Volmer & Inner-Filter" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="fluo-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Fluorescence calculators">
          {([["quantum-yield", "Quantum Yield"], ["stern-volmer", "Stern–Volmer"], ["inner-filter", "Inner-Filter"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`fluo-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "quantum-yield" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Φ_ref (0–1]</span><input data-testid="fluo-phiref" value={phiRef} onChange={(e) => setPhiRef(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Area (sample)</span><input value={areaS} onChange={(e) => setAreaS(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Area (ref)</span><input value={areaR} onChange={(e) => setAreaR(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "stern-volmer" && <textarea rows={4} value={svText} onChange={(e) => setSvText(e.target.value)} className="rounded border border-separator bg-control p-2 font-mono text-small text-primary" />}
        {tab === "inner-filter" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>A_ex</span><input value={aEx} onChange={(e) => setAEx(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>A_em</span><input value={aEm} onChange={(e) => setAEm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="fluo-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="fluo-output">
            {tab === "quantum-yield" && qyRes.ok && <span>Φ_sample: {qyRes.phiSample.toFixed(3)}</span>}
            {tab === "stern-volmer" && svRes.ok && <span>K_SV: {svRes.kSvM1.toFixed(1)} M⁻¹ | R²={svRes.r2.toFixed(4)}</span>}
            {tab === "inner-filter" && ifRes.ok && <span>F_corr: {ifRes.fCorrected.toFixed(1)} ({ifRes.correctionFactor.toFixed(3)}×)</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
