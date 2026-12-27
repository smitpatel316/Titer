// 2-Factor RSM Quadratic Response Surface Panel (Roadmap S2-79).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitRsmQuadratic, parseRsmRuns } from "../stats/grouped/rsm-quadratic-suite";

// 13-point CCD for y = 100 - 4*(x1 - 0.5)^2 - 2*(x2 + 0.5)^2 with balanced center jitter
const S2 = Math.SQRT2;
const DEFAULT_POINTS = [
  [-1, -1, 0],
  [1, -1, 0],
  [-1, 1, 0],
  [1, 1, 0],
  [-S2, 0, 0],
  [S2, 0, 0],
  [0, -S2, 0],
  [0, S2, 0],
  [0, 0, 0.2],
  [0, 0, -0.2],
  [0, 0, 0.1],
  [0, 0, -0.1],
  [0, 0, 0],
]
  .map(([x1, x2, e]) => {
    const y = 100 - 4 * (x1 - 0.5) ** 2 - 2 * (x2 + 0.5) ** 2 + e;
    return `${x1.toFixed(6)}, ${x2.toFixed(6)}, ${y.toFixed(6)}`;
  })
  .join("\n");
const DEFAULT_CSV = `Temp, pH, Yield\n${DEFAULT_POINTS}`;

const TYPE_LABEL: Record<string, string> = {
  maximum: "Maximum",
  minimum: "Minimum",
  saddle: "Saddle",
  ridge: "Ridge",
};

export function RsmQuadraticPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    const parsed = parseRsmRuns(dataText);
    if (!parsed.ok) return parsed;
    return fitRsmQuadratic({
      runs: parsed.runs,
      factorNames: parsed.factorNames,
      alpha: Number(alphaText),
    });
  }, [dataText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          2-Factor RSM Quadratic Surface Optimization
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>α</span>
          <select
            data-testid="rsm-alpha-select"
            value={alphaText}
            onChange={(e) => setAlphaText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="0.05">0.05</option>
            <option value="0.01">0.01</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Runs (X1, X2, Y; optional header)</span>
        <textarea
          data-testid="rsm-data-input"
          rows={6}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="rsm-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-6">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Surface</div>
              <div data-testid="rsm-type" className="text-regular-strong text-primary">
                {TYPE_LABEL[result.stationaryType]}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Opt X1</div>
              <div data-testid="rsm-opt-x1" className="text-regular-strong text-primary">
                {result.x1Star !== null ? result.x1Star.toFixed(2) : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Opt X2</div>
              <div data-testid="rsm-opt-x2" className="text-regular-strong text-primary">
                {result.x2Star !== null ? result.x2Star.toFixed(2) : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Predicted Y*</div>
              <div data-testid="rsm-opt-y" className="text-regular-strong text-primary">
                {result.yStar !== null ? result.yStar.toFixed(2) : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">R²</div>
              <div data-testid="rsm-r2" className="text-regular-strong text-primary">
                {result.r2.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Lack-of-Fit p</div>
              <div data-testid="rsm-plof" className="text-regular-strong text-primary">
                {result.pLackOfFit !== null ? result.pLackOfFit.toFixed(4) : "—"}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="rsm-insert-btn"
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
