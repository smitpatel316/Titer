// Causal Mediation Analysis Panel (Roadmap S2-80).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { analyzeMediation, parseMediationRows } from "../stats/multiple/mediation-analysis";

const EM = [0.2, -0.3, 0.1, 0.4, -0.2, -0.1, 0.3, -0.4, 0.2, -0.1, -0.3, 0.2, 0.1, -0.2, 0.4, -0.3, 0.1, 0.2, -0.4, 0.1];
const EY = [-0.1, 0.3, -0.2, 0.1, 0.4, -0.3, 0.2, 0.1, -0.4, 0.2, 0.1, -0.3, 0.2, -0.1, -0.2, 0.3, -0.1, 0.4, -0.2, 0.0];
const DEFAULT_ROWS = Array.from({ length: 20 }, (_, i) => {
  const x = i + 1;
  const m = 2 + 0.8 * x + EM[i];
  const y = 5 + 0.1 * x + 1.5 * m + EY[i];
  return `${x}, ${m.toFixed(2)}, ${y.toFixed(2)}`;
}).join("\n");
const DEFAULT_CSV = `Dose, Biomarker, Outcome\n${DEFAULT_ROWS}`;

const MED_LABELS: Record<string, string> = {
  full: "Full mediation",
  partial: "Partial mediation",
  inconsistent: "Inconsistent mediation",
  none: "No mediation",
};

export function MediationAnalysisPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [nBootText, setNBootText] = useState("2000");
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    if (nBootText.trim() === "") {
      return { ok: false as const, error: "Bootstrap resamples count is required." };
    }
    const nBoot = Number(nBootText);
    if (!Number.isInteger(nBoot) || nBoot < 200 || nBoot > 10_000) {
      return { ok: false as const, error: "Bootstrap resamples must be an integer between 200 and 10,000." };
    }
    const parsed = parseMediationRows(dataText);
    if (!parsed.ok) return parsed;
    return analyzeMediation({
      rows: parsed.rows,
      varNames: parsed.varNames,
      nBoot,
      alpha: Number(alphaText),
    });
  }, [dataText, nBootText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Causal Mediation Analysis (Baron–Kenny, Sobel &amp; Bootstrap CI)
        </h2>
        <div className="flex gap-2">
          <label className="flex items-center gap-1 text-secondary">
            <span>Boot B</span>
            <input
              data-testid="med-nboot-input"
              value={nBootText}
              onChange={(e) => setNBootText(e.target.value)}
              className="w-20 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>α</span>
            <select
              data-testid="med-alpha-select"
              value={alphaText}
              onChange={(e) => setAlphaText(e.target.value)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            >
              <option value="0.05">0.05</option>
              <option value="0.01">0.01</option>
            </select>
          </label>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Observations (X, M, Y; optional header)</span>
        <textarea
          data-testid="med-data-input"
          rows={6}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="med-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Indirect (a×b)</div>
              <div data-testid="med-indirect" className="text-regular-strong text-primary">
                {result.indirect.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Sobel p</div>
              <div data-testid="med-sobel-p" className="text-regular-strong text-primary">
                {result.pSobel < 1e-4 && result.pSobel > 0
                  ? result.pSobel.toExponential(2)
                  : result.pSobel.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Bootstrap 95% CI</div>
              <div data-testid="med-boot-ci" className="text-regular-strong text-primary">
                [{result.bootCiLow.toFixed(3)}, {result.bootCiHigh.toFixed(3)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Classification</div>
              <div data-testid="med-type" className="text-regular-strong text-primary">
                {MED_LABELS[result.mediationType]}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="med-insert-btn"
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
