// Antibody Format Valency, Avidity C_eff & k_off Residence Time Dialog (Roadmap D4-106).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeAffinityKoff, computeAvidityCeff, computeFormatValency, parseStrictFinite } from "../lib/antibody-engineering-scfv-calc";

export function AntibodyEngineeringScfvDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"format-valency" | "avidity-ceff" | "affinity-koff">("format-valency");
  const [format, setFormat] = useState("IgG");
  const [conc, setConc] = useState("1.5");
  const [kdMono, setKdMono] = useState("1e-7");
  const [cEff, setCEff] = useState("1e-4");
  const [kOn, setKOn] = useState("1e6");
  const [kOff, setKOff] = useState("1e-3");

  const fvRes = useMemo(() => {
    const c = parseStrictFinite(conc);
    return c === null ? { ok: false as const, error: "Concentration must be finite." } : computeFormatValency({ format, concMgMl: c });
  }, [format, conc]);
  const avRes = useMemo(() => {
    const k = parseStrictFinite(kdMono); const e = parseStrictFinite(cEff);
    return k === null || e === null ? { ok: false as const, error: "Kd and C_eff must be finite." } : computeAvidityCeff({ kdMonoM: k, cEffM: e });
  }, [kdMono, cEff]);
  const kinRes = useMemo(() => {
    const on = parseStrictFinite(kOn); const off = parseStrictFinite(kOff);
    return on === null || off === null ? { ok: false as const, error: "k_on and k_off must be finite." } : computeAffinityKoff({ kOnM1S1: on, kOffS1: off });
  }, [kOn, kOff]);

  const active = tab === "format-valency" ? fvRes : tab === "avidity-ceff" ? avRes : kinRes;

  return (
    <Dialog open={open} onClose={onClose} title="Antibody Format Valency, Avidity & Residence Time" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="ab-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Antibody engineering calculators">
          {([["format-valency", "Format & Valency"], ["avidity-ceff", "Avidity C_eff"], ["affinity-koff", "k_off / τ"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`ab-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "format-valency" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Format</span>
              <select value={format} onChange={(e) => setFormat(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary">
                <option value="IgG">IgG (150 kDa, 2×)</option><option value="Fab">Fab (50 kDa, 1×)</option><option value="F(ab')2">F(ab')2 (100 kDa, 2×)</option>
                <option value="scFv">scFv (27 kDa, 1×)</option><option value="VHH">VHH (15 kDa, 1×)</option><option value="IgM">IgM (970 kDa, 10×)</option>
              </select>
            </label>
            <label className="flex flex-col gap-1 text-secondary"><span>Concentration (mg/mL)</span><input data-testid="ab-conc" value={conc} onChange={(e) => setConc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "avidity-ceff" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>Monovalent Kd (M)</span><input value={kdMono} onChange={(e) => setKdMono(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>Effective Conc C_eff (M)</span><input value={cEff} onChange={(e) => setCEff(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {tab === "affinity-koff" && (
          <div className="grid grid-cols-2 gap-2">
            <label className="flex flex-col gap-1 text-secondary"><span>k_on (M⁻¹s⁻¹)</span><input value={kOn} onChange={(e) => setKOn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
            <label className="flex flex-col gap-1 text-secondary"><span>k_off (s⁻¹)</span><input value={kOff} onChange={(e) => setKOff(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>
          </div>
        )}
        {!active.ok ? (
          <div role="alert" data-testid="ab-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="ab-output">
            {tab === "format-valency" && fvRes.ok && <span>Molarity: {fvRes.molarityUm.toFixed(2)} µM | Paratope: {fvRes.paratopeUm.toFixed(2)} µM</span>}
            {tab === "avidity-ceff" && avRes.ok && <span>β: {avRes.enhancementBeta.toFixed(0)}× | ΔΔG: {avRes.ddgAvidityKcalMol.toFixed(2)} kcal/mol</span>}
            {tab === "affinity-koff" && kinRes.ok && <span>Kd: {(kinRes.kdM * 1e9).toFixed(2)} nM | τ: {kinRes.residenceTimeS.toFixed(0)} s</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}
