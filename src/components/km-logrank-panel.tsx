// Kaplan-Meier Survival & Mantel-Cox Log-Rank Panel (Roadmap S2-26).
import { useMemo, useState } from "react";
import { compareSurvivalLogRank, type SurvivalObs } from "../stats/survival/km-logrank";

function parseObs(raw: string): SurvivalObs[] | { error: string } {
  const out: SurvivalObs[] = [];
  for (const line of raw.split(/\n+/)) {
    const t = line.trim();
    if (!t) continue;
    const parts = t.split(/[\s,;]+/).map(Number);
    const time = parts[0];
    const event = parts[1];
    if (time === undefined || !Number.isFinite(time) || (event !== 0 && event !== 1)) {
      return { error: `Invalid survival row "${t}". Expected "time, event(0|1)".` };
    }
    out.push({ time, event });
  }
  return out;
}

const DEFAULT_A = "5,1\n8,1\n12,1\n14,0\n18,1\n20,1\n22,1\n25,0";
const DEFAULT_B = "15,1\n22,0\n28,1\n30,0\n34,1\n36,0\n40,0\n42,0";

export function KmLogRankPanel() {
  const [textA, setTextA] = useState(DEFAULT_A);
  const [textB, setTextB] = useState(DEFAULT_B);

  const result = useMemo(() => {
    const a = parseObs(textA);
    if ("error" in a) return a;
    const b = parseObs(textB);
    if ("error" in b) return b;
    return compareSurvivalLogRank(a, b);
  }, [textA, textB]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Kaplan-Meier &amp; Mantel-Cox Log-Rank Test
        </h2>
        {"error" in result ? (
          <span
            data-testid="km-badge"
            className="rounded bg-support-red/15 px-2 py-0.5 text-small-strong text-support-red"
          >
            Invalid input
          </span>
        ) : (
          <span
            data-testid="km-badge"
            className={`rounded px-2 py-0.5 text-small-strong ${
              result.significant
                ? "bg-accent/15 text-accent"
                : "bg-control text-secondary"
            }`}
          >
            {result.significant ? "Significant difference" : "Not significant"}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Control / Group A (time, event 1/0)</span>
          <textarea
            data-testid="km-a"
            rows={5}
            value={textA}
            onChange={(e) => setTextA(e.target.value)}
            className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
          />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Treated / Group B (time, event 1/0)</span>
          <textarea
            data-testid="km-b"
            rows={5}
            value={textB}
            onChange={(e) => setTextB(e.target.value)}
            className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
          />
        </label>
      </div>

      {"error" in result ? (
        <p data-testid="km-error" className="text-support-red">
          {result.error}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Log-rank χ²</div>
            <div data-testid="km-chi2" className="text-regular-strong text-primary">
              {result.chi2.toFixed(3)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">p-value</div>
            <div data-testid="km-pval" className="text-regular-strong text-primary">
              {result.pValue < 0.0001 ? "< 0.0001" : result.pValue.toFixed(4)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Median (A / B)</div>
            <div data-testid="km-median" className="text-regular-strong text-primary">
              {result.groupA.medianSurvival ?? "NR"} / {result.groupB.medianSurvival ?? "NR"}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Hazard ratio (A/B)</div>
            <div data-testid="km-hr" className="text-regular-strong text-primary">
              {result.hazardRatio !== null ? result.hazardRatio.toFixed(2) : "—"}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
