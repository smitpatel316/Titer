// Preclinical-to-Human Allometric Scaling (FDA HED/MRSD, Power-Law, MABEL) Dialog (Roadmap D4-35).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeAllometricScaling,
  computeFdaHedMrsd,
  computeMabelDose,
  FDA_KM_MAP,
  parseStrictFinite,
  type PreclinicalSpecies,
} from "../lib/pharmacokinetics-allometry";

const DEFAULT_ALLO_CSV = [
  "mouse, 0.02, 0.5318",
  "rat, 0.25, 3.5355",
  "dog, 10, 56.2341",
].join("\n");

export function PharmacokineticsAllometryDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"hed" | "allometry" | "mabel">("hed");

  // Tab 1: FDA HED / MRSD
  const [species, setSpecies] = useState<PreclinicalSpecies>("rat");
  const [noaelText, setNoaelText] = useState("37");
  const [sfText, setSfText] = useState("10");
  const [hwHedText, setHwHedText] = useState("60");

  // Tab 2: Power-law allometry
  const [alloText, setAlloText] = useState(DEFAULT_ALLO_CSV);
  const [hwAlloText, setHwAlloText] = useState("70");

  // Tab 3: MABEL
  const [kdText, setKdText] = useState("1");
  const [roText, setRoText] = useState("10");
  const [vdText, setVdText] = useState("0.05");
  const [mwText, setMwText] = useState("150");
  const [hwMabelText, setHwMabelText] = useState("70");

  const hedOut = useMemo(() => {
    const noaelMgKg = parseStrictFinite(noaelText);
    const safetyFactor = parseStrictFinite(sfText);
    const humanWeightKg = parseStrictFinite(hwHedText);
    if (noaelMgKg === null || safetyFactor === null || humanWeightKg === null) {
      return { ok: false as const, error: "All HED/MRSD inputs must be valid numbers." };
    }
    return computeFdaHedMrsd({ species, noaelMgKg, safetyFactor, humanWeightKg });
  }, [species, noaelText, sfText, hwHedText]);

  const alloOut = useMemo(() => {
    const humanWeightKg = parseStrictFinite(hwAlloText);
    if (humanWeightKg === null) {
      return { ok: false as const, error: "Human body weight must be a valid number." };
    }
    const lines = alloText.split(/\r?\n/).map((l) => l.trim()).filter((l) => l.length > 0);
    const pts = [];
    for (let i = 0; i < lines.length; i++) {
      const tokens = lines[i].split(/[,\t;\s]+/);
      const hasName = tokens.length === 3;
      if (tokens.length !== 2 && tokens.length !== 3) {
        return { ok: false as const, error: `Row ${i + 1} expected (weight, value) or (name, weight, value).` };
      }
      const w = parseStrictFinite(hasName ? tokens[1] : tokens[0]);
      const v = parseStrictFinite(hasName ? tokens[2] : tokens[1]);
      if (w === null || v === null) {
        return { ok: false as const, error: `Row ${i + 1} has an invalid numeric value.` };
      }
      pts.push({ name: hasName ? tokens[0] : undefined, weightKg: w, value: v });
    }
    return computeAllometricScaling({ speciesPoints: pts, humanWeightKg });
  }, [alloText, hwAlloText]);

  const mabelOut = useMemo(() => {
    const kdNm = parseStrictFinite(kdText);
    const targetRoPct = parseStrictFinite(roText);
    const vdLPerKg = parseStrictFinite(vdText);
    const mwKda = parseStrictFinite(mwText);
    const humanWeightKg = parseStrictFinite(hwMabelText);
    if (
      kdNm === null || targetRoPct === null || vdLPerKg === null ||
      mwKda === null || humanWeightKg === null
    ) {
      return { ok: false as const, error: "All MABEL inputs must be valid numbers." };
    }
    return computeMabelDose({ kdNm, targetRoPct, vdLPerKg, mwKda, humanWeightKg });
  }, [kdText, roText, vdText, mwText, hwMabelText]);

  const activeResult = tab === "hed" ? hedOut : tab === "allometry" ? alloOut : mabelOut;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Preclinical Allometric Scaling, FDA HED & MABEL"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="allo-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Allometric scaling calculator">
          {(
            [
              ["hed", "FDA HED / MRSD"],
              ["allometry", "Power-Law Scaling"],
              ["mabel", "MABEL (RO)"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`allo-tab-${id}`}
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

        {tab === "hed" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Species</span>
                <select
                  data-testid="allo-species-select"
                  value={species}
                  onChange={(e) => setSpecies(e.target.value as PreclinicalSpecies)}
                  className="rounded border border-separator bg-control px-2 py-1 text-primary"
                >
                  {(Object.keys(FDA_KM_MAP) as PreclinicalSpecies[]).map((sp) => (
                    <option key={sp} value={sp}>{sp}</option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>NOAEL (mg/kg)</span>
                <input data-testid="allo-noael-input" value={noaelText} onChange={(e) => setNoaelText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Safety Factor</span>
                <input data-testid="allo-sf-input" value={sfText} onChange={(e) => setSfText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Human Wt (kg)</span>
                <input data-testid="allo-hw-input" value={hwHedText} onChange={(e) => setHwHedText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
            </div>
            {!hedOut.ok ? (
              <div role="alert" data-testid="allo-error" className="rounded bg-control p-2 text-support-red">{hedOut.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">HED</div>
                  <div data-testid="allo-hed" className="text-regular-strong text-primary">{hedOut.hedMgKg.toFixed(2)} mg/kg</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">MRSD</div>
                  <div data-testid="allo-mrsd" className="text-regular-strong text-primary">{hedOut.mrsdMgKg.toFixed(2)} mg/kg</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total Dose</div>
                  <div data-testid="allo-total" className="text-regular-strong text-primary">{hedOut.mrsdTotalMg.toFixed(2)} mg</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "allometry" && (
          <div className="flex flex-col gap-3">
            <label className="flex items-center gap-2 text-secondary">
              <span>Human Wt (kg)</span>
              <input data-testid="allo-ahw-input" value={hwAlloText} onChange={(e) => setHwAlloText(e.target.value)} className="w-20 rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Species, Weight (kg), Value (one per line)</span>
              <textarea data-testid="allo-data-input" rows={4} value={alloText} onChange={(e) => setAlloText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary" />
            </label>
            {!alloOut.ok ? (
              <div role="alert" data-testid="allo-error" className="rounded bg-control p-2 text-support-red">{alloOut.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Exponent (b)</div>
                  <div data-testid="allo-exp" className="text-regular-strong text-primary">{alloOut.exponentB.toFixed(3)}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Predicted Human</div>
                  <div data-testid="allo-pred" className="text-regular-strong text-primary">{alloOut.predictedHuman.toFixed(2)}</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Log–Log R²</div>
                  <div data-testid="allo-r2" className="text-regular-strong text-primary">{alloOut.r2.toFixed(4)}</div>
                </div>
              </div>
            )}
          </div>
        )}

        {tab === "mabel" && (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Kd (nM)</span>
                <input data-testid="allo-kd-input" value={kdText} onChange={(e) => setKdText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Target RO (%)</span>
                <input data-testid="allo-ro-input" value={roText} onChange={(e) => setRoText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Vd (L/kg)</span>
                <input data-testid="allo-vd-input" value={vdText} onChange={(e) => setVdText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>MW (kDa)</span>
                <input data-testid="allo-mw-input" value={mwText} onChange={(e) => setMwText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>Human Wt (kg)</span>
                <input data-testid="allo-mhw-input" value={hwMabelText} onChange={(e) => setHwMabelText(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 font-mono text-primary" />
              </label>
            </div>
            {!mabelOut.ok ? (
              <div role="alert" data-testid="allo-error" className="rounded bg-control p-2 text-support-red">{mabelOut.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Target Conc</div>
                  <div data-testid="allo-conc" className="text-regular-strong text-primary">{mabelOut.targetConcNm.toFixed(3)} nM</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">MABEL</div>
                  <div data-testid="allo-mabel" className="text-regular-strong text-primary">{mabelOut.mabelUgPerKg.toFixed(3)} µg/kg</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Total Dose</div>
                  <div data-testid="allo-mtotal" className="text-regular-strong text-primary">{mabelOut.totalDoseMg.toFixed(3)} mg</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
