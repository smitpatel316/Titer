// Henderson-Hasselbalch Solubility & BCS Dialog (Roadmap D4-149).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { computeHhPhSolubility, computePkaBcsDoseNumber, computeSaltScreenPhmax, parseStrictFinite } from "../lib/pka-henderson-solubility-calc";

export function PkaHendersonSolubilityDialog({ open, onClose, onCreateTable }: { open: boolean; onClose: () => void; onCreateTable?: (table: TableData) => void }) {
  const [tab, setTab] = useState<"hh-ph-solubility" | "bcs-dose-number" | "salt-screen-phmax">("hh-ph-solubility");
  const [pH, setPH] = useState("6.5");
  const [dose, setDose] = useState("100");
  const [pKa, setPKa] = useState("8.0");

  const hhRes = useMemo(() => {
    const h = parseStrictFinite(pH);
    return h === null ? { ok: false as const, error: "pH must be finite." } : computeHhPhSolubility({ s0MgMl: 0.05, pKa: 8.0, pH: h, ionType: "base" });
  }, [pH]);
  const bcsRes = useMemo(() => {
    const d = parseStrictFinite(dose);
    return d === null ? { ok: false as const, error: "Dose must be finite." } : computePkaBcsDoseNumber({ maxDoseMg: d, minSolubilityMgMl: 0.5 });
  }, [dose]);
  const saltRes = useMemo(() => {
    const k = parseStrictFinite(pKa);
    return k === null ? { ok: false as const, error: "pKa must be finite." } : computeSaltScreenPhmax({ pKa: k, s0MgMl: 0.05, kspSaltMgMl: 5 });
  }, [pKa]);
  const active = tab === "hh-ph-solubility" ? hhRes : tab === "bcs-dose-number" ? bcsRes : saltRes;

  return (
    <Dialog open={open} onClose={onClose} title="pKa Henderson–Hasselbalch Solubility & BCS" size="wide" dismissLabel="Close"
      footer={onCreateTable && active.ok ? <Button variant="accent" data-testid="pka-insert-btn" onClick={() => onCreateTable(active.tableData)}>Insert Table</Button> : undefined}>
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="pKa solubility calculators">
          {([["hh-ph-solubility", "HH Solubility"], ["bcs-dose-number", "BCS Dose No."], ["salt-screen-phmax", "Salt pH_max"]] as const).map(([id, label]) => (
            <button key={id} type="button" role="tab" aria-selected={tab === id} data-testid={`pka-tab-${id}`} onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"}`}>{label}</button>
          ))}
        </div>
        {tab === "hh-ph-solubility" && <label className="flex flex-col gap-1 text-secondary"><span>Medium pH</span><input data-testid="pka-ph" value={pH} onChange={(e) => setPH(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "bcs-dose-number" && <label className="flex flex-col gap-1 text-secondary"><span>Highest dose (mg)</span><input value={dose} onChange={(e) => setDose(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {tab === "salt-screen-phmax" && <label className="flex flex-col gap-1 text-secondary"><span>Basic pKa</span><input value={pKa} onChange={(e) => setPKa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" /></label>}
        {!active.ok ? (
          <div role="alert" data-testid="pka-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">{active.error}</div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5 font-mono text-primary" data-testid="pka-output">
            {tab === "hh-ph-solubility" && hhRes.ok && <span>S={hhRes.solubilityMgMl.toFixed(2)} mg/mL</span>}
            {tab === "bcs-dose-number" && bcsRes.ok && <span>D₀={bcsRes.doseNumber.toFixed(2)}</span>}
            {tab === "salt-screen-phmax" && saltRes.ok && <span>pH_max={saltRes.pHMax.toFixed(2)}</span>}
          </div>
        )}
      </div>
    </Dialog>
  );
}