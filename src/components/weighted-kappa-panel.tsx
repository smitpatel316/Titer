// Weighted Cohen's Kappa, PABAK & Gwet's AC1/AC2 Panel (Roadmap S2-60).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeWeightedKappa,
  parseConfusionMatrix,
  type KappaWeighting,
} from "../stats/contingency/weighted-kappa";

const DEFAULT_MATRIX = "25, 4, 0\n3, 22, 3\n0, 2, 21";

export function WeightedKappaPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [matrixText, setMatrixText] = useState(DEFAULT_MATRIX);
  const [weighting, setWeighting] = useState<KappaWeighting>("quadratic");

  const result = useMemo(() => {
    const parsed = parseConfusionMatrix(matrixText);
    if (!parsed.ok) return parsed;
    return computeWeightedKappa({ matrix: parsed.matrix, weighting });
  }, [matrixText, weighting]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Weighted Cohen&apos;s Kappa, PABAK &amp; Gwet&apos;s AC1/AC2
        </h2>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>Weighting</span>
          <select
            data-testid="wk-weight-select"
            value={weighting}
            onChange={(e) => setWeighting(e.target.value as KappaWeighting)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="quadratic">Quadratic</option>
            <option value="linear">Linear</option>
            <option value="unweighted">Unweighted</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Square confusion matrix (one row per line, comma/space separated)</span>
        <textarea
          data-testid="wk-matrix-input"
          rows={4}
          value={matrixText}
          onChange={(e) => setMatrixText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div
          role="alert"
          data-testid="wk-error"
          className="rounded bg-control p-2 text-support-red"
        >
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Kappa (κ)</div>
              <div data-testid="wk-kappa" className="text-regular-strong text-primary">
                {result.kappa.toFixed(3)}
              </div>
              <div className="text-micro text-secondary">
                SE {result.se.toFixed(3)} [{result.ciLow.toFixed(2)}, {result.ciHigh.toFixed(2)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Gwet&apos;s AC</div>
              <div data-testid="wk-gwet" className="text-regular-strong text-primary">
                {result.gwetAc.toFixed(3)}
              </div>
              <div className="text-micro text-secondary">
                p_e = {result.gwetExpectedAgreement.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">PABAK</div>
              <div data-testid="wk-pabak" className="text-regular-strong text-primary">
                {result.pabak.toFixed(3)}
              </div>
              <div className="text-micro text-secondary">
                p_o = {result.observedAgreement.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Agreement Grade</div>
              <div data-testid="wk-grade" className="text-regular-strong text-primary">
                {result.grade}
              </div>
              <div className="text-micro text-secondary">
                N = {result.n}, {result.k}×{result.k}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="wk-insert-btn"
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
