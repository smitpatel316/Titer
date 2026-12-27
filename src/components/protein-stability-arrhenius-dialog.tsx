// Protein Stability Arrhenius, Gibbs-Helmholtz & Q10 Dialog (Roadmap D4-55).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeArrheniusStability,
  computeGibbsHelmholtz,
  computeQ10ShelfLife,
  parseStrictFinite,
} from "../lib/protein-stability-arrhenius";

export function ProteinStabilityArrheniusDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"arrhenius" | "gibbs" | "q10">("arrhenius");

  const [ea, setEa] = useState("80");
  const [tRef, setTRef] = useState("5");
  const [tAcc, setTAcc] = useState("25");
  const [accDays, setAccDays] = useState("90");
  const [kRef, setKRef] = useState("0.0002");

  const [tempG, setTempG] = useState("25");
  const [tmG, setTmG] = useState("65");
  const [dHm, setDHm] = useState("400");
  const [dCp, setDCp] = useState("10");

  const [q10, setQ10] = useState("2");
  const [tRefQ, setTRefQ] = useState("5");
  const [tAccQ, setTAccQ] = useState("25");
  const [accDaysQ, setAccDaysQ] = useState("90");

  const arrRes = useMemo(() => {
    const vea = parseStrictFinite(ea);
    const vref = parseStrictFinite(tRef);
    const vacc = parseStrictFinite(tAcc);
    const vdays = parseStrictFinite(accDays);
    if (vea === null || vref === null || vacc === null || vdays === null) {
      return { ok: false as const, error: "Activation energy, temperatures, and duration are required." };
    }
    const vkRaw = kRef.trim();
    const vk = vkRaw === "" ? undefined : parseStrictFinite(vkRaw);
    if (vkRaw !== "" && vk === null) {
      return { ok: false as const, error: "Rate constant k_ref must be a finite number." };
    }
    return computeArrheniusStability({
      eaKjMol: vea,
      tRefC: vref,
      tAccC: vacc,
      accTimeDays: vdays,
      kRefPerDay: vk === null ? undefined : vk,
    });
  }, [ea, tRef, tAcc, accDays, kRef]);

  const gibbsRes = useMemo(() => {
    const vals = [tempG, tmG, dHm, dCp].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All Gibbs–Helmholtz fields are required." };
    }
    const [vt, vtm, vdh, vcp] = vals as number[];
    return computeGibbsHelmholtz({ tempC: vt, tmC: vtm, deltaHmKjMol: vdh, deltaCpKjMolK: vcp });
  }, [tempG, tmG, dHm, dCp]);

  const q10Res = useMemo(() => {
    const vals = [q10, tRefQ, tAccQ, accDaysQ].map(parseStrictFinite);
    if (vals.some((v) => v === null)) {
      return { ok: false as const, error: "All Q10 fields are required." };
    }
    const [vq, vref, vacc, vdays] = vals as number[];
    return computeQ10ShelfLife({ q10: vq, tRefC: vref, tAccC: vacc, accTimeDays: vdays });
  }, [q10, tRefQ, tAccQ, accDaysQ]);

  const activeResult = tab === "arrhenius" ? arrRes : tab === "gibbs" ? gibbsRes : q10Res;
  const activeTable = activeResult.ok ? activeResult.tableData : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Protein Stability: Arrhenius, Gibbs–Helmholtz & Q10"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="stab-insert-btn"
            onClick={() => onCreateTable(activeTable)}
          >
            Insert Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Protein stability calculators">
          {(
            [
              ["arrhenius", "Arrhenius"],
              ["gibbs", "Gibbs–Helmholtz"],
              ["q10", "Q10 Rule"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`stab-tab-${id}`}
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

        {tab === "arrhenius" && (
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Ea (kJ/mol)</span>
              <input data-testid="stab-ea" value={ea} onChange={(e) => setEa(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>T_ref (°C)</span>
              <input data-testid="stab-tref" value={tRef} onChange={(e) => setTRef(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>T_acc (°C)</span>
              <input data-testid="stab-tacc" value={tAcc} onChange={(e) => setTAcc(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Acc time (days)</span>
              <input data-testid="stab-days" value={accDays} onChange={(e) => setAccDays(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>k_ref (1/day, optional)</span>
              <input data-testid="stab-kref" value={kRef} onChange={(e) => setKRef(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "gibbs" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>T (°C)</span>
              <input data-testid="stab-temp-g" value={tempG} onChange={(e) => setTempG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Tm (°C)</span>
              <input data-testid="stab-tm" value={tmG} onChange={(e) => setTmG(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ΔHm (kJ/mol)</span>
              <input data-testid="stab-dhm" value={dHm} onChange={(e) => setDHm(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>ΔCp (kJ/mol·K)</span>
              <input data-testid="stab-dcp" value={dCp} onChange={(e) => setDCp(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {tab === "q10" && (
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Q10</span>
              <input data-testid="stab-q10" value={q10} onChange={(e) => setQ10(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>T_ref (°C)</span>
              <input data-testid="stab-tref-q" value={tRefQ} onChange={(e) => setTRefQ(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>T_acc (°C)</span>
              <input data-testid="stab-tacc-q" value={tAccQ} onChange={(e) => setTAccQ(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Acc time (days)</span>
              <input data-testid="stab-days-q" value={accDaysQ} onChange={(e) => setAccDaysQ(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
            </label>
          </div>
        )}

        {!activeResult.ok ? (
          <div role="alert" data-testid="stab-error" className="rounded bg-control p-2 text-support-red">
            {activeResult.error}
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            {tab === "arrhenius" && arrRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Acceleration Factor</div>
                  <div data-testid="stab-af" className="text-regular-strong text-primary">
                    {arrRes.accelerationFactor.toFixed(2)}×
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Predicted Shelf-Life</div>
                  <div data-testid="stab-life" className="text-regular-strong text-primary">
                    {arrRes.predictedShelfLifeDays.toFixed(1)} days
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">First-order t90</div>
                  <div data-testid="stab-t90" className="text-regular-strong text-primary">
                    {arrRes.t90RefDays !== null ? `${arrRes.t90RefDays.toFixed(1)} days` : "—"}
                  </div>
                </div>
              </>
            )}
            {tab === "gibbs" && gibbsRes.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">ΔG(T)</div>
                  <div data-testid="stab-dg" className="text-regular-strong text-primary">
                    {gibbsRes.deltaGKjMol.toFixed(2)} kJ/mol
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Folded Fraction</div>
                  <div data-testid="stab-folded" className="text-regular-strong text-primary">
                    {gibbsRes.foldedFraction.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">K_u</div>
                  <div data-testid="stab-ku" className="text-regular-strong text-primary">
                    {Number.isFinite(gibbsRes.kUnfold) ? gibbsRes.kUnfold.toExponential(2) : "∞"}
                  </div>
                </div>
              </>
            )}
            {tab === "q10" && q10Res.ok && (
              <>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Q10 AF</div>
                  <div data-testid="stab-q10-af" className="text-regular-strong text-primary">
                    {q10Res.accelerationFactor.toFixed(2)}×
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Predicted Shelf-Life</div>
                  <div data-testid="stab-q10-life" className="text-regular-strong text-primary">
                    {q10Res.predictedShelfLifeDays.toFixed(1)} days
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
