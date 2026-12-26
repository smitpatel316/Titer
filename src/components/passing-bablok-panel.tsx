// Passing-Bablok (1983) Nonparametric Method Comparison Panel (Roadmap S2-21).
import { useMemo, useState } from "react";
import { runPassingBablok } from "../stats/xy/passing-bablok";

function parseList(raw: string): number[] {
  return raw
    .split(/[\s,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number);
}

export function PassingBablokPanel({
  initialX,
  initialY,
}: {
  initialX?: readonly number[];
  initialY?: readonly number[];
}) {
  const [xText, setXText] = useState(
    (initialX ?? [10, 20, 30, 40, 50, 60, 70, 80, 90, 100]).join(", "),
  );
  const [yText, setYText] = useState(
    (initialY ?? [10.4, 19.6, 30.8, 39.5, 50.3, 61.1, 69.2, 80.6, 89.8, 100.5]).join(", "),
  );

  const result = useMemo(
    () => runPassingBablok(parseList(xText), parseList(yText)),
    [xText, yText],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Passing-Bablok Regression (Method Comparison)
        </h2>
        {"error" in result ? (
          <span
            data-testid="pb-badge"
            className="rounded bg-support-red/15 px-2 py-0.5 text-small-strong text-support-red"
          >
            Invalid input
          </span>
        ) : (
          <span
            data-testid="pb-badge"
            className={`rounded px-2 py-0.5 text-small-strong ${
              !result.proportionalBias && !result.constantBias && result.linear
                ? "bg-accent/15 text-accent"
                : "bg-support-red/15 text-support-red"
            }`}
          >
            {!result.proportionalBias && !result.constantBias && result.linear
              ? "Agreement"
              : "Bias / Non-linearity"}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 text-small sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Reference method (X)</span>
          <input
            data-testid="pb-x-input"
            value={xText}
            onChange={(e) => setXText(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Candidate method (Y)</span>
          <input
            data-testid="pb-y-input"
            value={yText}
            onChange={(e) => setYText(e.target.value)}
            className="h-7 rounded-md border border-separator bg-control px-2 text-primary"
          />
        </label>
      </div>

      {"error" in result ? (
        <p data-testid="pb-error" className="text-small text-support-red">
          {result.error}
        </p>
      ) : (
        <div className="flex flex-col gap-2 text-small">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Slope (95% CI)</div>
              <div data-testid="pb-slope" className="text-regular-strong text-primary">
                {result.slope.toFixed(3)} [{result.slopeCiLow.toFixed(3)}, {result.slopeCiHigh.toFixed(3)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Intercept (95% CI)</div>
              <div data-testid="pb-intercept" className="text-regular-strong text-primary">
                {result.intercept.toFixed(3)} [{result.interceptCiLow.toFixed(3)},{" "}
                {result.interceptCiHigh.toFixed(3)}]
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">CUSUM H (crit 0.05)</div>
              <div data-testid="pb-cusum" className="text-regular-strong text-primary">
                {result.cusumH.toFixed(2)} ({result.cusumCritical05.toFixed(2)})
              </div>
            </div>
            <div className="rounded bg-control p-2">
              <div className="text-secondary">Bias flags</div>
              <div data-testid="pb-flags" className="text-regular-strong text-primary">
                {result.proportionalBias ? "Prop " : ""}
                {result.constantBias ? "Const " : ""}
                {!result.proportionalBias && !result.constantBias ? "None" : ""}
              </div>
            </div>
          </div>
          <p data-testid="pb-summary" className="text-secondary">
            {result.summary}
          </p>
        </div>
      )}
    </section>
  );
}
