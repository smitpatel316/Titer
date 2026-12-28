// CLSI EP06 Polynomial Linearity Evaluation Panel (Roadmap S2-145).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp06Linearity,
  parseEp06Text,
  parseStrictFinite,
} from "../stats/xy/clsi-ep06-linearity";

const DEFAULT_ROWS = [
  "10, 10.2", "20, 19.8", "40, 40.3", "60, 59.7", "80, 80.5", "100, 99.6",
].join("\n");

export function ClsiEp06LinearityPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_ROWS);
  const [adl, setAdl] = useState("10");

  const result = useMemo(() => {
    const parsed = parseEp06Text(text);
    if (!parsed.ok) return parsed;
    const adlVal = parseStrictFinite(adl);
    if (adlVal === null) return { ok: false as const, error: "ADL% must be a finite positive number." };
    return computeClsiEp06Linearity({ rows: parsed.rows, adlPct: adlVal });
  }, [text, adl]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          CLSI EP06 Linearity Evaluation (Polynomial Lack-of-Fit)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            {result.distinctLevels} levels · Degree {result.selectedDegree} · R² = {result.r2Linear.toFixed(4)}
          </span>
        )}
      </div>

      <div className="grid grid-cols-4 gap-2">
        <label className="col-span-3 flex flex-col gap-1 text-secondary">
          <span>Rows (concentration x, measured y)</span>
          <textarea
            data-testid="ep06-data-input"
            rows={5}
            value={text}
            onChange={(e) => setText(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>ADL (%)</span>
          <input
            data-testid="ep06-adl"
            value={adl}
            onChange={(e) => setAdl(e.target.value)}
            className="rounded border border-separator bg-control px-2 py-1 text-primary"
          />
        </label>
      </div>

      {!result.ok ? (
        <div role="alert" data-testid="ep06-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Verdict</div>
              <div data-testid="ep06-verdict" className="text-regular-strong text-primary">
                {result.verdict}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Max Deviation</div>
              <div data-testid="ep06-dev" className="text-regular-strong text-primary">
                {result.maxDeviationPct.toFixed(2)}%
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Quad vs Lin p</div>
              <div className="text-regular-strong text-primary">
                {result.pQuadVsLin.toFixed(4)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Cubic vs Quad p</div>
              <div className="text-regular-strong text-primary">
                {result.pCubicVsQuad.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-end">
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="ep06-insert-btn"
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
