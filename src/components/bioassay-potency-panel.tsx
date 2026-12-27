// USP <1034> Parallel-Line Bioassay Relative Potency Panel (Roadmap S2-73).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeParallelLinePotency,
  parseBioassayArm,
} from "../stats/xy/bioassay-potency";

const DEFAULT_STD = [
  "1, 19.5",
  "1, 20.6",
  "3, 38.6",
  "3, 39.8",
  "10, 59.3",
  "10, 60.8",
  "30, 78.4",
  "30, 79.8",
].join("\n");

// True 1.5x potency: 20 + 40 * log10(1.5 * d)
const DEFAULT_TEST = [
  "1, 26.8",
  "1, 27.4",
  "3, 45.6",
  "3, 46.7",
  "10, 66.5",
  "10, 67.6",
  "30, 85.4",
  "30, 86.7",
].join("\n");

export function BioassayPotencyPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [stdText, setStdText] = useState(DEFAULT_STD);
  const [testText, setTestText] = useState(DEFAULT_TEST);
  const [alphaText, setAlphaText] = useState("0.05");

  const result = useMemo(() => {
    const pStd = parseBioassayArm(stdText);
    if (!pStd.ok) return { ok: false as const, error: `Standard: ${pStd.error}` };
    const pTest = parseBioassayArm(testText);
    if (!pTest.ok) return { ok: false as const, error: `Test: ${pTest.error}` };
    return computeParallelLinePotency({
      standard: pStd.points,
      test: pTest.points,
      alpha: Number(alphaText),
    });
  }, [stdText, testText, alphaText]);

  const validityLabel = result.ok
    ? result.overallValid
      ? "Valid"
      : !result.parallelismValid
        ? "Invalid (Non-parallel)"
        : "Invalid"
    : "";

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          USP &lt;1034&gt; Parallel-Line Bioassay Relative Potency
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>α</span>
          <select
            data-testid="bp-alpha-select"
            value={alphaText}
            onChange={(e) => setAlphaText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="0.05">0.05 (95% Fieller CI)</option>
            <option value="0.01">0.01 (99% Fieller CI)</option>
          </select>
        </label>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Reference Standard (dose, response)</span>
          <textarea
            data-testid="bp-std-input"
            rows={5}
            value={stdText}
            onChange={(e) => setStdText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Test Preparation (dose, response)</span>
          <textarea
            data-testid="bp-test-input"
            rows={5}
            value={testText}
            onChange={(e) => setTestText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="bp-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Relative Potency</div>
              <div data-testid="bp-potency" className="text-regular-strong text-primary">
                {result.relativePotencyPct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Fieller CI</div>
              <div data-testid="bp-ci" className="text-regular-strong text-primary">
                {result.potencyPctCi
                  ? `[${result.potencyPctCi[0].toFixed(1)}%, ${result.potencyPctCi[1].toFixed(1)}%]`
                  : "Unbounded"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Parallelism p</div>
              <div data-testid="bp-par-p" className="text-regular-strong text-primary">
                {result.pParallelism < 1e-4 && result.pParallelism > 0
                  ? result.pParallelism.toExponential(2)
                  : result.pParallelism.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">USP Validity</div>
              <div data-testid="bp-valid" className="text-regular-strong text-primary">
                {validityLabel}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="bp-insert-btn"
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
