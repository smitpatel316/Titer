// Binary Logistic Regression, Odds Ratio & LD50/ED50 Panel (Roadmap S2-42).
import { useMemo, useState } from "react";
import { Button } from "../ui/controls";
import type { TableData } from "../store/types";
import { fitLogisticQuick, type LogisticQuickResult, type LogisticRow } from "../stats/xy/logistic-quick";

const DEFAULT_DATA = ["0, 1, 20", "1, 3, 20", "2, 10, 20", "3, 17, 20", "4, 19, 20"].join("\n");

function parseRows(raw: string): LogisticRow[] | { error: string } {
  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) {
    return { error: "Enter rows as: x, events, trials (trials defaults to 1)." };
  }
  const rows: LogisticRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const tokens = lines[i]!.split(/[\s,;]+/).filter(Boolean);
    if (tokens.length < 2 || tokens.length > 3) {
      return { error: `Row ${i + 1} must have 2 or 3 numbers (x, events[, trials]).` };
    }
    const nums = tokens.map(Number);
    if (nums.some((v) => !Number.isFinite(v))) {
      return { error: `Row ${i + 1} contains a non-numeric value.` };
    }
    rows.push({
      x: nums[0]!,
      events: nums[1]!,
      trials: nums.length === 3 ? nums[2]! : 1,
    });
  }
  return rows;
}

function fmtSig(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return "—";
  if (v !== 0 && (Math.abs(v) < 0.01 || Math.abs(v) >= 1e6)) return v.toExponential(3);
  return v.toFixed(3);
}

export function LogisticQuickPanel({
  onCreateTable,
}: {
  onCreateTable?: (table: TableData, result: LogisticQuickResult) => void;
}) {
  const [text, setText] = useState(DEFAULT_DATA);
  const [alpha, setAlpha] = useState(0.05);
  const [xLabel, setXLabel] = useState("Dose");

  const result = useMemo(() => {
    const parsed = parseRows(text);
    if ("error" in parsed) return parsed;
    return fitLogisticQuick(parsed, { alpha, xLabel });
  }, [text, alpha, xLabel]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">Binary Logistic Regression, Odds Ratio &amp; LD50/ED50</h2>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>X label</span>
          <input
            data-testid="lr-xlabel"
            value={xLabel}
            onChange={(e) => setXLabel(e.target.value)}
            className="w-24 rounded border border-separator bg-control px-2 py-0.5 text-primary"
          />
        </label>
        <label className="flex items-center gap-1.5 text-secondary">
          <span>α</span>
          <select
            data-testid="lr-alpha"
            value={String(alpha)}
            onChange={(e) => setAlpha(Number(e.target.value))}
            className="rounded border border-separator bg-control px-2 py-0.5 text-primary"
          >
            <option value="0.01">0.01 (99% CI)</option>
            <option value="0.05">0.05 (95% CI)</option>
            <option value="0.1">0.10 (90% CI)</option>
          </select>
        </label>
      </div>

      <label className="flex flex-col gap-1">
        <span className="text-secondary">
          Grouped or binary rows (<code>x, events, trials</code> per line; omit trials for 0/1 outcomes)
        </span>
        <textarea
          data-testid="lr-input"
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
              <div className="text-secondary">LD50 / ED50</div>
              <div data-testid="lr-ld50" className="text-regular-strong text-primary">
                {fmtSig(result.ld50)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Odds Ratio / unit</div>
              <div data-testid="lr-or" className="text-regular-strong text-primary">
                {fmtSig(result.oddsRatio)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">McFadden R²</div>
              <div data-testid="lr-r2" className="text-regular-strong text-primary">
                {result.mcFaddenR2.toFixed(3)}
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">LR p-value</div>
              <div data-testid="lr-p" className="text-regular-strong text-primary">
                {result.lrPValue < 0.0001 ? result.lrPValue.toExponential(2) : result.lrPValue.toFixed(4)}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-secondary">
            <span>
              {result.ld50CiMethod === "unbounded"
                ? `LD50 ${Math.round((1 - result.alpha) * 100)}% CI: unbounded (slope not significant)`
                : result.ld50CiLow !== null && result.ld50CiHigh !== null
                  ? `LD50 ${Math.round((1 - result.alpha) * 100)}% CI (${result.ld50CiMethod}): [${fmtSig(result.ld50CiLow)}, ${fmtSig(result.ld50CiHigh)}]`
                  : "LD50 CI unavailable"}
              {" · "}Accuracy: {(result.accuracy * 100).toFixed(1)}%{" · "}AIC: {result.aic.toFixed(2)}
            </span>
            {onCreateTable && (
              <Button
                variant="accent"
                data-testid="lr-create-table"
                onClick={() => onCreateTable(result.table, result)}
              >
                Create Results Table
              </Button>
            )}
          </div>
          {result.warnings.map((w) => (
            <div key={w} role="alert" className="rounded bg-control p-2 text-support-red">
              {w}
            </div>
          ))}
        </>
      )}
    </section>
  );
}
