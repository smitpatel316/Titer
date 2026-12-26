// Pharmacodynamics Panel: Cheng-Prusoff Ki, Schild pA2 & Hill Cooperativity (Roadmap S2-46).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeChengPrusoffKi,
  fitHillCooperativity,
  fitSchildRegression,
  type ConcUnit,
} from "../stats/xy/hill-schild-pd";

const DEFAULT_SCHILD = [
  { antagonistMolar: 1e-8, doseRatio: 2 },
  { antagonistMolar: 1e-7, doseRatio: 11 },
  { antagonistMolar: 1e-6, doseRatio: 101 },
];

const DEFAULT_HILL = [
  { ligandConc: 1, fractionalOccupancy: 1 / 101 },
  { ligandConc: 10, fractionalOccupancy: 0.5 },
  { ligandConc: 100, fractionalOccupancy: 100 / 101 },
];

export function HillSchildPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [tab, setTab] = useState<"cp" | "schild" | "hill">("cp");
  const [ic50, setIc50] = useState("100");
  const [ligandConc, setLigandConc] = useState("10");
  const [kd, setKd] = useState("10");
  const [enzymeConc, setEnzymeConc] = useState("0");
  const [unit, setUnit] = useState<ConcUnit>("nM");

  const cp = useMemo(
    () =>
      computeChengPrusoffKi({
        ic50: Number(ic50),
        ligandConc: Number(ligandConc),
        kd: Number(kd),
        enzymeConc: Number(enzymeConc),
        unit,
      }),
    [ic50, ligandConc, kd, enzymeConc, unit],
  );
  const schild = useMemo(() => fitSchildRegression(DEFAULT_SCHILD), []);
  const hill = useMemo(() => fitHillCooperativity(DEFAULT_HILL), []);

  const activeTable =
    tab === "cp" && !("error" in cp)
      ? cp.table
      : tab === "schild" && !("error" in schild)
        ? schild.table
        : tab === "hill" && !("error" in hill)
          ? hill.table
          : null;

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Pharmacodynamics: Cheng-Prusoff Ki, Schild pA2 &amp; Hill
        </h2>
        <div className="flex gap-1" role="tablist" aria-label="PD analysis">
          {(
            [
              ["cp", "Cheng-Prusoff Ki"],
              ["schild", "Schild pA2"],
              ["hill", "Hill Cooperativity"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`hs-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === "cp" && (
        <div className="flex flex-col gap-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>IC50</span>
              <input
                value={ic50}
                onChange={(e) => setIc50(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>[Ligand]</span>
              <input
                value={ligandConc}
                onChange={(e) => setLigandConc(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Kd / Km</span>
              <input
                value={kd}
                onChange={(e) => setKd(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>[Enzyme]</span>
              <input
                value={enzymeConc}
                onChange={(e) => setEnzymeConc(e.target.value)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              />
            </label>
            <label className="flex flex-col gap-0.5 text-secondary">
              <span>Unit</span>
              <select
                value={unit}
                onChange={(e) => setUnit(e.target.value as ConcUnit)}
                className="rounded border border-separator bg-control px-2 py-1 text-primary"
              >
                <option value="nM">nM</option>
                <option value="uM">uM</option>
                <option value="M">M</option>
              </select>
            </label>
          </div>
          {"error" in cp ? (
            <div role="alert" className="rounded bg-control p-2 text-support-red">
              {cp.error}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Ki</div>
                <div data-testid="hs-ki" className="text-regular-strong text-primary">
                  {cp.ki.toFixed(2)} {cp.unit}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">pKi</div>
                <div className="text-regular-strong text-primary">{cp.pKi.toFixed(2)}</div>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === "schild" && !("error" in schild) && (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded bg-control p-2">
            <div className="text-secondary">pA2</div>
            <div data-testid="hs-pa2" className="text-regular-strong text-primary">
              {schild.pA2 !== null ? schild.pA2.toFixed(2) : "—"}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Slope</div>
            <div className="text-regular-strong text-primary">{schild.slope.toFixed(3)}</div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Constrained KB</div>
            <div className="text-regular-strong text-primary">
              {schild.kbNanomolar.toFixed(2)} nM
            </div>
          </div>
        </div>
      )}

      {tab === "hill" && !("error" in hill) && (
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Hill nH</div>
            <div data-testid="hs-nh" className="text-regular-strong text-primary">
              {hill.hillCoeff.toFixed(2)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">K0.5</div>
            <div className="text-regular-strong text-primary">
              {hill.kHalf !== null ? hill.kHalf.toFixed(2) : "—"}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Binding</div>
            <div className="text-regular-strong text-primary">{hill.cooperativity}</div>
          </div>
        </div>
      )}

      {onCreateTable && activeTable && (
        <div className="flex justify-end">
          <Button
            variant="accent"
            data-testid="hs-create-table"
            onClick={() => onCreateTable(activeTable)}
          >
            Create PD Table
          </Button>
        </div>
      )}
    </section>
  );
}
