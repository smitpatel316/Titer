// DSC Cooperativity, Gibbs-Helmholtz Stability & Brandts-Lin ΔTm→Kd Dialog (Roadmap D4-107).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeDscCooperativity, computeGibbsStability, computeLigandDtmKd, parseStrictFinite } from "../lib/biocalorimetry-dsc-tm-calc";

export function BiocalorimetryDscTmDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"dsc-cooperativity" | "gibbs-stability" | "ligand-dtm-kd">("dsc-cooperativity");
  const [tmC, setTmC] = useState("65");
  const [dhCal, setDhCal] = useState("100");
  const [cpMax, setCpMax] = useState("11");
  const [dCp, setDCp] = useState("1.5");
  const [tmLig, setTmLig] = useState("70");
  const [ligM, setLigM] = useState("1e-5");

  const dscRes = useMemo(() => {
    const t = parseStrictFinite(tmC); const h = parseStrictFinite(dhCal); const c = parseStrictFinite(cpMax);
    return t === null || h === null || c === null ? { ok: false as const, error: "Tm, ΔH_cal, and Cp_max must be finite." } : computeDscCooperativity({ tmC: t, deltaHCalKcalMol: h, cpMaxKcalMolK: c });
  }, [tmC, dhCal, cpMax]);
  const ghRes = useMemo(() => {
    const t = parseStrictFinite(tmC); const h = parseStrictFinite(dhCal); const c = parseStrictFinite(dCp);
    return t === null || h === null || c === null ? { ok: false as const, error: "Tm, ΔH_m, and ΔCp must be finite." } : computeGibbsStability({ tmC: t, deltaHmKcalMol: h, deltaCpKcalMolK: c });
  }, [tmC, dhCal, dCp]);
  const ligRes = useMemo(() => {
    const t0 = parseStrictFinite(tmC); const tl = parseStrictFinite(tmLig); const h = parseStrictFinite(dhCal); const l = parseStrictFinite(ligM);
    return t0 === null || tl === null || h === null || l === null ? { ok: false as const, error: "All fields must be finite." } : computeLigandDtmKd({ tm0C: t0, tmLigC: tl, deltaHuKcalMol: h, freeLigandM: l });
  }, [tmC, tmLig, dhCal, ligM]);

  const active = tab === "dsc-cooperativity" ? dscRes : tab === "gibbs-stability" ? ghRes : ligRes;

  return (
    <Dialog open={open} onClose={onClose} title="DSC Cooperativity, Gibbs–Helmholtz & Ligand ΔTm" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="dsc-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Calorimetry calculators">
          {([["dsc-cooperativity", "DSC Ratio"], ["gibbs-stability", "Gibbs–Helmholtz"], ["ligand-dtm-kd", "Ligand ΔTm → Kd"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`dsc-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1 text-secondary"><span>Tm (°C)</span><input value={tmC} onChange={(e) => setTmC(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          <label className="flex flex-col gap-1 text-secondary"><span>ΔH_cal / ΔH_u (kcal/mol)</span><input data-testid="dsc-dh" value={dhCal} onChange={(e) => setDhCal(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          {tab === "dsc-cooperativity" && <label className="flex flex-col gap-1 text-secondary"><span>Cp_max (kcal/mol·K)</span><input value={cpMax} onChange={(e) => setCpMax(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
          {tab === "gibbs-stability" && <label className="flex flex-col gap-1 text-secondary"><span>ΔCp (kcal/mol·K)</span><input value={dCp} onChange={(e) => setDCp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
          {tab === "ligand-dtm-kd" && <label className="flex flex-col gap-1 text-secondary"><span>Tm + ligand (°C)</span><input value={tmLig} onChange={(e) => setTmLig(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        </div>
        {tab === "ligand-dtm-kd" && <label className="flex flex-col gap-1 text-secondary"><span>Free [Ligand] (M)</span><input value={ligM} onChange={(e) => setLigM(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="dsc-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="dsc-output">
            {tab === "dsc-cooperativity" && dscRes.ok && <span>ΔH_vH: {dscRes.deltaHVhKcalMol.toFixed(1)} | Ratio: {dscRes.ratioVhToCal.toFixed(2)}</span>}
            {tab === "gibbs-stability" && ghRes.ok && <span>ΔG°(25°C): {ghRes.deltaGAtEval.toFixed(2)} kcal/mol | T_s: {ghRes.tMaxStabilityC.toFixed(1)} °C</span>}
            {tab === "ligand-dtm-kd" && ligRes.ok && <span>pKd(Tm): {ligRes.pKdAtTm.toFixed(2)} | ΔTm: {ligRes.deltaTmC.toFixed(1)} °C</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
