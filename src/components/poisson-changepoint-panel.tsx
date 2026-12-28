// Exact Optimal-Partitioning Changepoint Detection Panel (Roadmap S2-142).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  detectChangepoints,
  parseChangepointSeries,
  parseStrictFinite,
} from "../stats/xy/poisson-changepoint-pelt";

const DEFAULT_SERIES = "3, 2, 4, 3, 2, 3, 14, 16, 15, 13, 17, 15, 4, 3, 2, 5, 3, 4";

export function PoissonChangepointPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [seriesText, setSeriesText] = useState(DEFAULT_SERIES);
  const [model, setModel] = useState<"poisson" | "normal">("poisson");
  const [minSegLen, setMinSegLen] = useState("3");

  const result = useMemo(() => {
    const parsed = parseChangepointSeries(seriesText);
    if (!parsed.ok) return parsed;
    const m = parseStrictFinite(minSegLen);
    if (m === null) return { ok: false as const, error: "Min segment length must be a finite integer." };
    return detectChangepoints({ values: parsed.values, model, minSegLen: m });
  }, [seriesText, model, minSegLen]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Optimal-Partitioning Changepoint Detection (BIC)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            n = {result.n} · {result.segments.length} segments · ΔBIC = {result.deltaBic.toFixed(1)}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Observations (comma/space separated)</span>
        <textarea
          data-testid="cp-series-input"
          rows={3}
          value={seriesText}
          onChange={(e) => setSeriesText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Likelihood Model</span>
          <select
            data-testid="cp-model"
            value={model}
            onChange={(e) => setModel(e.target.value as "poisson" | "normal")}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="poisson">Poisson (counts)</option>
            <option value="normal">Normal (continuous)</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Min Segment Length</span>
          <input
            data-testid="cp-minseg"
            value={minSegLen}
            onChange={(e) => setMinSegLen(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="cp-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Changepoints (1-based)</div>
              <div data-testid="cp-points" className="text-regular-strong text-primary">
                {result.changepoints.length > 0 ? result.changepoints.join(", ") : "None"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">ΔBIC</div>
              <div data-testid="cp-dbic" className="text-regular-strong text-primary">
                {result.deltaBic.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Top Split LRT p</div>
              <div className="text-regular-strong text-primary">
                {result.topSplitPValue < 1e-4 ? result.topSplitPValue.toExponential(1) : result.topSplitPValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              Segments: {result.segments.map((s) => `[${s.startIdx}–${s.endIdx}: ${s.mean.toFixed(1)}]`).join(" · ")}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="cp-insert-btn"
                onClick={() => onCreateTable(result.tableData)}
              >
                Insert Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
