// Lipophilicity logD(pH), pH Solubility & Ligand Efficiency Dialog (Roadmap D4-93).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLigandEfficiency,
  computeLogDAtPh,
  computePhSolubility,
  parseStrictFinite,
} from "../lib/lipophilicity-logd-pka-calc";

export function LipophilicityLogdPkaDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"logd" | "solubility-ph" | "ligand-efficiency">("logd");

  const [logP, setLogP] = useState("3.2");
  const [pka, setPka] = useState("5.4");
  const [ph, setPh] = useState("7.4");
  const [ionClass, setIonClass] = useState<"acid" | "base" | "zwitterion">("acid");

  const [s0, setS0] = useState("10");

  const [ic50Nm, setIc50Nm] = useState("25");
  const [hac, setHac] = useState("28");

  const logDRes = useMemo(() => {
    const vals = [logP, pka, ph].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "logP, pKa, and pH must be finite." };
    const [vLogP, vPka, vPh] = vals as number[];
    return computeLogDAtPh({ logP: vLogP, pka: vPka, ph: vPh, ionClass });
  }, [logP, pka, ph, ionClass]);

  const solRes = useMemo(() => {
    const vals = [s0, pka, ph].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "S0, pKa, and pH must be finite." };
    const [s0UgMl, vPka, vPh] = vals as number[];
    const cls = ionClass === "base" ? "base" : "acid";
    return computePhSolubility({ s0UgMl, pka: vPka, ph: vPh, ionClass: cls });
  }, [s0, pka, ph, ionClass]);

  const leRes = useMemo(() => {
    const vals = [ic50Nm, hac, logP].map(parseStrictFinite);
    if (vals.some((v) => v === null)) return { ok: false as const, error: "IC50, HAC, and cLogP must be finite." };
    const [vIc, vHac, vLogP] = vals as number[];
    return computeLigandEfficiency({ ic50Nm: vIc, heavyAtomCount: vHac, cLogP: vLogP });
  }, [ic50Nm, hac, logP]);

  const activeResult = tab === "logd" ? logDRes : tab === "solubility-ph" ? solRes : leRes;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="logD(pH), pH Solubility & Ligand Efficiency"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button variant="accent" data-testid="logd-insert-btn" onClick={() => onCreateTable(activeTable)}>
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Medchem calculators">
          {(
            [
              ["logd", "logD(pH)"],
              ["solubility-ph", "Solubility(pH)"],
              ["ligand-efficiency", "LE / LLE"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`logd-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id ? "bg-accent text-on-accent" : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {(tab === "logd" || tab === "solubility-ph") && (
          <div className="grid grid-cols-4 gap-2">
            {tab === "logd" ? (
              <label className="flex flex-col gap-1 text-secondary">
                <span>logP</span>
                <input value={logP} onChange={(e) => setLogP(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            ) : (
              <label className="flex flex-col gap-1 text-secondary">
                <span>S₀ (µg/mL)</span>
                <input value={s0} onChange={(e) => setS0(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            )}
            <label className="flex flex-col gap-1 text-secondary">
              <span>pKa</span>
              <input value={pka} onChange={(e) => setPka(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>pH</span>
              <input data-testid="logd-ph" value={ph} onChange={(e) => setPh(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Class</span>
              <select value={ionClass} onChange={(e) => setIonClass(e.target.value as "acid" | "base" | "zwitterion")} className="rounded border border-separator bg-control px-2 py-1 text-primary">
                <option value="acid">Acid</option>
                <option value="base">Base</option>
                {tab === "logd" && <option value="zwitterion">Zwitterion</option>}
              </select>
            </label>
          </div>
        )}

        {tab === "ligand-efficiency" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>IC₅₀ (nM)</span>
              <input value={ic50Nm} onChange={(e) => setIc50Nm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Heavy Atoms (HAC)</span>
              <input value={hac} onChange={(e) => setHac(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>cLogP</span>
              <input value={logP} onChange={(e) => setLogP(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="logd-error" className="rounded border border-danger bg-control px-3 py-2 text-danger">
            {activeResult.error}
          </div>
        ) : (
          <div className="rounded border border-separator bg-control p-2.5" data-testid="logd-output">
            {tab === "logd" && logDRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>logD: {logDRes.logD.toFixed(2)}</span>
                <span>Neutral: {(logDRes.neutralFraction * 100).toFixed(1)}%</span>
              </div>
            )}
            {tab === "solubility-ph" && solRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>S(pH): {solRes.solubilityUgMl.toFixed(1)} µg/mL</span>
                <span>Fold: {solRes.foldIncrease.toFixed(1)}×</span>
              </div>
            )}
            {tab === "ligand-efficiency" && leRes.ok && (
              <div className="flex flex-wrap gap-4 font-mono text-primary">
                <span>pIC₅₀: {leRes.pIc50.toFixed(2)}</span>
                <span>LE: {leRes.le.toFixed(3)}</span>
                <span>LLE: {leRes.lle.toFixed(2)}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
