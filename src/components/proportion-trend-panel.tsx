// Proportion Exact/Score CIs & Cochran-Armitage Trend Test Panel (Roadmap S2-35).
import { useMemo, useState } from "react";
import {
  computeProportionCis,
  runCochranArmitageTrend,
  type TrendGroupInput,
} from "../stats/contingency/proportion-trend";

function parseNonNegInt(raw: string): number {
  const t = raw.trim();
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

const DEFAULT_TREND = [
  "Dose 0, 0, 2, 20",
  "Dose 1, 1, 6, 20",
  "Dose 2, 2, 11, 20",
  "Dose 3, 3, 16, 20",
].join("\n");

function parseTrend(raw: string): TrendGroupInput[] | { error: string } {
  const lines = raw.split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const out: TrendGroupInput[] = [];
  for (let i = 0; i < lines.length; i++) {
    const parts = lines[i]!.split(",").map((s) => s.trim());
    if (parts.length !== 4) {
      return { error: `Row ${i + 1} must have 4 comma-separated fields: label, score, events, total.` };
    }
    const score = Number(parts[1]);
    const events = parseNonNegInt(parts[2]!);
    const total = parseNonNegInt(parts[3]!);
    out.push({ label: parts[0]!, score, events, total });
  }
  return out;
}

export function ProportionTrendPanel() {
  const [tab, setTab] = useState<"ci" | "trend">("ci");
  const [kText, setKText] = useState("15");
  const [nText, setNText] = useState("20");
  const [nullPText, setNullPText] = useState("0.5");
  const [trendText, setTrendText] = useState(DEFAULT_TREND);
  const edited = kText !== "15" || nText !== "20" || nullPText !== "0.5" || trendText !== DEFAULT_TREND;

  const cis = useMemo(
    () =>
      computeProportionCis({
        successes: parseNonNegInt(kText),
        trials: parseNonNegInt(nText),
        nullP: nullPText.trim() ? Number(nullPText) : undefined,
      }),
    [kText, nText, nullPText],
  );

  const trend = useMemo(() => {
    const parsed = parseTrend(trendText);
    if ("error" in parsed) return parsed;
    return runCochranArmitageTrend(parsed);
  }, [trendText]);

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Proportion CIs &amp; Cochran-Armitage Trend
        </h2>
        <div className="flex gap-1" role="group" aria-label="Proportion analysis">
          {(
            [
              ["ci", "Proportion CIs"],
              ["trend", "Armitage Trend"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              data-testid={`pt-tab-${id}`}
              onClick={() => setTab(id)}
              className={`rounded px-2.5 py-1 text-small-strong ${
                tab === id
                  ? "bg-accent text-on-accent"
                  : "bg-control text-secondary hover:text-primary"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {!edited && <p data-testid="pt-sample-note" className="text-secondary">{"Worked example data — edit the inputs to use your own data."}</p>}
      {tab === "ci" ? (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-2">
            <label className="flex flex-col gap-1 text-secondary">
              <span>Successes (k)</span>
              <input data-testid="pt-k" value={kText} onChange={(e) => setKText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Trials (n)</span>
              <input data-testid="pt-n" value={nText} onChange={(e) => setNText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Null p₀ (opt.)</span>
              <input data-testid="pt-p0" value={nullPText} onChange={(e) => setNullPText(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
            </label>
          </div>
          {"error" in cis ? (
            <p role="alert" data-testid="pt-error" className="text-support-red">{cis.error}</p>
          ) : (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Proportion</div>
                <div data-testid="pt-phat" className="text-regular-strong text-primary">
                  {(cis.pHat * 100).toFixed(1)}%
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Wilson 95% CI</div>
                <div data-testid="pt-wilson" className="text-regular-strong text-primary">
                  [{(cis.wilsonLow * 100).toFixed(1)}, {(cis.wilsonHigh * 100).toFixed(1)}]%
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Clopper-Pearson</div>
                <div data-testid="pt-cp" className="text-regular-strong text-primary">
                  [{(cis.clopperPearsonLow * 100).toFixed(1)}, {(cis.clopperPearsonHigh * 100).toFixed(1)}]%
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">{cis.exactBinomialApprox ? "Approx p (large n, vs p₀)" : "Exact p (vs p₀)"}</div>
                <div data-testid="pt-pval" className="text-regular-strong text-primary">
                  {cis.exactBinomialP !== null ? cis.exactBinomialP.toFixed(4) : "—"}
                </div>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-1 text-secondary">
            <span>Ordered dose groups (label, score, events, total)</span>
            <textarea
              data-testid="pt-trend-input"
              rows={4}
              value={trendText}
              onChange={(e) => setTrendText(e.target.value)}
              className="rounded-md border border-separator bg-control p-2 font-mono text-primary"
            />
          </label>
          {"error" in trend ? (
            <p role="alert" data-testid="pt-error" className="text-support-red">{trend.error}</p>
          ) : (
            <div className="flex flex-col gap-2">
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">z-statistic</div>
                  <div data-testid="pt-z" className="text-regular-strong text-primary">
                    {trend.zStat.toFixed(3)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">p-value</div>
                  <div data-testid="pt-trend-p" className="text-regular-strong text-primary">
                    {trend.pValue < 0.0001 ? "< 0.0001" : trend.pValue.toFixed(4)}
                  </div>
                </div>
                <div className="rounded bg-control p-2">
                  <div className="text-secondary">Direction</div>
                  <div data-testid="pt-dir" className="text-regular-strong text-primary">
                    {trend.direction}
                  </div>
                </div>
              </div>
              <p data-testid="pt-summary" className="text-secondary">{trend.summary}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
