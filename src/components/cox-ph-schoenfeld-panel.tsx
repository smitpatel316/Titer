// Cox PH & Grambsch–Therneau Schoenfeld Residual Test Panel (Roadmap S2-114).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitCoxSchoenfeldTest, parseCoxRows } from "../stats/survival/cox-ph-schoenfeld-test";

const DEFAULT_DATA = [
  "time, event, arm",
  "2, 1, 1",
  "4, 1, 1",
  "5, 1, 0",
  "6, 1, 1",
  "8, 1, 1",
  "10, 0, 1",
  "12, 1, 0",
  "15, 1, 0",
  "18, 1, 1",
  "22, 1, 0",
  "26, 0, 0",
  "30, 1, 0",
].join("\n");

export function CoxPhSchoenfeldPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);

  const result = useMemo(() => {
    const parsed = parseCoxRows(text);
    if (!parsed.ok) return parsed;
    return fitCoxSchoenfeldTest(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Cox PH &amp; Grambsch–Therneau Schoenfeld Test
        </h2>
        {result.ok && (
          <span data-testid="cph-status" className="rounded bg-control px-2 py-0.5 text-primary">
            {result.phStatus}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows: time, event (1=event, 0=censored), covariate x</span>
        <textarea
          data-testid="cph-data-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="cph-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Hazard Ratio</div>
              <div data-testid="cph-hr" className="text-regular-strong text-primary">
                {result.hr.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Beta (β)</div>
              <div data-testid="cph-beta" className="text-regular-strong text-primary">
                {result.beta.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">GT χ² (df=1)</div>
              <div data-testid="cph-gt-chi2" className="text-regular-strong text-primary">
                {result.schoenfeldChiSq.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">GT p-value</div>
              <div data-testid="cph-gt-p" className="text-regular-strong text-primary">
                {result.pPhTest < 1e-4 && result.pPhTest > 0
                  ? result.pPhTest.toExponential(1)
                  : result.pPhTest.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              n = {result.n} ({result.events} events) · 95% CI HR [{result.hrCiLow.toFixed(2)},{" "}
              {result.hrCiHigh.toFixed(2)}]
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="cph-insert-btn"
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
