// PERMANOVA Multivariate Distance Group Test Panel (Roadmap S2-97).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  analyzePermanova,
  parsePermanovaRows,
  type PermanovaMetric,
} from "../stats/multiple/permanova-distance-suite";

const DEFAULT_CSV = [
  "Group, F1, F2, F3",
  "Ctrl, 10, 2, 1",
  "Ctrl, 12, 3, 1",
  "Ctrl, 11, 2, 2",
  "Ctrl, 9, 3, 1",
  "Treat, 2, 10, 12",
  "Treat, 1, 12, 11",
  "Treat, 2, 11, 13",
  "Treat, 1, 9, 10",
].join("\n");

export function PermanovaDistancePanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [metric, setMetric] = useState<PermanovaMetric>("bray-curtis");

  const result = useMemo(() => {
    const parsed = parsePermanovaRows(dataText);
    if (!parsed.ok) return parsed;
    return analyzePermanova({ samples: parsed.samples, metric });
  }, [dataText, metric]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          PERMANOVA Multivariate Distance Group Test
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Metric</span>
          <select
            data-testid="pm-metric-select"
            value={metric}
            onChange={(e) => setMetric(e.target.value as PermanovaMetric)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="bray-curtis">Bray–Curtis</option>
            <option value="euclidean">Euclidean</option>
            <option value="manhattan">Manhattan</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Group, Feature 1, Feature 2, ...</span>
        <textarea
          data-testid="pm-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="pm-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Pseudo-F</div>
              <div data-testid="pm-f" className="text-regular-strong text-primary">
                {Number.isFinite(result.pseudoF) ? result.pseudoF.toFixed(2) : "Inf"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">R²</div>
              <div data-testid="pm-r2" className="text-regular-strong text-primary">
                {(result.r2 * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Permutation p</div>
              <div data-testid="pm-p" className="text-regular-strong text-primary">
                {result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="pm-insert-btn"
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
