// Moran's I & Geary's C Spatial Autocorrelation Panel (Roadmap S2-124).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeSpatialAutocorr,
  parseSpatialText,
  parseStrictFinite,
} from "../stats/multiple/moran-spatial-autocorr";

const DEFAULT_DATA = [
  "0, 0, 1", "1, 0, 2", "2, 0, 5", "3, 0, 6",
  "0, 1, 1", "1, 1, 2", "2, 1, 6", "3, 1, 7",
  "0, 2, 2", "1, 2, 3", "2, 2, 7", "3, 2, 8",
  "0, 3, 2", "1, 3, 4", "2, 3, 8", "3, 3, 9",
].join("\n");

export function MoranSpatialPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);
  const [powerText, setPowerText] = useState("1");

  const result = useMemo(() => {
    const power = parseStrictFinite(powerText);
    if (power === null) {
      return { ok: false as const, error: "IDW decay power must be a finite number > 0." };
    }
    const parsed = parseSpatialText(text);
    if (!parsed.ok) return parsed;
    return computeSpatialAutocorr(parsed.xs, parsed.ys, parsed.values, power);
  }, [text, powerText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Spatial Autocorrelation (Moran&apos;s I &amp; Geary&apos;s C)
        </h2>
        {result.ok && <span className="text-secondary">n = {result.n} sites</span>}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <label className="col-span-2 flex flex-col gap-1 text-secondary">
          <span>Points (x, y, value per line)</span>
          <textarea
            data-testid="moran-data-input"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>IDW power</span>
          <input
            data-testid="moran-power"
            value={powerText}
            onChange={(e) => setPowerText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="moran-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Moran&apos;s I</div>
              <div data-testid="moran-i" className="text-regular-strong text-primary">
                {result.moranI.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Geary&apos;s C</div>
              <div data-testid="moran-c" className="text-regular-strong text-primary">
                {result.gearyC.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Pattern</div>
              <div data-testid="moran-pattern" className="text-regular-strong text-primary">
                {result.pattern}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">p-value</div>
              <div data-testid="moran-p" className="text-regular-strong text-primary">
                {result.pValue < 1e-4 ? result.pValue.toExponential(1) : result.pValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              E[I] = {result.expectedI.toFixed(3)} · z = {result.zScore.toFixed(2)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="moran-insert-btn"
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
