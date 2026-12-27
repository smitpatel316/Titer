// Two-Sample Distribution Distance Panel (Roadmap S2-75).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeDistributionDistance,
  parseSampleList,
} from "../stats/column/distribution-distance";

const DEFAULT_A = "10.1, 10.8, 11.4, 12.0, 12.6, 13.2";
const DEFAULT_B = "18.2, 19.0, 19.8, 20.5, 21.4, 22.1, 23.0";

export function DistributionDistancePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [aText, setAText] = useState(DEFAULT_A);
  const [bText, setBText] = useState(DEFAULT_B);

  const result = useMemo(() => {
    const pA = parseSampleList(aText);
    if (!pA.ok) return { ok: false as const, error: `Sample A: ${pA.error}` };
    const pB = parseSampleList(bText);
    if (!pB.ok) return { ok: false as const, error: `Sample B: ${pB.error}` };
    return computeDistributionDistance(pA.values, pB.values);
  }, [aText, bText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <h2 className="text-regular-strong text-primary">
        Two-Sample Anderson-Darling, Cramér-von Mises &amp; Wasserstein-1 Distance
      </h2>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Sample A (comma or space separated, n ≥ 3)</span>
          <textarea
            data-testid="dd-a-input"
            rows={3}
            value={aText}
            onChange={(e) => setAText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Sample B (comma or space separated, n ≥ 3)</span>
          <textarea
            data-testid="dd-b-input"
            rows={3}
            value={bText}
            onChange={(e) => setBText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="dd-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Wasserstein-1</div>
              <div data-testid="dd-w1" className="text-regular-strong text-primary">
                {result.wasserstein1.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Anderson-Darling A²</div>
              <div data-testid="dd-ad" className="text-regular-strong text-primary">
                {result.andersonDarlingA2.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">AD p-value</div>
              <div data-testid="dd-ad-p" className="text-regular-strong text-primary">
                {result.andersonDarlingP < 1e-4
                  ? result.andersonDarlingP.toExponential(2)
                  : result.andersonDarlingP.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cramér-von Mises T</div>
              <div data-testid="dd-cvm" className="text-regular-strong text-primary">
                {result.cramerVonMisesT.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="dd-insert-btn"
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
