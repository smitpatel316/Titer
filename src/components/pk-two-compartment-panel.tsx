// 2-Compartment IV Bolus PK Panel (Roadmap S2-71).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitPkTwoCompartment, parsePkProfile } from "../stats/xy/pk-two-compartment";

// Exact noiseless A=80, alpha=1.0, B=20, beta=0.1
const DEFAULT_PK = [0.25, 0.5, 1, 2, 4, 8, 12, 24]
  .map((t) => `${t}, ${(80 * Math.exp(-t) + 20 * Math.exp(-0.1 * t)).toFixed(4)}`)
  .join("\n");

export function PkTwoCompartmentPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [doseText, setDoseText] = useState("100");
  const [dataText, setDataText] = useState(DEFAULT_PK);

  const result = useMemo(() => {
    if (doseText.trim() === "") {
      return { ok: false as const, error: "IV bolus dose is required." };
    }
    const dose = Number(doseText);
    const parsed = parsePkProfile(dataText);
    if (!parsed.ok) return parsed;
    return fitPkTwoCompartment({ dose, points: parsed.points });
  }, [doseText, dataText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          2-Compartment IV Bolus PK Solver (AICc Selection)
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Dose</span>
          <input
            data-testid="pk2-dose-input"
            value={doseText}
            onChange={(e) => setDoseText(e.target.value)}
            className="w-20 rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Time, Concentration pairs (one per line, strictly increasing t)</span>
        <textarea
          data-testid="pk2-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="pk2-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Best Model (AICc)</div>
              <div data-testid="pk2-model" className="text-regular-strong text-primary">
                {result.recommendedModel}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Terminal t½ (β)</div>
              <div data-testid="pk2-thalf-beta" className="text-regular-strong text-primary">
                {result.twoComp.tHalfBeta.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">CL</div>
              <div data-testid="pk2-cl" className="text-regular-strong text-primary">
                {result.twoComp.cl.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Vss</div>
              <div data-testid="pk2-vss" className="text-regular-strong text-primary">
                {result.twoComp.vss.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="pk2-insert-btn"
              onClick={() => onCreateTable?.(result.tableData)}
            >
              Insert Table
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
