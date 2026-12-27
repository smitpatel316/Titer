// DoE 2² & 2³ Full Factorial Panel (Roadmap S2-76).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeDoeFactorial,
  parseDoeRuns,
} from "../stats/grouped/doe-factorial-suite";

// 2² replicated + 3 center points: A=+10, B=+4, AB=-2, curvature=+6
const DEFAULT_RUNS = [
  "A, B, Yield",
  "-1, -1, 12.1",
  "-1, -1, 11.9",
  "1, -1, 24.2",
  "1, -1, 23.8",
  "-1, 1, 18.1",
  "-1, 1, 17.9",
  "1, 1, 26.1",
  "1, 1, 25.9",
  "0, 0, 26.0",
  "0, 0, 25.8",
  "0, 0, 26.2",
].join("\n");

export function DoeFactorialPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [runsText, setRunsText] = useState(DEFAULT_RUNS);
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    const parsed = parseDoeRuns(runsText);
    if (!parsed.ok) return parsed;
    return analyzeDoeFactorial({
      runs: parsed.runs,
      factorNames: parsed.factorNames,
      alpha: Number(alphaText),
    });
  }, [runsText, alphaText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          DoE 2² / 2³ Factorial Effects &amp; Curvature Analyzer
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>α</span>
          <select
            data-testid="doe-alpha-select"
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
        <span>Runs (optional header, levels -1/0/+1, response)</span>
        <textarea
          data-testid="doe-runs-input"
          rows={6}
          value={runsText}
          onChange={(e) => setRunsText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="doe-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Design</div>
              <div data-testid="doe-design" className="text-regular-strong text-primary">
                2^{result.k} ({result.nRuns} runs)
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Top Effect</div>
              <div data-testid="doe-top-term" className="text-regular-strong text-primary">
                {result.topTerm}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Curvature</div>
              <div data-testid="doe-curv" className="text-regular-strong text-primary">
                {result.curvature !== null ? result.curvature.toFixed(2) : "—"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Curvature p</div>
              <div data-testid="doe-curv-p" className="text-regular-strong text-primary">
                {result.pCurvature !== null
                  ? result.pCurvature < 1e-4 && result.pCurvature > 0
                    ? result.pCurvature.toExponential(2)
                    : result.pCurvature.toFixed(4)
                  : "—"}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="doe-insert-btn"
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
