// CLSI EP05-A3 Nested Day × Replicate Precision Panel (Roadmap S2-143).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  computeClsiEp05Precision,
  parseEp05Text,
} from "../stats/grouped/clsi-ep05-precision";

const DEFAULT_ROWS = [
  "Day1, 100.2", "Day1, 101.1", "Day1, 99.8",
  "Day2, 102.4", "Day2, 103.0", "Day2, 101.9",
  "Day3, 98.7", "Day3, 99.5", "Day3, 98.9",
  "Day4, 101.5", "Day4, 100.8", "Day4, 101.2",
  "Day5, 99.3", "Day5, 100.1", "Day5, 99.6",
].join("\n");

export function ClsiEp05PrecisionPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData) => void;
}) {
  const [text, setText] = useState(DEFAULT_ROWS);

  const result = useMemo(() => {
    const parsed = parseEp05Text(text);
    if (!parsed.ok) return parsed;
    return computeClsiEp05Precision(parsed.rows);
  }, [text]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          CLSI EP05-A3 Precision (Repeatability & Within-Lab)
        </h2>
        {result.ok && (
          <span className="text-secondary">
            {result.nDays} days · N = {result.totalN} · Mean = {result.grandMean.toFixed(2)}
          </span>
        )}
      </div>

      <label className="flex flex-col gap-1 text-secondary">
        <span>Rows (day, value)</span>
        <textarea
          data-testid="ep05-data-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded border border-separator bg-control px-2 py-1.5 font-mono text-primary"
        />
      </label>

      {!result.ok ? (
        <div role="alert" data-testid="ep05-error" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-4 gap-2">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Repeatability SD</div>
              <div data-testid="ep05-sr" className="text-regular-strong text-primary">
                {result.sdRepeat.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Between-Day SD</div>
              <div className="text-regular-strong text-primary">
                {result.sdBetweenDay.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Within-Lab SD</div>
              <div data-testid="ep05-swl" className="text-regular-strong text-primary">
                {result.sdWithinLab.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Within-Lab %CV</div>
              <div className="text-regular-strong text-primary">
                {result.cvWithinLabPct !== null ? `${result.cvWithinLabPct.toFixed(2)}%` : "—"}
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-secondary">
            <span>
              95% CI (SWL): [{result.ciWithinLabLow.toFixed(3)}, {result.ciWithinLabHigh.toFixed(3)}] · Satterthwaite df = {result.dfWithinLab.toFixed(1)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="ep05-insert-btn"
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
