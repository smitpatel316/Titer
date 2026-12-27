// One-Phase Exponential Decay & Half-Life Quick Fitter Panel (Roadmap S2-41).
import { useMemo, useState } from "react";
import { fitExponentialDecay, type DecayPoint } from "../stats/xy/exp-decay-quick";

const DEFAULT_POINTS = [
  "0, 110",
  "1, 78",
  "2, 56",
  "4, 30",
  "6, 19",
  "10, 12",
  "16, 10.2",
].join("\n");

function parsePoints(raw: string): DecayPoint[] {
  return raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => {
      const p = l.split(/[\s,;]+/).map(Number);
      return { time: p[0] ?? NaN, value: p[1] ?? NaN };
    });
}

export function ExpDecayPanel() {
  const [text, setText] = useState(DEFAULT_POINTS);
  const [fixZero, setFixZero] = useState(false);
  const edited = text !== DEFAULT_POINTS;

  const result = useMemo(
    () => fitExponentialDecay(parsePoints(text), { fixPlateauZero: fixZero }),
    [text, fixZero],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          One-Phase Exponential Decay &amp; Half-Life
        </h2>
        <label className="flex items-center gap-1.5 text-primary">
          <input
            type="checkbox"
            data-testid="ed-fix-zero"
            checked={fixZero}
            onChange={(e) => setFixZero(e.target.checked)}
          />
          Fix plateau = 0
        </label>
      </div>

      {!edited && <p data-testid="ed-sample-note" className="text-secondary">{"Worked example data — edit the inputs to use your own data."}</p>}
      <textarea
        data-testid="ed-input"
        rows={5}
        aria-label="Time and value pairs"
        value={text}
        onChange={(e) => setText(e.target.value)}
        className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
      />

      {"error" in result ? (
        <p role="alert" data-testid="ed-error" className="text-support-red">{result.error}</p>
      ) : (
        <>
        {!result.converged && (
          <p role="alert" data-testid="ed-not-converged" className="text-support-red">
            Fit did not converge — the half-life below is unreliable. Check the data/range or fix the plateau.
          </p>
        )}
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Half-life (t½)</div>
            <div data-testid="ed-thalf" className="text-regular-strong text-primary">
              {result.halfLife.toFixed(3)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Rate constant (k)</div>
            <div data-testid="ed-k" className="text-regular-strong text-primary">
              {result.k.toFixed(4)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">R² / RMSE</div>
            <div data-testid="ed-r2" className="text-regular-strong text-primary">
              {result.rSquared.toFixed(4)} / {result.rmse.toFixed(2)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Y₀ / Plateau</div>
            <div data-testid="ed-y0" className="text-regular-strong text-primary">
              {result.y0.toFixed(1)} / {result.plateau.toFixed(1)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Half-life 95% CI</div>
            <div data-testid="ed-thalf-ci" className="text-regular-strong text-primary">
              {result.halfLifeCiLow !== null && result.halfLifeCiHigh !== null
                ? `[${result.halfLifeCiLow.toFixed(3)}, ${result.halfLifeCiHigh.toFixed(3)}]`
                : "—"}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">AUC (0–∞)</div>
            <div data-testid="ed-auc" className="text-regular-strong text-primary">
              {result.aucZeroInf !== null ? result.aucZeroInf.toFixed(1) : "— (plateau free)"}
            </div>
          </div>
        </div>
        </>
      )}
    </section>
  );
}
