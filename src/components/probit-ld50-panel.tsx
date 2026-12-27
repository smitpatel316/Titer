// Finney Probit Dose-Mortality Panel (Roadmap S2-59).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import {
  fitProbitLd50,
  type ProbitDoseRow,
  type ProbitLd50Result,
} from "../stats/xy/probit-ld50";

const DEFAULT_ROWS = [
  "10, 1, 20",
  "31.6228, 4, 20",
  "100, 10, 20",
  "316.2278, 16, 20",
  "1000, 19, 20",
].join("\n");

function parseRows(raw: string): ProbitDoseRow[] | { error: string } {
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return { error: "Enter rows as: dose, dead, total" };
  const rows: ProbitDoseRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length !== 3) {
      return { error: `Row ${i + 1} must have 3 numbers (dose, dead, total).` };
    }
    const nums = tokens.map(Number);
    if (nums.some((v) => !Number.isFinite(v))) {
      return { error: `Row ${i + 1} contains a non-numeric value.` };
    }
    rows.push({ dose: nums[0]!, dead: nums[1]!, total: nums[2]! });
  }
  return rows;
}

export function ProbitLd50Panel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: ProbitLd50Result) => void;
}) {
  const [text, setText] = useState(DEFAULT_ROWS);
  const [ctrl, setCtrl] = useState("0");

  const result = useMemo(() => {
    const parsed = parseRows(text);
    if ("error" in parsed) return parsed;
    return fitProbitLd50(parsed, { controlMortality: Number(ctrl) });
  }, [text, ctrl]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <p className="text-secondary">Worked example prefilled — replace with your data before creating a table.</p>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Finney Probit LD50 / LD90 &amp; Abbott Correction
        </h2>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>Control mortality</span>
          <input
            data-testid="pb-ctrl"
            value={ctrl}
            onChange={(e) => setCtrl(e.target.value)}
            className="w-16 rounded border border-separator bg-control px-2 py-0.5 text-primary"
          />
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          Dose-mortality rows (<code>dose, dead, total</code> per line)
        </span>
        <textarea
          data-testid="pb-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          className="rounded border border-separator bg-control p-2 font-mono text-small text-primary"
        />
      </label>

      {"error" in result ? (
        <div role="alert" className="rounded bg-control p-2 text-support-red">
          {result.error}
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LD50</div>
              <div data-testid="pb-ld50" className="text-regular-strong text-primary">
                {result.ld50.dose.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LD90</div>
              <div data-testid="pb-ld90" className="text-regular-strong text-primary">
                {result.ld90.dose.toFixed(1)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Probit Slope</div>
              <div data-testid="pb-slope" className="text-regular-strong text-primary">
                {result.slope.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Heterogeneity h</div>
              <div data-testid="pb-h" className="text-regular-strong text-primary">
                {result.heterogeneityFactor.toFixed(2)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-secondary">
            <span>
              LD50 95% CI ({result.ld50.ciMethod}): [{result.ld50.ciLow.toFixed(1)},{" "}
              {result.ld50.ciHigh.toFixed(1)}]
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="pb-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Probit Table
              </Button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
