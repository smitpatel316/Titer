// Mixed-Effects Meta-Regression Panel (Roadmap S2-95).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitMetaRegression,
  parseMetaRegStudies,
} from "../stats/column/meta-regression-suite";

const DEFAULT_CSV = [
  "yi, sei, dose",
  "0.15, 0.12, 1",
  "0.32, 0.10, 2",
  "0.48, 0.11, 3",
  "0.72, 0.12, 4",
  "0.88, 0.10, 5",
  "1.12, 0.13, 6",
  "1.30, 0.11, 7",
  "1.54, 0.12, 8",
].join("\n");

export function MetaRegressionPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);

  const result = useMemo(() => {
    const parsed = parseMetaRegStudies(dataText);
    if (!parsed.ok) return parsed;
    return fitMetaRegression({ studies: parsed.studies });
  }, [dataText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <h2 className="text-regular-strong text-primary">
        Meta-Regression (DerSimonian–Laird &amp; Knapp–Hartung)
      </h2>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Studies: yi, sei (&gt;0), moderator xi</span>
        <textarea
          data-testid="mr-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="mr-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope (β₁)</div>
              <div data-testid="mr-slope" className="text-regular-strong text-primary">
                {result.slope.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">KH p-value</div>
              <div data-testid="mr-kh-p" className="text-regular-strong text-primary">
                {result.pSlopeKh < 1e-4 && result.pSlopeKh > 0
                  ? result.pSlopeKh.toExponential(2)
                  : result.pSlopeKh.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">R² Analog</div>
              <div data-testid="mr-r2" className="text-regular-strong text-primary">
                {(result.r2Analog * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Residual τ²</div>
              <div data-testid="mr-tau2" className="text-regular-strong text-primary">
                {result.tau2Resid.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="mr-insert-btn"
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
