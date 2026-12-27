// Biophysics Thermodynamics & Membrane Potential Dialog (Roadmap D4-24).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  R_GAS,
  computeNernstGhk,
  fitArrhenius,
  fitVantHoff,
} from "../lib/biophysics-thermo";

// Exact Ea = 50 kJ/mol, A = 1e9
const DEFAULT_ARRH = [15, 25, 35, 45].map((tempC) => ({
  tempC,
  rateK: 1e9 * Math.exp(-50000 / (R_GAS * (tempC + 273.15))),
}));

// Exact ΔH° = -40 kJ/mol, ΔS° = +20 J/(mol·K)
const DEFAULT_VH = [15, 25, 35].map((tempC) => {
  const t = tempC + 273.15;
  return { tempC, kdMolar: Math.exp((-40000 - t * 20) / (R_GAS * t)) };
});

export function BiophysicsThermoDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"arrh" | "vh" | "ghk">("arrh");
  const [kIn, setKIn] = useState("140");
  const [kOut, setKOut] = useState("4");

  const arrh = useMemo(() => fitArrhenius(DEFAULT_ARRH), []);
  const vh = useMemo(() => fitVantHoff(DEFAULT_VH), []);
  const ghk = useMemo(
    () =>
      computeNernstGhk({
        tempC: 37,
        kIn: Number(kIn),
        kOut: Number(kOut),
        naIn: 12,
        naOut: 145,
        clIn: 4,
        clOut: 110,
        pK: 1,
        pNa: 0.04,
        pCl: 0.45,
      }),
    [kIn, kOut],
  );

  const activeTable =
    tab === "arrh" && !("error" in arrh)
      ? arrh.table
      : tab === "vh" && !("error" in vh)
        ? vh.table
        : tab === "ghk" && !("error" in ghk)
          ? ghk.table
          : null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Arrhenius, van 't Hoff & Nernst/GHK Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && activeTable ? (
          <Button
            variant="accent"
            data-testid="bt-create-table"
            onClick={() => onCreateTable(activeTable)}
          >
            Create Thermo Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Thermodynamics mode">
          {(
            [
              ["arrh", "Arrhenius (Ea / Q10)"],
              ["vh", "van 't Hoff (ΔH° / ΔS°)"],
              ["ghk", "Nernst / GHK"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`bt-tab-${id}`}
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

        {tab === "arrh" && !("error" in arrh) && (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Activation Energy Ea</div>
              <div data-testid="bt-ea" className="text-regular-strong text-primary">
                {arrh.eaKjPerMol.toFixed(2)} kJ/mol
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Q10 (25→35°C)</div>
              <div className="text-regular-strong text-primary">{arrh.q10At25to35.toFixed(2)}</div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">R²</div>
              <div className="text-regular-strong text-primary">{arrh.rSquared.toFixed(5)}</div>
            </div>
          </div>
        )}

        {tab === "vh" && !("error" in vh) && (
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ΔH°</div>
              <div data-testid="bt-dh" className="text-regular-strong text-primary">
                {vh.deltaHKjPerMol.toFixed(2)} kJ/mol
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ΔS°</div>
              <div className="text-regular-strong text-primary">
                {vh.deltaSJPerMolK.toFixed(2)} J/(mol·K)
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Driver</div>
              <div className="text-regular-strong text-primary">{vh.driver}</div>
            </div>
          </div>
        )}

        {tab === "ghk" && (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-2 gap-2">
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>[K⁺] in (mM)</span>
                <input value={kIn} onChange={(e) => setKIn(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
              <label className="flex flex-col gap-0.5 text-secondary">
                <span>[K⁺] out (mM)</span>
                <input value={kOut} onChange={(e) => setKOut(e.target.value)} className="rounded border border-separator bg-control px-2 py-1 text-primary" />
              </label>
            </div>
            {"error" in ghk ? (
              <div role="alert" className="rounded bg-control p-2 text-support-red">{ghk.error}</div>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">GHK Vm</div>
                  <div data-testid="bt-vm" className="text-regular-strong text-primary">
                    {ghk.ghkVmMv.toFixed(1)} mV
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">E_K⁺</div>
                  <div className="text-regular-strong text-primary">{ghk.eKMv.toFixed(1)} mV</div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">E_Na⁺</div>
                  <div className="text-regular-strong text-primary">{ghk.eNaMv.toFixed(1)} mV</div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
