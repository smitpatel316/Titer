// Circular–Linear Regression Panel (Roadmap S2-102).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitCircularLinear,
  parseCircularLinearRows,
  type AngleUnit,
} from "../stats/xy/circular-linear-regression";

const DEFAULT_DATA = [
  "angle, y",
  "0, 12.0",
  "45, 13.86",
  "90, 13.46",
  "135, 11.04",
  "180, 8.0",
  "225, 6.14",
  "270, 6.54",
  "315, 8.96",
].join("\n");

export function CircularLinearPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);
  const [unit, setUnit] = useState<AngleUnit>("deg");

  const result = useMemo(() => {
    const parsed = parseCircularLinearRows(text);
    if (!parsed.ok) return parsed;
    return fitCircularLinear(parsed.pairs, unit);
  }, [text, unit]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Circular–Linear Correlation &amp; Regression (Mardia)
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Units</span>
          <select
            data-testid="cl-unit-select"
            value={unit}
            onChange={(e) => setUnit(e.target.value as AngleUnit)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          >
            <option value="deg">Degrees</option>
            <option value="rad">Radians</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Angle, response y (one pair per line, n ≥ 5)</span>
        <textarea
          data-testid="cl-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="cl-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-5 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Mardia r</div>
              <div data-testid="cl-r" className="text-regular-strong text-primary">
                {result.r.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">R²</div>
              <div data-testid="cl-r2" className="text-regular-strong text-primary">
                {(result.r2 * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Amplitude</div>
              <div data-testid="cl-amp" className="text-regular-strong text-primary">
                {result.amplitude.toFixed(2)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Acrophase</div>
              <div data-testid="cl-acrophase" className="text-regular-strong text-primary">
                {result.acrophaseDeg.toFixed(1)}°
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="cl-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 && result.pValue > 0
                  ? result.pValue.toExponential(1)
                  : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              ŷ = {result.b0.toFixed(2)} + {result.b1.toFixed(2)}·cos(θ) + {result.b2.toFixed(2)}
              ·sin(θ)
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="cl-insert-btn"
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
