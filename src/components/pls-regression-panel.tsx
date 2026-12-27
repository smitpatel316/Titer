// NIPALS PLS1 Regression & VIP Scores Panel (Roadmap S2-96).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitPlsRegression,
  parsePlsTable,
  parseStrictFinite,
} from "../stats/multiple/pls-regression-suite";

const DEFAULT_CSV = [
  "X1, X2, Noise, Y",
  "1.0, 2.1, 3.4, 10.2",
  "2.0, 4.0, 1.2, 20.1",
  "3.0, 5.9, 4.8, 29.8",
  "4.0, 8.2, 2.1, 40.3",
  "5.0, 9.8, 0.9, 49.9",
  "6.0, 12.1, 4.1, 60.2",
  "7.0, 14.0, 1.7, 69.7",
  "8.0, 15.9, 3.9, 80.1",
].join("\n");

export function PlsRegressionPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [dataText, setDataText] = useState(DEFAULT_CSV);
  const [compText, setCompText] = useState("1");

  const result = useMemo(() => {
    const nComp = parseStrictFinite(compText);
    if (nComp === null) {
      return { ok: false as const, error: "Components count is required." };
    }
    const parsed = parsePlsTable(dataText);
    if (!parsed.ok) return parsed;
    return fitPlsRegression({
      xMatrix: parsed.xMatrix,
      y: parsed.y,
      varNames: parsed.varNames,
      nComp,
    });
  }, [dataText, compText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          PLS1 Regression (NIPALS, LOO Q² &amp; Wold VIP)
        </h2>
        <label className="flex items-center gap-1 text-secondary">
          <span>Components</span>
          <input
            data-testid="pls-comp-input"
            value={compText}
            onChange={(e) => setCompText(e.target.value)}
            className="w-16 rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Predictors X₁..Xₚ, Response Y (optional header)</span>
        <textarea
          data-testid="pls-data-input"
          rows={5}
          value={dataText}
          onChange={(e) => setDataText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="pls-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">R²Y</div>
              <div data-testid="pls-r2y" className="text-regular-strong text-primary">
                {(result.r2Y * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Q² (LOO)</div>
              <div data-testid="pls-q2" className="text-regular-strong text-primary">
                {(result.q2Loo * 100).toFixed(1)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Top VIP</div>
              <div data-testid="pls-top-vip" className="text-regular-strong text-primary">
                {Math.max(...result.vips).toFixed(3)}
              </div>
            </div>
          </div>

          <div className="flex justify-end">
            <Button
              variant="accent"
              data-testid="pls-insert-btn"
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
