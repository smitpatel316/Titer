// Poisson Incidence Rate, Exact Garwood CI & Two-Group IRR Panel (Roadmap S2-38).
import { useMemo, useState } from "react";
import {
  comparePoissonRates,
  computeSinglePoissonRate,
} from "../stats/contingency/poisson-rates";

function parseNonNegInt(raw: string): number {
  const t = raw.trim();
  return /^\d+$/.test(t) ? Number(t) : Number.NaN;
}

export function PoissonRatesPanel() {
  const [tab, setTab] = useState<"compare" | "single">("compare");
  const [k1, setK1] = useState("24");
  const [t1, setT1] = useState("100");
  const [k2, setK2] = useState("10");
  const [t2, setT2] = useState("100");
  const edited = k1 !== "24" || t1 !== "100" || k2 !== "10" || t2 !== "100";

  const cmp = useMemo(
    () =>
      comparePoissonRates({
        eventsA: parseNonNegInt(k1),
        exposureA: Number(t1),
        eventsB: parseNonNegInt(k2),
        exposureB: Number(t2),
      }),
    [k1, t1, k2, t2],
  );

  const single = useMemo(
    () =>
      computeSinglePoissonRate({
        events: parseNonNegInt(k1),
        exposure: Number(t1),
      }),
    [k1, t1],
  );

  return (
    <section className="flex flex-col gap-3 rounded-md border border-separator p-3 text-small">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-regular-strong text-primary">
          Poisson Rates &amp; Incidence Rate Ratio (IRR)
        </h2>
        <div className="flex gap-1" role="group" aria-label="Poisson analysis">
          {(
            [
              ["compare", "Two-Group IRR"],
              ["single", "Single Rate"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-pressed={tab === id}
              data-testid={`pr-tab-${id}`}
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

      {!edited && <p data-testid="pr-sample-note" className="text-secondary">{"Worked example data — edit the inputs to use your own data."}</p>}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <label className="flex flex-col gap-1 text-secondary">
          <span>Events A (k₁)</span>
          <input data-testid="pr-k1" value={k1} onChange={(e) => setK1(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
        <label className="flex flex-col gap-1 text-secondary">
          <span>Exposure A (T₁)</span>
          <input data-testid="pr-t1" value={t1} onChange={(e) => setT1(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
        </label>
        {tab === "compare" && (
          <>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Events B (k₂)</span>
              <input data-testid="pr-k2" value={k2} onChange={(e) => setK2(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
            </label>
            <label className="flex flex-col gap-1 text-secondary">
              <span>Exposure B (T₂)</span>
              <input data-testid="pr-t2" value={t2} onChange={(e) => setT2(e.target.value)} className="h-7 rounded-md border border-separator bg-control px-2 text-primary" />
            </label>
          </>
        )}
      </div>

      {tab === "compare" ? (
        "error" in cmp ? (
          <p role="alert" data-testid="pr-error" className="text-support-red">{cmp.error}</p>
        ) : (
          <div className="flex flex-col gap-2">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded bg-control p-2">
                <div className="text-secondary">IRR (A / B)</div>
                <div data-testid="pr-irr" className="text-regular-strong text-primary">
                  {cmp.irr !== null ? cmp.irr.toFixed(2) : "∞"}
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">Exact 95% CI</div>
                <div data-testid="pr-ci" className="text-regular-strong text-primary">
                  [{cmp.irrCiLow !== null ? cmp.irrCiLow.toFixed(2) : "—"}, {cmp.irrCiHigh !== null && Number.isFinite(cmp.irrCiHigh) ? cmp.irrCiHigh.toFixed(2) : "∞"}]
                </div>
              </div>
              <div className="rounded bg-control p-2">
                <div className="text-secondary">{cmp.pExactApprox ? "Approx p-value (large counts)" : "Exact p-value"}</div>
                <div data-testid="pr-pval" className="text-regular-strong text-primary">
                  {cmp.pExact < 0.0001 ? "< 0.0001" : cmp.pExact.toFixed(4)}
                </div>
              </div>
            </div>
            <p data-testid="pr-summary" className="text-secondary">{cmp.summary}</p>
          </div>
        )
      ) : "error" in single ? (
        <p role="alert" data-testid="pr-error" className="text-support-red">{single.error}</p>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Rate (k / T)</div>
            <div data-testid="pr-single-rate" className="text-regular-strong text-primary">
              {single.rate.toFixed(4)}
            </div>
          </div>
          <div className="rounded bg-control p-2">
            <div className="text-secondary">Garwood Exact 95% CI</div>
            <div data-testid="pr-garwood" className="text-regular-strong text-primary">
              [{single.ciLow.toFixed(4)}, {single.ciHigh.toFixed(4)}]
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
