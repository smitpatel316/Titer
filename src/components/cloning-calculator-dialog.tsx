// Molecular Cloning Calculator Dialog: Ligation/Gibson & Transformation Efficiency (Roadmap D4-14).
import { useMemo, useState } from "react";
import { Dialog } from "../ui/dialog";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeLigationPlan,
  computeTransformationEfficiency,
  type LigationPlanResult,
} from "../lib/cloning-calculator";

export function CloningCalculatorDialog({
  open,
  onClose,
  onCreateTable,
}: {
  open: boolean;
  onClose: () => void;
  onCreateTable?: (table: TableData, result: LigationPlanResult) => void;
}) {
  const [tab, setTab] = useState<"ligation" | "transform">("ligation");
  const [vectorBp, setVectorBp] = useState("4000");
  const [vectorMassNg, setVectorMassNg] = useState("50");
  const [vectorConc, setVectorConc] = useState("50");
  const [insertBp, setInsertBp] = useState("1000");
  const [insertRatio, setInsertRatio] = useState("3");
  const [insertConc, setInsertConc] = useState("25");
  const [totalVol, setTotalVol] = useState("20");

  const [colonies, setColonies] = useState("150");
  const [dnaNg, setDnaNg] = useState("0.1");
  const [recoveryVol, setRecoveryVol] = useState("1000");
  const [platedVol, setPlatedVol] = useState("100");
  const [dilution, setDilution] = useState("1");

  const ligation = useMemo(
    () =>
      computeLigationPlan({
        vectorBp: Number(vectorBp),
        vectorMassNg: Number(vectorMassNg),
        vectorConcNgUl: vectorConc.trim() ? Number(vectorConc) : undefined,
        totalVolumeUl: totalVol.trim() ? Number(totalVol) : undefined,
        inserts: [
          {
            name: "Insert 1",
            lengthBp: Number(insertBp),
            molarRatio: Number(insertRatio),
            concNgUl: insertConc.trim() ? Number(insertConc) : undefined,
          },
        ],
      }),
    [vectorBp, vectorMassNg, vectorConc, insertBp, insertRatio, insertConc, totalVol],
  );

  const transform = useMemo(
    () =>
      computeTransformationEfficiency({
        colonies: Number(colonies),
        dnaNg: Number(dnaNg),
        recoveryVolUl: Number(recoveryVol),
        platedVolUl: Number(platedVol),
        dilutionFactor: Number(dilution),
      }),
    [colonies, dnaNg, recoveryVol, platedVol, dilution],
  );

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Molecular Cloning Calculator"
      size="wide"
      dismissLabel="Close"
      footer={
        onCreateTable && tab === "ligation" ? (
          <Button
            variant="accent"
            data-testid="cl-create-table"
            disabled={"error" in ligation}
            onClick={() => {
              if (!("error" in ligation)) onCreateTable(ligation.table, ligation);
            }}
          >
            Create Ligation Table
          </Button>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-3 text-small">
        <div className="flex gap-1" role="tablist" aria-label="Cloning calculator tab">
          {(
            [
              ["ligation", "Ligation / Gibson"],
              ["transform", "Transformation Efficiency"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              data-testid={`cl-tab-${id}`}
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

        {tab === "ligation" ? (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <label className="flex flex-col gap-1 text-secondary">
                <span>Vector (bp)</span>
                <input
                  data-testid="cl-vec-bp"
                  type="number"
                  value={vectorBp}
                  onChange={(e) => setVectorBp(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Vector mass (ng)</span>
                <input
                  data-testid="cl-vec-ng"
                  type="number"
                  value={vectorMassNg}
                  onChange={(e) => setVectorMassNg(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Vector (ng/µL)</span>
                <input
                  data-testid="cl-vec-conc"
                  type="number"
                  value={vectorConc}
                  onChange={(e) => setVectorConc(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Total vol (µL)</span>
                <input
                  data-testid="cl-total-vol"
                  type="number"
                  value={totalVol}
                  onChange={(e) => setTotalVol(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Insert (bp)</span>
                <input
                  data-testid="cl-ins-bp"
                  type="number"
                  value={insertBp}
                  onChange={(e) => setInsertBp(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Molar ratio (I:V)</span>
                <input
                  data-testid="cl-ins-ratio"
                  type="number"
                  step="0.5"
                  value={insertRatio}
                  onChange={(e) => setInsertRatio(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Insert (ng/µL)</span>
                <input
                  data-testid="cl-ins-conc"
                  type="number"
                  value={insertConc}
                  onChange={(e) => setInsertConc(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
            </div>

            {"error" in ligation ? (
              <p data-testid="cl-error" className="text-support-red">
                {ligation.error}
              </p>
            ) : (
              <>
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="border-b border-separator text-secondary">
                      <th className="py-1">Fragment</th>
                      <th className="py-1">Mass (ng)</th>
                      <th className="py-1">pmol</th>
                      <th className="py-1">Vol (µL)</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="border-b border-separator/50">
                      <td className="py-1 text-primary">Vector</td>
                      <td className="py-1">{ligation.vectorMassNg.toFixed(2)}</td>
                      <td className="py-1">{ligation.vectorPmol.toFixed(4)}</td>
                      <td className="py-1">
                        {ligation.vectorVolumeUl !== null ? ligation.vectorVolumeUl.toFixed(2) : "—"}
                      </td>
                    </tr>
                    {ligation.inserts.map((ins) => (
                      <tr key={ins.name} data-testid="cl-insert-row">
                        <td className="py-1 text-primary">{ins.name}</td>
                        <td className="py-1 font-medium text-primary">{ins.massNg.toFixed(2)}</td>
                        <td className="py-1">{ins.molesPmol.toFixed(4)}</td>
                        <td className="py-1">
                          {ins.volumeUl !== null ? ins.volumeUl.toFixed(2) : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {ligation.waterVolumeUl !== null && (
                  <p data-testid="cl-water" className="text-secondary">
                    Water / buffer fill remaining: {ligation.waterVolumeUl.toFixed(2)} µL
                  </p>
                )}
                {ligation.warnings.length > 0 && (
                  <ul data-testid="cl-warnings" className="list-disc pl-5 text-support-red">
                    {ligation.warnings.map((w) => (
                      <li key={w}>{w}</li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <label className="flex flex-col gap-1 text-secondary">
                <span>Colonies</span>
                <input
                  data-testid="tx-colonies"
                  type="number"
                  value={colonies}
                  onChange={(e) => setColonies(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>DNA (ng)</span>
                <input
                  data-testid="tx-dna"
                  type="number"
                  step="0.1"
                  value={dnaNg}
                  onChange={(e) => setDnaNg(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Recovery (µL)</span>
                <input
                  data-testid="tx-recovery"
                  type="number"
                  value={recoveryVol}
                  onChange={(e) => setRecoveryVol(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Plated (µL)</span>
                <input
                  data-testid="tx-plated"
                  type="number"
                  value={platedVol}
                  onChange={(e) => setPlatedVol(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
              <label className="flex flex-col gap-1 text-secondary">
                <span>Dilution</span>
                <input
                  data-testid="tx-dilution"
                  type="number"
                  value={dilution}
                  onChange={(e) => setDilution(e.target.value)}
                  className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
                />
              </label>
            </div>
            {"error" in transform ? (
              <p data-testid="tx-error" className="text-support-red">
                {transform.error}
              </p>
            ) : (
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">DNA plated (µg)</div>
                  <div className="text-regular-strong text-primary">
                    {transform.dnaPlatedUg.toExponential(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Efficiency (CFU/µg)</div>
                  <div data-testid="tx-cfu" className="text-regular-strong text-primary">
                    {transform.cfuPerUg.toExponential(2)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Competence</div>
                  <div data-testid="tx-tier" className="text-regular-strong text-primary">
                    {transform.competenceTier}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </Dialog>
  );
}
