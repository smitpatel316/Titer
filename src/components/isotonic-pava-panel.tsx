// Isotonic (Monotonic) Regression PAVA Panel (Roadmap S2-91).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitIsotonicPava,
  parseIsotonicPoints,
  type IsotonicDirection,
} from "../stats/xy/isotonic-pava-suite";

const DEFAULT_CSV = [
  "Dose, Response",
  "1, 1.0",
  "2, 4.0",
  "3, 2.0",
  "4, 5.0",
  "5, 6.2",
  "6, 5.8",
  "7, 8.5",
  "8, 9.2",
].join("\n");

export function IsotonicPavaPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [direction, setDirection] = useState<IsotonicDirection>("increasing");

  const result = useMemo(() => {
    const parsed = parseIsotonicPoints(dataText);
    if (!parsed.ok) return parsed;
    return fitIsotonicPava({ points: parsed.points, direction });
  }, [dataText, direction]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Isotonic (Monotonic) Regression — Exact PAVA
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Direction</span>
          <select
            data-testid="iso-dir-select"
            value={direction}
            onChange={(e) => setDirection(e.target.value as IsotonicDirection)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="increasing">Increasing</option>
            <option value="decreasing">Decreasing</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>X, Y pairs (one per line; optional header)</span>
        <textarea
          data-testid="iso-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="iso-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Isotonic R²</div>
              <div data-testid="iso-r2" className="text-regular-strong text-primary">
                {Number.isFinite(result.r2Iso) ? result.r2Iso.toFixed(4) : "— (constant Y)"}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Pooled Blocks</div>
              <div data-testid="iso-blocks" className="text-regular-strong text-primary">
                {String(result.nBlocks)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Permutation p</div>
              <div data-testid="iso-p" className="text-regular-strong text-primary">
                {result.pMono < 1e-4 && result.pMono > 0
                  ? result.pMono.toExponential(2)
                  : result.pMono.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="iso-insert-btn"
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
