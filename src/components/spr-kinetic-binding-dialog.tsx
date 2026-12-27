// SPR / BLI Label-Free Kinetic Binding & Rmax Dialog (Roadmap D4-34).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAssociationKinetics,
  computeSprAffinity,
  computeSprRmax,
  parseStrictFinite,
} from "../lib/spr-kinetic-binding";

export function SprKineticBindingDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"affinity" | "assoc" | "rmax">("affinity");

  // Tab 1 & 2 shared rates
  const [konText, setKonText] = useState("1e6");
  const [koffText, setKoffText] = useState("0.001");
  const [tempText, setTempText] = useState("25");
  const [concText, setConcText] = useState("10");

  // Tab 3: Rmax
  const [ligMwText, setLigMwText] = useState("150000");
  const [anaMwText, setAnaMwText] = useState("50000");
  const [rlText, setRlText] = useState("150");
  const [stoichText, setStoichText] = useState("1");
  const [activeText, setActiveText] = useState("100");
  const [targetText, setTargetText] = useState("50");

  const affOut = useMemo(() => {
    const konPerMSec = parseStrictFinite(konText);
    const koffPerSec = parseStrictFinite(koffText);
    const tempC = parseStrictFinite(tempText);
    if (konPerMSec === null || koffPerSec === null || tempC === null) {
      return { ok: false as const, error: "kon, koff, and temperature must be valid numbers." };
    }
    return computeSprAffinity({ konPerMSec, koffPerSec, tempC });
  }, [konText, koffText, tempText]);

  const assocOut = useMemo(() => {
    const konPerMSec = parseStrictFinite(konText);
    const koffPerSec = parseStrictFinite(koffText);
    const concNm = parseStrictFinite(concText);
    if (konPerMSec === null || koffPerSec === null || concNm === null) {
      return { ok: false as const, error: "kon, koff, and concentration must be valid numbers." };
    }
    return computeAssociationKinetics({ konPerMSec, koffPerSec, concNm });
  }, [konText, koffText, concText]);

  const rmaxOut = useMemo(() => {
    const ligandMwDa = parseStrictFinite(ligMwText);
    const analyteMwDa = parseStrictFinite(anaMwText);
    const immobilizedRu = parseStrictFinite(rlText);
    const stoichiometry = parseStrictFinite(stoichText);
    const activePct = parseStrictFinite(activeText);
    const targetRmaxRu = parseStrictFinite(targetText);
    if (
      ligandMwDa === null || analyteMwDa === null || immobilizedRu === null ||
      stoichiometry === null || activePct === null || targetRmaxRu === null
    ) {
      return { ok: false as const, error: "All Rmax inputs must be valid numbers." };
    }
    return computeSprRmax({ ligandMwDa, analyteMwDa, immobilizedRu, stoichiometry, activePct, targetRmaxRu });
  }, [ligMwText, anaMwText, rlText, stoichText, activeText, targetText]);

  const activeResult = tab === "affinity" ? affOut : tab === "assoc" ? assocOut : rmaxOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="SPR / BLI Kinetic Binding & Rmax Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="spr-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="SPR kinetic calculator">
          {(
            [
              ["affinity", "Affinity & Residence"],
              ["assoc", "Association (kobs)"],
              ["rmax", "Rmax & Loading"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`spr-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {tab === "affinity" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>kon (M⁻¹s⁻¹)</span>
                <input data-testid="spr-kon-input" value={konText} onChange={(e) => setKonText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>koff (s⁻¹)</span>
                <input data-testid="spr-koff-input" value={koffText} onChange={(e) => setKoffText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Temp (°C)</span>
                <input data-testid="spr-temp-input" value={tempText} onChange={(e) => setTempText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
            </div>
            {!affOut.ok ? (
              <div role="alert" data-testid="spr-error" className="rounded bg-control p-2 text-support-red">{affOut.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">KD</div>
                  <div data-testid="spr-kd" className="text-regular-strong text-primary">{affOut.kdNm.toFixed(2)} nM</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Half-Life (t₁/₂)</div>
                  <div data-testid="spr-thalf" className="text-regular-strong text-primary">{affOut.tHalfMin.toFixed(2)} min</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔG°</div>
                  <div data-testid="spr-dg" className="text-regular-strong text-primary">{affOut.deltaGKcalMol.toFixed(2)} kcal/mol</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "assoc" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-3 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>kon (M⁻¹s⁻¹)</span>
                <input data-testid="spr-acon-kon-input" value={konText} onChange={(e) => setKonText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>koff (s⁻¹)</span>
                <input data-testid="spr-acon-koff-input" value={koffText} onChange={(e) => setKoffText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Analyte (nM)</span>
                <input data-testid="spr-conc-input" value={concText} onChange={(e) => setConcText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
            </div>
            {!assocOut.ok ? (
              <div role="alert" data-testid="spr-error" className="rounded bg-control p-2 text-support-red">{assocOut.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">kobs</div>
                  <div data-testid="spr-kobs" className="text-regular-strong text-primary">{assocOut.kobsPerSec.toFixed(4)} /s</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Eq. Occupancy</div>
                  <div data-testid="spr-feq" className="text-regular-strong text-primary">{assocOut.feqPct.toFixed(2)}%</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">t₉₅</div>
                  <div data-testid="spr-t95" className="text-regular-strong text-primary">{assocOut.t95Sec.toFixed(1)} s</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "rmax" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Lig MW (Da)</span>
                <input data-testid="spr-ligmw-input" value={ligMwText} onChange={(e) => setLigMwText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Ana MW (Da)</span>
                <input data-testid="spr-anamw-input" value={anaMwText} onChange={(e) => setAnaMwText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>RL (RU)</span>
                <input data-testid="spr-rl-input" value={rlText} onChange={(e) => setRlText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Valency (n)</span>
                <input data-testid="spr-stoich-input" value={stoichText} onChange={(e) => setStoichText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Active (%)</span>
                <input data-testid="spr-active-input" value={activeText} onChange={(e) => setActiveText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Target (RU)</span>
                <input data-testid="spr-target-input" value={targetText} onChange={(e) => setTargetText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
            </div>
            {!rmaxOut.ok ? (
              <div role="alert" data-testid="spr-error" className="rounded bg-control p-2 text-support-red">{rmaxOut.error}</div>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Predicted Rmax</div>
                  <div data-testid="spr-rmax" className="text-regular-strong text-primary">{rmaxOut.rmaxRu.toFixed(2)} RU</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Recommended RL</div>
                  <div data-testid="spr-rec-rl" className="text-regular-strong text-primary">{rmaxOut.recommendedRlRu.toFixed(2)} RU</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
