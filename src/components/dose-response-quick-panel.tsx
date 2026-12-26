// 4PL Dose-Response EC50/IC50 & Hill-Slope Quick Panel (Roadmap S2-25).
import { useMemo, useState } from "react";
import { fitDoseResponse4PL, type DoseResponsePoint } from "../stats/xy/dose-response-quick";

const DEFAULT_DATA = [
  "0.1, 98.5",
  "1, 95.2",
  "10, 82.0",
  "30, 62.5",
  "100, 35.1",
  "300, 15.8",
  "1000, 6.2",
  "10000, 4.5",
].join("\n");

function parsePairs(raw: string): DoseResponsePoint[] {
  return raw
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(/[\s,;]+/).map(Number);
      return { conc: parts[0] ?? NaN, response: parts[1] ?? NaN };
    });
}

export function DoseResponseQuickPanel() {
  const [text, setText] = useState(DEFAULT_DATA);
  const [useLogX, setUseLogX] = useState(false);

  const result = useMemo(
    () => fitDoseResponse4PL(parsePairs(text), { useLogX }),
    [text, useLogX],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          4PL Dose-Response (IC50 / EC50 Quick Fit)
        </h2>
        {"error" in result ? (
          <span
            data-testid="dr-badge"
            className="rounded bg-support-red/15 px-2 py-0.5 text-small-strong text-support-red"
          >
            Invalid input
          </span>
        ) : (
          <span
            data-testid="dr-badge"
            className="rounded bg-accent/15 px-2 py-0.5 text-small-strong text-accent"
          >
            {result.direction === "inhibition" ? "Inhibition (IC50)" : "Stimulation (EC50)"}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-secondary">Concentration, Response (one pair per line)</span>
          <label className="flex items-center gap-1 text-primary">
            <input
              type="checkbox"
              data-testid="dr-logx"
              checked={useLogX}
              onChange={(e) => setUseLogX(e.target.checked)}
            />
            X is log10
          </label>
        </div>
        <textarea
          data-testid="dr-input"
          rows={5}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
        />
      </div>

      {"error" in result ? (
        <p data-testid="dr-error" className="text-support-red">
          {result.error}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded bg-control p-2">
            <div className="text-secondary">{result.direction === "inhibition" ? "IC50" : "EC50"}</div>
            <div data-testid="dr-ec50" className="text-regular-strong text-primary">
              {result.ec50.toPrecision(4)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Hill slope</div>
            <div data-testid="dr-hill" className="text-regular-strong text-primary">
              {result.hillSlope.toFixed(3)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">R² / RMSE</div>
            <div data-testid="dr-r2" className="text-regular-strong text-primary">
              {result.rSquared.toFixed(4)} / {result.rmse.toFixed(2)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Bottom / Top</div>
            <div className="text-regular-strong text-primary">
              {result.bottom.toFixed(1)} / {result.top.toFixed(1)}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
