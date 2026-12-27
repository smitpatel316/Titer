// Krippendorff's Alpha Multi-Rater Agreement Panel (Roadmap S2-83).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzeKrippendorffAlpha,
  parseRatingMatrix,
  type KrippendorffMetric,
} from "../stats/contingency/krippendorff-alpha-suite";

const DEFAULT_MATRIX = [
  "1, 1, 1",
  "2, 2, NA",
  "3, 3, 3",
  "1, 2, NA",
  "2, 3, 2",
  "1, NA, 1",
].join("\n");

export function KrippendorffAlphaPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_MATRIX);
  const [metric, setMetric] = useState<KrippendorffMetric>("nominal");
  const [nBootText, setNBootText] = useState("1000");

  const result = useMemo(() => {
    if (nBootText.trim() === "") {
      return { ok: false as const, error: "Bootstrap resamples count is required." };
    }
    const nBoot = Number(nBootText);
    if (!Number.isInteger(nBoot) || nBoot < 100 || nBoot > 5000) {
      return { ok: false as const, error: "Bootstrap resamples must be an integer between 100 and 5,000." };
    }
    const parsed = parseRatingMatrix(dataText);
    if (!parsed.ok) return parsed;
    return analyzeKrippendorffAlpha({
      matrix: parsed.matrix,
      metric,
      nBoot,
    });
  }, [dataText, metric, nBootText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Krippendorff&apos;s Alpha Multi-Rater Agreement
        </h2>
        <div className="flex gap-2">
          <label className="flex items-center gap-1 text-secondary">
            <span>Metric</span>
            <select
              data-testid="ka-metric-select"
              value={metric}
              onChange={(e) => setMetric(e.target.value as KrippendorffMetric)}
              className="rounded border border-separator bg-control px-2 py-1 text-primary"
            >
              <option value="nominal">Nominal</option>
              <option value="ordinal">Ordinal</option>
              <option value="interval">Interval</option>
            </select>
          </label>
          <label className="flex items-center gap-1 text-secondary">
            <span>Boot B</span>
            <input
              data-testid="ka-nboot-input"
              value={nBootText}
              onChange={(e) => setNBootText(e.target.value)}
              className="w-20 rounded border border-separator bg-control px-2 py-1 text-primary"
            />
          </label>
        </div>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>One subject per line; use NA or - for missing ratings</span>
        <textarea
          data-testid="ka-data-input"
          rows={6}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="ka-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Krippendorff&apos;s α</div>
              <div data-testid="ka-alpha" className="text-regular-strong text-primary">
                {result.alpha.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Agreement</div>
              <div data-testid="ka-agree" className="text-regular-strong text-primary">
                {(result.percentAgreement * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Missing Rate</div>
              <div data-testid="ka-missing" className="text-regular-strong text-primary">
                {result.missingRatePct.toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Reliability</div>
              <div data-testid="ka-tier" className="text-regular-strong text-primary">
                {result.tier}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="ka-insert-btn"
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
